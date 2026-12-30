import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnockoutOpeningRound,
  createRoundRobinSchedule,
  tournamentMatchCount,
  tournamentRoundCount
} from '../src/services/tournamentSchedule.js';

test('round robin schedules every pair once and gives each odd-count team one bye', () => {
  const teams = ['A', 'B', 'C', 'D', 'E'];
  const rounds = createRoundRobinSchedule(teams);
  const pairings = rounds.flatMap((round) => round.matches.map(({ teamA, teamB }) => [teamA, teamB].sort().join('-')));
  const byes = rounds.map((round) => round.byeTeam);

  assert.equal(rounds.length, 5);
  assert.ok(rounds.every((round) => round.matches.length === 2));
  assert.equal(new Set(pairings).size, 10);
  assert.equal(pairings.length, tournamentMatchCount('round-robin', teams.length));
  assert.deepEqual([...byes].sort(), [...teams].sort());
  assert.equal(tournamentRoundCount('round-robin', teams.length), 5);
});

test('even round robin has no byes and has n minus one rounds', () => {
  const rounds = createRoundRobinSchedule(['A', 'B', 'C', 'D']);

  assert.equal(rounds.length, 3);
  assert.ok(rounds.every((round) => round.matches.length === 2 && round.byeTeam === null));
});

test('knockout opening round seeds by entry order and advances top seeds on byes', () => {
  const plan = createKnockoutOpeningRound(['A', 'B', 'C', 'D', 'E']);

  assert.equal(plan.bracketSize, 8);
  assert.deepEqual(plan.fixtures, [{ teamA: 'D', teamB: 'E' }]);
  assert.deepEqual(plan.byes, [
    { team: 'A', seed: 1 },
    { team: 'B', seed: 2 },
    { team: 'C', seed: 3 }
  ]);
  assert.deepEqual(plan.slots, [
    { team: 'A' },
    { fixtureIndex: 0 },
    { team: 'B' },
    { team: 'C' }
  ]);
  assert.equal(tournamentMatchCount('knockout', 5), 4);
  assert.equal(tournamentRoundCount('knockout', 5), 3);
});

test('power-of-two knockout has no byes and creates half as many opening fixtures', () => {
  const plan = createKnockoutOpeningRound(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);

  assert.equal(plan.fixtures.length, 4);
  assert.equal(plan.byes.length, 0);
  assert.equal(tournamentMatchCount('knockout', 8), 7);
  assert.equal(tournamentRoundCount('knockout', 8), 3);
});
