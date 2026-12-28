const express = require('express');
const http = require('http');
const cors = require('cors');
const { Buffer } = require('node:buffer');
const { Server } = require('socket.io');
const { openDatabase, saveDatabase } = require('./db');
const { registerAdmin, bootstrapAdmins, sendMail, smtpReady } = require('./admin');
const { registerSocial } = require('./social');
const { createRaceBoard, applyRaceMove, raceLimitMsForArrowCount } = require('./raceBoard');
const { getDailyLeaderboard } = require('./leaderboard');
const MATCH_REWARDED_UNIT_ID = '6908341979';
const {
  claimReward,
  createRewardSession,
  recordVerifiedReward,
  rewardSessionStatus,
  verifyAdMobSsvCallback,
} = require('./admobRewards');

const MULTIPLAYER_HEARTS = 3;
const MAX_SPECTATORS = 100;

const app = express();
app.use(cors());
app.use(express.json());
app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

/** Android version gate for in-app update prompts (set on server when you publish a new Play release). */
app.get('/api/app/version', (_req, res) => {
  res.json({
    minVersionCode: Number(process.env.ANDROID_MIN_VERSION_CODE || 0),
    latestVersionCode: Number(process.env.ANDROID_LATEST_VERSION_CODE || 0),
  });
});

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_WEB_CLIENT_ID || process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const USERNAME = /^[A-Za-z0-9_]{6,20}$/;

function usernameOwner(db, name) {
  const key = String(name || '').trim().toLowerCase();
  if (!USERNAME.test(key)) return null;
  const reserved = db.prepare('SELECT user_id FROM usernames WHERE name_key = ?');
  reserved.bind([key]);
  if (reserved.step()) {
    const owner = String(reserved.getAsObject().user_id || '');
    reserved.free();
    return owner || null;
  }
  reserved.free();
  const stored = db.prepare('SELECT id FROM users WHERE lower(name) = ? OR lower(name_change) = ?');
  stored.bind([key, key]);
  if (stored.step()) {
    const owner = String(stored.getAsObject().id || '');
    stored.free();
    return owner || null;
  }
  stored.free();
  return null;
}

function watchedRoom(socketId) {
  for (const room of rooms.values()) {
    if (room.watchers.has(socketId)) return room;
  }
  return null;
}

function publicOrigin() {
  const raw = process.env.PUBLIC_URL || process.env.PUBLIC_APP_URL || 'https://arrow.sharedboxchess.com';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://arrow.sharedboxchess.com';
  }
}

function allowedGoogleRedirect(uri) {
  try {
    const url = new URL(uri);
    const configured = process.env.GOOGLE_REDIRECT_URI;
    if (configured) {
      try {
        const expected = new URL(configured);
        if (url.origin === expected.origin && url.pathname === expected.pathname) return true;
      } catch {
        // Ignore a redirect value that is not a URL.
      }
    }
    if (url.pathname !== '/login' && url.pathname !== '/api/google/callback') return false;
    if (url.origin === publicOrigin()) return true;
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function readGoogleIdToken(idToken, clientId) {
  const part = String(idToken || '').split('.')[1];
  if (!part) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const audience = payload.aud;
  const audienceOk = audience === clientId || (Array.isArray(audience) && audience.includes(clientId));
  const issuerOk = payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com';
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  if (!audienceOk || !issuerOk || !verified || !payload.sub || !payload.email) return null;
  if (Number(payload.exp) * 1000 < Date.now()) return null;
  return {
    sub: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.given_name || ''),
  };
}

app.post('/auth/google', async (req, res) => {
  const code = String(req.body?.code || '');
  const codeVerifier = String(req.body?.codeVerifier || '');
  const redirectUri = String(req.body?.redirectUri || '');
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    res.status(503).json({ error: 'google' });
    return;
  }
  if (!code || !codeVerifier || !allowedGoogleRedirect(redirectUri)) {
    res.status(400).json({ error: 'google' });
    return;
  }
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const token = await tokenResponse.json();
    const profile = tokenResponse.ok ? readGoogleIdToken(token.id_token, GOOGLE_CLIENT_ID) : null;
    if (!profile) {
      res.status(401).json({ error: 'google' });
      return;
    }
    res.json(profile);
  } catch {
    res.status(502).json({ error: 'google' });
  }
});

let database = null;
const ADMOB_MATCH_REWARDED_UNIT_ID =
  process.env.ADMOB_MATCH_REWARDED_UNIT_ID || MATCH_REWARDED_UNIT_ID;

app.post('/api/admob/rewards/start', (_req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  try {
    const nonce = createRewardSession(database);
    saveDatabase(database);
    res.status(201).json({ nonce });
  } catch (error) {
    console.error('Could not create an AdMob reward session.', error);
    res.status(500).json({ error: 'reward_session' });
  }
});

app.get('/api/admob/rewards/:nonce', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const status = rewardSessionStatus(database, req.params.nonce);
  if (!status) {
    res.status(404).json({ error: 'reward_session' });
    return;
  }
  res.json(status);
});

app.post('/api/admob/rewards/:nonce/claim', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const claim = claimReward(database, req.params.nonce);
  if (!claim) {
    res.status(404).json({ error: 'reward_session' });
    return;
  }
  if (claim.status === 'expired') {
    res.status(410).json(claim);
    return;
  }
  if (claim.status === 'pending') {
    res.status(202).json(claim);
    return;
  }
  saveDatabase(database);
  res.json(claim);
});

app.get('/api/admob/ssv', async (req, res) => {
  if (!database) {
    res.status(503).send('storage unavailable');
    return;
  }
  let params;
  try {
    params = await verifyAdMobSsvCallback(req.originalUrl);
  } catch (error) {
    console.warn('Rejected an invalid AdMob SSV callback.', error);
    res.status(400).send('invalid callback');
    return;
  }
  if (params.get('ad_unit') !== ADMOB_MATCH_REWARDED_UNIT_ID) {
    res.sendStatus(200);
    return;
  }
  try {
    if (recordVerifiedReward(database, params, ADMOB_MATCH_REWARDED_UNIT_ID)) {
      saveDatabase(database);
    }
    res.sendStatus(200);
  } catch (error) {
    console.error('Could not record a verified AdMob reward.', error);
    res.status(500).send('reward storage failed');
  }
});

