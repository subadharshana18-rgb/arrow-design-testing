const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'arrow-rush.sqlite');
const schemaPath = path.join(__dirname, 'schema.sql');

function migrateMatchSchema(db) {
  const result = db.exec("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'matches'");
  const matchSql = result[0]?.values[0]?.[0];
  if (typeof matchSql !== 'string') return;

  const supportsRace = matchSql.includes("'race'");
  const supportsDuelClock = /move_seconds\s+INTEGER\s+NOT NULL\s+CHECK\s*\(\s*move_seconds\s+IN\s*\(\s*0\s*,\s*8\s*,\s*10\s*,\s*12\s*\)\s*\)/i.test(matchSql);
  if (supportsRace && supportsDuelClock) return;

  const hasPlayers = db.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'match_players'").length > 0;
  db.run('PRAGMA foreign_keys = OFF');
  db.run('BEGIN TRANSACTION');
  try {
    db.run(`
      CREATE TABLE matches_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL,
        seed INTEGER NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('rocket', 'rocket3', 'duel', 'race')),
        move_seconds INTEGER NOT NULL CHECK (move_seconds IN (0, 8, 10, 12)),
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'playing', 'finished')),
        winner_seat INTEGER CHECK (winner_seat IS NULL OR winner_seat IN (1, 2)),
        win_reason TEXT CHECK (win_reason IS NULL OR win_reason IN ('rocket', 'clear', 'hearts', 'stuck', 'leave', 'draw')),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        finished_at TEXT
      )
    `);
    db.run(`
      INSERT INTO matches_new
        (id, code, seed, mode, move_seconds, status, winner_seat, win_reason, created_at, finished_at)
      SELECT id, code, seed, mode, move_seconds, status, winner_seat, win_reason, created_at, finished_at
      FROM matches
    `);
    db.run(`
      CREATE TABLE match_players_new (
        match_id INTEGER NOT NULL REFERENCES matches_new (id) ON DELETE CASCADE,
        seat INTEGER NOT NULL CHECK (seat IN (1, 2)),
        user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 16),
        emoji TEXT NOT NULL,
        PRIMARY KEY (match_id, seat)
      )
    `);
    if (hasPlayers) db.run('INSERT INTO match_players_new SELECT * FROM match_players');
    if (hasPlayers) db.run('DROP TABLE match_players');
    db.run('DROP TABLE matches');
    db.run('ALTER TABLE matches_new RENAME TO matches');
    db.run('ALTER TABLE match_players_new RENAME TO match_players');
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  } finally {
    db.run('PRAGMA foreign_keys = ON');
  }
}

async function openDatabase() {
  const SQL = await initSqlJs();
  fs.mkdirSync(dataDir, { recursive: true });
  const db = fs.existsSync(dbPath) ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database();
  const existing = db.exec("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'progress'");
  const progressSql = existing[0]?.values[0]?.[0];
  if (typeof progressSql === 'string' && (progressSql.includes('DEFAULT 5') || progressSql.includes('DEFAULT 120'))) {
    db.exec('DROP TABLE IF EXISTS progress');
  }
  const matches = db.exec("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'matches'");
  const matchSql = matches[0]?.values[0]?.[0];
  if (typeof matchSql === 'string' && !matchSql.includes("'draw'")) {
    db.exec('DROP TABLE IF EXISTS match_players');
    db.exec('DROP TABLE IF EXISTS matches');
  }
  migrateMatchSchema(db);
  const users = db.exec('PRAGMA table_info(users)');
  const userFields = users[0]?.values.map((row) => row[1]) ?? [];
  if (userFields.length && !userFields.includes('name_change')) {
    db.exec('ALTER TABLE users ADD COLUMN name_change TEXT');
  }
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
  const currentUsers = db.exec('PRAGMA table_info(users)');
  const currentFields = currentUsers[0]?.values.map((row) => row[1]) ?? [];
  if (currentFields.length && !currentFields.includes('is_admin')) {
    db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  }
  if (currentFields.length && !currentFields.includes('is_blocked')) {
    db.exec('ALTER TABLE users ADD COLUMN is_blocked INTEGER NOT NULL DEFAULT 0');
  }
  if (currentFields.length && !currentFields.includes('block_reason')) {
    db.exec('ALTER TABLE users ADD COLUMN block_reason TEXT');
  }
  if (currentFields.length && !currentFields.includes('last_seen')) {
    db.exec('ALTER TABLE users ADD COLUMN last_seen TEXT');
  }
  if (currentFields.length && !currentFields.includes('auth_provider')) {
    db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'password'");
  }
  saveDatabase(db);
  return db;
}

function saveDatabase(db) {
  const bytes = db.export();
  fs.writeFileSync(dbPath, Buffer.from(bytes));
}

function listTables(db) {
  const result = db.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  if (!result.length) return [];
  return result[0].values.map((row) => row[0]);
}

module.exports = { openDatabase, saveDatabase, listTables, migrateMatchSchema, dbPath };

if (require.main === module) {
  openDatabase()
    .then((db) => {
      const tables = listTables(db);
      console.log(dbPath);
      for (const name of tables) {
        const columns = db.exec(`PRAGMA table_info(${name})`);
        const fields = columns[0].values.map((row) => row[1]).join(', ');
        console.log(`${name}: ${fields}`);
      }
      db.close();
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
