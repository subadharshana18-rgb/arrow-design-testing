import { useSyncExternalStore } from 'react';

import { DAILY_BLITZ_THEME_LIST, type DailyBlitzThemeId } from './game/dailyBlitz';

export type ThemeName = 'paper' | 'ink' | 'sage';
export type DailyBlitzThemeChoice = 'off' | 'auto' | DailyBlitzThemeId;
export type HolidayTheme = 'off' | 'christmas' | 'newYear';

const VALID_DAILY_BLITZ_THEMES = new Set<string>([
  'off',
  'auto',
  ...DAILY_BLITZ_THEME_LIST.map((t) => t.id),
]);

export type Progress = {
  lv: number;
  hints: number;
  erasers: number;
  coins: number;
  streak: number;
  /** Last calendar day the player opened the app. */
  loginOn: string;
  /** Last calendar day the player finished a game. */
  playedOn: string;
  /** Last calendar day the leaderboard was opened after a completed online match. */
  leaderboardPromptOn: string;
  /** Last calendar day the streak was counted. */
  streakOn: string;
  theme: ThemeName;
  dailyBlitzTheme?: DailyBlitzThemeChoice;
  holidayTheme: HolidayTheme;
  stars: Record<string, number>;
  snd: boolean;
  hap: boolean;
  col: boolean;
  rem: boolean;
  /** Meadow / Forest / etc. on solo levels 29+ (banner, stage, board tint). */
  worldTheme: boolean;
  /** Faint exit-path grid lines on the solo board (toggle bottom-left in game). */
  pathGuides: boolean;
  daily: string;
  /** Calendar days the daily puzzle was actually cleared, as Date.toDateString(). */
  dailyDone: string[];
  /** Calendar day this player first registered or started as a guest. */
  joinedOn: string;
  claimed: string;
  /** Account ids that already received the registration coins. */
  signupBonusIds: string[];
  /** Online matches that already paid the 50 coin entry. */
  matchStakes: string[];
  /** Online matches that already received a result payout. */
  matchPayouts: string[];
  /** Number of completed multiplayer matches on this account. */
  multiplayerCompletedMatches: number;
  /** Completed-match count when the last multiplayer interstitial was attempted. */
  multiplayerInterstitialAt: number;
  /** Referral reward claim keys already credited to this account's coin balance. */
  referralClaims: string[];
};

const LEGACY_KEY = 'arrows_app';
const USER_PREFIX = 'arrows_user:';

const initial: Progress = {
  lv: 1,
  hints: 3,
  erasers: 3,
  coins: 0,
  streak: 1,
  loginOn: '',
  playedOn: '',
  leaderboardPromptOn: '',
  streakOn: '',
  theme: 'paper',
  dailyBlitzTheme: 'off',
  holidayTheme: 'off',
  stars: {},
  snd: true,
  hap: true,
  col: false,
  rem: false,
  worldTheme: true,
  pathGuides: false,
  daily: '',
  dailyDone: [],
  joinedOn: '',
  claimed: '',
  signupBonusIds: [],
  matchStakes: [],
  matchPayouts: [],
  multiplayerCompletedMatches: 0,
  multiplayerInterstitialAt: 0,
  referralClaims: [],
};

function blank(): Progress {
  return {
    ...initial,
    stars: {},
    signupBonusIds: [],
    matchStakes: [],
    matchPayouts: [],
    dailyDone: [],
    referralClaims: [],
  };
}

