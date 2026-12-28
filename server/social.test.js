const assert = require('node:assert/strict');
const fs = require('node:fs');
const initSqlJs = require('sql.js');
const {
  REFERRER_REWARD_COINS,
  REFEREE_REWARD_COINS,
  applyReferralCode,
  claimReferralReward,
  ensureReferralCode,
  getFriendsPayload,
  getReferralSummary,
  qualifyReferral,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
} = require('./social');

async function main() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(fs.readFileSync(require.resolve('./schema.sql'), 'utf8'));

  db.run("INSERT INTO users (id, name, is_guest) VALUES ('G-AAAA22', 'Guest', 1)");
  db.run("INSERT INTO users (id, name, is_guest) VALUES ('G-BBBB33', 'Guest', 1)");
  db.run(
    "INSERT INTO users (id, name, email, password_salt, password_hash, is_guest) VALUES ('u-carol', 'Carol_Play', 'carol@example.com', 'salt', 'hash', 0)",
  );

  // 1. Search excludes self and finds other players.
  const search = searchUsers(db, 'G-AAAA22', 'carol', new Set(['u-carol']));
  assert.equal(search.length, 1);
  assert.equal(search[0].id, 'u-carol');
  assert.equal(search[0].online, true);
  assert.equal(search[0].relation, 'none');

  // Guest label format ("Guest G-BBBB33") must also match.
  const guestLabelSearch = searchUsers(db, 'G-AAAA22', 'Guest G-BBBB33');
  assert.equal(guestLabelSearch.length, 1);
  assert.equal(guestLabelSearch[0].id, 'G-BBBB33');

  // 2. Friend request lifecycle: send -> incoming/outgoing -> accept -> remove.
  assert.equal(sendFriendRequest(db, 'G-AAAA22', 'G-AAAA22').error, 'self');
  assert.deepEqual(sendFriendRequest(db, 'G-AAAA22', 'u-carol'), { ok: true, relation: 'outgoing' });
  assert.equal(sendFriendRequest(db, 'G-AAAA22', 'u-carol').error, 'already_requested');
  assert.equal(getFriendsPayload(db, 'u-carol').incoming.length, 1);
  assert.equal(getFriendsPayload(db, 'G-AAAA22').outgoing.length, 1);
  assert.equal(respondFriendRequest(db, 'G-AAAA22', 'u-carol', 'accept').error, 'cannot_accept_own');
  assert.deepEqual(respondFriendRequest(db, 'u-carol', 'G-AAAA22', 'accept'), {
    ok: true,
    status: 'accepted',
  });
  assert.equal(getFriendsPayload(db, 'G-AAAA22', new Set(['u-carol'])).friends[0].online, true);
  assert.equal(getFriendsPayload(db, 'u-carol').friends.length, 1);
  assert.deepEqual(respondFriendRequest(db, 'G-AAAA22', 'u-carol', 'remove'), {
    ok: true,
    status: 'removed',
  });
  assert.equal(getFriendsPayload(db, 'G-AAAA22').friends.length, 0);

  // 2b. Match invites show up inside Requests payload (using existing invites table).
  db.run(
    "INSERT INTO invites (to_user_id, from_name, code, delivered) VALUES ('G-AAAA22', 'Carol_Play', 'AB2K', 0)",
  );
  const withInvite = getFriendsPayload(db, 'G-AAAA22');
  assert.equal(withInvite.matchInvites.length, 1);
  assert.equal(withInvite.matchInvites[0].fromName, 'Carol_Play');
  assert.equal(withInvite.matchInvites[0].code, 'AB2K');

  // 3. Referral code uniqueness & validation.
  const carolCode = ensureReferralCode(db, 'u-carol');
  assert.match(carolCode, /^DD-[A-Z0-9]{6}$/);
  assert.equal(ensureReferralCode(db, 'u-carol'), carolCode);

  assert.equal(applyReferralCode(db, 'u-carol', carolCode).error, 'self_referral');
  assert.equal(applyReferralCode(db, 'G-BBBB33', 'BAD').error, 'invalid_code');
  assert.equal(applyReferralCode(db, 'G-BBBB33', 'DD-ZZZZZZ').error, 'code_not_found');

  // 4. Applying valid code auto-adds both users as accepted friends.
  const applied = applyReferralCode(db, 'G-BBBB33', carolCode);
  assert.equal(applied.ok, true);
  assert.equal(applied.rewardCoins, REFEREE_REWARD_COINS);
  assert.equal(applied.referrerRewardCoins, REFERRER_REWARD_COINS);
  assert.equal(applied.refereeRewardCoins, REFEREE_REWARD_COINS);
  assert.equal(applyReferralCode(db, 'G-BBBB33', carolCode).error, 'already_referred');
  assert.equal(getFriendsPayload(db, 'u-carol').friends.some((f) => f.id === 'G-BBBB33'), true);

  // 5. Reward cannot be claimed until referee qualifies (completes 1st game).
  const beforeSummary = getReferralSummary(db, 'u-carol', 'https://example.com');
  assert.equal(beforeSummary.invited.length, 1);
  assert.equal(beforeSummary.invited[0].status, 'pending');
  assert.equal(beforeSummary.invited[0].canClaim, false);
  const referralId = beforeSummary.invited[0].id;
  assert.equal(claimReferralReward(db, 'u-carol', referralId).error, 'not_qualified');

  // 6. Qualify after first game -> sharer gets 500 coins, receiver gets 100 coins (once each).
  const qualified = qualifyReferral(db, 'G-BBBB33');
  assert.equal(qualified.updated, true);
  assert.equal(qualifyReferral(db, 'G-BBBB33').updated, false);

  const carolClaim = claimReferralReward(db, 'u-carol', referralId);
  assert.equal(carolClaim.ok, true);
  assert.equal(carolClaim.coins, 500);
  assert.equal(claimReferralReward(db, 'u-carol', referralId).error, 'already_claimed');

  const bobClaim = claimReferralReward(db, 'G-BBBB33', referralId);
  assert.equal(bobClaim.ok, true);
  assert.equal(bobClaim.coins, 100);
  assert.equal(claimReferralReward(db, 'G-BBBB33', referralId).error, 'already_claimed');

  const afterSummary = getReferralSummary(db, 'u-carol', 'https://example.com');
  assert.equal(afterSummary.stats.totalCoinsEarned, 500);
  assert.equal(afterSummary.referrerRewardCoins, 500);
  assert.equal(afterSummary.refereeRewardCoins, 100);
  assert.equal(afterSummary.invited[0].status, 'rewarded');
  assert.equal(afterSummary.invited[0].rewarded, true);

  db.close();
  console.log('social friends & referral tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
