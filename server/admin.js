const crypto = require('crypto');

const USERNAME = /^[A-Za-z0-9_]{6,20}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function hashPassword(salt, password) {
  return crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
}

function same(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const list = [];
  while (stmt.step()) list.push(stmt.getAsObject());
  stmt.free();
  return list;
}

function first(db, sql, params = []) {
  return rows(db, sql, params)[0] || null;
}

function nowIso() {
  return new Date().toISOString();
}

function superEmail() {
  return String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
}

function bootstrapAdminEmail() {
  return String(process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
}

/** Super + bootstrap admin emails may sign in with Google (no password). */
function adminEmails() {
  return [superEmail(), bootstrapAdminEmail()].filter(Boolean);
}

function emailShouldBeAdmin(email) {
  return adminEmails().includes(String(email || '').trim().toLowerCase());
}

function isSuper(user) {
  const email = superEmail();
  return Boolean(email && user?.email && String(user.email).toLowerCase() === email && Number(user.is_admin) === 1);
}

function roleOf(user) {
  if (isSuper(user)) return 'super';
  if (Number(user.is_admin) === 1) return 'admin';
  return 'user';
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name_change || row.name,
    username: row.name,
    email: row.email || '',
    guest: Number(row.is_guest) === 1,
    provider: row.auth_provider || (Number(row.is_guest) === 1 ? 'guest' : 'password'),
    createdAt: row.created_at,
    lastSeen: row.last_seen || '',
    blocked: Number(row.is_blocked) === 1,
    blockReason: row.block_reason || '',
    role: roleOf(row),
  };
}

function usernameFromEmail(email) {
  let stem = String(email).split('@')[0].replace(/[^A-Za-z0-9_]/g, '').slice(0, 20);
  if (stem.length < 6) stem = `${stem}admin`.slice(0, 20);
  if (stem.length < 6) stem = 'admin_user';
  return stem;
}

function setting(db, key, fallback = '') {
  const row = first(db, 'SELECT value FROM settings WHERE key = ?', [key]);
  return row ? String(row.value) : fallback;
}

function putSetting(db, key, value) {
  const existing = first(db, 'SELECT key FROM settings WHERE key = ?', [key]);
  if (existing) db.run('UPDATE settings SET value = ? WHERE key = ?', [value, key]);
  else db.run('INSERT INTO settings (key, value) VALUES (?, ?)', [key, value]);
}

function maintenance(db) {
  return {
    enabled: setting(db, 'maintenance_enabled') === '1',
    message: setting(db, 'maintenance_message', 'Dual Dart: Multiplayer Arrow is down for maintenance.'),
  };
}