function hydrate(saved: Partial<Progress> | null): Progress {
  if (!saved) return blank();
  const next = { ...initial, ...saved, stars: saved.stars ?? {} };
  if (next.theme !== 'paper' && next.theme !== 'ink' && next.theme !== 'sage') {
    next.theme = initial.theme;
  }
  if (typeof saved.dailyBlitzTheme !== 'string' || !VALID_DAILY_BLITZ_THEMES.has(saved.dailyBlitzTheme)) {
    next.dailyBlitzTheme = initial.dailyBlitzTheme;
  }
  if (typeof saved.leaderboardPromptOn !== 'string') next.leaderboardPromptOn = '';
  next.holidayTheme =
    saved.holidayTheme === 'christmas' || saved.holidayTheme === 'newYear' ? saved.holidayTheme : 'off';
  next.erasers =
    typeof saved.erasers === 'number' && Number.isInteger(saved.erasers)
      ? Math.max(0, saved.erasers)
      : initial.erasers;
  next.signupBonusIds = Array.isArray(saved.signupBonusIds) ? saved.signupBonusIds.filter((id) => typeof id === 'string' && id) : [];
  next.matchStakes = Array.isArray(saved.matchStakes) ? saved.matchStakes : [];
  next.matchPayouts = Array.isArray(saved.matchPayouts) ? saved.matchPayouts : [];
  next.multiplayerCompletedMatches =
    typeof saved.multiplayerCompletedMatches === 'number' && Number.isInteger(saved.multiplayerCompletedMatches)
      ? Math.max(0, saved.multiplayerCompletedMatches)
      : initial.multiplayerCompletedMatches;
  next.multiplayerInterstitialAt =
    typeof saved.multiplayerInterstitialAt === 'number' && Number.isInteger(saved.multiplayerInterstitialAt)
      ? Math.max(0, Math.min(saved.multiplayerInterstitialAt, next.multiplayerCompletedMatches))
      : initial.multiplayerInterstitialAt;
  next.dailyDone = Array.isArray(saved.dailyDone) ? saved.dailyDone.filter((day) => typeof day === 'string') : [];
  next.referralClaims = Array.isArray(saved.referralClaims)
    ? saved.referralClaims.filter((key) => typeof key === 'string' && key)
    : [];
  if (typeof saved.daily === 'string' && saved.daily && !next.dailyDone.includes(saved.daily)) {
    next.dailyDone = [...next.dailyDone, saved.daily];
  }
  if (typeof saved.joinedOn !== 'string') next.joinedOn = '';
  if (!next.streakOn) next.streak = 1;
  if (next.streak < 1) next.streak = 1;
  if (typeof saved.worldTheme !== 'boolean') next.worldTheme = initial.worldTheme;
  if (typeof saved.pathGuides !== 'boolean') next.pathGuides = initial.pathGuides;
  return next;
}

function userKey(userId: string) {
  return `${USER_PREFIX}${userId}`;
}

