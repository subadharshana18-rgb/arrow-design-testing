function getDailyLeaderboard(db, { now = new Date(), userId = null, limit = 50 } = {}) {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const nextDay = new Date(dayStart);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const safeLimit = Math.min(100, Math.max(1, Math.floor(Number(limit) || 50)));
  const currentUserId = userId ? String(userId) : '';
  const statement = db.prepare(`
    WITH daily_stats AS (
      SELECT
        users.id AS user_id,
        COALESCE(NULLIF(users.name_change, ''), users.name, MAX(match_players.name)) AS name,
        MAX(match_players.emoji) AS emoji,
        COUNT(DISTINCT matches.id) AS matches_played,
        SUM(CASE WHEN matches.status = 'finished' AND matches.winner_seat = match_players.seat THEN 1 ELSE 0 END) AS wins
      FROM matches
      JOIN match_players ON match_players.match_id = matches.id
      JOIN users ON users.id = match_players.user_id
      WHERE matches.created_at >= ?
        AND matches.created_at < ?
        AND matches.status IN ('playing', 'finished')
        AND users.is_blocked = 0
      GROUP BY users.id
    ),
    ranked AS (
      SELECT
        daily_stats.*,
        RANK() OVER (ORDER BY matches_played DESC, wins DESC) AS rank,
        COUNT(*) OVER () AS total_players
      FROM daily_stats
    )
    SELECT user_id, name, emoji, matches_played, wins, rank, total_players
    FROM ranked
    WHERE rank <= ? OR (? <> '' AND user_id = ?)
    ORDER BY rank ASC, name COLLATE NOCASE ASC
  `);
  statement.bind([dayStart.toISOString(), nextDay.toISOString(), safeLimit, currentUserId, currentUserId]);

  const entries = [];
  let totalPlayers = 0;
  try {
    while (statement.step()) {
      const row = statement.getAsObject();
      totalPlayers = Number(row.total_players);
      entries.push({
        rank: Number(row.rank),
        name: String(row.name || 'Player'),
        emoji: String(row.emoji || '🚀'),
        matchesPlayed: Number(row.matches_played),
        wins: Number(row.wins),
        isYou: Boolean(currentUserId && row.user_id === currentUserId),
      });
    }
  } finally {
    statement.free();
  }

  return {
    date: dayStart.toISOString().slice(0, 10),
    resetsAt: nextDay.toISOString(),
    totalPlayers,
    entries,
  };
}

module.exports = { getDailyLeaderboard };
