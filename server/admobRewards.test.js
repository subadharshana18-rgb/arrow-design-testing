const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { Buffer } = require('node:buffer');
const initSqlJs = require('sql.js');
const {
  claimReward,
  createRewardSession,
  parseCallbackUrl,
  recordVerifiedReward,
  rewardSessionStatus,
  verifyAdMobSsvCallback,
} = require('./admobRewards');

async function main() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE admob_reward_sessions (
      nonce TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      transaction_id TEXT UNIQUE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      earned_at INTEGER,
      claimed_at INTEGER
    )
  `);

  const now = 1_700_000_000_000;
  const nonce = createRewardSession(db, now);
  assert.match(nonce, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(rewardSessionStatus(db, nonce, now), { status: 'pending' });
  assert.deepEqual(claimReward(db, nonce, now), { status: 'pending' });

  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const signedContent =
    'ad_unit=4189677275' +
    `&custom_data=${nonce}&transaction_id=transaction-1`;
  const signature = sign('sha256', Buffer.from(signedContent), privateKey).toString('base64url');
  const callbackUrl = `/api/admob/ssv?${signedContent}&signature=${signature}&key_id=7`;
  const verified = await verifyAdMobSsvCallback(callbackUrl, {
    now,
    publicKeys: new Map([[7, publicKey]]),
  });
  assert.equal(recordVerifiedReward(
    db,
    verified,
    '4189677275',
    now,
  ), true);
  assert.deepEqual(claimReward(db, nonce, now), { status: 'claimed', coins: 50 });
  assert.deepEqual(claimReward(db, nonce, now), { status: 'claimed', coins: 50 });
  assert.equal(recordVerifiedReward(
    db,
    verified,
    '4189677275',
    now,
  ), true, 'Google callback retries are idempotent');

  const secondNonce = createRewardSession(db, now);
  const reusedTransaction = new URLSearchParams(signedContent);
  reusedTransaction.set('custom_data', secondNonce);
  assert.equal(recordVerifiedReward(db, reusedTransaction, '4189677275', now), false);

  const invalidNonce = new URLSearchParams(signedContent);
  invalidNonce.set('custom_data', 'not-a-nonce');
  invalidNonce.set('transaction_id', 'transaction-2');
  assert.equal(recordVerifiedReward(db, invalidNonce, '4189677275', now), false);

  const tamperedUrl = callbackUrl.replace('transaction-1', 'transaction-2');
  await assert.rejects(
    verifyAdMobSsvCallback(tamperedUrl, {
      now,
      publicKeys: new Map([[7, publicKey]]),
    }),
    /signature is invalid/,
  );
  assert.equal(parseCallbackUrl(callbackUrl).keyId, 7);

  const invalidUnit = new URLSearchParams(signedContent);
  invalidUnit.set('ad_unit', 'wrong-unit');
  assert.equal(
    recordVerifiedReward(db, invalidUnit, '4189677275', now),
    false,
  );

  const expiredNonce = createRewardSession(db, now);
  assert.deepEqual(rewardSessionStatus(db, expiredNonce, now + 31 * 60 * 1000), {
    status: 'expired',
  });
  assert.deepEqual(claimReward(db, expiredNonce, now + 31 * 60 * 1000), {
    status: 'expired',
  });

  db.close();
  console.log('server AdMob reward tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
