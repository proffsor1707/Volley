import { Router } from 'express';
import { createTournament, listTournaments, requireTournament } from '../services/tournaments.js';
import { asyncRoute, HttpError, requireText } from '../validation.js';

const router = Router();

router.get('/', asyncRoute(async (request, response) => {
  response.json(await listTournaments());
}));

router.post('/', asyncRoute(async (request, response) => {
  const body = request.body || {};
  const name = requireText(body.name, 'Tournament name');
  if (!['round-robin', 'knockout'].includes(body.format)) {
    throw new HttpError(400, 'Format must be round-robin or knockout.');
  }
  if (!Array.isArray(body.teams) || body.teams.length < 2 || body.teams.length > 24) {
    throw new HttpError(400, 'Add between 2 and 24 teams.');
  }
  const teams = body.teams.map((team, index) => requireText(team, `Team ${index + 1}`));
  const normalized = teams.map((team) => team.toLocaleLowerCase());
  if (new Set(normalized).size !== teams.length) {
    throw new HttpError(400, 'Team names must be unique.');
  }
  response.status(201).json(await createTournament({ name, format: body.format, teams }));
}));

router.get('/:id', asyncRoute(async (request, response) => {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'Tournament ID is invalid.');
  response.json(await requireTournament(id));
}));

export default router;
