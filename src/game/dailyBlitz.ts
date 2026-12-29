export const DAILY_BLITZ_BOARD_COUNT = 10;
export const DAILY_BLITZ_THEME_LIST = [
  { id: 'festival', label: 'Festival', accent: '#FFE169' },
  { id: 'stranger-things', label: 'Stranger Things', accent: '#EF4444' },
  { id: 'egypt-vault', label: 'Egypt Vault', accent: '#FBBF24' },
  { id: 'night-beach', label: 'Night Beach', accent: '#22D3EE' },
  { id: 'knot-lock', label: 'Black Flag Rigging', accent: '#F59E0B' },
  { id: 'deep-space', label: 'Deep Space', accent: '#38BDF8' },
  { id: 'dreamland', label: 'Dreamland', accent: '#F472B6' },
] as const;
export type DailyBlitzThemeId = (typeof DAILY_BLITZ_THEME_LIST)[number]['id'];
export type DailyBlitzThemeMeta = (typeof DAILY_BLITZ_THEME_LIST)[number];

/** Display order in Settings matching unlocked-first layout. */
export const DAILY_BLITZ_SETTINGS_ORDER: readonly DailyBlitzThemeId[] = [
  'festival',
  'night-beach',
  'dreamland',
  'stranger-things',
  'egypt-vault',
  'knot-lock',
  'deep-space',
];

/** Unlock requirements for Daily Blitz themes (first 3 open immediately). */
export const DAILY_BLITZ_UNLOCK_RULES: Record<
  DailyBlitzThemeId,
  { level: number; multiplayer: number } | null
> = {
  festival: null,
  'night-beach': null,
  dreamland: null,
  'stranger-things': { level: 20, multiplayer: 10 },
  'egypt-vault': { level: 30, multiplayer: 20 },
  'knot-lock': { level: 40, multiplayer: 30 },
  'deep-space': { level: 50, multiplayer: 40 },
};

export function isDailyBlitzThemeUnlocked(
  id: DailyBlitzThemeId,
  soloLevel: number,
  multiplayerCompleted: number,
): boolean {
  const rule = DAILY_BLITZ_UNLOCK_RULES[id];
  if (!rule) return true;
  return soloLevel >= rule.level || multiplayerCompleted >= rule.multiplayer;
}

export function dailyBlitzUnlockMessage(
  id: DailyBlitzThemeId,
  soloLevel: number,
  multiplayerCompleted: number,
): string {
  const rule = DAILY_BLITZ_UNLOCK_RULES[id];
  if (!rule) return 'Unlocked';
  const levelsLeft = Math.max(0, rule.level - soloLevel);
  const mpLeft = Math.max(0, rule.multiplayer - multiplayerCompleted);
  return `Unlock at Lv ${rule.level} (${levelsLeft} left) or ${rule.multiplayer} multiplayer games (${mpLeft} left).`;
}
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
