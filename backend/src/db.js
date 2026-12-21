import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const databasePath = join(currentDirectory, '..', 'data', 'volleyball.sqlite');
mkdirSync(dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS tournaments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('round-robin', 'knockout')),
    teams_json TEXT NOT NULL,
    bracket_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER REFERENCES tournaments(id) ON DELETE CASCADE,
    round_number INTEGER NOT NULL DEFAULT 1,
    match_type TEXT NOT NULL CHECK (match_type IN ('individual', 'tournament')),
    team_a TEXT NOT NULL,
    team_b TEXT NOT NULL,
    players_a_json TEXT NOT NULL,
    players_b_json TEXT NOT NULL,
    best_of INTEGER NOT NULL CHECK (best_of IN (3, 5)),
    points_per_set INTEGER NOT NULL,
    tie_break_points INTEGER NOT NULL,
    win_by INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('scheduled', 'in-progress', 'completed')),
    winner TEXT,
    state_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS matches_created_at_idx ON matches(created_at DESC);
  CREATE INDEX IF NOT EXISTS matches_tournament_idx ON matches(tournament_id);
`);
