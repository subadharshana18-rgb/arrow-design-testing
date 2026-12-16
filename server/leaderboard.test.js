const assert = require('node:assert/strict');
const initSqlJs = require('sql.js');
const { getDailyLeaderboard } = require('./leaderboard');

async function main() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_change TEXT,
      is_blocked INTEGER NOT NULL DEFAULT 0
    )
  `);
  db.run(`
    CREATE TABLE matches (
      id INTEGER PRIMARY KEY,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL,
      winner_seat INTEGER
    )
  `);
  db.run(`
    CREATE TABLE match_players (
      match_id INTEGER NOT NULL,
      seat INTEGER NOT NULL,
      user_id TEXT,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL
    )
  `);
  db.run("INSERT INTO users VALUES ('u1', 'Most Matches', NULL, 0), ('u2', 'Most Wins', NULL, 0), ('u3', 'Current Player', NULL, 0)");

  function addMatch(id, createdAt, status, winnerSeat, players) {
    db.run('INSERT INTO matches VALUES (?, ?, ?, ?)', [id, createdAt, status, winnerSeat]);
    for (const player of players) {
      db.run('INSERT INTO match_players VALUES (?, ?, ?, ?, ?)', [
        id,
        player.seat,
        player.userId,
        player.name,
        player.emoji || '🚀',
      ]);
    }
  }

  addMatch(1, '2026-12-09T01:00:00.000Z', 'finished', 2, [
    { seat: 1, userId: 'u1', name: 'Old U1' },
    { seat: 2, userId: 'u2', name: 'Old U2' },
  ]);
  addMatch(2, '2026-12-09T02:00:00.000Z', 'finished', 1, [
    { seat: 1, userId: 'u2', name: 'Old U2' },
    { seat: 2, userId: 'u3', name: 'Old U3' },
  ]);
  addMatch(3, '2026-12-09T03:00:00.000Z', 'finished', 1, [
    { seat: 1, userId: 'u1', name: 'Old U1' },
    { seat: 2, userId: null, name: 'Guest' },
  ]);
  addMatch(4, '2026-12-09T04:00:00.000Z', 'playing', null, [
    { seat: 1, userId: 'u1', name: 'Old U1' },
    { seat: 2, userId: null, name: 'Guest' },
  ]);
  addMatch(5, '2026-12-08T23:59:59.999Z', 'finished', 1, [
    { seat: 1, userId: 'u3', name: 'Old U3' },
    { seat: 2, userId: null, name: 'Guest' },
  ]);
  addMatch(6, '2026-12-09T05:00:00.000Z', 'open', null, [
    { seat: 1, userId: 'u3', name: 'Old U3' },
  ]);

  const result = getDailyLeaderboard(db, {
    now: new Date('2026-12-09T10:00:00.000Z'),
    userId: 'u3',
    limit: 1,
  });

  assert.equal(result.date, '2026-12-09');
  assert.equal(result.resetsAt, '2026-12-10T00:00:00.000Z');
  assert.equal(result.totalPlayers, 3);
  assert.deepEqual(result.entries, [
    { rank: 1, name: 'Most Matches', emoji: '🚀', matchesPlayed: 3, wins: 1, isYou: false },
    { rank: 3, name: 'Current Player', emoji: '🚀', matchesPlayed: 1, wins: 0, isYou: true },
  ]);

  db.close();
  console.log('daily leaderboard tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
