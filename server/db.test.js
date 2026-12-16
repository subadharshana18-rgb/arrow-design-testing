const assert = require('node:assert/strict');
const fs = require('node:fs');
const initSqlJs = require('sql.js');
const { migrateMatchSchema } = require('./db');

async function main() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run('CREATE TABLE users (id TEXT PRIMARY KEY)');
  db.run(`
    CREATE TABLE matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL,
      seed INTEGER NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('rocket', 'rocket3', 'duel')),
      move_seconds INTEGER NOT NULL CHECK (move_seconds IN (0, 8, 12)),
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'playing', 'finished')),
      winner_seat INTEGER,
      win_reason TEXT CHECK (win_reason IS NULL OR win_reason IN ('rocket', 'clear', 'hearts', 'stuck', 'leave', 'draw')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      finished_at TEXT
    )
  `);
  db.run(`
    CREATE TABLE match_players (
      match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
      seat INTEGER NOT NULL CHECK (seat IN (1, 2)),
      user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
      name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 16),
      emoji TEXT NOT NULL,
      PRIMARY KEY (match_id, seat)
    )
  `);
  db.run("INSERT INTO matches (code, seed, mode, move_seconds, status) VALUES ('OLD1', 17, 'rocket', 8, 'finished')");
  db.run("INSERT INTO match_players VALUES (1, 1, NULL, 'Old Player', '🚀')");

  migrateMatchSchema(db);

  assert.equal(db.exec('SELECT code FROM matches WHERE id = 1')[0].values[0][0], 'OLD1');
  assert.equal(db.exec('SELECT name FROM match_players WHERE match_id = 1')[0].values[0][0], 'Old Player');
  db.run("INSERT INTO matches (code, seed, mode, move_seconds) VALUES ('DUEL', 1, 'duel', 10)");
  db.run("INSERT INTO matches (code, seed, mode, move_seconds) VALUES ('RACE', 2, 'race', 0)");
  assert.equal(db.exec("SELECT count(*) FROM matches WHERE mode IN ('duel', 'race')")[0].values[0][0], 2);
  assert.ok(db.exec('PRAGMA foreign_key_list(match_players)')[0].values.some((row) => row[2] === 'matches'));
  assert.equal(db.exec('PRAGMA foreign_key_check').length, 0);

  db.exec(fs.readFileSync(require.resolve('./schema.sql'), 'utf8'));
  db.run("INSERT INTO live_stream_subscriptions (match_id, push_token) VALUES (1, 'ExpoPushToken[test-device]')");
  assert.equal(
    db.exec('SELECT COUNT(*) FROM live_stream_subscriptions WHERE match_id = 1')[0].values[0][0],
    1,
  );
  assert.throws(() =>
    db.run("INSERT INTO live_stream_subscriptions (match_id, push_token) VALUES (1, 'ExpoPushToken[test-device]')"),
  );

  db.close();
  console.log('server db migration tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
