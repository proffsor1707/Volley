import { Router } from 'express';
import { changeScore, createMatch, getMatch, listMatches, undoScore } from '../services/scoring.js';
import { advanceKnockout } from '../services/tournaments.js';
import { asyncRoute, HttpError, optionalNames, requireInteger, requireText } from '../validation.js';

const router = Router();

function matchSettings(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'Match settings must be an object.');
  }
  const bestOf = input.bestOf === undefined ? 3 : requireInteger(input.bestOf, 'Match length', 1, 5);
  if (![1, 3, 5].includes(bestOf)) throw new HttpError(400, 'Match length must be 1, 3, or 5 sets.');
  return {
    bestOf,
    pointsPerSet: input.pointsPerSet === undefined
      ? 25
      : requireInteger(input.pointsPerSet, 'Points per set', 5, 99),
    tieBreakPoints: input.tieBreakPoints === undefined
      ? 15
      : requireInteger(input.tieBreakPoints, 'Tie-break points', 5, 99),
    winBy: input.winBy === undefined ? 2 : requireInteger(input.winBy, 'Win by', 2, 10)
  };
}

router.get('/', asyncRoute(async (request, response) => {
  response.json(await listMatches({ type: 'individual' }));
}));

router.post('/', asyncRoute(async (request, response) => {
  const body = request.body || {};
  const teamA = requireText(body.teamA, 'Team A');
  const teamB = requireText(body.teamB, 'Team B');
  if (teamA.toLocaleLowerCase() === teamB.toLocaleLowerCase()) {
    throw new HttpError(400, 'Team names must be different.');
  }
  const match = await createMatch({
    type: 'individual',
    teamA,
    teamB,
    playersA: optionalNames(body.playersA, 'Team A players'),
    playersB: optionalNames(body.playersB, 'Team B players'),
    settings: matchSettings(body.settings)
  });
  response.status(201).json(match);
}));

router.get('/:id', asyncRoute(async (request, response) => {
  const match = await getMatch(requireInteger(request.params.id, 'Match ID', 1, Number.MAX_SAFE_INTEGER));
  if (!match) throw new HttpError(404, 'Match not found.');
  response.json(match);
}));

router.post('/:id/score', asyncRoute(async (request, response) => {
  const id = requireInteger(request.params.id, 'Match ID', 1, Number.MAX_SAFE_INTEGER);
  const { side, delta } = request.body || {};
  if (!['A', 'B'].includes(side)) throw new HttpError(400, 'Side must be A or B.');
  if (delta !== 1 && delta !== -1) throw new HttpError(400, 'Score change must be one point.');
  const match = await changeScore(id, side, delta);
  if (match.tournamentId && match.status === 'completed') {
    await advanceKnockout(match.tournamentId, match.roundNumber);
  }
  response.json(match);
}));

router.post('/:id/undo', asyncRoute(async (request, response) => {
  response.json(await undoScore(requireInteger(request.params.id, 'Match ID', 1, Number.MAX_SAFE_INTEGER)));
}));

export default router;
