import assert from 'node:assert/strict';

import {
  applyDailyLogin,
  applyGameClear,
  buyEraser,
  claimDailyLeaderboardPrompt,
  claimDailyGift,
  claimMultiplayerInterstitialOpportunity,
  coinBalance,
  consumeEraser,
  creditReferralCoins,
  dailyChallengeReward,
  grantMatchAdCoins,
  grantSignupCoins,
  patchProgress,
  readProgress,
  recordGameClear,
  resetProgress,
  settleMatchEntry,
  settleMatchPayout,
  type Progress,
} from './progress';

function fresh(): Progress {
  return {
    lv: 1,
    hints: 3,
    erasers: 3,
    coins: 120,
    streak: 1,
    loginOn: '',
    playedOn: '',
    leaderboardPromptOn: '',
    streakOn: '',
    theme: 'paper',
    holidayTheme: 'off',
    stars: {},
    snd: true,
    hap: true,
    col: false,
    rem: false,
    daily: '',
    dailyDone: [],
    claimed: '',
    multiplayerCompletedMatches: 0,
    multiplayerInterstitialAt: 0,
    referralClaims: [],
  };
}

const day1 = new Date(2026, 9, 1, 12);
const day2 = new Date(2026, 9, 2, 12);
const day4 = new Date(2026, 9, 4, 12);

resetProgress();
assert.equal(claimDailyLeaderboardPrompt(day1), true);
assert.equal(claimDailyLeaderboardPrompt(day1), false);
assert.equal(claimDailyLeaderboardPrompt(day2), true);
resetProgress();

const dailyReward = dailyChallengeReward(fresh(), day1);
assert.equal(dailyReward?.coinsEarned, 100);
assert.equal(dailyReward?.hints, 4);
assert.equal(dailyChallengeReward(fresh(), day1, 70)?.coinsEarned, 70);
assert.equal(dailyChallengeReward({ ...fresh(), dailyDone: [day1.toDateString()] }, day1), null);

let progress = fresh();
assert.equal(progress.streak, 1);
resetProgress();
assert.equal(readProgress().holidayTheme, 'off');
patchProgress({ holidayTheme: 'christmas' });
assert.equal(readProgress().holidayTheme, 'christmas');
patchProgress({ holidayTheme: 'newYear' });
assert.equal(readProgress().holidayTheme, 'newYear');
resetProgress();

progress = applyDailyLogin(progress, day1);
assert.equal(progress.streak, 1);
assert.equal(progress.streakOn, '');

progress = applyGameClear(progress, day1);
assert.equal(progress.streak, 1);
assert.equal(progress.streakOn, day1.toDateString());

progress = applyGameClear(progress, day1);
assert.equal(progress.streak, 1);

progress = applyDailyLogin(progress, day2);
assert.equal(progress.streak, 1);

progress = applyGameClear(progress, day2);
assert.equal(progress.streak, 2);

progress = applyDailyLogin(progress, day4);
assert.equal(progress.streak, 1);

progress = applyGameClear(progress, day4);
assert.equal(progress.streak, 1);
assert.equal(progress.streakOn, day4.toDateString());

const playedOnly = applyGameClear(fresh(), day1);
assert.equal(playedOnly.streak, 1);
assert.equal(playedOnly.streakOn, '');

resetProgress();
const wonWithoutOpen = recordGameClear(day1);
assert.equal(wonWithoutOpen.streakCredited, true);
assert.equal(wonWithoutOpen.streak, 1);
assert.equal(recordGameClear(day1).streakCredited, false);

resetProgress();
assert.equal(coinBalance(), 0);
assert.equal(consumeEraser(), true);
assert.equal(consumeEraser(), true);
assert.equal(consumeEraser(), true);
assert.equal(consumeEraser(), false);
assert.equal(buyEraser(), false);
grantSignupCoins('ada');
assert.equal(coinBalance(), 500);
assert.equal(buyEraser(), true);
assert.equal(coinBalance(), 470);
assert.equal(consumeEraser(), true);
assert.equal(buyEraser(), true);
assert.equal(coinBalance(), 440);
resetProgress();
grantSignupCoins('ada');
assert.equal(coinBalance(), 500);
assert.equal(settleMatchEntry('room:1'), 'spent');
assert.equal(coinBalance(), 450);
assert.equal(settleMatchEntry('room:1'), 'already');
assert.equal(coinBalance(), 450);
assert.equal(settleMatchPayout('room:1', 'win'), true);
assert.equal(coinBalance(), 500);
assert.equal(settleMatchPayout('room:1', 'win'), false);

resetProgress();
for (let match = 1; match <= 9; match += 1) {
  assert.equal(settleMatchPayout(`frequency:${match}`, 'win'), true);
  assert.equal(claimMultiplayerInterstitialOpportunity(), false);
}
assert.equal(settleMatchPayout('frequency:10', 'win'), true);
assert.equal(claimMultiplayerInterstitialOpportunity(), true);
assert.equal(claimMultiplayerInterstitialOpportunity(), false);
for (let match = 11; match <= 12; match += 1) {
  assert.equal(settleMatchPayout(`frequency:${match}`, 'draw'), true);
  assert.equal(claimMultiplayerInterstitialOpportunity(), false);
}
assert.equal(settleMatchPayout('frequency:13', 'lose'), true);
assert.equal(claimMultiplayerInterstitialOpportunity(), true);
assert.equal(claimMultiplayerInterstitialOpportunity(), false);

resetProgress();
grantSignupCoins('bea');
assert.equal(settleMatchEntry('room:2'), 'spent');
assert.equal(settleMatchPayout('room:2', 'lose'), true);
assert.equal(coinBalance(), 450);

resetProgress();
grantSignupCoins('cy');
assert.equal(settleMatchEntry('room:3'), 'spent');
assert.equal(settleMatchPayout('room:3', 'draw'), true);
assert.equal(coinBalance(), 500);

resetProgress();
assert.equal(settleMatchEntry('poor'), 'short');
assert.equal(coinBalance(), 0);
grantMatchAdCoins();
assert.equal(coinBalance(), 50);

resetProgress();
assert.equal(claimDailyGift('Mon'), true);
assert.equal(coinBalance(), 200);
assert.equal(claimDailyGift('Mon'), false);
assert.equal(coinBalance(), 200);
assert.equal(claimDailyGift('Tue'), true);
assert.equal(coinBalance(), 400);

resetProgress();
assert.equal(creditReferralCoins('1:referrer', 100), true);
assert.equal(coinBalance(), 100);
assert.equal(creditReferralCoins('1:referrer', 100), false);
assert.equal(coinBalance(), 100);
assert.equal(creditReferralCoins('2:referee', 100), true);
assert.equal(coinBalance(), 200);

let week = fresh();
week = { ...week, coins: 0 };
for (let day = 1; day <= 14; day += 1) {
  const date = new Date(2026, 9, day, 12);
  week = applyDailyLogin(week, date);
  week = applyGameClear(week, date);
  if (day === 7) assert.equal(week.coins, 100);
  if (day === 8) assert.equal(week.coins, 100);
}
assert.equal(week.streak, 14);
assert.equal(week.coins, 200);
week = applyGameClear(week, new Date(2026, 9, 14, 18));
assert.equal(week.coins, 200);

console.log('streak ok');