app.post('/auth/username', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const id = String(req.body?.id || '').trim();
  const name = String(req.body?.name || '').trim();
  const release = String(req.body?.release || '').trim();
  if (!id || !USERNAME.test(name)) {
    res.status(400).json({ error: 'name' });
    return;
  }
  const key = name.toLowerCase();
  const owner = usernameOwner(database, key);
  if (owner && owner !== id) {
    res.status(409).json({ error: 'taken' });
    return;
  }
  if (release && USERNAME.test(release)) {
    const previous = release.toLowerCase();
    if (previous !== key && usernameOwner(database, previous) === id) {
      database.run('DELETE FROM usernames WHERE name_key = ? AND user_id = ?', [previous, id]);
      database.run('UPDATE users SET name_change = NULL WHERE id = ? AND lower(name_change) = ?', [id, previous]);
    }
  }
  if (!owner) database.run('INSERT INTO usernames (name_key, user_id) VALUES (?, ?)', [key, id]);
  saveDatabase(database);
  res.json({ ok: true });
});

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VERIFY_TTL_MS = 10 * 60 * 1000;
const VERIFY_MAX_ATTEMPTS = 5;

function emailTaken(db, email) {
  const stmt = db.prepare('SELECT id FROM users WHERE lower(email) = ? AND is_guest = 0');
  stmt.bind([email]);
  const taken = stmt.step();
  stmt.free();
  return taken;
}

function makeVerifyCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** Pending signup that got a code but never finished verify. */
function pendingVerification(db, login) {
  const value = String(login || '').trim();
  if (!value) return null;
  const stmt = value.includes('@')
    ? db.prepare('SELECT email, name, expires_at FROM email_verifications WHERE lower(email) = ?')
    : db.prepare('SELECT email, name, expires_at FROM email_verifications WHERE lower(name) = ?');
  stmt.bind([value.toLowerCase()]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const row = stmt.getAsObject();
  stmt.free();
  if (String(row.expires_at) < new Date().toISOString()) {
    db.run('DELETE FROM email_verifications WHERE email = ?', [String(row.email)]);
    saveDatabase(db);
    return null;
  }
  return { email: String(row.email), name: String(row.name) };
}

app.post('/auth/register/pending', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const login = String(req.body?.login || req.body?.email || '').trim();
  const pending = pendingVerification(database, login);
  if (!pending) {
    res.json({ pending: false });
    return;
  }
  res.json({ pending: true, email: pending.email, name: pending.name });
});

app.post('/auth/register/send-code', async (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  if (!smtpReady()) {
    res.status(503).json({ error: 'mail' });
    return;
  }
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!USERNAME.test(name)) {
    res.status(400).json({ error: 'name' });
    return;
  }
  if (!EMAIL_OK.test(email) || email.length > 80) {
    res.status(400).json({ error: 'email' });
    return;
  }
  if (emailTaken(database, email)) {
    res.status(409).json({ error: 'exists' });
    return;
  }
  const owner = usernameOwner(database, name);
  if (owner) {
    res.status(409).json({ error: 'taken' });
    return;
  }
  const code = makeVerifyCode();
  const expiresAt = new Date(Date.now() + VERIFY_TTL_MS).toISOString();
  database.run('DELETE FROM email_verifications WHERE email = ?', [email]);
  database.run(
    'INSERT INTO email_verifications (email, name, code, attempts, expires_at) VALUES (?, ?, ?, 0, ?)',
    [email, name, code, expiresAt],
  );
  saveDatabase(database);
  const sent = await sendMail(
    email,
    'Your Dual Dart verification code',
    `Hi ${name},\n\nYour verification code is: ${code}\n\nIt expires in 10 minutes.\n\nIf you did not create a Dual Dart account, you can ignore this email.`,
  );
  if (!sent) {
    database.run('DELETE FROM email_verifications WHERE email = ?', [email]);
    saveDatabase(database);
    res.status(503).json({ error: 'mail' });
    return;
  }
  res.json({ ok: true, expiresIn: Math.floor(VERIFY_TTL_MS / 1000) });
});

app.post('/auth/register/verify-code', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  if (!EMAIL_OK.test(email) || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'code' });
    return;
  }
  const stmt = database.prepare('SELECT name, code, attempts, expires_at FROM email_verifications WHERE email = ?');
  stmt.bind([email]);
  if (!stmt.step()) {
    stmt.free();
    res.status(400).json({ error: 'expired' });
    return;
  }
  const row = stmt.getAsObject();
  stmt.free();
  if (String(row.expires_at) < new Date().toISOString()) {
    database.run('DELETE FROM email_verifications WHERE email = ?', [email]);
    saveDatabase(database);
    res.status(400).json({ error: 'expired' });
    return;
  }
  const attempts = Number(row.attempts || 0);
  if (attempts >= VERIFY_MAX_ATTEMPTS) {
    database.run('DELETE FROM email_verifications WHERE email = ?', [email]);
    saveDatabase(database);
    res.status(400).json({ error: 'expired' });
    return;
  }
  if (String(row.code) !== code) {
    database.run('UPDATE email_verifications SET attempts = ? WHERE email = ?', [attempts + 1, email]);
    saveDatabase(database);
    res.status(400).json({ error: 'code' });
    return;
  }
  // Code is good — consume it so it cannot be reused.
  database.run('DELETE FROM email_verifications WHERE email = ?', [email]);
  saveDatabase(database);
  res.json({ ok: true, name: String(row.name || '') });
});

app.post('/auth/username/release', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const id = String(req.body?.id || '').trim();
  if (!id) {
    res.status(400).json({ error: 'name' });
    return;
  }
  database.run('DELETE FROM usernames WHERE user_id = ?', [id]);
  database.run('DELETE FROM users WHERE id = ? AND is_admin = 0', [id]);
  saveDatabase(database);
  res.json({ ok: true });
});

