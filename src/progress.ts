import { useEffect, useState } from 'react';

export type ThemeName = 'paper' | 'ink' | 'sage';

export type Progress = {
  lv: number;
  hints: number;
  coins: number;
  streak: number;
  /** Last calendar day the player opened the app. */
  loginOn: string;
  /** Last calendar day the player finished a game. */
  playedOn: string;
  /** Last calendar day the streak was counted. */
  streakOn: string;
  theme: ThemeName;
  stars: Record<string, number>;
  snd: boolean;
  hap: boolean;
  col: boolean;
  rem: boolean;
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
};

const KEY = 'arrows_app';

const initial: Progress = {
  lv: 1,
  hints: 3,
  coins: 0,
  streak: 1,
  loginOn: '',
  playedOn: '',
  streakOn: '',
  theme: 'paper',
  stars: {},
  snd: true,
  hap: true,
  col: false,
  rem: false,
  daily: '',
  dailyDone: [],
  joinedOn: '',
  claimed: '',
  signupBonusIds: [],
  matchStakes: [],
  matchPayouts: [],
};

function load(): Progress {
  if (typeof localStorage === 'undefined') return initial;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Progress>;
    const next = { ...initial, ...saved, stars: saved.stars ?? {} };
    next.signupBonusIds = Array.isArray(saved.signupBonusIds) ? saved.signupBonusIds : [];
    next.matchStakes = Array.isArray(saved.matchStakes) ? saved.matchStakes : [];
    next.matchPayouts = Array.isArray(saved.matchPayouts) ? saved.matchPayouts : [];
    next.dailyDone = Array.isArray(saved.dailyDone) ? saved.dailyDone.filter((day) => typeof day === 'string') : [];
    if (typeof saved.daily === 'string' && saved.daily && !next.dailyDone.includes(saved.daily)) {
      next.dailyDone = [...next.dailyDone, saved.daily];
    }
    if (typeof saved.joinedOn !== 'string') next.joinedOn = '';
    if (!next.streakOn) next.streak = 1;
    if (next.streak < 1) next.streak = 1;
    return next;
  } catch {
    return initial;
  }
}

let state: Progress = load();
const listeners = new Set<() => void>();

function emit() {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore private mode */
    }
  }
  listeners.forEach((listener) => listener());
}

export function patchProgress(partial: Partial<Progress>) {
  state = { ...state, ...partial };
  emit();
}

export function resetProgress() {
  state = {
    ...initial,
    stars: {},
    signupBonusIds: [],
    matchStakes: [],
    matchPayouts: [],
    dailyDone: [],
    joinedOn: '',
  };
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
    next = { ...next, streak: 1 };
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

export function recordGameClear(now = new Date()) {
  const before = state.coins;
  const next = applyGameClear(state, now);
  patchProgress(next);
  return next.coins - before;
}

export const SIGNUP_COINS = 500;
export const DAILY_GIFT_COINS = 50;
/** Paid once each time the 7-day streak row fills. */
export const WEEK_BONUS_COINS = 100;
export const MATCH_ENTRY_COINS = 50;
export const MATCH_WIN_COINS = 100;
export const MATCH_DRAW_COINS = 50;

export type MatchResult = 'win' | 'lose' | 'draw';

export function canAffordMatch(coins = state.coins) {
  return coins >= MATCH_ENTRY_COINS;
}

export function coinBalance() {
  return state.coins;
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

/** Daily gift is 50 coins, once per calendar day. */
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
  });
  return true;
}

export function useProgress() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((value) => value + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return state;
}
