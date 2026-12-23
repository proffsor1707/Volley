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
const matchTableDefinition = `
  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER REFERENCES tournaments(id) ON DELETE CASCADE,
    round_number INTEGER NOT NULL DEFAULT 1,
    match_type TEXT NOT NULL CHECK (match_type IN ('individual', 'tournament')),
    team_a TEXT NOT NULL,
    team_b TEXT NOT NULL,
    players_a_json TEXT NOT NULL,
    players_b_json TEXT NOT NULL,
    best_of INTEGER NOT NULL CHECK (best_of IN (1, 3, 5)),
    points_per_set INTEGER NOT NULL,
    tie_break_points INTEGER NOT NULL,
    win_by INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('scheduled', 'in-progress', 'completed')),
    winner TEXT,
    state_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`;

db.exec(`
  CREATE TABLE IF NOT EXISTS tournaments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('round-robin', 'knockout')),
    teams_json TEXT NOT NULL,
    bracket_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  ${matchTableDefinition};
`);

const existingMatchSchema = db.prepare(
  "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'matches'"
).get()?.sql || '';

if (!existingMatchSchema.includes('IN (1, 3, 5)')) {
  const migrateMatchLength = db.transaction(() => {
    db.exec(matchTableDefinition.replace('CREATE TABLE IF NOT EXISTS matches', 'CREATE TABLE matches_new'));
    db.exec(`
      INSERT INTO matches_new (
        id, tournament_id, round_number, match_type, team_a, team_b, players_a_json, players_b_json,
        best_of, points_per_set, tie_break_points, win_by, status, winner, state_json, created_at, updated_at
      )
      SELECT
        id, tournament_id, round_number, match_type, team_a, team_b, players_a_json, players_b_json,
        best_of, points_per_set, tie_break_points, win_by, status, winner, state_json, created_at, updated_at
      FROM matches;
      DROP TABLE matches;
      ALTER TABLE matches_new RENAME TO matches;
    `);
  });
  migrateMatchLength();
}

db.exec(`
  CREATE INDEX IF NOT EXISTS matches_created_at_idx ON matches(created_at DESC);
  CREATE INDEX IF NOT EXISTS matches_tournament_idx ON matches(tournament_id);
`);
