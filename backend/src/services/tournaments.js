import { isPostgres, query, querySync, sqliteTransaction, withTransaction } from '../db.js';
import { createMatch, listMatches, tournamentMatchHelpers } from './scoring.js';
import {
  createKnockoutOpeningRound,
  createRoundRobinSchedule,
  tournamentMatchCount,
  tournamentRoundCount
} from './tournamentSchedule.js';
import { HttpError } from '../validation.js';

const tournamentSettings = {
  bestOf: 3,
  pointsPerSet: 25,
  tieBreakPoints: 15,
  winBy: 2
};

function decodeTournament(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    format: row.format,
    teams: JSON.parse(row.teams_json),
    createdAt: row.created_at
  };
}

async function addFixture(tournamentId, roundNumber, teamA, teamB, execute) {
  return createMatch({
    tournamentId,
    roundNumber,
    type: 'tournament',
    teamA,
    teamB,
    playersA: [],
    playersB: [],
    settings: tournamentSettings
  }, execute);
}

function addFixtureSync(tournamentId, roundNumber, teamA, teamB) {
  return tournamentMatchHelpers.createMatchSync({
    tournamentId,
    roundNumber,
    type: 'tournament',
    teamA,
    teamB,
    playersA: [],
    playersB: [],
    settings: tournamentSettings
  });
}

function getAdvancingTeams(roundSlots, matches) {
  const matchesById = new Map(matches.map((match) => [Number(match.id), match]));
  const stageMatches = roundSlots
    .filter((slot) => slot.matchId !== undefined)
    .map((slot) => matchesById.get(Number(slot.matchId)));
  if (stageMatches.length === 0 || stageMatches.some((match) => !match || match.status !== 'completed')) {
    return null;
  }

  const teams = roundSlots.map((slot) => slot.team || matchesById.get(Number(slot.matchId))?.winner);
  if (teams.some((team) => !team)) {
    throw new Error('Knockout bracket is missing a winner or bye team.');
  }
  return teams;
}

const insertTournamentSql = `
  INSERT INTO tournaments (name, format, teams_json, bracket_json, created_at)
  VALUES (?, ?, ?, ?, ?)
  RETURNING id
`;

async function createRoundRobinMatches(tournamentId, teams, execute) {
  const rounds = createRoundRobinSchedule(teams);
  for (const round of rounds) {
    for (const fixture of round.matches) {
      await addFixture(tournamentId, round.roundNumber, fixture.teamA, fixture.teamB, execute);
    }
  }
  return {
    version: 2,
    byes: {},
    roundByes: rounds
      .filter((round) => round.byeTeam)
      .map((round) => ({ roundNumber: round.roundNumber, team: round.byeTeam }))
  };
}

function createRoundRobinMatchesSync(tournamentId, teams) {
  const rounds = createRoundRobinSchedule(teams);
  for (const round of rounds) {
    for (const fixture of round.matches) {
      addFixtureSync(tournamentId, round.roundNumber, fixture.teamA, fixture.teamB);
    }
  }
  return {
    version: 2,
    byes: {},
    roundByes: rounds
      .filter((round) => round.byeTeam)
      .map((round) => ({ roundNumber: round.roundNumber, team: round.byeTeam }))
  };
}

async function createKnockoutMatches(tournamentId, teams, execute) {
  const plan = createKnockoutOpeningRound(teams);
  const fixtures = [];
  for (const fixture of plan.fixtures) {
    fixtures.push(await addFixture(tournamentId, 1, fixture.teamA, fixture.teamB, execute));
  }
  return {
    version: 2,
    size: plan.bracketSize,
    byes: plan.byes.length ? { '1': plan.byes } : {},
    roundSlots: {
      '1': plan.slots.map((slot) => (
        slot.fixtureIndex === undefined
          ? { team: slot.team }
          : { matchId: fixtures[slot.fixtureIndex].id }
      ))
    }
  };
}

function createKnockoutMatchesSync(tournamentId, teams) {
  const plan = createKnockoutOpeningRound(teams);
  const fixtures = plan.fixtures.map((fixture) => addFixtureSync(tournamentId, 1, fixture.teamA, fixture.teamB));
  return {
    version: 2,
    size: plan.bracketSize,
    byes: plan.byes.length ? { '1': plan.byes } : {},
    roundSlots: {
      '1': plan.slots.map((slot) => (
        slot.fixtureIndex === undefined
          ? { team: slot.team }
          : { matchId: fixtures[slot.fixtureIndex].id }
      ))
    }
  };
}

export async function createTournament(input) {
  const values = [
    input.name,
    input.format,
    JSON.stringify(input.teams),
    JSON.stringify({ byes: {} }),
    new Date().toISOString()
  ];

  let id;
  if (isPostgres) {
    id = await withTransaction(async (execute) => {
      const result = await execute(insertTournamentSql, values);
      const tournamentId = Number(result.rows[0].id);
      const bracket = input.format === 'round-robin'
        ? await createRoundRobinMatches(tournamentId, input.teams, execute)
        : await createKnockoutMatches(tournamentId, input.teams, execute);
      await execute(
        'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
        [JSON.stringify(bracket), tournamentId]
      );
      return tournamentId;
    });
  } else {
    id = sqliteTransaction(() => {
      const result = querySync(insertTournamentSql, values);
      const tournamentId = Number(result.rows[0].id);
      const bracket = input.format === 'round-robin'
        ? createRoundRobinMatchesSync(tournamentId, input.teams)
        : createKnockoutMatchesSync(tournamentId, input.teams);
      querySync(
        'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
        [JSON.stringify(bracket), tournamentId]
      );
      return tournamentId;
    });
  }
  return getTournament(id);
}