app.post('/profile/name', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  const id = String(req.body?.id || '');
  const name = String(req.body?.name || '').trim();
  const nameChange = String(req.body?.nameChange || '').trim();
  const guest = Boolean(req.body?.guest);
  const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
  const salt = req.body?.salt ? String(req.body.salt) : '';
  const hash = req.body?.hash ? String(req.body.hash) : '';
  if (!id || name.length < 1 || name.length > 40 || !USERNAME.test(nameChange)) {
    res.status(400).json({ error: 'name' });
    return;
  }
  const nameOwner = usernameOwner(database, nameChange);
  if (nameOwner && nameOwner !== id) {
    res.status(409).json({ error: 'taken' });
    return;
  }
  const lookup = database.prepare('SELECT name FROM users WHERE id = ?');
  lookup.bind([id]);
  const exists = lookup.step();
  lookup.free();
  if (!exists) {
    if (guest) {
      database.run('INSERT INTO users (id, name, is_guest, name_change) VALUES (?, ?, 1, ?)', [id, name, nameChange]);
    } else if (email && salt && hash) {
      database.run(
        'INSERT INTO users (id, name, email, password_salt, password_hash, is_guest, name_change) VALUES (?, ?, ?, ?, ?, 0, ?)',
        [id, name, email, salt, hash, nameChange],
      );
    } else {
      res.status(400).json({ error: 'storage' });
      return;
    }
  } else {
    database.run('UPDATE users SET name_change = ? WHERE id = ?', [nameChange, id]);
  }
  saveDatabase(database);
  res.json({ ok: true });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const MATCH_ENTRY_COINS = 50;

function hasEntryCoins(coins) {
  return Number(coins) >= MATCH_ENTRY_COINS;
}

const rooms = new Map();
const live = new Map();

function userIdFor(socketId) {
  return live.get(socketId)?.userId || null;
}

function knownUser(userId) {
  if (!database || !userId) return null;
  const stmt = database.prepare('SELECT id FROM users WHERE id = ?');
  stmt.bind([userId]);
  const ok = stmt.step();
  stmt.free();
  return ok ? userId : null;
}

app.get('/api/leaderboard/daily', (req, res) => {
  if (!database) {
    res.status(503).json({ error: 'storage' });
    return;
  }
  try {
    const requestedUserId = String(req.query.userId || '').trim().slice(0, 128);
    res.json(getDailyLeaderboard(database, { userId: knownUser(requestedUserId) }));
  } catch (error) {
    console.error('daily leaderboard failed', error);
    res.status(500).json({ error: 'leaderboard' });
  }
});

function accountBlocked(socket) {
  const userId = userIdFor(socket.id);
  if (!database || !userId) return false;
  const stmt = database.prepare('SELECT is_blocked, email, is_admin FROM users WHERE id = ?');
  stmt.bind([userId]);
  const row = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  if (!row || Number(row.is_blocked) !== 1) return false;
  const superEmail = String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  if (superEmail && String(row.email || '').toLowerCase() === superEmail && Number(row.is_admin) === 1) return false;
  socket.emit('error_msg', 'This account is blocked.');
  return true;
}

function rememberMatch(room) {
  if (!database) return;
  try {
    database.run('INSERT INTO matches (code, seed, mode, move_seconds, status) VALUES (?, ?, ?, ?, ?)', [
      room.code,
      room.seed,
      room.mode,
      room.moveSeconds,
      'open',
    ]);
    const inserted = database.exec('SELECT last_insert_rowid()');
    room.dbId = inserted[0]?.values?.[0]?.[0];
    addMatchPlayer(room, room.players[0]);
    saveDatabase(database);
  } catch (error) {
    console.error(error);
  }
}

function addMatchPlayer(room, player) {
  if (!database || !room.dbId || !player) return;
  database.run('INSERT INTO match_players (match_id, seat, user_id, name, emoji) VALUES (?, ?, ?, ?, ?)', [
    room.dbId,
    player.seat,
    knownUser(userIdFor(player.id)),
    String(player.name || 'Player').slice(0, 16),
    player.emoji || '🚀',
  ]);
}

function markMatch(room, status) {
  if (!database || !room.dbId) return;
  try {
    if (status === 'finished') {
      const winner = room.players.find((player) => player.id === room.winnerId);
      database.run('UPDATE matches SET status = ?, winner_seat = ?, win_reason = ?, finished_at = ? WHERE id = ?', [
        'finished',
        winner?.seat ?? null,
        room.winReason,
        new Date().toISOString(),
        room.dbId,
      ]);
    } else {
      database.run('UPDATE matches SET status = ? WHERE id = ?', [status, room.dbId]);
    }
    saveDatabase(database);
  } catch (error) {
    console.error(error);
  }
}
const EMOJIS = ['🚀', '🐯', '👑', '🐸', '🦊', '🐼'];
const REACTIONS = ['🔥', '😱', '👏', '🚀', '😂', '💀'];
const MOVE_SECONDS = new Set([0, 8, 12]);
const DUEL_MOVE_SECONDS = 10;

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let value = '';
  for (let i = 0; i < 4; i += 1) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return rooms.has(value) ? makeCode() : value;
}

function otherSeat(seat) {
  return seat === 1 ? 2 : 1;
}

function sanitizeName(name, fallback) {
  const clean = String(name || '').trim().slice(0, 20);
  return clean || fallback;
}

function sanitizeEmoji(emoji, fallback) {
  return EMOJIS.includes(emoji) ? emoji : fallback;
}

const REMATCH_WAIT_MS = 10000;

function clearRematch(room) {
  if (room.rematchTimer) clearTimeout(room.rematchTimer);
  room.rematchTimer = null;
  room.rematch = null;
}

function freshBoard(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  clearRematch(room);
  room.liveNotified = false;
  room.started = false;
  room.winnerId = null;
  room.winReason = null;
  room.turn = 1;
  room.hearts = { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS };
  room.blasts = { 1: 0, 2: 0 };
  room.removed = [];
  room.rocketIds = [];
  room.turnDeadline = null;
  room.reaction = null;
}

