export const DAILY_BLITZ_BOARD_COUNT = 10;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
// Local midnight start of the seven-theme cycle.
const THEME_ROTATION_START_LOCAL_MS = new Date(2026, 11, 16, 0, 0, 0, 0).getTime();

export function dailyBlitzThemeIndex(now: Date, themeCount: number): number {
  const localMidnightMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();
  const dayOffset = Math.floor((localMidnightMs - THEME_ROTATION_START_LOCAL_MS) / MS_PER_DAY);
  return ((dayOffset % themeCount) + themeCount) % themeCount;
}

export type DailyBlitzGrade = 'S' | 'A' | 'B' | 'C';

export const DAILY_BLITZ_REWARDS: Record<DailyBlitzGrade, number> = {
  S: 100,
  A: 70,
  B: 40,
  C: 20,
};

export function dailyBlitzGrade(timeMs: number): DailyBlitzGrade {
  const seconds = Math.max(0, timeMs) / 1000;
  if (seconds <= 90) return 'S';
  if (seconds <= 120) return 'A';
  if (seconds <= 180) return 'B';
  return 'C';
}