export async function listTournaments() {
  const result = await query(`
    SELECT t.*, COUNT(m.id) AS match_count,
      SUM(CASE WHEN m.status = 'completed' THEN 1 ELSE 0 END) AS completed_count
    FROM tournaments t
    LEFT JOIN matches m ON m.tournament_id = t.id
    GROUP BY t.id
    ORDER BY t.created_at DESC
  `);
  return result.rows.map((row) => {
    const tournament = decodeTournament(row);
    return {
      ...tournament,
      matchCount: tournamentMatchCount(tournament.format, tournament.teams.length),
      scheduledCount: Number(row.match_count),
      completedCount: Number(row.completed_count || 0)
    };
  });
}

export async function getTournament(id) {
  const result = await query('SELECT * FROM tournaments WHERE id = ?', [id]);
  const row = result.rows[0];
  const tournament = decodeTournament(row);
  if (!tournament) return null;
  const matches = await listMatches({ tournamentId: id });
  matches.sort((a, b) => a.roundNumber - b.roundNumber || a.id - b.id);
  const bracket = JSON.parse(row.bracket_json || '{}');
  const totalMatchCount = tournamentMatchCount(tournament.format, tournament.teams.length);
  const roundCount = tournamentRoundCount(tournament.format, tournament.teams.length);
  const byeAssignments = tournament.format === 'round-robin'
    ? (bracket.roundByes || [])
    : Object.entries(bracket.byes || {}).flatMap(([roundNumber, teams]) => (
      (Array.isArray(teams) ? teams : [teams]).map((bye) => ({
        roundNumber: Number(roundNumber),
        team: typeof bye === 'string' ? bye : bye.team,
        seed: typeof bye === 'string' ? null : bye.seed
      }))
    ));
  const rounds = Array.from({ length: roundCount }, (_, index) => {
    const roundNumber = index + 1;
    const roundMatches = matches.filter((match) => match.roundNumber === roundNumber);
    return {
      roundNumber,
      matches: roundMatches,
      expectedMatchCount: tournament.format === 'knockout' && roundNumber > 1
        ? 2 ** roundCount / 2 ** roundNumber
        : roundMatches.length,
      byes: byeAssignments.filter((bye) => bye.roundNumber === roundNumber)
    };
  });
  if (tournament.format === 'knockout' && Array.isArray(bracket.roundSlots?.['1'])) {
    const matchesById = new Map(matches.map((match) => [match.id, match]));
    const byeSeeds = new Map(byeAssignments.map((bye) => [bye.team, bye.seed]));
    const describeSlot = (slot) => {
      if (slot.team) {
        const seed = byeSeeds.get(slot.team);
        return seed ? `${slot.team} (Seed #${seed})` : slot.team;
      }
      const match = matchesById.get(slot.matchId);
      return match
        ? `Winner: ${match.teams.A} vs ${match.teams.B}`
        : 'Winner from previous round';
    };

    let previousRoundWinners = bracket.roundSlots['1'].map(describeSlot);
    for (let roundNumber = 2; roundNumber <= roundCount; roundNumber += 1) {
      const round = rounds[roundNumber - 1];
      round.matchups = [];
      for (let index = 0; index + 1 < previousRoundWinners.length; index += 2) {
        round.matchups.push([previousRoundWinners[index], previousRoundWinners[index + 1]]);
      }

      const currentSlots = bracket.roundSlots[String(roundNumber)];
      previousRoundWinners = Array.isArray(currentSlots)
        ? currentSlots.map(describeSlot)
        : round.matchups.map(([teamA, teamB]) => `Winner: ${teamA} vs ${teamB}`);
    }
  }
  const stats = new Map(tournament.teams.map((team) => [team, {
    team,
    played: 0,
    wins: 0,
    losses: 0,
    setsWon: 0,
    setsLost: 0,
    points: 0
  }]));

  for (const match of matches) {
    if (match.status !== 'completed') continue;
    const teamA = stats.get(match.teams.A);
    const teamB = stats.get(match.teams.B);
    if (!teamA || !teamB) continue;
    teamA.played += 1;
    teamB.played += 1;
    for (const set of match.state.sets) {
      if (set.winner === 'A') {
        teamA.setsWon += 1;
        teamB.setsLost += 1;
      } else {
        teamB.setsWon += 1;
        teamA.setsLost += 1;
      }
    }
    const winner = match.winner === teamA.team ? teamA : teamB;
    const loser = winner === teamA ? teamB : teamA;
    winner.wins += 1;
    winner.points += 2;
    loser.losses += 1;
  }

  const standings = [...stats.values()]
    .sort((a, b) =>
      b.points - a.points ||
      (b.setsWon - b.setsLost) - (a.setsWon - a.setsLost) ||
      b.setsWon - a.setsWon ||
      a.team.localeCompare(b.team)
    )
    .map((team, index) => ({ rank: index + 1, ...team }));
  return { tournament, matches, standings, totalMatchCount, roundCount, rounds, byeAssignments };
}

