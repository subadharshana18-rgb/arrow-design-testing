const crypto = require('crypto');

const REFERRER_REWARD_COINS = 500;
const REFEREE_REWARD_COINS = 100;
const REFERRAL_REWARD_COINS = REFERRER_REWARD_COINS;
const REFERRAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function canonicalPair(a, b) {
  return a < b ? [a, b] : [b, a];
}

function normalizeReferralCode(raw) {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('DD-')) return cleaned.slice(0, 9);
  if (/^[A-Z0-9]{6}$/.test(cleaned)) return `DD-${cleaned}`;
  return cleaned.slice(0, 9);
}

function generateReferralCode(userId, attempt = 0) {
  const digest = crypto.createHash('sha256').update(`ref:${userId}:${attempt}`).digest();
  let body = '';
  for (let i = 0; i < 6; i += 1) {
    body += REFERRAL_ALPHABET[digest[i] % REFERRAL_ALPHABET.length];
  }
  return `DD-${body}`;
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

function displayName(row) {
  if (!row) return 'Player';
  if (row.name_change) return String(row.name_change);
  if (row.id && (Number(row.is_guest) === 1 || (!row.name && String(row.id).startsWith('G-')))) {
    return `Guest ${row.id}`;
  }
  return String(row.name || 'Player');
}

function nowIso() {
  return new Date().toISOString();
}

function userExists(db, userId) {
  if (!userId) return null;
  return first(db, 'SELECT id, name, name_change, is_guest FROM users WHERE id = ?', [userId]);
}

function ensureReferralCode(db, userId) {
  const existing = first(db, 'SELECT code FROM referral_codes WHERE user_id = ?', [userId]);
  if (existing?.code) return String(existing.code);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = generateReferralCode(userId, attempt);
    const taken = first(db, 'SELECT user_id FROM referral_codes WHERE code = ?', [candidate]);
    if (taken) continue;
    db.run('INSERT INTO referral_codes (user_id, code, created_at) VALUES (?, ?, ?)', [
      userId,
      candidate,
      nowIso(),
    ]);
    return candidate;
  }
  throw new Error('Could not generate a unique referral code.');
}

function upsertAcceptedFriendship(db, a, b) {
  if (!a || !b || a === b) return;
  const [userId, friendId] = canonicalPair(a, b);
  const existing = first(
    db,
    'SELECT status FROM friendships WHERE user_id = ? AND friend_id = ?',
    [userId, friendId],
  );
  const stamp = nowIso();
  if (!existing) {
    db.run(
      'INSERT INTO friendships (user_id, friend_id, status, requested_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, friendId, 'accepted', a, stamp, stamp],
    );
  } else if (existing.status !== 'accepted') {
    db.run(
      'UPDATE friendships SET status = ?, updated_at = ? WHERE user_id = ? AND friend_id = ?',
      ['accepted', stamp, userId, friendId],
    );
  }
}

function getPendingMatchInvites(db, userId) {
  if (!userId) return [];
  const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const list = rows(
    db,
    `SELECT id, from_name, code, created_at
       FROM invites
      WHERE to_user_id = ? AND created_at >= ?
      ORDER BY id DESC
      LIMIT 10`,
    [userId, cutoff],
  );
  return list.map((row) => ({
    id: Number(row.id),
    fromName: String(row.from_name || 'Friend'),
    code: String(row.code || '').toUpperCase(),
    createdAt: String(row.created_at || ''),
  }));
}