function smtpReady() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function bearer(req) {
  const header = String(req.get('authorization') || '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function loadSessionUser(db, token) {
  if (!token) return null;
  const session = first(db, 'SELECT user_id FROM sessions WHERE token = ?', [token]);
  if (!session) return null;
  return first(db, 'SELECT * FROM users WHERE id = ?', [session.user_id]);
}

function requireUser(req, res, db) {
  const user = loadSessionUser(db, bearer(req));
  if (!user) {
    res.status(401).json({ error: 'auth' });
    return null;
  }
  if (Number(user.is_blocked) === 1 && !isSuper(user)) {
    res.status(403).json({ error: 'blocked' });
    return null;
  }
  return user;
}

function requireAdmin(req, res, db) {
  const user = requireUser(req, res, db);
  if (!user) return null;
  if (roleOf(user) === 'user') {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }
  return user;
}

function requireSuper(req, res, db) {
  const user = requireAdmin(req, res, db);
  if (!user) return null;
  if (!isSuper(user)) {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }
  return user;
}

function recordLogin(db, userId) {
  const stamp = nowIso();
  db.run('INSERT INTO login_events (user_id, created_at) VALUES (?, ?)', [userId, stamp]);
  db.run('UPDATE users SET last_seen = ? WHERE id = ?', [stamp, userId]);
}

function issueSession(db, user) {
  const token = crypto.randomBytes(24).toString('hex');
  db.run('INSERT INTO sessions (token, user_id) VALUES (?, ?)', [token, user.id]);
  recordLogin(db, user.id);
  return token;
}

function ensureAccount(db, email, password, makeAdmin) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !password) return;
  let user = first(db, 'SELECT * FROM users WHERE lower(email) = ?', [normalized]);
  const sync = makeAdmin
    ? process.env.SYNC_SUPER_ADMIN_PASSWORD === 'true' || process.env.SYNC_BOOTSTRAP_ADMIN_PASSWORD === 'true'
    : process.env.SYNC_ADMIN_PASSWORD === 'true' || process.env.SYNC_BOOTSTRAP_ADMIN_PASSWORD === 'true';
  if (!user) {
    const salt = crypto.randomBytes(16).toString('hex');
    let name = usernameFromEmail(normalized);
    let attempt = 0;
    while (first(db, 'SELECT id FROM users WHERE lower(name) = ? OR lower(name_change) = ?', [name.toLowerCase(), name.toLowerCase()])) {
      attempt += 1;
      const suffix = `_${attempt}`;
      name = `${usernameFromEmail(normalized).slice(0, 20 - suffix.length)}${suffix}`;
      if (attempt > 20) return;
    }
    const id = crypto.createHash('sha256').update(`admin:${normalized}`).digest('hex').slice(0, 24);
    db.run(
      'INSERT INTO users (id, name, email, password_salt, password_hash, is_guest, is_admin, auth_provider) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      [id, name, normalized, salt, hashPassword(salt, password), makeAdmin || superEmail() === normalized ? 1 : 1, 'password'],
    );
    return;
  }
  if (Number(user.is_admin) !== 1) db.run('UPDATE users SET is_admin = 1 WHERE id = ?', [user.id]);
  if (sync) {
    const salt = crypto.randomBytes(16).toString('hex');
    db.run('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?', [salt, hashPassword(salt, password), user.id]);
  }
}

function bootstrapAdmins(db, save) {
  ensureAccount(db, process.env.ADMIN_BOOTSTRAP_EMAIL, process.env.ADMIN_BOOTSTRAP_PASSWORD, false);
  ensureAccount(db, process.env.SUPER_ADMIN_EMAIL, process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD, true);
  for (const email of adminEmails()) {
    db.run('UPDATE users SET is_admin = 1 WHERE lower(email) = ?', [email]);
  }
  save();
}

function parseDay(value) {
  const text = String(value || '');
  if (!DAY.test(text)) return null;
  return text;
}

function range(from, to) {
  let start = parseDay(from);
  let end = parseDay(to);
  if (!start || !end) return null;
  if (start > end) {
    const swap = start;
    start = end;
    end = swap;
  }
  return { start, end: `${end}T23:59:59.999Z` };
}

function daysAgo(days) {
  const count = Math.min(365, Math.max(1, Number(days) || 7));
  return { count, since: new Date(Date.now() - count * 86400000).toISOString() };
}

