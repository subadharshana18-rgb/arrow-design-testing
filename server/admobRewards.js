const { createPublicKey, randomBytes, verify } = require('node:crypto');
const { Buffer } = require('node:buffer');

const VERIFIER_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
const VERIFIER_KEYS_TTL_MS = 23 * 60 * 60 * 1000;
const REWARD_SESSION_TTL_MS = 30 * 60 * 1000;
const MATCH_AD_REWARD_COINS = 50;

let verifierKeysCache = null;

function row(db, sql, values) {
  const statement = db.prepare(sql);
  statement.bind(values);
  try {
    return statement.step() ? statement.getAsObject() : null;
  } finally {
    statement.free();
  }
}

function createRewardSession(db, now = Date.now()) {
  const nonce = randomBytes(32).toString('base64url');
  db.run('DELETE FROM admob_reward_sessions WHERE expires_at <= ?', [now]);
  db.run(
    `INSERT INTO admob_reward_sessions (nonce, status, created_at, expires_at)
     VALUES (?, 'pending', ?, ?)`,
    [nonce, now, now + REWARD_SESSION_TTL_MS],
  );
  return nonce;
}

function rewardSessionStatus(db, nonce, now = Date.now()) {
  const session = row(
    db,
    'SELECT status, expires_at FROM admob_reward_sessions WHERE nonce = ?',
    [nonce],
  );
  if (!session) return null;
  if (Number(session.expires_at) <= now) return { status: 'expired' };
  return { status: String(session.status) };
}

function claimReward(db, nonce, now = Date.now()) {
  const session = row(
    db,
    'SELECT status, expires_at FROM admob_reward_sessions WHERE nonce = ?',
    [nonce],
  );
  if (!session) return null;
  if (Number(session.expires_at) <= now) return { status: 'expired' };
  if (session.status === 'pending') return { status: 'pending' };

  if (session.status === 'earned') {
    db.run(
      `UPDATE admob_reward_sessions
       SET status = 'claimed', claimed_at = ?
       WHERE nonce = ? AND status = 'earned'`,
      [now, nonce],
    );
  }
  return { status: 'claimed', coins: MATCH_AD_REWARD_COINS };
}

function recordVerifiedReward(db, params, expectedAdUnit, now = Date.now()) {
  const nonce = params.get('custom_data') || '';
  const transactionId = params.get('transaction_id') || '';
  const adUnit = params.get('ad_unit') || '';
  if (adUnit !== expectedAdUnit || !transactionId || !/^[A-Za-z0-9_-]{43}$/.test(nonce)) {
    return false;
  }

  const existingTransaction = row(
    db,
    'SELECT nonce FROM admob_reward_sessions WHERE transaction_id = ?',
    [transactionId],
  );
  if (existingTransaction) return existingTransaction.nonce === nonce;

  const session = row(
    db,
    'SELECT status, expires_at FROM admob_reward_sessions WHERE nonce = ?',
    [nonce],
  );
  if (
    !session ||
    session.status !== 'pending' ||
    Number(session.expires_at) <= now
  ) {
    return false;
  }

  db.run(
    `UPDATE admob_reward_sessions
     SET status = 'earned', transaction_id = ?, earned_at = ?
     WHERE nonce = ? AND status = 'pending'`,
    [transactionId, now, nonce],
  );
  return true;
}

function parseCallbackUrl(rawUrl) {
  const queryStart = rawUrl.indexOf('?');
  if (queryStart < 0) throw new Error('SSV callback has no query string.');
  const query = rawUrl.slice(queryStart + 1);
  const signatureMarker = query.lastIndexOf('&signature=');
  const keyIdMarker = query.lastIndexOf('&key_id=');
  if (signatureMarker < 0 || keyIdMarker <= signatureMarker) {
    throw new Error('SSV callback signature parameters are missing or out of order.');
  }

  const signature = new URLSearchParams(query).get('signature');
  const keyIdText = query.slice(keyIdMarker + '&key_id='.length);
  const keyId = Number(keyIdText);
  if (!signature || !Number.isSafeInteger(keyId) || keyId < 1) {
    throw new Error('SSV callback signature parameters are invalid.');
  }

  return {
    signedContent: query.slice(0, signatureMarker),
    signature,
    keyId,
    params: new URLSearchParams(query),
  };
}

async function fetchVerifierKeys(fetchImpl) {
  const response = await fetchImpl(VERIFIER_KEYS_URL, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`AdMob key server returned HTTP ${response.status}.`);
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) {
    throw new Error('AdMob key server returned no verification keys.');
  }
  return new Map(
    body.keys.map((item) => [Number(item.keyId), createPublicKey(item.pem)]),
  );
}

async function verifierKeys(fetchImpl, now, forceRefresh = false) {
  if (
    !forceRefresh &&
    verifierKeysCache &&
    verifierKeysCache.expiresAt > now
  ) {
    return verifierKeysCache.keys;
  }
  const keys = await fetchVerifierKeys(fetchImpl);
  verifierKeysCache = { keys, expiresAt: now + VERIFIER_KEYS_TTL_MS };
  return keys;
}

async function verifyAdMobSsvCallback(rawUrl, options = {}) {
  const { signedContent, signature, keyId, params } = parseCallbackUrl(rawUrl);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const now = options.now ?? Date.now();
  let keys = options.publicKeys || await verifierKeys(fetchImpl, now);
  let publicKey = keys.get(keyId);
  if (!publicKey && !options.publicKeys) {
    keys = await verifierKeys(fetchImpl, now, true);
    publicKey = keys.get(keyId);
  }
  if (!publicKey) throw new Error(`AdMob verification key ${keyId} was not found.`);

  const signatureBytes = Buffer.from(
    signature.replace(/-/g, '+').replace(/_/g, '/'),
    'base64',
  );
  const isValid = verify(
    'sha256',
    Buffer.from(signedContent, 'utf8'),
    publicKey,
    signatureBytes,
  );
  if (!isValid) throw new Error('AdMob SSV signature is invalid.');
  return params;
}

module.exports = {
  MATCH_AD_REWARD_COINS,
  claimReward,
  createRewardSession,
  parseCallbackUrl,
  recordVerifiedReward,
  rewardSessionStatus,
  verifyAdMobSsvCallback,
};
