import { db } from '../db.js';
import { createMatch, listMatches } from './scoring.js';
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
    id: row.id,
    name: row.name,
    format: row.format,
    teams: JSON.parse(row.teams_json),
    createdAt: row.created_at
  };
}

function addFixture(tournamentId, roundNumber, teamA, teamB) {
  return createMatch({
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

export function createTournament(input) {
  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO tournaments (name, format, teams_json, bracket_json, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const create = db.transaction(() => {
    const result = insert.run(input.name, input.format, JSON.stringify(input.teams), JSON.stringify({ byes: {} }), now);
    const id = Number(result.lastInsertRowid);
    if (input.format === 'round-robin') {
      for (let first = 0; first < input.teams.length; first += 1) {
        for (let second = first + 1; second < input.teams.length; second += 1) {
          addFixture(id, 1, input.teams[first], input.teams[second]);
        }
      }
    } else {
      const entrants = [...input.teams];
      const byes = {};
      if (entrants.length % 2 !== 0) byes['1'] = entrants.pop();
      db.prepare('UPDATE tournaments SET bracket_json = ? WHERE id = ?')
        .run(JSON.stringify({ byes }), id);
      for (let index = 0; index < entrants.length; index += 2) {
        addFixture(id, 1, entrants[index], entrants[index + 1]);
      }
    }
    return getTournament(id);
  });
  return create();
}

export function listTournaments() {
  return db.prepare(`
    SELECT t.*, COUNT(m.id) AS match_count,
      SUM(CASE WHEN m.status = 'completed' THEN 1 ELSE 0 END) AS completed_count
    FROM tournaments t
    LEFT JOIN matches m ON m.tournament_id = t.id
    GROUP BY t.id
    ORDER BY t.created_at DESC
  `).all().map((row) => ({
    ...decodeTournament(row),
    matchCount: row.match_count,
    completedCount: row.completed_count || 0
  }));
}

export function getTournament(id) {
  const tournament = decodeTournament(db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id));
  if (!tournament) return null;
  const matches = listMatches({ tournamentId: id });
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
  return { tournament, matches, standings };
}

export function advanceKnockout(tournamentId, roundNumber) {
  const row = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(tournamentId);
  if (!row || row.format !== 'knockout') return;

  const currentRound = listMatches({ tournamentId }).filter((match) => match.roundNumber === roundNumber);
  if (currentRound.length === 0 || currentRound.some((match) => match.status !== 'completed')) return;
  const alreadyCreated = listMatches({ tournamentId }).some((match) => match.roundNumber > roundNumber);
  if (alreadyCreated) return;

  const bracket = JSON.parse(row.bracket_json);
  const winners = currentRound.map((match) => match.winner);
  const byeTeam = bracket.byes[String(roundNumber)];
  if (byeTeam) winners.push(byeTeam);
  if (winners.length <= 1) return;

  const nextRound = roundNumber + 1;
  const nextByes = { ...bracket.byes };
  const entrants = [...winners];
  if (entrants.length % 2 !== 0) nextByes[String(nextRound)] = entrants.pop();
  const create = db.transaction(() => {
    db.prepare('UPDATE tournaments SET bracket_json = ? WHERE id = ?')
      .run(JSON.stringify({ byes: nextByes }), tournamentId);
    for (let index = 0; index < entrants.length; index += 2) {
      addFixture(tournamentId, nextRound, entrants[index], entrants[index + 1]);
    }
  });
  create();
}

export function requireTournament(id) {
  const details = getTournament(id);
  if (!details) throw new HttpError(404, 'Tournament not found.');
  return details;
}