function startRematch(room) {
  room.seed = Math.floor(Math.random() * 1_000_000_000);
  freshBoard(room);
  beginDuel(room);
  broadcast(room);
}

function matchFinished(room) {
  return Boolean(room && (room.winnerId != null || room.winReason === 'draw'));
}

function publicRoom(room) {
  return {
    code: room.code,
    seed: room.seed,
    mode: room.mode,
    moveSeconds: room.moveSeconds,
    started: room.started,
    winnerId: room.winnerId,
    winReason: room.winReason,
    hostId: room.hostId,
    turn: room.turn,
    turnDeadline: room.turnDeadline,
    hearts: room.hearts,
    blasts: room.blasts,
    removed: room.removed,
    rocketIds: room.rocketIds,
    chat: room.chat,
    reaction: room.reaction,
    rematch: room.rematch
      ? { fromId: room.rematch.fromId, expiresAt: room.rematch.expiresAt }
      : null,
    watcherCount: room.watchers.size,
    raceStartAt: room.raceStartAt ?? null,
    raceLimitMs: room.raceLimitMs ?? null,
    raceRemoved: room.raceRemoved ?? null,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      emoji: player.emoji,
      seat: player.seat,
      // Keep for the human client that drives bot turns; UI must not label it.
      bot: Boolean(player.bot),
    })),
  };
}

function roomOf(socketId) {
  for (const room of rooms.values()) {
    if (room.players.some((player) => player.id === socketId)) return room;
  }
  return null;
}

function seatOf(room, socketId) {
  return room.players.find((player) => player.id === socketId)?.seat ?? null;
}

function actingSeat(room, socketId, asBot) {
  if (asBot) {
    const bot = room.players.find((player) => player.bot);
    const human = room.players.some((player) => player.id === socketId && !player.bot);
    if (!bot || !human || room.turn !== bot.seat) return null;
    return bot.seat;
  }
  const seat = seatOf(room, socketId);
  if (seat == null || room.turn !== seat) return null;
  return seat;
}

function broadcast(room) {
  io.to(room.code).emit('room', publicRoom(room));
  if (room.started && !room.liveNotified) {
    room.liveNotified = true;
    void notifyLiveSubscribers(room);
  }
}

async function notifyLiveSubscribers(room) {
  if (!database || !room.dbId) return;
  try {
    const stmt = database.prepare('SELECT push_token FROM live_stream_subscriptions WHERE match_id = ?');
    stmt.bind([room.dbId]);
    const tokens = [];
    while (stmt.step()) tokens.push(String(stmt.getAsObject().push_token));
    stmt.free();
    if (tokens.length === 0) return;

    const playerNames = room.players.map((player) => player.name).join(' and ');
    const messages = tokens.map((to) => ({
      to,
      title: 'The match is live!',
      body: `${playerNames} just started a game. Tap to watch.`,
      sound: 'start.wav',
      channelId: 'live_streams',
      data: { code: room.code },
    }));
    for (let index = 0; index < messages.length; index += 100) {
      const batch = messages.slice(index, index + 100);
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch),
      });
      if (!response.ok) throw new Error(`Expo Push Service returned HTTP ${response.status}.`);
      const result = await response.json();
      if (!Array.isArray(result.data) || result.data.length !== batch.length) {
        throw new Error('Expo Push Service returned an unexpected response.');
      }
      for (const ticket of result.data) {
        if (ticket.status === 'error') {
          console.warn('A live-match push notification was rejected.', ticket.message || ticket.details?.error);
        }
      }
    }
    database.run('DELETE FROM live_stream_subscriptions WHERE match_id = ?', [room.dbId]);
    saveDatabase(database);
  } catch (error) {
    console.error('Could not send live-match push notifications.', error);
  }
}

function deleteRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  io.to(code).emit('room_closed');
  try {
    if (database && room.dbId) {
      database.run('DELETE FROM live_stream_subscriptions WHERE match_id = ?', [room.dbId]);
      saveDatabase(database);
    }
  } catch (error) {
    console.error('Could not clear live-match notification subscriptions.', error);
  }
  rooms.delete(code);
}

function finish(room, seat, reason) {
  const winner = room.players.find((player) => player.seat === seat);
  room.winnerId = winner?.id ?? null;
  room.winReason = reason;
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  room.turnDeadline = null;
  broadcast(room);
  markMatch(room, 'finished');
}

function finishRaceTimeout(room) {
  if (!room?.started || room.winnerId) return;
  room.winnerId = null;
  room.winReason = 'draw';
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  broadcast(room);
  markMatch(room, 'finished');
}

function armRaceClock(room) {
  if (room.mode !== 'race' || !room.started || room.winnerId) return;
  if (room.timer) clearTimeout(room.timer);
  const delay = Math.max(0, room.raceStartAt + (room.raceLimitMs || 60_000) - Date.now());
  room.timer = setTimeout(() => {
    const live = rooms.get(room.code);
    if (!live || live !== room || live.winnerId) return;
    finishRaceTimeout(live);
  }, delay);
}

function beginDuel(room) {
  if (room.mode !== 'duel' || room.started || room.winnerId || room.players.length < 2) return;
  room.rocketIds = [];
  room.started = true;
  room.turn = 1;
  room.hearts = { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS };
  room.blasts = { 1: 0, 2: 0 };
  room.removed = [];
  room.reaction = null;
  armClock(room);
  markMatch(room, 'playing');
}

function armClock(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  room.turnDeadline = null;
  if (!room.started || room.winnerId || !room.moveSeconds) return;
  room.turnDeadline = Date.now() + room.moveSeconds * 1000;
  room.timer = setTimeout(() => {
    const live = rooms.get(room.code);
    if (!live || live !== room || !live.started || live.winnerId) return;
    // Clock expire: heart loss + pass turn so the opponent can move.
    punish(live, live.turn, true);
  }, room.moveSeconds * 1000);
}

function punish(room, seat, passTurn) {
  if (!room.started || room.winnerId) return;
  room.hearts[seat] = Math.max(0, (room.hearts[seat] ?? 0) - 1);
  if (room.hearts[seat] <= 0) {
    // All hearts gone → this seat fails; opponent wins.
    finish(room, otherSeat(seat), 'hearts');
    return;
  }
  if (passTurn) {
    room.turn = otherSeat(seat);
    armClock(room);
  }
  // Wrong tap: keep the same turnDeadline / timer (one 30s clock per move).
  broadcast(room);
}

