import { freeArrows, withoutArrow } from './engine';
import type { Level } from './types';
import type { Seat } from '../theme';

export type BotPlan = {
  /** When true, play soft enough that the human is favored (~80% target). */
  favorHuman: boolean;
};

export type BotAction = { type: 'launch'; id: string; ownedLeft: number; delayMs: number };

/** Human-like pause before a tap. */
export function botThinkMs(kind: 'normal' | 'slow' = 'normal') {
  if (kind === 'slow') return 2800 + Math.floor(Math.random() * 3200);
  const glance = 900 + Math.floor(Math.random() * 1800);
  return Math.random() < 0.2 ? glance + 900 : glance;
}

/** Roll once per bot match: ~80% of games soft-throw toward the human. */
export function makeBotPlan(): BotPlan {
  return { favorHuman: Math.random() < 0.8 };
}

type Ranked = { id: string; score: number };

function rankMoves(level: Level, arrows: Level['arrows'], seat: Seat, open: Level['arrows']): Ranked[] {
  return open
    .map((arrow) => {
      const next = withoutArrow(arrows, arrow.id);
      const mineLeft = next.filter((item) => item.owner === seat).length;
      if (mineLeft === 0) return { id: arrow.id, score: 1000 };
      const freeNext = freeArrows({ rows: level.rows, cols: level.cols, arrows: next });
      const foeFree = freeNext.filter((item) => item.owner != null && item.owner !== seat).length;
      const mineFree = freeNext.filter((item) => item.owner === seat).length;
      if (foeFree === 0) return { id: arrow.id, score: 800 + mineFree };
      return { id: arrow.id, score: 100 + mineFree * 10 + foeFree };
    })
    .sort((a, b) => b.score - a.score);
}

function launchOf(ranked: Ranked[], mineCount: number, delayKind: 'normal' | 'slow' = 'normal'): BotAction {
  const best = ranked[0].score;
  const band = ranked.filter((item) => best - item.score <= 12);
  const pick = band[Math.floor(Math.random() * band.length)] ?? ranked[0];
  return { type: 'launch', id: pick.id, ownedLeft: mineCount - 1, delayMs: botThinkMs(delayKind) };
}

function weakLaunch(ranked: Ranked[], mineCount: number): BotAction {
  const weak = ranked[ranked.length - 1] ?? ranked[0];
  const mid = ranked[Math.floor(ranked.length / 2)] ?? weak;
  const pick = Math.random() < 0.55 ? weak : mid;
  return { type: 'launch', id: pick.id, ownedLeft: mineCount - 1, delayMs: botThinkMs('slow') };
}

/**
 * Picks a bot action for this turn.
 * Always launches one legal arrow when possible — turn only advances after a real move.
 * Favor-human games pick weaker arrows / avoid finishing; otherwise play solid.
 */
export function chooseBotAction(level: Level, removed: readonly string[], seat: Seat, plan: BotPlan): BotAction | null {
  const gone = new Set(removed);
  const arrows = level.arrows.filter((arrow) => !gone.has(arrow.id));
  const mine = arrows.filter((arrow) => arrow.owner === seat);
  const open = freeArrows({ rows: level.rows, cols: level.cols, arrows }).filter((arrow) => arrow.owner === seat);
  if (open.length === 0) return null;

  const ranked = rankMoves(level, arrows, seat, open);
  const canFinish = ranked[0]?.score === 1000;
  const roll = Math.random();

  if (plan.favorHuman) {
    // Soft-throw: avoid clearing when another arrow exists; otherwise launch a weak one.
    if (canFinish && ranked.length > 1 && roll < 0.7) {
      return weakLaunch(ranked.slice(1), mine.length);
    }
    if (roll < 0.55 && ranked.length > 1) return weakLaunch(ranked, mine.length);
    return launchOf(ranked, mine.length, Math.random() < 0.4 ? 'slow' : 'normal');
  }

  if (canFinish) return launchOf(ranked, mine.length, 'normal');
  if (roll < 0.15 && ranked.length > 1) return weakLaunch(ranked, mine.length);
  return launchOf(ranked, mine.length, Math.random() < 0.25 ? 'slow' : 'normal');
}

/**
 * Picks one of the bot's arrows that can leave the board.
 * Always a legal launch when one exists — used by tests.
 */
export function chooseBotMove(level: Level, removed: readonly string[], seat: Seat) {
  const gone = new Set(removed);
  const arrows = level.arrows.filter((arrow) => !gone.has(arrow.id));
  const mine = arrows.filter((arrow) => arrow.owner === seat);
  const open = freeArrows({ rows: level.rows, cols: level.cols, arrows }).filter((arrow) => arrow.owner === seat);
  if (open.length === 0) return null;
  const ranked = rankMoves(level, arrows, seat, open);
  const launch = launchOf(ranked, mine.length);
  return { id: launch.id, ownedLeft: launch.ownedLeft };
}
