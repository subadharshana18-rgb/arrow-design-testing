import { canExit, occupancy, solve } from './engine';
import type { Level } from './types';

function pickIds(order: string[], count: 1 | 3): string[] {
  if (order.length < count) return [];
  const fractions = count === 1 ? [0.62] : [0.35, 0.62, 0.84];
  const ids: string[] = [];
  for (const fraction of fractions) {
    let index = Math.min(order.length - 1, Math.floor((order.length - 1) * fraction));
    let guard = 0;
    while (ids.includes(order[index]) && guard < order.length) {
      index = (index + 1) % order.length;
      guard += 1;
    }
    ids.push(order[index]);
  }
  return ids;
}

/** Marks common blue rockets by clearing `owner`. Does not change how arrows exit. */
export function withRockets(level: Level, count: 1 | 3): { level: Level; rocketIds: string[] } {
  const order = solve(level);
  if (!order || order.length === 0) return { level, rocketIds: [] };

  const occupied = occupancy(level.arrows);
  const blocked = order.filter((id) => {
    const arrow = level.arrows.find((item) => item.id === id);
    return arrow != null && !canExit(arrow, occupied, level.rows, level.cols);
  });
  const rocketIds = pickIds(blocked, count).length === count ? pickIds(blocked, count) : pickIds(order, count);
  const marked = new Set(rocketIds);

  return {
    rocketIds,
    level: {
      ...level,
      arrows: level.arrows.map((arrow) => {
        if (!marked.has(arrow.id)) return arrow;
        const copy = { ...arrow };
        delete copy.owner;
        return copy;
      }),
    },
  };
}