export async function advanceKnockout(tournamentId, roundNumber) {
  const tournamentResult = await query('SELECT * FROM tournaments WHERE id = ?', [tournamentId]);
  const row = tournamentResult.rows[0];
  if (!row || row.format !== 'knockout') return;

  const matches = await listMatches({ tournamentId });
  const currentRound = matches.filter((match) => match.roundNumber === roundNumber);
  if (currentRound.length === 0 || currentRound.some((match) => match.status !== 'completed')) return;
  if (matches.some((match) => match.roundNumber > roundNumber)) return;

  const bracket = JSON.parse(row.bracket_json);
  const roundSlots = bracket.roundSlots?.[String(roundNumber)];
  if (Array.isArray(roundSlots)) {
    const nextRound = roundNumber + 1;
    if (isPostgres) {
      await withTransaction(async (execute) => {
        const locked = await execute(
          'SELECT bracket_json FROM tournaments WHERE id = ? FOR UPDATE',
          [tournamentId]
        );
        const currentBracket = JSON.parse(locked.rows[0].bracket_json);
        if (Array.isArray(currentBracket.roundSlots?.[String(nextRound)])) return;
        const currentSlots = currentBracket.roundSlots?.[String(roundNumber)];
        if (!Array.isArray(currentSlots)) return;
        const stageResult = await execute(
          'SELECT id, status, winner FROM matches WHERE tournament_id = ? AND round_number = ?',
          [tournamentId, roundNumber]
        );
        const advancingTeams = getAdvancingTeams(currentSlots, stageResult.rows);
        if (!advancingTeams || advancingTeams.length <= 1) return;

        const nextSlots = [];
        for (let index = 0; index < advancingTeams.length; index += 2) {
          const match = await addFixture(
            tournamentId,
            nextRound,
            advancingTeams[index],
            advancingTeams[index + 1],
            execute
          );
          nextSlots.push({ matchId: match.id });
        }
        currentBracket.roundSlots[String(nextRound)] = nextSlots;
        await execute(
          'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
          [JSON.stringify(currentBracket), tournamentId]
        );
      });
    } else {
      sqliteTransaction(() => {
        const currentBracket = JSON.parse(querySync(
          'SELECT bracket_json FROM tournaments WHERE id = ?',
          [tournamentId]
        ).rows[0].bracket_json);
        if (Array.isArray(currentBracket.roundSlots?.[String(nextRound)])) return;
        const currentSlots = currentBracket.roundSlots?.[String(roundNumber)];
        if (!Array.isArray(currentSlots)) return;
        const stageResult = querySync(
          'SELECT id, status, winner FROM matches WHERE tournament_id = ? AND round_number = ?',
          [tournamentId, roundNumber]
        );
        const advancingTeams = getAdvancingTeams(currentSlots, stageResult.rows);
        if (!advancingTeams || advancingTeams.length <= 1) return;

        const nextSlots = [];
        for (let index = 0; index < advancingTeams.length; index += 2) {
          const match = addFixtureSync(
            tournamentId,
            nextRound,
            advancingTeams[index],
            advancingTeams[index + 1]
          );
          nextSlots.push({ matchId: match.id });
        }
        currentBracket.roundSlots[String(nextRound)] = nextSlots;
        querySync(
          'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
          [JSON.stringify(currentBracket), tournamentId]
        );
      });
    }
    return;
  }

  const winners = currentRound.map((match) => match.winner);
  const byeTeam = bracket.byes?.[String(roundNumber)];
  if (byeTeam) winners.push(byeTeam);
  if (winners.length <= 1) return;

  const nextRound = roundNumber + 1;
  const nextByes = { ...(bracket.byes || {}) };
  const entrants = [...winners];
  if (entrants.length % 2 !== 0) nextByes[String(nextRound)] = entrants.pop();

  if (isPostgres) {
    await withTransaction(async (execute) => {
      await execute(
        'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
        [JSON.stringify({ byes: nextByes }), tournamentId]
      );
      for (let index = 0; index < entrants.length; index += 2) {
        await addFixture(tournamentId, nextRound, entrants[index], entrants[index + 1], execute);
      }
    });
  } else {
    sqliteTransaction(() => {
      querySync(
        'UPDATE tournaments SET bracket_json = ? WHERE id = ?',
        [JSON.stringify({ byes: nextByes }), tournamentId]
      );
      for (let index = 0; index < entrants.length; index += 2) {
        addFixtureSync(tournamentId, nextRound, entrants[index], entrants[index + 1]);
      }
    });
  }
}

export async function requireTournament(id) {
  const details = await getTournament(id);
  if (!details) throw new HttpError(404, 'Tournament not found.');
  return details;
}