function registerAdmin(app, { getDb, save, io, rooms, live }) {
  function db() {
    return getDb();
  }

  app.get('/api/status', (_req, res) => {
    const database = db();
    if (!database) {
      res.status(503).json({ error: 'storage' });
      return;
    }
    const mode = maintenance(database);
    res.json({ ok: true, maintenance: mode.enabled, message: mode.message });
  });

  app.get('/api/announcements', (req, res) => {
    const database = db();
    if (!database) {
      res.json({ announcements: [] });
      return;
    }
    const audience = String(req.query.audience || 'guest');
    const list = rows(
      database,
      'SELECT id, subject, message, audience, created_at FROM announcements WHERE expires_at > ? AND audience = ? ORDER BY id DESC LIMIT 5',
      [nowIso(), audience],
    );
    res.json({
      announcements: list.map((item) => ({
        id: item.id,
        subject: item.subject,
        message: item.message,
        createdAt: item.created_at,
      })),
    });
  });

  app.post('/auth/login', (req, res) => {
    const database = db();
    if (!database) {
      res.status(503).json({ error: 'storage' });
      return;
    }
    const login = String(req.body?.login || req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    const user = login.includes('@')
      ? first(database, 'SELECT * FROM users WHERE lower(email) = ? AND is_guest = 0', [login.toLowerCase()])
      : first(database, 'SELECT * FROM users WHERE is_guest = 0 AND (lower(name) = ? OR lower(name_change) = ?)', [login.toLowerCase(), login.toLowerCase()]);
    if (!user) {
      // Started signup (code emailed) but never verified — guide them back to the code step.
      const pendingStmt = login.includes('@')
        ? database.prepare('SELECT email, name, expires_at FROM email_verifications WHERE lower(email) = ?')
        : database.prepare('SELECT email, name, expires_at FROM email_verifications WHERE lower(name) = ?');
      pendingStmt.bind([login.toLowerCase()]);
      if (pendingStmt.step()) {
        const row = pendingStmt.getAsObject();
        pendingStmt.free();
        if (String(row.expires_at) >= new Date().toISOString()) {
          res.status(403).json({ error: 'unverified', email: String(row.email), name: String(row.name) });
          return;
        }
        database.run('DELETE FROM email_verifications WHERE email = ?', [String(row.email)]);
        save();
      } else {
        pendingStmt.free();
      }
      res.status(404).json({ error: 'unknown' });
      return;
    }
    if (!same(user.password_hash, hashPassword(user.password_salt, password))) {
      res.status(401).json({ error: 'wrong' });
      return;
    }
    if (Number(user.is_blocked) === 1 && !isSuper(user)) {
      res.status(403).json({ error: 'blocked', reason: user.block_reason || '' });
      return;
    }
    const token = issueSession(database, user);
    save();
    const view = publicUser(user);
    res.json({ token, role: view.role, user: { ...view, token } });
  });

  app.post('/auth/sync', (req, res) => {
    const database = db();
    if (!database) {
      res.status(503).json({ error: 'storage' });
      return;
    }
    const id = String(req.body?.id || '').trim();
    const guest = Boolean(req.body?.guest);
    const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
    const name = String(req.body?.name || '').trim();
    const nameChange = req.body?.nameChange ? String(req.body.nameChange).trim() : null;
    const provider = String(req.body?.provider || (guest ? 'guest' : 'password')).slice(0, 20);
    if (!id || !name) {
      res.status(400).json({ error: 'name' });
      return;
    }
    const existing = first(database, 'SELECT * FROM users WHERE id = ?', [id]);
    if (existing && Number(existing.is_blocked) === 1 && !isSuper(existing)) {
      res.status(403).json({ error: 'blocked', reason: existing.block_reason || '' });
      return;
    }
    const byEmail = email ? first(database, 'SELECT * FROM users WHERE lower(email) = ? AND is_guest = 0', [email]) : null;
    if (byEmail && Number(byEmail.is_blocked) === 1 && !isSuper(byEmail)) {
      res.status(403).json({ error: 'blocked', reason: byEmail.block_reason || '' });
      return;
    }
    let saved = null;
    try {
      // Google sign-in for a bootstrap admin email: attach to that admin row (password optional).
      const linkAdmin = provider === 'google' && email && byEmail && (emailShouldBeAdmin(email) || Number(byEmail.is_admin) === 1);
      if (linkAdmin) {
        database.run('UPDATE users SET last_seen = ?, auth_provider = ? WHERE id = ?', [nowIso(), 'google', byEmail.id]);
        if (emailShouldBeAdmin(email) && Number(byEmail.is_admin) !== 1) {
          database.run('UPDATE users SET is_admin = 1 WHERE id = ?', [byEmail.id]);
        }
        saved = first(database, 'SELECT * FROM users WHERE id = ?', [byEmail.id]);
      } else if (!existing) {
        if (guest) {
          database.run(
            'INSERT INTO users (id, name, name_change, is_guest, auth_provider, last_seen) VALUES (?, ?, ?, 1, ?, ?)',
            [id, name.slice(0, 40), nameChange, provider, nowIso()],
          );
        } else if (email && req.body?.salt && req.body?.hash) {
          const asAdmin = emailShouldBeAdmin(email) ? 1 : 0;
          database.run(
            'INSERT INTO users (id, name, name_change, email, password_salt, password_hash, is_guest, is_admin, auth_provider, last_seen) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)',
            [id, name.slice(0, 40), nameChange, email, String(req.body.salt), String(req.body.hash), asAdmin, provider, nowIso()],
          );
        }
        saved = first(database, 'SELECT * FROM users WHERE id = ?', [id]);
      } else {
        database.run('UPDATE users SET last_seen = ?, auth_provider = ? WHERE id = ?', [nowIso(), provider, id]);
        if (nameChange && USERNAME.test(nameChange)) {
          database.run('UPDATE users SET name_change = ? WHERE id = ?', [nameChange, id]);
        }
        if (email && !existing.email) {
          database.run('UPDATE users SET email = ? WHERE id = ?', [email, id]);
        }
        if (email && emailShouldBeAdmin(email)) {
          database.run('UPDATE users SET is_admin = 1 WHERE id = ?', [id]);
        }
        saved = first(database, 'SELECT * FROM users WHERE id = ?', [id]);
      }
      if (saved && email && emailShouldBeAdmin(email) && Number(saved.is_admin) !== 1) {
        database.run('UPDATE users SET is_admin = 1 WHERE id = ?', [saved.id]);
        saved = first(database, 'SELECT * FROM users WHERE id = ?', [saved.id]);
      }
      if (saved) recordLogin(database, saved.id);
      save();
    } catch (error) {
      console.error(error);
      res.status(400).json({ error: 'storage' });
      return;
    }
    if (!saved) {
      res.json({ ok: true, blocked: false });
      return;
    }
    const view = publicUser(saved);
    // Admin / super via Google (or sync): issue a session so the app can open the admin desk.
    if (view.role === 'admin' || view.role === 'super') {
      const token = issueSession(database, saved);
      save();
      res.json({ ok: true, blocked: false, token, role: view.role, user: { ...view, token } });
      return;
    }
    res.json({ ok: true, blocked: false });
  });

  app.get('/api/admin/stats', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const totalUsers = first(database, 'SELECT COUNT(*) AS count FROM users')?.count || 0;
    const since = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const online = first(database, 'SELECT COUNT(*) AS count FROM users WHERE last_seen >= ?', [since])?.count || 0;
    const playingIds = new Set();
    for (const room of rooms.values()) {
      if (!room.started || room.winnerId) continue;
      for (const player of room.players) {
        const seen = live.get(player.id);
        if (seen?.userId) playingIds.add(seen.userId);
        else playingIds.add(player.id);
      }
    }
    const matches = first(database, 'SELECT COUNT(*) AS count FROM matches')?.count || 0;
    const activeMatches = first(database, "SELECT COUNT(*) AS count FROM matches WHERE status IN ('open', 'playing')")?.count || 0;
    const mode = maintenance(database);
    res.json({
      totalUsers,
      onlineUsers: online,
      playingUsers: playingIds.size,
      totalMatches: matches,
      activeMatches,
      maintenance: mode.enabled,
    });
  });

  app.get('/api/admin/users', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const query = String(req.query.q || '').trim().toLowerCase();
    const list = rows(database, 'SELECT * FROM users ORDER BY created_at DESC');
    const filtered = list.filter((user) => {
      if (!query) return true;
      const blob = `${user.name} ${user.name_change || ''} ${user.email || ''}`.toLowerCase();
      return blob.includes(query);
    });
    res.json({ users: filtered.map(publicUser), actor: publicUser(admin) });
  });

  app.post('/api/admin/users/block', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const userId = String(req.body?.userId || '');
    const isBlocked = Boolean(req.body?.isBlocked);
    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    const target = first(database, 'SELECT * FROM users WHERE id = ?', [userId]);
    if (!target) {
      res.status(404).json({ error: 'missing' });
      return;
    }
    if (isSuper(target)) {
      res.status(403).json({ error: 'protected' });
      return;
    }
    if (isBlocked && !reason) {
      res.status(400).json({ error: 'reason' });
      return;
    }
    database.run('UPDATE users SET is_blocked = ?, block_reason = ? WHERE id = ?', [isBlocked ? 1 : 0, isBlocked ? reason : null, userId]);
    save();
    res.json({ ok: true });
  });

  app.post('/api/admin/users/update-admin', (req, res) => {
    const database = db();
    const admin = database && requireSuper(req, res, database);
    if (!admin) return;
    const userId = String(req.body?.userId || '');
    const isAdmin = Boolean(req.body?.isAdmin);
    const target = first(database, 'SELECT * FROM users WHERE id = ?', [userId]);
    if (!target) {
      res.status(404).json({ error: 'missing' });
      return;
    }
    if (isSuper(target) || Number(target.is_guest) === 1) {
      res.status(403).json({ error: 'protected' });
      return;
    }
    database.run('UPDATE users SET is_admin = ? WHERE id = ?', [isAdmin ? 1 : 0, userId]);
    save();
    res.json({ ok: true });
  });

  app.post('/api/admin/users/promote-by-email', (req, res) => {
    const database = db();
    const admin = database && requireSuper(req, res, database);
    if (!admin) return;
    const email = String(req.body?.email || '').trim().toLowerCase();
    const target = first(database, 'SELECT * FROM users WHERE lower(email) = ?', [email]);
    if (!target || Number(target.is_guest) === 1) {
      res.status(404).json({ error: 'missing' });
      return;
    }
    if (isSuper(target)) {
      res.status(403).json({ error: 'protected' });
      return;
    }
    database.run('UPDATE users SET is_admin = 1 WHERE id = ?', [target.id]);
    save();
    res.json({ ok: true, user: publicUser({ ...target, is_admin: 1 }) });
  });

  app.get('/api/admin/users/report', (req, res) => {
    const database = db();
    const admin = database && requireSuper(req, res, database);
    if (!admin) return;
    const built = reportRows(database, req.query);
    if (built.error) {
      res.status(400).json({ error: built.error });
      return;
    }
    res.json({ total: built.total, rows: built.rows.slice(0, 100) });
  });

  app.get('/api/admin/users/report/export', (req, res) => {
    const database = db();
    const admin = database && requireSuper(req, res, database);
    if (!admin) return;
    const built = reportRows(database, req.query);
    if (built.error) {
      res.status(400).json({ error: built.error });
      return;
    }
    const header = ['user', 'email', 'provider', 'created', 'last_activity', 'logins'];
    const lines = [header.join(',')];
    for (const row of built.rows) {
      lines.push([row.name, row.email, row.provider, row.createdAt, row.lastSeen, row.logins].map(csv).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="arrow-rush-users.csv"');
    res.send(lines.join('\n'));
  });

  app.get('/api/admin/online-users', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const since = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const recent = rows(database, 'SELECT * FROM users WHERE last_seen >= ? ORDER BY last_seen DESC', [since]);
    const liveByUser = new Map();
    for (const presence of live.values()) {
      if (presence.userId) liveByUser.set(presence.userId, presence);
    }
    res.json({
      users: recent.map((user) => {
        const presence = liveByUser.get(user.id);
        const playing = [...rooms.values()].some(
          (room) => room.started && !room.winnerId && room.players.some((player) => live.get(player.id)?.userId === user.id),
        );
        return {
          ...publicUser(user),
          presence: presence ? (playing ? 'playing' : 'live') : 'recent',
        };
      }),
    });
  });

  app.get('/api/admin/playing-users', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const list = [];
    for (const room of rooms.values()) {
      if (!room.started || room.winnerId) continue;
      const names = room.players.map((player) => player.name);
      for (const player of room.players) {
        const seen = live.get(player.id);
        list.push({
          userId: seen?.userId || '',
          name: player.name,
          with: names.filter((name) => name !== player.name).join(', '),
          sessionId: room.code,
        });
      }
    }
    res.json({ users: list });
  });

  app.post('/api/admin/invite', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const userId = String(req.body?.userId || '');
    if (!userId || userId === admin.id) {
      res.status(400).json({ error: 'user' });
      return;
    }
    const code = `A${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    let delivered = 0;
    for (const [socketId, presence] of live.entries()) {
      if (presence.userId !== userId) continue;
      io.to(socketId).emit('invite', { code, from: admin.name_change || admin.name });
      delivered = 1;
    }
    database.run('INSERT INTO invites (to_user_id, from_name, code, delivered) VALUES (?, ?, ?, ?)', [
      userId,
      admin.name_change || admin.name,
      code,
      delivered,
    ]);
    save();
    res.json({ ok: true, code, delivered: Boolean(delivered) });
  });

  app.get('/api/admin/games', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const window = range(req.query.fromDate, req.query.toDate) || defaultRange();
    const list = rows(
      database,
      'SELECT * FROM matches WHERE created_at >= ? AND created_at <= ? ORDER BY id DESC',
      [`${window.start}T00:00:00.000Z`, window.end],
    );
    res.json({
      fromDate: window.start,
      toDate: window.end.slice(0, 10),
      games: list.map((match) => {
        const players = rows(database, 'SELECT name FROM match_players WHERE match_id = ? ORDER BY seat', [match.id]);
        return {
          id: match.id,
          code: match.code,
          players: players.map((player) => player.name).join(' vs '),
          status: match.status,
          createdAt: match.created_at,
        };
      }),
    });
  });

  app.get('/api/admin/settings', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    res.json({ maintenance: maintenance(database), smtp: smtpReady(), database: 'ok' });
  });

  app.post('/api/admin/maintenance', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const enabled = Boolean(req.body?.enabled);
    const message = String(req.body?.message || 'Dual Dart: Multiplayer Arrow is down for maintenance.').trim().slice(0, 400);
    putSetting(database, 'maintenance_enabled', enabled ? '1' : '0');
    putSetting(database, 'maintenance_message', message);
    save();
    res.json({ ok: true, maintenance: maintenance(database) });
  });

  app.get('/api/admin/broadcast-email/preview', (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const preview = broadcastPreview(database, String(req.query.audience || ''), String(req.query.targetEmail || ''));
    if (preview.error) {
      res.status(400).json({ error: preview.error });
      return;
    }
    res.json(preview);
  });

  app.post('/api/admin/broadcast-email', async (req, res) => {
    const database = db();
    const admin = database && requireAdmin(req, res, database);
    if (!admin) return;
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();
    if (!subject || subject.length > 200 || !message || message.length > 8000) {
      res.status(400).json({ error: 'message' });
      return;
    }
    const preview = broadcastPreview(database, String(req.body?.audience || ''), String(req.body?.targetEmail || ''));
    if (preview.error) {
      res.status(400).json({ error: preview.error });
      return;
    }
    if (preview.channel === 'banner') {
      const expires = new Date(Date.now() + 7 * 86400000).toISOString();
      database.run('INSERT INTO announcements (subject, message, audience, expires_at) VALUES (?, ?, ?, ?)', [
        subject,
        message,
        'guest',
        expires,
      ]);
      save();
      res.json({ ok: true, sent: preview.count, failed: 0, channel: 'banner' });
      return;
    }
    if (!smtpReady()) {
      res.status(503).json({ error: 'smtp' });
      return;
    }
    let sent = 0;
    let failed = 0;
    for (const email of preview.emails) {
      const ok = await sendMail(email, subject, message);
      if (ok) sent += 1;
      else failed += 1;
    }
    res.json({ ok: true, sent, failed, channel: 'email' });
  });
}

function csv(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function defaultRange() {
  const end = new Date();
  const start = new Date(Date.now() - 30 * 86400000);
  const day = (date) => date.toISOString().slice(0, 10);
  return { start: day(start), end: `${day(end)}T23:59:59.999Z` };
}

function reportRows(db, query) {
  const segment = String(query.segment || 'registered');
  const users = rows(db, 'SELECT * FROM users');
  const loginCounts = new Map();
  let since = '';
  let until = '';
  if (segment === 'active' || segment === 'inactive' || segment === 'frequent') {
    const window = daysAgo(query.days);
    since = window.since;
    const events = rows(db, 'SELECT user_id, COUNT(*) AS count FROM login_events WHERE created_at >= ? GROUP BY user_id', [since]);
    for (const event of events) loginCounts.set(event.user_id, Number(event.count) || 0);
  }
  let matchTotal = 0;
  if (segment === 'activity') {
    const window = range(query.fromDate, query.toDate);
    if (!window) return { error: 'date' };
    matchTotal = Number(first(db, 'SELECT COUNT(*) AS count FROM matches WHERE created_at >= ? AND created_at <= ?', [`${window.start}T00:00:00.000Z`, window.end])?.count || 0);
  }
  if (segment === 'new') {
    const window = range(query.fromDate, query.toDate);
    if (!window) return { error: 'date' };
    since = window.start;
    until = window.end;
  }
  const minLogins = Math.max(1, Number(query.minLogins) || 1);
  const selected = users.filter((user) => {
    if (segment === 'registered') return Number(user.is_guest) === 0;
    if (segment === 'guest') return Number(user.is_guest) === 1;
    if (segment === 'new') return String(user.created_at) >= since && String(user.created_at) <= until;
    if (segment === 'active') return user.last_seen && user.last_seen >= since;
    if (segment === 'inactive') return !user.last_seen || user.last_seen < since;
    if (segment === 'frequent') return (loginCounts.get(user.id) || 0) >= minLogins;
    if (segment === 'activity') return false;
    return false;
  });
  let activityUsers = selected;
  if (segment === 'activity') {
    const window = range(query.fromDate, query.toDate);
    const ids = rows(
      db,
      `SELECT DISTINCT match_players.user_id AS user_id FROM match_players
       JOIN matches ON matches.id = match_players.match_id
       WHERE match_players.user_id IS NOT NULL AND matches.created_at >= ? AND matches.created_at <= ?`,
      [`${window.start}T00:00:00.000Z`, window.end],
    ).map((row) => row.user_id);
    activityUsers = users.filter((user) => ids.includes(user.id));
  }
  const mapped = (segment === 'activity' ? activityUsers : selected).map((user) => ({
    ...publicUser(user),
    logins: loginCounts.get(user.id) || 0,
  }));
  return { total: segment === 'activity' ? matchTotal : mapped.length, rows: mapped };
}

function broadcastPreview(db, audience, targetEmail) {
  const allowed = ['registered', 'guest', 'email', 'custom'];
  if (!allowed.includes(audience)) return { error: 'audience' };
  if (audience === 'guest') {
    const count = Number(first(db, 'SELECT COUNT(*) AS count FROM users WHERE is_guest = 1')?.count || 0);
    return { count, channel: 'banner', emails: [], smtp: smtpReady() };
  }
  let emails = [];
  if (audience === 'custom') {
    emails = targetEmail
      .split(/[;,]/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const known = rows(db, 'SELECT email FROM users WHERE is_guest = 0 AND email IS NOT NULL').map((row) => String(row.email).toLowerCase());
    emails = emails.filter((email) => known.includes(email));
  } else {
    emails = rows(db, 'SELECT email FROM users WHERE is_guest = 0 AND email IS NOT NULL').map((row) => String(row.email));
  }
  return { count: emails.length, channel: 'email', emails, smtp: smtpReady() };
}

async function sendMail(to, subject, message) {
  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch (error) {
    console.error('[mail] nodemailer missing', error?.message || error);
    return false;
  }
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('[mail] SMTP_USER / SMTP_PASS not set');
    return false;
  }
  try {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 587),
      secure: false,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await transport.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text: message,
    });
    return true;
  } catch (error) {
    console.error('[mail] send failed', error?.message || error);
    return false;
  }
}

module.exports = { registerAdmin, bootstrapAdmins, USERNAME, sendMail, smtpReady };
