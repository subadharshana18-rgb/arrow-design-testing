import { freeArrows, withoutArrow } from './engine';
import type { Level } from './types';
import type { Seat } from '../theme';

/** A short pause, sometimes a longer look, so the bot does not tap instantly. */
export function botThinkMs() {
  const glance = 800 + Math.floor(Math.random() * 1400);
  return Math.random() < 0.15 ? glance + 1100 : glance;
}

/**
 * Picks one of the bot's arrows that can leave the board.
 * It prefers a clear, then a move that leaves the other player stuck, then a move that opens more of its own arrows.
 */
export function chooseBotMove(level: Level, removed: readonly string[], seat: Seat) {
  const gone = new Set(removed);
  const arrows = level.arrows.filter((arrow) => !gone.has(arrow.id));
  const mine = arrows.filter((arrow) => arrow.owner === seat);
  const open = freeArrows({ rows: level.rows, cols: level.cols, arrows }).filter((arrow) => arrow.owner === seat);
  if (open.length === 0) return null;

  const ranked = open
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

  const best = ranked[0].score;
  const close = ranked.filter((item) => best - item.score <= 12);
  const pick = close[Math.floor(Math.random() * close.length)];
  return { id: pick.id, ownedLeft: mine.length - 1 };
}
