export const DAILY_BLITZ_BOARD_COUNT = 10;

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
