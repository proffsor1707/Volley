import { isPostgres, query, querySync, sqliteTransaction, withTransaction } from '../db.js';
import { HttpError } from '../validation.js';

const matchSelect = `
  SELECT m.*, t.name AS tournament_name
  FROM matches m
  LEFT JOIN tournaments t ON t.id = m.tournament_id
`;

const insertMatchSql = `
  INSERT INTO matches (
    tournament_id, round_number, match_type, team_a, team_b, players_a_json, players_b_json,
    best_of, points_per_set, tie_break_points, win_by, status, winner,
    state_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
  RETURNING id
`;

function decodeMatch(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    tournamentId: row.tournament_id === null ? null : Number(row.tournament_id),
    roundNumber: row.round_number,
    tournamentName: row.tournament_name || null,
    type: row.match_type,
    teams: {
      A: row.team_a,
      B: row.team_b,
      playersA: JSON.parse(row.players_a_json),
      playersB: JSON.parse(row.players_b_json)
    },
    settings: {
      bestOf: row.best_of,
      pointsPerSet: row.points_per_set,
      tieBreakPoints: row.tie_break_points,
      winBy: row.win_by
    },
    status: row.status,
    winner: row.winner,
    state: JSON.parse(row.state_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function matchValues(input) {
  const now = new Date().toISOString();
  const state = { currentSet: 1, scoreA: 0, scoreB: 0, sets: [], history: [] };
  return [
    input.tournamentId ?? null,
    input.roundNumber || 1,
    input.type,
    input.teamA,
    input.teamB,
    JSON.stringify(input.playersA),
    JSON.stringify(input.playersB),
    input.settings.bestOf,
    input.settings.pointsPerSet,
    input.settings.tieBreakPoints,
    input.settings.winBy,
    input.status || 'scheduled',
    JSON.stringify(state),
    now,
    now
  ];
}

export async function getMatch(id, execute = query) {
  const result = await execute(`${matchSelect} WHERE m.id = ?`, [id]);
  return decodeMatch(result.rows[0]);
}

function getMatchSync(id) {
  const result = querySync(`${matchSelect} WHERE m.id = ?`, [id]);
  return decodeMatch(result.rows[0]);
}

export async function listMatches({ tournamentId, type } = {}, execute = query) {
  let sql = `${matchSelect} WHERE 1 = 1`;
  const params = [];
  if (tournamentId !== undefined) {
    sql += ' AND m.tournament_id = ?';
    params.push(tournamentId);
  }
  if (type) {
    sql += ' AND m.match_type = ?';
    params.push(type);
  }
  sql += ' ORDER BY m.created_at DESC, m.id DESC';
  const result = await execute(sql, params);
  return result.rows.map(decodeMatch);
}

function listMatchesSync({ tournamentId, type } = {}) {
  let sql = `${matchSelect} WHERE 1 = 1`;
  const params = [];
  if (tournamentId !== undefined) {
    sql += ' AND m.tournament_id = ?';
    params.push(tournamentId);
  }
  if (type) {
    sql += ' AND m.match_type = ?';
    params.push(type);
  }
  sql += ' ORDER BY m.created_at DESC, m.id DESC';
  return querySync(sql, params).rows.map(decodeMatch);
}

export async function createMatch(input, execute = query) {
  const result = await execute(insertMatchSql, matchValues(input));
  return getMatch(Number(result.rows[0].id), execute);
}

function createMatchSync(input) {
  const result = querySync(insertMatchSql, matchValues(input));
  return getMatchSync(Number(result.rows[0].id));
}

async function persistMatch(id, status, winner, state, execute = query) {
  await execute(`
    UPDATE matches
    SET state_json = ?, status = ?, winner = ?, updated_at = ?
    WHERE id = ?
  `, [JSON.stringify(state), status, winner, new Date().toISOString(), id]);
}

function persistMatchSync(id, status, winner, state) {
  querySync(`
    UPDATE matches
    SET state_json = ?, status = ?, winner = ?, updated_at = ?
    WHERE id = ?
  `, [JSON.stringify(state), status, winner, new Date().toISOString(), id]);
}

export async function changeScore(id, side, delta) {
  const match = await getMatch(id);
  if (!match) throw new HttpError(404, 'Match not found.');
  if (match.status === 'completed') throw new HttpError(409, 'This match is already complete.');

  const state = match.state;
  const scoreKey = side === 'A' ? 'scoreA' : 'scoreB';
  const nextScore = state[scoreKey] + delta;
  if (nextScore < 0) throw new HttpError(400, 'A score cannot go below zero.');

  const snapshot = {
    currentSet: state.currentSet,
    scoreA: state.scoreA,
    scoreB: state.scoreB,
    sets: state.sets.map((set) => ({ ...set }))
  };
  state.history.push(snapshot);
  state[scoreKey] = nextScore;

  let status = 'in-progress';
  let winner = null;
  const target = match.settings.bestOf > 1 && state.currentSet === match.settings.bestOf
    ? match.settings.tieBreakPoints
    : match.settings.pointsPerSet;
  const lead = state.scoreA - state.scoreB;
  const setWinner = state.scoreA >= target && lead >= match.settings.winBy
    ? 'A'
    : state.scoreB >= target && lead <= -match.settings.winBy
      ? 'B'
      : null;

  if (setWinner) {
    state.sets.push({
      number: state.currentSet,
      scoreA: state.scoreA,
      scoreB: state.scoreB,
      winner: setWinner
    });
    const setsA = state.sets.filter((set) => set.winner === 'A').length;
    const setsB = state.sets.length - setsA;
    const setsToWin = Math.floor(match.settings.bestOf / 2) + 1;
    if (setsA === setsToWin || setsB === setsToWin) {
      status = 'completed';
      winner = setsA === setsToWin ? match.teams.A : match.teams.B;
    } else {
      state.currentSet += 1;
      state.scoreA = 0;
      state.scoreB = 0;
    }
  }

  await persistMatch(id, status, winner, state);
  return getMatch(id);
}

async function rollbackKnockout(queryWithTransaction, match) {
  if (!match.tournamentId) return;
  const result = await queryWithTransaction(
    'SELECT format, bracket_json FROM tournaments WHERE id = ?',
    [match.tournamentId]
  );
  const tournament = result.rows[0];
  if (tournament?.format !== 'knockout') return;

  await queryWithTransaction(
    'DELETE FROM matches WHERE tournament_id = ? AND round_number > ?',
    [match.tournamentId, match.roundNumber]
  );
  const bracket = JSON.parse(tournament.bracket_json);
  bracket.byes = Object.fromEntries(
    Object.entries(bracket.byes || {}).filter(([round]) => Number(round) <= match.roundNumber)
  );
  if (bracket.roundSlots) {
    bracket.roundSlots = Object.fromEntries(
      Object.entries(bracket.roundSlots).filter(([round]) => Number(round) <= match.roundNumber)
    );
  }
  await queryWithTransaction(
    'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
    [JSON.stringify(bracket), match.tournamentId]
  );
}

function rollbackKnockoutSync(match) {
  if (!match.tournamentId) return;
  const result = querySync(
    'SELECT format, bracket_json FROM tournaments WHERE id = ?',
    [match.tournamentId]
  );
  const tournament = result.rows[0];
  if (tournament?.format !== 'knockout') return;

  querySync(
    'DELETE FROM matches WHERE tournament_id = ? AND round_number > ?',
    [match.tournamentId, match.roundNumber]
  );
  const bracket = JSON.parse(tournament.bracket_json);
  bracket.byes = Object.fromEntries(
    Object.entries(bracket.byes || {}).filter(([round]) => Number(round) <= match.roundNumber)
  );
  if (bracket.roundSlots) {
    bracket.roundSlots = Object.fromEntries(
      Object.entries(bracket.roundSlots).filter(([round]) => Number(round) <= match.roundNumber)
    );
  }
  querySync(
    'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
    [JSON.stringify(bracket), match.tournamentId]
  );
}

export async function undoScore(id) {
  const match = await getMatch(id);
  if (!match) throw new HttpError(404, 'Match not found.');
  if (match.state.history.length === 0) throw new HttpError(409, 'There is no point to undo.');

  const state = match.state;
  const previous = state.history.pop();
  state.currentSet = previous.currentSet;
  state.scoreA = previous.scoreA;
  state.scoreB = previous.scoreB;
  state.sets = previous.sets;
  const status = state.history.length === 0 && state.sets.length === 0 && state.scoreA === 0 && state.scoreB === 0
    ? 'scheduled'
    : 'in-progress';

  if (isPostgres) {
    await withTransaction(async (execute) => {
      await rollbackKnockout(execute, match);
      await persistMatch(id, status, null, state, execute);
    });
  } else {
    sqliteTransaction(() => {
      rollbackKnockoutSync(match);
      persistMatchSync(id, status, null, state);
    });
  }
  return getMatch(id);
}

export const tournamentMatchHelpers = {
  createMatchSync,
  listMatchesSync
};
