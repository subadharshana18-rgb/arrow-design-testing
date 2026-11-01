import { freeArrows, withoutArrow } from './engine';
import type { Level } from './types';

/** Speed Race: clear the board or lose when time runs out. */
export const RACE_LIMIT_SECONDS = 60;
export const RACE_LIMIT_MS = RACE_LIMIT_SECONDS * 1000;
/** Wait this long for a real online opponent before solo fallback. */
export const RACE_QUEUE_SECONDS = 10;

export function hasClearedSpeedRaceBoard(arrows: Level['arrows'], removed: readonly string[]): boolean {
  if (arrows.length === 0 || removed.length !== arrows.length) return false;
  const removedIds = new Set(removed);
  return removedIds.size === arrows.length && arrows.every((arrow) => removedIds.has(arrow.id));
}

export type SpeedRaceBotPlan = {
  /** Occasionally choose less-efficient moves to keep the race winnable. */
  favorHuman: boolean;
};

export function makeSpeedRaceBotPlan(): SpeedRaceBotPlan {
  return { favorHuman: Math.random() < 0.4 };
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

/** Short, varied pauses keep the bot competitive on a 50-arrow race board. */
export function speedRaceBotThinkMs(opts: { choices: number; finishing?: boolean; behind?: boolean }) {
  if (opts.finishing && Math.random() < 0.08) return 550 + Math.floor(Math.random() * 301);
  if (Math.random() < 0.04) return 600 + Math.floor(Math.random() * 251);
  if (opts.choices <= 1) return 180 + Math.floor(Math.random() * 181);
  return 260 + Math.floor(Math.random() * 221) + Math.min(8, opts.choices) * 10;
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
  });

  return { id: pick.id, thinkMs };
}