function parseStored(raw: string | null): Partial<Progress> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Progress>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function progressFileName(key: string) {
  return `progress-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
}

function deviceFile(key: string) {
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(Paths.document, progressFileName(key));
}

function readDevice(key: string): string | null {
  try {
    const file = deviceFile(key);
    if (!file.exists) return null;
    return file.textSync();
  } catch {
    return null;
  }
}

function writeDevice(key: string, value: string) {
  try {
    const file = deviceFile(key);
    if (!file.exists) file.create();
    file.write(value);
  } catch {
    /* The in-memory save still applies for this session. */
  }
}

function removeDevice(key: string) {
  try {
    const file = deviceFile(key);
    if (file.exists) file.delete();
  } catch {
    /* ignore a missing file */
  }
}

function readStorage(key: string): Partial<Progress> | null {
  if (typeof localStorage !== 'undefined') {
    try {
      return parseStored(localStorage.getItem(key));
    } catch {
      return null;
    }
  }
  return parseStored(readDevice(key));
}

function writeStorage(key: string, value: string) {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore private mode */
    }
    return;
  }
  writeDevice(key, value);
}

function removeStorage(key: string) {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore private mode */
    }
    return;
  }
  removeDevice(key);
}

/** Moves the old shared save onto the last account that used it, so a new signup cannot inherit it. */
function migrateLegacy() {
  const saved = readStorage(LEGACY_KEY);
  if (!saved) return;
  const ids = Array.isArray(saved.signupBonusIds) ? saved.signupBonusIds.filter((id) => typeof id === 'string' && id) : [];
  const owner = ids[ids.length - 1];
  if (!owner) return;
  if (!readStorage(userKey(owner))) writeStorage(userKey(owner), JSON.stringify(hydrate(saved)));
  if (readStorage(userKey(owner))) removeStorage(LEGACY_KEY);
}

const memory = new Map<string, Progress>();
let activeUserId: string | null = null;
let state: Progress = blank();
const listeners = new Set<() => void>();

function remember() {
  if (!activeUserId) return;
  memory.set(activeUserId, state);
  writeStorage(userKey(activeUserId), JSON.stringify(state));
}

function emit() {
  remember();
  listeners.forEach((listener) => listener());
}

function storedProgress(userId: string) {
  return readStorage(userKey(userId)) ?? memory.get(userId) ?? null;
}

/**
 * Loads this account's own level, coins, and puzzle calendar.
 * A brand-new account gets a clean save. The previous shared save is kept only for the account that already owned it.
 */
export function activateProgress(userId: string | null, options?: { adoptLegacy?: boolean }) {
  migrateLegacy();
  if (userId === activeUserId) return;
  remember();
  activeUserId = userId;
  if (!userId) {
    state = blank();
    listeners.forEach((listener) => listener());
    return;
  }
  const saved = storedProgress(userId);
  if (saved) state = hydrate(saved);
  else if (options?.adoptLegacy) {
    const legacy = readStorage(LEGACY_KEY);
    state = hydrate(legacy);
    remember();
    if (legacy && readStorage(userKey(userId))) removeStorage(LEGACY_KEY);
  } else {
    state = blank();
    remember();
  }
  listeners.forEach((listener) => listener());
}

/** Deletes one account's save. Other accounts on this device stay intact. */
export function clearUserProgress(userId: string) {
  memory.delete(userId);
  removeStorage(userKey(userId));
  if (activeUserId !== userId) return;
  activeUserId = null;
  state = blank();
  listeners.forEach((listener) => listener());
}

export function patchProgress(partial: Partial<Progress>) {
  state = { ...state, ...partial };
  emit();
}

export function resetProgress() {
  state = blank();
  emit();
}

export function todayKey(now = new Date()) {
  return now.toDateString();
}

function dayKey(now: Date, offset: number) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toDateString();
}

type StreakFields = Pick<Progress, 'streak' | 'loginOn' | 'playedOn' | 'streakOn'>;

function creditStreak(progress: Progress, now: Date): Progress {
  const today = todayKey(now);
  if (progress.loginOn !== today || progress.playedOn !== today || progress.streakOn === today) return progress;
  const continued = progress.streakOn === dayKey(now, -1);
  const streak = continued ? progress.streak + 1 : 1;
  const weekBonus = streak % 7 === 0 ? WEEK_BONUS_COINS : 0;
  return {
    ...progress,
    streak,
    streakOn: today,
    coins: progress.coins + weekBonus,
  };
}

/** Opening the app counts as the daily login. A missed day drops the streak back to 1. */
export function applyDailyLogin(progress: Progress, now = new Date()): Progress {
  const today = todayKey(now);
  const yesterday = dayKey(now, -1);
  let next = progress.loginOn === today ? progress : { ...progress, loginOn: today };
  if (next.streakOn && next.streakOn !== today && next.streakOn !== yesterday) {
    next = { ...next, streak: 1, streakOn: '' };
  }
  return creditStreak(next, now);
}

/** Finishing one game counts toward today's streak when the player also logged in today. */
export function applyGameClear(progress: Progress, now = new Date()): Progress {
  const today = todayKey(now);
  const next = progress.playedOn === today ? progress : { ...progress, playedOn: today };
  return creditStreak(next, now);
}

export function recordDailyLogin(now = new Date()) {
  patchProgress(applyDailyLogin(state, now));
}

export type GameClearResult = {
  streakCredited: boolean;
  streak: number;
  weekBonus: number;
};

export function recordGameClear(now = new Date()): GameClearResult {
  const today = todayKey(now);
  const coinsBefore = state.coins;
  const beforeStreakOn = state.streakOn;
  const next = applyGameClear(applyDailyLogin(state, now), now);
  patchProgress(next);
  const streakCredited = beforeStreakOn !== today && next.streakOn === today;
  const weekBonus = streakCredited ? Math.max(0, next.coins - coinsBefore) : 0;
  return { streakCredited, streak: next.streak, weekBonus };
}

export function claimDailyLeaderboardPrompt(now = new Date()) {
  const today = todayKey(now);
  if (state.leaderboardPromptOn === today) return false;
  patchProgress({ leaderboardPromptOn: today });
  return true;
}

export const SIGNUP_COINS = 500;
export const DAILY_GIFT_COINS = 200;
export const DAILY_CHALLENGE_COINS = 100;
/** Paid once each time the 7-day streak row fills. */
export const WEEK_BONUS_COINS = 100;
export const MATCH_ENTRY_COINS = 50;
export const MATCH_WIN_COINS = 50;
export const MATCH_DRAW_COINS = 50;
export const MATCH_AD_REWARD_COINS = 50;

export function dailyChallengeReward(
  progress: Progress,
  now = new Date(),
  coinsEarned = DAILY_CHALLENGE_COINS,
) {
  const day = todayKey(now);
  if (progress.dailyDone.includes(day)) return null;
  return {
    coinsEarned,
    daily: day,
    dailyDone: [...progress.dailyDone, day],
    hints: progress.hints + 1,
  };
}

export type MatchResult = 'win' | 'lose' | 'draw';

export function canAffordMatch(coins = state.coins) {
  return coins >= MATCH_ENTRY_COINS;
}

export function coinBalance() {
  return state.coins;
}

export function grantMatchAdCoins() {
  patchProgress({ coins: state.coins + MATCH_AD_REWARD_COINS });
}

export function creditReferralCoins(claimKey: string, amount: number): boolean {
  if (!claimKey || amount <= 0 || state.referralClaims.includes(claimKey)) return false;
  patchProgress({
    coins: state.coins + Math.floor(amount),
    referralClaims: [...state.referralClaims, claimKey].slice(-100),
  });
  return true;
}

export const ERASER_PRICE = 30;

export function buyEraser() {
  if (state.coins < ERASER_PRICE) return false;
  patchProgress({ coins: state.coins - ERASER_PRICE, erasers: state.erasers + 1 });
  return true;
}

export function consumeEraser() {
  if (state.erasers < 1) return false;
  patchProgress({ erasers: state.erasers - 1 });
  return true;
}

/** Remember the first day this player registered or started as a guest. */
export function markJoined(now = new Date()) {
  if (state.joinedOn) return;
  patchProgress({ joinedOn: todayKey(now) });
}

export function grantSignupCoins(userId: string) {
  if (!userId || state.signupBonusIds.includes(userId)) return;
  patchProgress({
    coins: state.coins + SIGNUP_COINS,
    signupBonusIds: [...state.signupBonusIds, userId],
  });
}

/** Daily gift is 200 coins, once per calendar day. */
export function claimDailyGift(today = todayKey()) {
  if (state.claimed === today) return false;
  patchProgress({
    claimed: today,
    coins: state.coins + DAILY_GIFT_COINS,
    hints: state.hints + 1,
  });
  return true;
}

export function settleMatchEntry(matchKey: string): 'spent' | 'already' | 'short' {
  if (state.matchStakes.includes(matchKey)) return 'already';
  if (state.coins < MATCH_ENTRY_COINS) return 'short';
  patchProgress({
    coins: state.coins - MATCH_ENTRY_COINS,
    matchStakes: [...state.matchStakes, matchKey].slice(-40),
  });
  return 'spent';
}

export function settleMatchPayout(matchKey: string, result: MatchResult) {
  if (state.matchPayouts.includes(matchKey)) return false;
  const gain = result === 'win' ? MATCH_WIN_COINS : result === 'draw' ? MATCH_DRAW_COINS : 0;
  patchProgress({
    coins: state.coins + gain,
    matchPayouts: [...state.matchPayouts, matchKey].slice(-40),
    multiplayerCompletedMatches: state.multiplayerCompletedMatches + 1,
  });
  return true;
}

export function claimMultiplayerInterstitialOpportunity() {
  const completed = state.multiplayerCompletedMatches;
  const lastAttempt = state.multiplayerInterstitialAt;
  const requiredMatches = lastAttempt === 0 ? 10 : 3;
  if (completed < 10 || completed - lastAttempt < requiredMatches) return false;
  patchProgress({ multiplayerInterstitialAt: completed });
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot() {
  return state;
}

export function useProgress() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Sync read for non-React helpers (audio, etc.). */
export function readProgress() {
  return state;
}
