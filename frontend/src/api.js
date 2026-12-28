const configuredApiUrl = import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? 'https://volley-backend-yfel.onrender.com' : '');
const apiBaseUrl = `${configuredApiUrl.replace(/\/+$/, '')}/api`;

async function request(path, options = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    throw new Error('The server returned an invalid response.');
  }
  if (!payload || typeof payload !== 'object') {
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    throw new Error('The server returned an invalid response.');
  }
  if (!response.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Request failed (${response.status}).`);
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
