import { freeArrows, withoutArrow } from './engine';
import type { Level } from './types';

/** Speed Race: clear the board or lose when time runs out.
 *  Formula: arrowCount - 20 seconds for boards up to 100 arrows,
 *  then arrowCount - 15 seconds for heavier boards, min 30 s.
 *  Examples: 70 → 50s, 100 → 80s, 120 → 105s, 140 → 125s.
 */
export function speedRaceLimitSeconds(arrowCount: number): number {
  const n = Math.max(0, Math.floor(arrowCount));
  if (n <= 100) return Math.max(30, n - 20);
  return Math.max(30, n - 15);
}

export function speedRaceLimitMs(arrowCount: number): number {
  return speedRaceLimitSeconds(arrowCount) * 1000;
}

export const RACE_LIMIT_SECONDS = speedRaceLimitSeconds(60);
export const RACE_LIMIT_MS = RACE_LIMIT_SECONDS * 1000;
/** Wait this long for a real online opponent before solo fallback. */
export const RACE_QUEUE_SECONDS = 10;

export function hasClearedSpeedRaceBoard(arrows: Level['arrows'], removed: readonly string[]): boolean {
  if (arrows.length === 0 || removed.length !== arrows.length) return false;
  const removedIds = new Set(removed);
  return removedIds.size === arrows.length && arrows.every((arrow) => removedIds.has(arrow.id));
}

export function hasDeclaredSpeedRaceWinner(
  winnerId: string | null,
  players: readonly { id: string }[],
): boolean {
  return winnerId != null && players.some((player) => player.id === winnerId);
}

export type SpeedRaceBotPlan = {
  /** Give the player a larger advantage in the selected easier-bot matches. */
  favorHuman: boolean;
};

/** Favor the player in about 70% of bot-only races. */
export function makeSpeedRaceBotPlan(random: () => number = Math.random): SpeedRaceBotPlan {
  return { favorHuman: random() < 0.7 };
}

type Ranked = { id: string; score: number };

function rankSpeedRaceMoves(level: Level, arrows: Level['arrows'], open: Level['arrows']): Ranked[] {
  return open
    .map((arrow) => {
      const next = withoutArrow(arrows, arrow.id);
      if (next.length === 0) return { id: arrow.id, score: 1000 };
      const freeNext = freeArrows({ rows: level.rows, cols: level.cols, arrows: next });
      if (freeNext.length === 0) return { id: arrow.id, score: 40 };
      return { id: arrow.id, score: 100 + freeNext.length * 14 };
    })
    .sort((a, b) => b.score - a.score);
}

function pickFromBand(ranked: Ranked[], slack: number) {
  const best = ranked[0]?.score ?? 0;
  const band = ranked.filter((item) => best - item.score <= slack);
  return band[Math.floor(Math.random() * band.length)] ?? ranked[0]!;
}

/** Varied pauses keep the bot competitive; easier matches give it a longer think time. */
export function speedRaceBotThinkMs(opts: {
  choices: number;
  finishing?: boolean;
  behind?: boolean;
  favorHuman?: boolean;
}) {
  let thinkMs: number;
  if (opts.finishing && Math.random() < 0.08) {
    thinkMs = 700 + Math.floor(Math.random() * 301);
  } else if (Math.random() < 0.04) {
    thinkMs = 750 + Math.floor(Math.random() * 251);
  } else if (opts.choices <= 1) {
    thinkMs = 330 + Math.floor(Math.random() * 181);
  } else {
    thinkMs = 410 + Math.floor(Math.random() * 221) + Math.min(8, opts.choices) * 10;
  }
  return opts.favorHuman ? Math.round(thinkMs * 1.6) : thinkMs;
}

export type SpeedRaceBotTurn = { id: string; thinkMs: number };

/**
 * Picks a legal arrow like a human: good moves most of the time, hesitation, not instant-perfect.
 */
export function chooseSpeedRaceBotMove(
  level: Level,
  botRemoved: readonly string[],
  options?: { plan?: SpeedRaceBotPlan; humanCleared?: number },
): SpeedRaceBotTurn | null {
  const gone = new Set(botRemoved);
  const arrows = level.arrows.filter((arrow) => !gone.has(arrow.id));
  const open = freeArrows({ rows: level.rows, cols: level.cols, arrows });
  if (open.length === 0) return null;

  const ranked = rankSpeedRaceMoves(level, arrows, open);
  const plan = options?.plan ?? { favorHuman: false };
  const humanCleared = options?.humanCleared ?? 0;
  const botCleared = botRemoved.length;
  const finishing = ranked[0]?.score === 1000;
  const roll = Math.random();

  let pick: Ranked;
  if (plan.favorHuman) {
    const humanClose = humanCleared + 4 >= botCleared;
    if (finishing && ranked.length > 1 && (humanClose || roll < 0.62)) {
      const weakIndex = 1 + Math.floor(Math.random() * (ranked.length - 1));
      pick = ranked[weakIndex] ?? ranked[ranked.length - 1]!;
    } else if (roll < 0.42 && ranked.length > 2) {
      const mid = Math.floor(ranked.length * (0.35 + Math.random() * 0.45));
      pick = ranked[mid] ?? ranked[0]!;
    } else {
      pick = pickFromBand(ranked, humanCleared > botCleared ? 24 : 12);
    }
  } else if (finishing) {
    pick = ranked[0]!;
  } else if (roll < 0.14 && ranked.length > 1) {
    pick = ranked[1 + Math.floor(Math.random() * (ranked.length - 1))]!;
  } else {
    pick = pickFromBand(ranked, 9);
  }

  const thinkMs = speedRaceBotThinkMs({
    choices: open.length,
    finishing: finishing && pick.id === ranked[0]?.id,
    behind: humanCleared > botCleared,
    favorHuman: plan.favorHuman,
  });

  return { id: pick.id, thinkMs };
}