function blankRoom(code, host, extra) {
  const room = {
    code,
    seed: Math.floor(Math.random() * 1_000_000_000),
    mode: extra.mode === 'rocket3' ? 'rocket3' : extra.mode === 'duel' ? 'duel' : extra.mode === 'race' ? 'race' : 'rocket',
    moveSeconds: extra.mode === 'duel' ? DUEL_MOVE_SECONDS : MOVE_SECONDS.has(extra.moveSeconds) ? extra.moveSeconds : 8,
    started: false,
    winnerId: null,
    winReason: null,
    hostId: host.id,
    turn: 1,
    turnDeadline: null,
    hearts: { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS },
    blasts: { 1: 0, 2: 0 },
    removed: [],
    rocketIds: [],
    chat: [],
    chatSeq: 1,
    reaction: null,
    timer: null,
    rematch: null,
    rematchTimer: null,
    watchers: new Set(),
    liveNotified: false,
    players: [host],
  };
  return room;
}

const matchQueue = new Map();
const raceQueue = new Map();
const BOT_NAMES = [
  'Saravanan', 'Liam', 'Arlo', 'Ravi', 'Milan', 'Soren', 'Malik', 'Mateo', 'Kiran', 'Rafael',
  'Magnus', 'Callum', 'Xavier', 'Nikolai', 'Leandro', 'Giovanni', 'Santiago', 'Alistair', 'Leonardo', 'Benjamin',
];
const BOT_EMOJIS = ['🚀', '🐯', '👑', '🐸', '🦊', '🐼', '🦄', '🐺'];
const BOT_WAIT_MS = 10_000;
const RACE_BOT_WAIT_MS = 10_000;

function leaveMatchQueue(socketId) {
  const waiting = matchQueue.get(socketId);
  if (!waiting) return;
  clearTimeout(waiting.timer);
  matchQueue.delete(socketId);
}

function leaveRaceQueue(socketId) {
  const waiting = raceQueue.get(socketId);
  if (waiting?.timer) clearTimeout(waiting.timer);
  raceQueue.delete(socketId);
}

function openRace(hostSocket, hostName, hostEmoji, guest) {
  const host = { id: hostSocket.id, name: hostName, emoji: hostEmoji, seat: 1, bot: false };
  const room = blankRoom(makeCode(), host, { mode: 'race', moveSeconds: 0 });
  room.raceArrows = createRaceBoard(room.seed);
  room.raceLimitMs = raceLimitMsForArrowCount(room.raceArrows.arrows.length);
  room.raceStartAt = Date.now() + 2500;
  room.raceRemoved = { 1: [], 2: [] };
  room.started = true;
  rooms.set(room.code, room);
  rememberMatch(room);
  hostSocket.join(room.code);
  room.players.push(guest);
  try {
    addMatchPlayer(room, guest);
    if (database) saveDatabase(database);
  } catch (error) {
    console.error(error);
  }
  io.sockets.sockets.get(guest.id)?.join(room.code);
  markMatch(room, 'playing');
  armRaceClock(room);
  hostSocket.emit('room', publicRoom(room));
  if (!guest.bot) io.sockets.sockets.get(guest.id)?.emit('room', publicRoom(room));
}

function pairRace(socket, name, emoji) {
  leaveRaceQueue(socket.id);
  leaveMatchQueue(socket.id);
  for (const [otherId, waiting] of raceQueue) {
    const other = io.sockets.sockets.get(otherId);
    if (!other || roomOf(otherId)) {
      leaveRaceQueue(otherId);
      continue;
    }
    leaveRaceQueue(otherId);
    openRace(other, waiting.name, waiting.emoji, {
      id: socket.id,
      name,
      emoji,
      seat: 2,
      bot: false,
    });
    return;
  }
  const timer = setTimeout(() => {
    if (!raceQueue.has(socket.id)) return;
    const waiting = raceQueue.get(socket.id);
    raceQueue.delete(socket.id);
    if (!io.sockets.sockets.get(socket.id) || roomOf(socket.id)) return;
    openRace(socket, waiting?.name || name, waiting?.emoji || emoji, {
      id: `bot:${socket.id}`,
      name: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
      emoji: BOT_EMOJIS[Math.floor(Math.random() * BOT_EMOJIS.length)],
      seat: 2,
      bot: true,
    });
  }, RACE_BOT_WAIT_MS);
  raceQueue.set(socket.id, { name, emoji, timer });
  socket.emit('queue', { waiting: true });
}

function openDuel(hostSocket, hostName, hostEmoji, guest) {
  leaveRaceQueue(hostSocket.id);
  const host = { id: hostSocket.id, name: hostName, emoji: hostEmoji, seat: 1, bot: false };
  const room = blankRoom(makeCode(), host, { mode: 'duel', moveSeconds: 0 });
  rooms.set(room.code, room);
  rememberMatch(room);
  hostSocket.join(room.code);
  room.players.push(guest);
  try {
    addMatchPlayer(room, guest);
    if (database) saveDatabase(database);
  } catch (error) {
    console.error(error);
  }
  if (!guest.bot) io.sockets.sockets.get(guest.id)?.join(room.code);
  beginDuel(room);
  hostSocket.emit('room', publicRoom(room));
  if (!guest.bot) io.sockets.sockets.get(guest.id)?.emit('room', publicRoom(room));
}

