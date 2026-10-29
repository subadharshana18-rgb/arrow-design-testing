import type { Arrow, Level } from './types';

/** Ms between each outward→inward depth layer (Amaze GO–style ripple). */
export const ARROW_LAYER_STAGGER_MS = 105;
export const ARROW_LAYER_POP_MS = 420;
/** Upper bound for intro arrow delay hook (board zoom + last layer). */
export const ARROW_REVEAL_MAX_EXTRA_MS = 1600;

const NEIGHBORS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
] as const;

function maskSet(level: Pick<Level, 'rows' | 'cols' | 'mask'>) {
  if (level.mask?.length) return new Set(level.mask);
  const set = new Set<string>();
  for (let r = 0; r < level.rows; r += 1) {
    for (let c = 0; c < level.cols; c += 1) set.add(`${r},${c}`);
  }
  return set;
}

/** Playable-cell depth: 0 = outer shell, higher = further inward. */
export function buildCellDepthGrid(level: Pick<Level, 'rows' | 'cols' | 'mask'>): number[][] {
  const { rows, cols } = level;
  const playable = maskSet(level);
  const depths = Array.from({ length: rows }, () => Array(cols).fill(-1));

  const queue: { r: number; c: number; d: number }[] = [];
  for (const key of playable) {
    const [r, c] = key.split(',').map(Number);
    const onEdge = NEIGHBORS.some(([dr, dc]) => {
      const nr = r + dr;
      const nc = c + dc;
      return nr < 0 || nc < 0 || nr >= rows || nc >= cols || !playable.has(`${nr},${nc}`);
    });
    if (onEdge) {
      depths[r][c] = 0;
      queue.push({ r, c, d: 0 });
    }
  }

  while (queue.length > 0) {
    const { r, c, d } = queue.shift()!;
    for (const [dr, dc] of NEIGHBORS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      if (!playable.has(`${nr},${nc}`)) continue;
      if (depths[nr][nc] >= 0) continue;
      depths[nr][nc] = d + 1;
      queue.push({ r: nr, c: nc, d: d + 1 });
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (playable.has(`${r},${c}`) && depths[r][c] < 0) depths[r][c] = 0;
    }
  }

  return depths;
}

/** Outermost cell of this arrow — determines which layer it belongs to. */
export function arrowRevealDepth(arrow: Arrow, depths: number[][]): number {
  let best = Infinity;
  for (const cell of arrow.cells) {
    const d = depths[cell.r]?.[cell.c];
    if (d != null && d >= 0 && d < best) best = d;
  }
  return Number.isFinite(best) ? best : 0;
}

/** Per-arrow delay (ms) for staggered layer reveal. */
export function layerRevealDelays(arrows: Arrow[], level: Pick<Level, 'rows' | 'cols' | 'mask'>): Map<string, number> {
  const depths = buildCellDepthGrid(level);
  const layerValues = arrows.map((arrow) => arrowRevealDepth(arrow, depths));
  const sorted = [...new Set(layerValues)].sort((a, b) => a - b);
  const rank = new Map(sorted.map((value, index) => [value, index]));
  const delays = new Map<string, number>();
  arrows.forEach((arrow, index) => {
    const layer = layerValues[index];
    delays.set(arrow.id, (rank.get(layer) ?? 0) * ARROW_LAYER_STAGGER_MS);
  });
  return delays;
}

export function maxLayerRevealDelay(arrows: Arrow[], level: Pick<Level, 'rows' | 'cols' | 'mask'>): number {
  const delays = layerRevealDelays(arrows, level);
  let max = 0;
  for (const ms of delays.values()) max = Math.max(max, ms);
  return max;
}