function getFriendsPayload(db, userId, onlineUserIds = new Set()) {
  const list = rows(
    db,
    `SELECT f.user_id, f.friend_id, f.status, f.requested_by, f.created_at,
            u.id AS other_id, u.name AS other_name, u.name_change AS other_name_change, u.is_guest AS other_is_guest
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.user_id = ? THEN f.friend_id ELSE f.user_id END
      WHERE f.user_id = ? OR f.friend_id = ?
      ORDER BY f.updated_at DESC`,
    [userId, userId, userId],
  );

  const friends = [];
  const incoming = [];
  const outgoing = [];

  for (const row of list) {
    const entry = {
      id: String(row.other_id),
      name: displayName({
        id: row.other_id,
        name: row.other_name,
        name_change: row.other_name_change,
        is_guest: row.other_is_guest,
      }),
      isGuest: Number(row.other_is_guest) === 1,
      online: onlineUserIds.has(String(row.other_id)),
      since: String(row.created_at || ''),
    };
    if (row.status === 'accepted') friends.push(entry);
    else if (String(row.requested_by) === userId) outgoing.push(entry);
    else incoming.push(entry);
  }

  return { friends, incoming, outgoing, matchInvites: getPendingMatchInvites(db, userId) };
}

function searchUsers(db, userId, query, onlineUserIds = new Set()) {
  const needle = String(query || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (needle.length < 2) return [];
  const pattern = `%${needle}%`;
  const found = rows(
    db,
    `SELECT id, name, name_change, is_guest FROM users
      WHERE id <> ?
        AND is_blocked = 0
        AND (
          lower(name) LIKE ?
          OR lower(COALESCE(name_change, '')) LIKE ?
          OR lower(id) LIKE ?
          OR lower(name || ' ' || id) LIKE ?
        )
      ORDER BY is_guest ASC, name ASC
      LIMIT 20`,
    [userId, pattern, pattern, pattern, pattern],
  );
  const relations = rows(
    db,
    'SELECT user_id, friend_id, status, requested_by FROM friendships WHERE user_id = ? OR friend_id = ?',
    [userId, userId],
  );
  const relMap = new Map();
  for (const rel of relations) {
    const otherId = String(rel.user_id) === userId ? String(rel.friend_id) : String(rel.user_id);
    if (rel.status === 'accepted') relMap.set(otherId, 'accepted');
    else if (String(rel.requested_by) === userId) relMap.set(otherId, 'outgoing');
    else relMap.set(otherId, 'incoming');
  }
  return found.map((row) => {
    const id = String(row.id);
    return {
      id,
      name: displayName(row),
      isGuest: Number(row.is_guest) === 1,
      online: onlineUserIds.has(id),
      relation: relMap.get(id) || 'none',
    };
  });
}

function sendFriendRequest(db, fromUserId, toUserId) {
  if (!fromUserId || !toUserId) return { error: 'missing_user', status: 400 };
  if (fromUserId === toUserId) return { error: 'self', status: 400 };
  if (!userExists(db, fromUserId) || !userExists(db, toUserId)) {
    return { error: 'not_found', status: 404 };
  }
  const [userId, friendId] = canonicalPair(fromUserId, toUserId);
  const existing = first(
    db,
    'SELECT status, requested_by FROM friendships WHERE user_id = ? AND friend_id = ?',
    [userId, friendId],
  );
  const stamp = nowIso();
  if (existing) {
    if (existing.status === 'accepted') return { error: 'already_friends', status: 409 };
    if (String(existing.requested_by) !== fromUserId) {
      db.run(
        'UPDATE friendships SET status = ?, updated_at = ? WHERE user_id = ? AND friend_id = ?',
        ['accepted', stamp, userId, friendId],
      );
      return { ok: true, relation: 'accepted' };
    }
    return { error: 'already_requested', status: 409 };
  }
  db.run(
    'INSERT INTO friendships (user_id, friend_id, status, requested_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, friendId, 'pending', fromUserId, stamp, stamp],
  );
  return { ok: true, relation: 'outgoing' };
}

function respondFriendRequest(db, userId, otherUserId, action) {
  if (!userId || !otherUserId) return { error: 'missing_user', status: 400 };
  const [left, right] = canonicalPair(userId, otherUserId);
  const existing = first(
    db,
    'SELECT status, requested_by FROM friendships WHERE user_id = ? AND friend_id = ?',
    [left, right],
  );
  if (!existing) return { error: 'not_found', status: 404 };

  if (action === 'accept') {
    if (existing.status === 'accepted') return { ok: true, status: 'accepted' };
    if (String(existing.requested_by) === userId) {
      return { error: 'cannot_accept_own', status: 400 };
    }
    db.run(
      'UPDATE friendships SET status = ?, updated_at = ? WHERE user_id = ? AND friend_id = ?',
      ['accepted', nowIso(), left, right],
    );
    return { ok: true, status: 'accepted' };
  }

  if (action === 'decline' || action === 'cancel' || action === 'remove') {
    db.run('DELETE FROM friendships WHERE user_id = ? AND friend_id = ?', [left, right]);
    return { ok: true, status: 'removed' };
  }

  return { error: 'invalid_action', status: 400 };
}

function getReferralSummary(db, userId, publicOrigin) {
  const code = ensureReferralCode(db, userId);
  const shareUrl = `${publicOrigin}/signup?ref=${encodeURIComponent(code)}`;

  const invitedRows = rows(
    db,
    `SELECT r.id, r.referee_id, r.status, r.referrer_rewarded, r.referee_rewarded,
            r.reward_coins, r.created_at, r.qualified_at, r.rewarded_at,
            u.name, u.name_change, u.is_guest
       FROM referrals r
       LEFT JOIN users u ON u.id = r.referee_id
      WHERE r.referrer_id = ?
      ORDER BY r.id DESC`,
    [userId],
  );

  const invited = invitedRows.map((row) => ({
    id: Number(row.id),
    friendId: String(row.referee_id),
    friendName: displayName({
      id: row.referee_id,
      name: row.name,
      name_change: row.name_change,
      is_guest: row.is_guest,
    }),
    status: String(row.status),
    rewardCoins: REFERRER_REWARD_COINS,
    rewarded: Number(row.referrer_rewarded) === 1,
    canClaim: String(row.status) !== 'pending' && Number(row.referrer_rewarded) === 0,
    createdAt: String(row.created_at || ''),
    qualifiedAt: row.qualified_at ? String(row.qualified_at) : null,
  }));

  const incomingRow = first(
    db,
    `SELECT r.id, r.referrer_id, r.code, r.status, r.referee_rewarded, r.reward_coins,
            r.created_at, r.qualified_at,
            u.name, u.name_change, u.is_guest
       FROM referrals r
       LEFT JOIN users u ON u.id = r.referrer_id
      WHERE r.referee_id = ?`,
    [userId],
  );

  const incomingReferral = incomingRow
    ? {
        id: Number(incomingRow.id),
        referrerId: String(incomingRow.referrer_id),
        referrerName: displayName({
          id: incomingRow.referrer_id,
          name: incomingRow.name,
          name_change: incomingRow.name_change,
          is_guest: incomingRow.is_guest,
        }),
        code: String(incomingRow.code),
        status: String(incomingRow.status),
        rewardCoins: REFEREE_REWARD_COINS,
        rewarded: Number(incomingRow.referee_rewarded) === 1,
        canClaim:
          String(incomingRow.status) !== 'pending' && Number(incomingRow.referee_rewarded) === 0,
        createdAt: String(incomingRow.created_at || ''),
      }
    : null;

  const totalEarnedFromReferrals =
    invited.filter((item) => item.rewarded).reduce((sum, item) => sum + item.rewardCoins, 0) +
    (incomingReferral?.rewarded ? incomingReferral.rewardCoins : 0);

  return {
    code,
    shareUrl,
    rewardCoins: REFERRER_REWARD_COINS,
    referrerRewardCoins: REFERRER_REWARD_COINS,
    refereeRewardCoins: REFEREE_REWARD_COINS,
    stats: {
      invitedCount: invited.length,
      qualifiedCount: invited.filter((item) => item.status !== 'pending').length,
      totalCoinsEarned: totalEarnedFromReferrals,
    },
    invited,
    incomingReferral,
  };
}

function applyReferralCode(db, refereeId, rawCode) {
  if (!refereeId) return { error: 'missing_user', status: 400 };
  if (!userExists(db, refereeId)) return { error: 'not_found', status: 404 };
  const code = normalizeReferralCode(rawCode);
  if (!/^DD-[A-Z0-9]{6}$/.test(code)) return { error: 'invalid_code', status: 400 };

  const already = first(db, 'SELECT id FROM referrals WHERE referee_id = ?', [refereeId]);
  if (already) return { error: 'already_referred', status: 409 };

  const owner = first(db, 'SELECT user_id FROM referral_codes WHERE code = ?', [code]);
  if (!owner?.user_id) return { error: 'code_not_found', status: 404 };
  const referrerId = String(owner.user_id);
  if (referrerId === refereeId) return { error: 'self_referral', status: 400 };

  db.run(
    'INSERT INTO referrals (referrer_id, referee_id, code, status, reward_coins, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [referrerId, refereeId, code, 'pending', REFERRER_REWARD_COINS, nowIso()],
  );
  // GPay-style: redeeming a friend's referral code connects both players as friends.
  upsertAcceptedFriendship(db, referrerId, refereeId);
  return {
    ok: true,
    referrerId,
    code,
    rewardCoins: REFEREE_REWARD_COINS,
    referrerRewardCoins: REFERRER_REWARD_COINS,
    refereeRewardCoins: REFEREE_REWARD_COINS,
  };
}

function qualifyReferral(db, refereeId) {
  if (!refereeId) return { ok: false, updated: false };
  const row = first(db, 'SELECT id, status FROM referrals WHERE referee_id = ?', [refereeId]);
  if (!row || row.status !== 'pending') return { ok: true, updated: false };
  db.run('UPDATE referrals SET status = ?, qualified_at = ? WHERE id = ?', [
    'qualified',
    nowIso(),
    row.id,
  ]);
  return { ok: true, updated: true, referralId: Number(row.id) };
}

function claimReferralReward(db, userId, referralId) {
  const row = first(db, 'SELECT * FROM referrals WHERE id = ?', [Number(referralId)]);
  if (!row) return { error: 'not_found', status: 404 };
  const isReferrer = String(row.referrer_id) === userId;
  const isReferee = String(row.referee_id) === userId;
  if (!isReferrer && !isReferee) return { error: 'forbidden', status: 403 };
  if (String(row.status) === 'pending') return { error: 'not_qualified', status: 409 };

  const field = isReferrer ? 'referrer_rewarded' : 'referee_rewarded';
  if (Number(row[field]) === 1) return { error: 'already_claimed', status: 409 };

  const nextReferrerRewarded = isReferrer ? 1 : Number(row.referrer_rewarded);
  const nextRefereeRewarded = isReferee ? 1 : Number(row.referee_rewarded);
  const bothClaimed = nextReferrerRewarded === 1 && nextRefereeRewarded === 1;
  const stamp = nowIso();

  db.run(
    `UPDATE referrals
        SET referrer_rewarded = ?,
            referee_rewarded = ?,
            status = ?,
            rewarded_at = COALESCE(rewarded_at, ?)
      WHERE id = ?`,
    [
      nextReferrerRewarded,
      nextRefereeRewarded,
      bothClaimed ? 'rewarded' : String(row.status),
      bothClaimed ? stamp : null,
      row.id,
    ],
  );

  return {
    ok: true,
    claimKey: `${row.id}:${isReferrer ? 'referrer' : 'referee'}`,
    coins: isReferrer ? REFERRER_REWARD_COINS : REFEREE_REWARD_COINS,
  };
}

function onlineSet(live) {
  const online = new Set();
  if (!live) return online;
  for (const presence of live.values()) {
    if (presence?.userId) online.add(String(presence.userId));
  }
  return online;
}

function registerSocial(app, { getDb, save, io, live, getPublicOrigin }) {
  function requireDb(res) {
    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'storage' });
      return null;
    }
    return db;
  }

  app.get('/api/friends', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const userId = String(req.query.userId || '').trim();
    if (!userExists(db, userId)) {
      res.json({ friends: [], incoming: [], outgoing: [] });
      return;
    }
    res.json(getFriendsPayload(db, userId, onlineSet(live)));
  });

  app.get('/api/friends/search', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const userId = String(req.query.userId || '').trim();
    const q = String(req.query.q || '').trim();
    if (!userExists(db, userId)) {
      res.json({ users: [] });
      return;
    }
    res.json({ users: searchUsers(db, userId, q, onlineSet(live)) });
  });

  app.post('/api/friends/request', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const result = sendFriendRequest(
      db,
      String(req.body?.fromUserId || '').trim(),
      String(req.body?.toUserId || '').trim(),
    );
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    save();
    res.json(result);
  });

  app.post('/api/friends/respond', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const result = respondFriendRequest(
      db,
      String(req.body?.userId || '').trim(),
      String(req.body?.otherUserId || '').trim(),
      String(req.body?.action || '').trim(),
    );
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    save();
    res.json(result);
  });

  app.delete('/api/friends/invites/:inviteId', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const userId = String(req.query.userId || '').trim();
    const inviteId = Number(req.params.inviteId);
    if (!userId || !Number.isInteger(inviteId)) {
      res.status(400).json({ error: 'invalid' });
      return;
    }
    db.run('DELETE FROM invites WHERE id = ? AND to_user_id = ?', [inviteId, userId]);
    save();
    res.json({ ok: true });
  });

  app.delete('/api/friends/:friendId', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const userId = String(req.query.userId || '').trim();
    const result = respondFriendRequest(db, userId, String(req.params.friendId || '').trim(), 'remove');
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    save();
    res.json(result);
  });

  app.post('/api/friends/invite', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const fromUserId = String(req.body?.fromUserId || '').trim();
    const toUserId = String(req.body?.toUserId || '').trim();
    const sender = userExists(db, fromUserId);
    const receiver = userExists(db, toUserId);
    if (!sender || !receiver || fromUserId === toUserId) {
      res.status(400).json({ error: 'user' });
      return;
    }
    const [left, right] = canonicalPair(fromUserId, toUserId);
    const friendship = first(
      db,
      'SELECT status FROM friendships WHERE user_id = ? AND friend_id = ?',
      [left, right],
    );
    if (friendship?.status !== 'accepted') {
      res.status(403).json({ error: 'not_friends' });
      return;
    }
    const code = String(req.body?.code || '').trim().toUpperCase() || `F${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const fromName = displayName(sender);
    let delivered = 0;
    if (live && io) {
      for (const [socketId, presence] of live.entries()) {
        if (presence.userId !== toUserId) continue;
        io.to(socketId).emit('invite', { code, from: fromName });
        delivered = 1;
      }
    }
    db.run('INSERT INTO invites (to_user_id, from_name, code, delivered) VALUES (?, ?, ?, ?)', [
      toUserId,
      fromName,
      code,
      delivered,
    ]);
    save();
    res.json({ ok: true, code, delivered: Boolean(delivered) });
  });

  app.get('/api/referrals/me', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const userId = String(req.query.userId || '').trim();
    if (!userExists(db, userId)) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    const payload = getReferralSummary(db, userId, getPublicOrigin());
    save();
    res.json(payload);
  });

  app.post('/api/referrals/apply', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const result = applyReferralCode(
      db,
      String(req.body?.userId || '').trim(),
      String(req.body?.code || '').trim(),
    );
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    save();
    res.json(result);
  });

  app.post('/api/referrals/qualify', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const result = qualifyReferral(db, String(req.body?.userId || '').trim());
    if (result.updated) save();
    res.json(result);
  });

  app.post('/api/referrals/claim', (req, res) => {
    const db = requireDb(res);
    if (!db) return;
    const result = claimReferralReward(
      db,
      String(req.body?.userId || '').trim(),
      Number(req.body?.referralId),
    );
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    save();
    res.json(result);
  });
}

module.exports = {
  REFERRAL_REWARD_COINS,
  REFERRER_REWARD_COINS,
  REFEREE_REWARD_COINS,
  normalizeReferralCode,
  ensureReferralCode,
  getPendingMatchInvites,
  getFriendsPayload,
  searchUsers,
  sendFriendRequest,
  respondFriendRequest,
  getReferralSummary,
  applyReferralCode,
  qualifyReferral,
  claimReferralReward,
  registerSocial,
};
