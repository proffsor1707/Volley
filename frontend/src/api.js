async function request(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status}).`);
  }
  return payload;
}

export const api = {
  matches: () => request('/matches'),
  createMatch: (body) => request('/matches', { method: 'POST', body: JSON.stringify(body) }),
  score: (id, side, delta) => request(`/matches/${id}/score`, {
    method: 'POST',
    body: JSON.stringify({ side, delta })
  }),
  undo: (id) => request(`/matches/${id}/undo`, { method: 'POST' }),
  tournaments: () => request('/tournaments'),
  createTournament: (body) => request('/tournaments', { method: 'POST', body: JSON.stringify(body) }),
  tournament: (id) => request(`/tournaments/${id}`)
};
