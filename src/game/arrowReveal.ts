import type { Arrow, Level } from './types';

export const ARROW_LAYER_STAGGER_MS = 200;
export const ARROW_LAYER_POP_MS = 900;
export const ARROW_REVEAL_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const ARROW_BLOCKED_SHAKE_MS = 220;
export const ARROW_EXIT_BASE_MS = 450;
export const ARROW_EXIT_PER_UNIT_MS = 25;

export interface ArrowRevealTiming {
  readonly arrowId: string;
  readonly depth: number;
  readonly rank: number;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly easing: string;
}

const NEIGHBORS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
] as const;

function playableCellSet(level: Pick<Level, 'rows' | 'cols' | 'mask'>): Set<string> {
  if (level.mask?.length) return new Set(level.mask);
  const set = new Set<string>();
  for (let r = 0; r < level.rows; r += 1) {
    for (let c = 0; c < level.cols; c += 1) set.add(`${r},${c}`);
  }
  return set;
}

/** Outward-to-inward BFS depth grid: 0 = outer edge, higher = deeper inside. */
export function buildCellDepthGrid(level: Pick<Level, 'rows' | 'cols' | 'mask'>): number[][] {
  const { rows, cols } = level;
  const playable = playableCellSet(level);
  const depths = Array.from({ length: rows }, () => Array<number>(cols).fill(-1));
  const queue: Array<{ r: number; c: number; d: number }> = [];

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
    const current = queue.shift()!;
    for (const [dr, dc] of NEIGHBORS) {
      const nr = current.r + dr;
      const nc = current.c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      if (!playable.has(`${nr},${nc}`) || depths[nr][nc] >= 0) continue;
      depths[nr][nc] = current.d + 1;
      queue.push({ r: nr, c: nc, d: current.d + 1 });
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (playable.has(`${r},${c}`) && depths[r][c] < 0) depths[r][c] = 0;
    }
  }

  return depths;
}

export function arrowRevealDepth(arrow: Arrow, depths: number[][]): number {
  let minDepth = Infinity;
  for (const cell of arrow.cells) {
    const d = depths[cell.r]?.[cell.c];
    if (d != null && d >= 0 && d < minDepth) minDepth = d;
  }
  return Number.isFinite(minDepth) ? minDepth : 0;
}

export function buildArrowRevealPlan(
  arrows: readonly Arrow[],
  level: Pick<Level, 'rows' | 'cols' | 'mask'>
): ArrowRevealTiming[] {
  const depths = buildCellDepthGrid(level);
  const rawDepths = arrows.map((arrow) => arrowRevealDepth(arrow, depths));
  const ranks = [...new Set(rawDepths)].sort((a, b) => a - b);
  const rankMap = new Map(ranks.map((depth, index) => [depth, index]));

  return arrows.map((arrow, index) => {
    const depth = rawDepths[index];
    const rank = rankMap.get(depth) ?? 0;
    return {
      arrowId: arrow.id,
      depth,
      rank,
      delayMs: rank * ARROW_LAYER_STAGGER_MS,
      durationMs: ARROW_LAYER_POP_MS,
      easing: ARROW_REVEAL_EASING,
    };
  });
}

export function layerRevealDelays(
  arrows: readonly Arrow[],
  level: Pick<Level, 'rows' | 'cols' | 'mask'>
): Map<string, number> {
  const delays = new Map<string, number>();
  for (const entry of buildArrowRevealPlan(arrows, level)) {
    delays.set(entry.arrowId, entry.delayMs);
  }
  return delays;
}

export function maxLayerRevealDelay(
  arrows: readonly Arrow[],
  level: Pick<Level, 'rows' | 'cols' | 'mask'>
): number {
  let max = 0;
  for (const ms of layerRevealDelays(arrows, level).values()) {
    if (ms > max) max = ms;
  }
  return max;
}

export function arrowExitDurationMs(bodyLength: number, travelDistance: number): number {
  return ARROW_EXIT_BASE_MS + (bodyLength + travelDistance) * ARROW_EXIT_PER_UNIT_MS;
}