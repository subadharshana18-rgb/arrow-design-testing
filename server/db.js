const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'arrow-rush.sqlite');
const schemaPath = path.join(__dirname, 'schema.sql');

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

module.exports = { openDatabase, saveDatabase, listTables, dbPath };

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