function pairQueued(socket, name, emoji) {
  leaveMatchQueue(socket.id);
  for (const [otherId, waiting] of matchQueue) {
    const other = io.sockets.sockets.get(otherId);
    if (!other || roomOf(otherId) || raceQueue.has(otherId)) {
      leaveMatchQueue(otherId);
      continue;
    }
    leaveMatchQueue(otherId);
    openDuel(other, waiting.name, waiting.emoji, {
      id: socket.id,
      name,
      emoji,
      seat: 2,
      bot: false,
    });
    return;
  }
  const timer = setTimeout(() => {
    if (!matchQueue.has(socket.id)) return;
    matchQueue.delete(socket.id);
    if (!io.sockets.sockets.get(socket.id) || roomOf(socket.id)) return;
    openDuel(socket, name, emoji, {
      id: `bot:${socket.id}`,
      name: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
      emoji: BOT_EMOJIS[Math.floor(Math.random() * BOT_EMOJIS.length)],
      seat: 2,
      bot: true,
    });
  }, BOT_WAIT_MS);
  matchQueue.set(socket.id, { timer, name, emoji });
  socket.emit('queue', { waiting: true });
}

io.on('connection', (socket) => {
  socket.on('here', ({ userId, name }) => {
    const id = String(userId || '').trim();
    if (!id) return;
    live.set(socket.id, { userId: id, name: String(name || '').slice(0, 40), at: Date.now() });
    if (!database) return;
    try {
      database.run('UPDATE users SET last_seen = ? WHERE id = ?', [new Date().toISOString(), id]);
      saveDatabase(database);
    } catch (error) {
      console.error(error);
    }
  });

  socket.on('queue', ({ name, emoji, coins }) => {
    if (accountBlocked(socket)) return;
    if (watchedRoom(socket.id)) {
      socket.emit('error_msg', 'Leave the watch room before joining a match.');
      return;
    }
    const existingRoom = roomOf(socket.id);
    if (existingRoom) {
      socket.join(existingRoom.code);
      socket.emit('room', publicRoom(existingRoom));
      return;
    }
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    if (roomOf(socket.id)) return;
    leaveRaceQueue(socket.id);
    pairQueued(socket, sanitizeName(name, 'Player'), sanitizeEmoji(emoji, '🚀'));
  });

  socket.on('queue-leave', () => leaveMatchQueue(socket.id));
  socket.on('race-queue', ({ name, emoji, coins }) => {
    if (accountBlocked(socket)) return;
    if (watchedRoom(socket.id)) {
      socket.emit('error_msg', 'Leave the watch room before joining a match.');
      return;
    }
    const existingRoom = roomOf(socket.id);
    if (existingRoom) {
      socket.join(existingRoom.code);
      socket.emit('room', publicRoom(existingRoom));
      return;
    }
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    pairRace(socket, sanitizeName(name, 'Player'), sanitizeEmoji(emoji, '🚀'));
  });
  socket.on('race-queue-leave', () => leaveRaceQueue(socket.id));
  socket.on('race-state', () => {
    const room = roomOf(socket.id);
    if (room?.mode === 'race') socket.emit('room', publicRoom(room));
  });

  socket.on('spectate', (payload = {}) => {
    const code = payload?.code;
    const room = rooms.get(String(code || '').trim().toUpperCase());
    const raceHasTwoHumanPlayers =
      room?.mode !== 'race' ||
      room.players.filter((player) => !player.bot && !String(player.id).startsWith('bot:')).length === 2;
    if (!room || !raceHasTwoHumanPlayers) {
      socket.emit('error_msg', 'This match cannot be watched right now.');
      return;
    }
    if (roomOf(socket.id)) {
      socket.emit('error_msg', 'Players cannot join their own match as spectators.');
      return;
    }
    const currentRoom = watchedRoom(socket.id);
    if (currentRoom && currentRoom !== room) {
      socket.emit('error_msg', 'Leave your current watch room before opening another.');
      return;
    }
    if (!room.watchers.has(socket.id) && room.watchers.size >= MAX_SPECTATORS) {
      socket.emit('error_msg', 'This watch room is full.');
      return;
    }
    room.watchers.add(socket.id);
    socket.join(room.code);
    broadcast(room);
  });

  socket.on('spectator-leave', () => {
    const room = watchedRoom(socket.id);
    if (!room) return;
    room.watchers.delete(socket.id);
    socket.leave(room.code);
    broadcast(room);
  });

  socket.on('notify-match-start', (payload = {}, acknowledge) => {
    const room = watchedRoom(socket.id);
    const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
    const pushToken = String(payload?.token || '');
    if (!room || room.started || !room.dbId || !database) {
      reply({ ok: false, error: 'This match is no longer waiting to start.' });
      return;
    }
    if (!/^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,480}\]$/.test(pushToken)) {
      reply({ ok: false, error: 'The device push token is invalid.' });
      return;
    }
    try {
      const existing = database.prepare(
        'SELECT 1 FROM live_stream_subscriptions WHERE match_id = ? AND push_token = ?',
      );
      existing.bind([room.dbId, pushToken]);
      const alreadySubscribed = existing.step();
      existing.free();
      if (alreadySubscribed) {
        reply({ ok: true });
        return;
      }
      const count = database.prepare('SELECT COUNT(*) AS count FROM live_stream_subscriptions WHERE match_id = ?');
      count.bind([room.dbId]);
      const subscriptionCount = count.step() ? Number(count.getAsObject().count) : 0;
      count.free();
      if (subscriptionCount >= 100) {
        reply({ ok: false, error: 'This match has reached its notification limit.' });
        return;
      }
      database.run(
        'INSERT OR IGNORE INTO live_stream_subscriptions (match_id, push_token) VALUES (?, ?)',
        [room.dbId, pushToken],
      );
      saveDatabase(database);
      reply({ ok: true });
    } catch (error) {
      console.error('Could not save a live-match notification subscription.', error);
      reply({ ok: false, error: 'Could not save the notification preference.' });
    }
  });

  socket.on('leave-match', () => {
    const room = roomOf(socket.id);
    if (!room) return;
    const seat = seatOf(room, socket.id);
    if (seat == null) return;
    const index = room.players.findIndex((player) => player.id === socket.id);
    if (index >= 0) room.players.splice(index, 1);
    if (room.started && !room.winnerId) {
      const remaining = room.players.find((player) => !player.bot);
      if (remaining) finish(room, remaining.seat, 'leave');
      else if (room.timer) clearTimeout(room.timer);
      if (!remaining) rooms.delete(room.code);
    } else if (room.players.length > 0) {
      broadcast(room);
    } else {
      if (room.timer) clearTimeout(room.timer);
      deleteRoom(room.code);
    }
    socket.leave(room.code);
  });

  socket.on('create', ({ name, emoji, mode, moveSeconds, coins }) => {
    if (accountBlocked(socket)) return;
    if (watchedRoom(socket.id)) {
      socket.emit('error_msg', 'Leave the watch room before creating a match.');
      return;
    }
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    const existing = roomOf(socket.id);
    if (existing) {
      socket.emit('room', publicRoom(existing));
      return;
    }
    const host = {
      id: socket.id,
      name: sanitizeName(name, 'Player 1'),
      emoji: sanitizeEmoji(emoji, '🚀'),
      seat: 1,
    };
    const room = blankRoom(makeCode(), host, { mode, moveSeconds: Number(moveSeconds) });
    rooms.set(room.code, room);
    rememberMatch(room);
    socket.join(room.code);
    socket.emit('room', publicRoom(room));
  });

  socket.on('join', ({ code, name, emoji, coins }) => {
    if (accountBlocked(socket)) return;
    if (watchedRoom(socket.id)) {
      socket.emit('error_msg', 'Leave the watch room before joining a match.');
      return;
    }
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) {
      socket.emit('error_msg', 'Room not found.');
      return;
    }
    if (room.started) {
      socket.emit('error_msg', 'That match already started.');
      return;
    }
    if (room.players.some((player) => player.id === socket.id)) {
      socket.join(room.code);
      socket.emit('room', publicRoom(room));
      return;
    }
    if (room.players.length >= 2) {
      socket.emit('error_msg', 'That room is full.');
      return;
    }
    const joiner = {
      id: socket.id,
      name: sanitizeName(name, 'Player 2'),
      emoji: sanitizeEmoji(emoji, '🐯'),
      seat: 2,
    };
    room.players.push(joiner);
    try {
      addMatchPlayer(room, joiner);
      if (database) saveDatabase(database);
    } catch (error) {
      console.error(error);
    }
    socket.join(room.code);
    beginDuel(room);
    broadcast(room);
  });

  socket.on('settings', ({ mode, moveSeconds }) => {
    const room = roomOf(socket.id);
    if (!room || room.hostId !== socket.id || room.started) return;
    if (mode === 'rocket' || mode === 'rocket3' || mode === 'duel') room.mode = mode;
    if (room.mode === 'duel') room.moveSeconds = DUEL_MOVE_SECONDS;
    const seconds = Number(moveSeconds);
    if (room.mode !== 'duel' && MOVE_SECONDS.has(seconds)) room.moveSeconds = seconds;
    broadcast(room);
  });

  socket.on('emoji', ({ emoji }) => {
    const room = roomOf(socket.id);
    if (!room || room.started || !EMOJIS.includes(emoji)) return;
    const player = room.players.find((item) => item.id === socket.id);
    if (!player) return;
    player.emoji = emoji;
    broadcast(room);
  });

  socket.on('chat', ({ text }) => {
    const room = roomOf(socket.id);
    if (!room || room.started) return;
    const player = room.players.find((item) => item.id === socket.id);
    if (!player) return;
    const clean = String(text || '').trim().slice(0, 80);
    if (!clean) return;
    room.chat.push({ id: room.chatSeq, name: player.name, emoji: player.emoji, text: clean });
    room.chatSeq += 1;
    if (room.chat.length > 30) room.chat.shift();
    broadcast(room);
  });

  socket.on('start', ({ rocketIds, coins }) => {
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    const room = roomOf(socket.id);
    if (!room) return;
    if (room.hostId !== socket.id) {
      socket.emit('error_msg', 'Only the host can start.');
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error_msg', 'Wait for a second player.');
      return;
    }
    if (room.started) return;
    const ids = Array.isArray(rocketIds) ? rocketIds.map((id) => String(id)) : [];
    if (room.mode === 'duel') {
      room.rocketIds = [];
      room.started = true;
      room.winnerId = null;
      room.winReason = null;
      room.turn = 1;
      room.hearts = { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS };
      room.blasts = { 1: 0, 2: 0 };
      room.removed = [];
      room.reaction = null;
      armClock(room);
      markMatch(room, 'playing');
      broadcast(room);
      return;
    }
    const expected = room.mode === 'rocket3' ? 3 : 1;
    if (ids.length !== expected || new Set(ids).size !== expected) {
      socket.emit('error_msg', 'Could not place the blue rocket. Try again.');
      return;
    }
    room.rocketIds = ids;
    room.started = true;
    room.winnerId = null;
    room.winReason = null;
    room.turn = 1;
    room.hearts = { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS };
    room.blasts = { 1: 0, 2: 0 };
    room.removed = [];
    room.reaction = null;
    armClock(room);
    markMatch(room, 'playing');
    broadcast(room);
  });

  socket.on('launch', ({ id, ownedLeft, asBot }) => {
    const room = roomOf(socket.id);
    const seat = room ? actingSeat(room, socket.id, asBot) : null;
    if (!room || !seat || !room.started || room.winnerId) return;
    const arrowId = String(id || '');
    if (!arrowId || room.removed.includes(arrowId)) return;
    room.removed = [...room.removed, arrowId];
    const rocket = room.rocketIds.includes(arrowId);
    if (rocket) room.blasts[seat] += 1;
    const goal = room.mode === 'rocket3' ? 2 : 1;
    if (rocket && room.blasts[seat] >= goal) {
      finish(room, seat, 'rocket');
      return;
    }
    if (Number(ownedLeft) === 0) {
      finish(room, seat, 'clear');
      return;
    }
    room.turn = otherSeat(seat);
    armClock(room);
    broadcast(room);
  });

  socket.on('race-launch', ({ id } = {}) => {
    const room = roomOf(socket.id);
    const seat = room ? seatOf(room, socket.id) : null;
    if (!room || room.mode !== 'race' || seat == null || !room.started || room.winnerId) return;
    const move = applyRaceMove(room.raceArrows, room.raceRemoved[seat], String(id || ''));
    if (
      Date.now() < room.raceStartAt ||
      Date.now() >= room.raceStartAt + (room.raceLimitMs || 60_000) ||
      !move
    ) {
      socket.emit('race_move_rejected', 'That arrow is not available.');
      socket.emit('room', publicRoom(room));
      return;
    }
    room.raceRemoved[seat] = move.removed;
    if (move.cleared) {
      finish(room, seat, 'clear');
      return;
    }
    broadcast(room);
  });

  socket.on('miss', ({ asBot, passTurn } = {}) => {
    const room = roomOf(socket.id);
    const seat = room ? actingSeat(room, socket.id, asBot) : null;
    if (!room || !seat) return;
    // Wrong tap: keep turn. Clock expire (passTurn): hand turn to opponent.
    punish(room, seat, Boolean(passTurn));
  });

  socket.on('stuck', ({ asBot } = {}) => {
    const room = roomOf(socket.id);
    const seat = room ? actingSeat(room, socket.id, asBot) : null;
    if (!room || !seat || !room.started || room.winnerId) return;
    finish(room, otherSeat(seat), 'stuck');
  });

  socket.on('react', ({ emoji }) => {
    const room = roomOf(socket.id);
    const seat = room ? seatOf(room, socket.id) : null;
    if (!room || !seat || !room.started || !REACTIONS.includes(emoji)) return;
    room.reaction = { seat, emoji, nonce: Date.now() };
    broadcast(room);
  });

  function askRematch(socket, coins) {
    const room = roomOf(socket.id);
    if (!room || !matchFinished(room)) return;
    if (!room.players.some((player) => player.id === socket.id)) return;
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    // Bot match: start immediately (no second human to ask).
    if (room.players.some((player) => player.bot)) {
      startRematch(room);
      return;
    }
    if (room.rematch) {
      // Opponent already asked — treat this as accept.
      if (room.rematch.fromId !== socket.id) startRematch(room);
      return;
    }
    const fromId = socket.id;
    clearRematch(room);
    room.rematch = { fromId, expiresAt: Date.now() + REMATCH_WAIT_MS };
    room.rematchTimer = setTimeout(() => {
      const live = rooms.get(room.code);
      if (!live || live !== room || !live.rematch || live.rematch.fromId !== fromId) return;
      clearRematch(live);
      broadcast(live);
      io.to(live.code).emit('rematch_failed', { reason: 'expired' });
    }, REMATCH_WAIT_MS);
    broadcast(room);
  }

  socket.on('rematch-ask', ({ coins } = {}) => askRematch(socket, coins));
  socket.on('rematch', ({ coins } = {}) => askRematch(socket, coins));

  socket.on('rematch-accept', ({ coins } = {}) => {
    const room = roomOf(socket.id);
    if (!room?.rematch || room.rematch.fromId === socket.id) return;
    if (!hasEntryCoins(coins)) {
      socket.emit('error_msg', 'You need 50 coins to play online.');
      return;
    }
    if (Date.now() > room.rematch.expiresAt) {
      clearRematch(room);
      broadcast(room);
      io.to(room.code).emit('rematch_failed', { reason: 'expired' });
      return;
    }
    startRematch(room);
  });

  socket.on('rematch-decline', () => {
    const room = roomOf(socket.id);
    if (!room?.rematch || room.rematch.fromId === socket.id) return;
    clearRematch(room);
    broadcast(room);
    io.to(room.code).emit('rematch_failed', { reason: 'declined' });
  });

  socket.on('disconnect', () => {
    live.delete(socket.id);
    leaveMatchQueue(socket.id);
    leaveRaceQueue(socket.id);
    for (const [code, room] of rooms) {
      if (room.watchers.delete(socket.id)) broadcast(room);
      const index = room.players.findIndex((player) => player.id === socket.id);
      if (index === -1) continue;
      if (room.winnerId) {
        room.players.splice(index, 1);
        if (room.players.length === 0) {
          if (room.timer) clearTimeout(room.timer);
          deleteRoom(code);
        }
        continue;
      }
      const name = room.players[index].name;
      const disconnected = room.players[index];
      room.players.splice(index, 1);
      const raceHasNoMoves =
        room.mode === 'race' &&
        room.started &&
        !room.winnerId &&
        Object.values(room.raceRemoved ?? {}).every((removed) => removed.length === 0);
      if (raceHasNoMoves && room.players.some((player) => !player.bot)) {
        room.players.push({
          id: `bot:${code}:${disconnected.seat}`,
          name: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
          emoji: BOT_EMOJIS[Math.floor(Math.random() * BOT_EMOJIS.length)],
          seat: disconnected.seat,
          bot: true,
        });
        broadcast(room);
        io.to(code).emit('error_msg', 'Opponent disconnected. A bot will continue the race.');
        continue;
      }
      if (!room.players.some((player) => !player.bot)) {
        if (room.started && !room.winnerId) markMatch(room, 'finished');
        if (room.timer) clearTimeout(room.timer);
        deleteRoom(code);
        continue;
      }
      if (room.players.length === 0) {
        if (room.timer) clearTimeout(room.timer);
        deleteRoom(code);
        continue;
      }
      if (room.hostId === socket.id) room.hostId = room.players[0].id;
      if (room.started && !room.winnerId) {
        finish(room, room.players[0].seat, 'leave');
      } else {
        broadcast(room);
      }
      io.to(code).emit(
        'error_msg',
        room.winReason === 'leave' ? 'Opponent left the game. You win.' : `${name} left the room.`,
      );
    }
  });
});

const port = process.env.PORT || 3011;
registerAdmin(app, {
  getDb: () => database,
  save: () => saveDatabase(database),
  io,
  rooms,
  live,
});
registerSocial(app, {
  getDb: () => database,
  save: () => saveDatabase(database),
  io,
  live,
  getPublicOrigin: publicOrigin,
});
openDatabase()
  .then((db) => {
    database = db;
    db.run('DELETE FROM live_stream_subscriptions');
    saveDatabase(db);
    bootstrapAdmins(db, () => saveDatabase(db));
    server.listen(port, () => {
      console.log(`Dual Dart: Multiplayer Arrow server listening on ${port}`);
    });
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
