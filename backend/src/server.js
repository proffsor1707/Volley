import express from 'express';
import cors from 'cors';
import matchesRouter from './routes/matches.js';
import tournamentsRouter from './routes/tournaments.js';
import { HttpError } from './validation.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'https://volley-puce.vercel.app',
];

app.disable('x-powered-by');
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.get('/api/health', (request, response) => {
  response.json({ status: 'ok' });
});
app.use('/api/matches', matchesRouter);
app.use('/api/tournaments', tournamentsRouter);
app.use((request, response) => {
  response.status(404).json({ error: 'API route not found.' });
});
app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error.type === 'entity.parse.failed') {
    response.status(400).json({ error: 'Request body must be valid JSON.' });
    return;
  }
  console.error(error);
  response.status(500).json({ error: 'An unexpected server error occurred.' });
});

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Volleyball API listening on http://localhost:${port}`);
  });
}

export default app;
