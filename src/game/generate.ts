import { canExit, cellsForArrow, occupancy, solve } from './engine';
import { puzzleShape, SHAPE_COLS, SHAPE_ROWS } from './shapes';
import { Arrow, Cell, DELTA, Difficulty, Dir, Level } from './types';

const DIRS: Dir[] = ['up', 'down', 'left', 'right'];

/** Same seed must always build the same board. Online matches depend on this. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedForLevel(levelNumber: number): number {
  const n = Math.max(1, Math.floor(levelNumber));
  return Math.imul(n, 0x9e3779b1) >>> 0;
}

const SOLO_MAX_ROWS = 40;
/** Playable solo levels. The level list ends with a coming-soon note after this. */
export const SOLO_LEVEL_COUNT = 500;
const SOLO_SURFACES = ['#DCE7F5', '#F6E3D4', '#DDEEE4', '#F6DDE3', '#E6E0F4'] as const;

/** Rows grow from 12 at level 6 to 40 at level 40, and never pass 40. */
export function soloRows(levelNumber: number): number {
  const n = Math.max(6, Math.floor(levelNumber));
  const grown = 12 + Math.round(((n - 6) * (SOLO_MAX_ROWS - 12)) / (SOLO_MAX_ROWS - 6));
  return Math.min(SOLO_MAX_ROWS, grown);
}

/** Same tall proportion as the multiplayer picture, capped at 40. */
export function soloCols(rows: number): number {
  return Math.max(10, Math.min(SOLO_MAX_ROWS, Math.round((rows * SHAPE_COLS) / SHAPE_ROWS)));
}

/** A different, larger arrow count on every level after the easy five, holding at the level-40 board. */
export function soloArrowCount(levelNumber: number): number {
  const step = Math.max(0, Math.min(34, Math.floor(levelNumber) - 6));
  return 16 + step * 2 + (step % 2);
}

export function soloSurface(levelNumber: number): string {
  const step = Math.max(0, Math.floor(levelNumber) - 6);
  return SOLO_SURFACES[step % SOLO_SURFACES.length];
}

export function levelConfig(levelNumber: number): {
  rows: number;
  cols: number;
  fill: number;
  maxLen: number;
} {
  const n = Math.max(1, Math.floor(levelNumber));
  if (n <= 3) return { rows: 5, cols: 5, fill: 0.5, maxLen: 3 };
  if (n <= 5) return { rows: 6, cols: 6, fill: 0.56, maxLen: 3 };
  const rows = soloRows(n);
  const cols = soloCols(rows);
  const arrows = soloArrowCount(n);
  return { rows, cols, fill: arrows / (rows * cols), maxLen: 6 };
}

const PRESETS: Record<Difficulty, { rows: number; cols: number; fill: number; maxLen: number }> = {
  easy: { rows: 5, cols: 5, fill: 0.5, maxLen: 3 },
  medium: { rows: 7, cols: 7, fill: 0.6, maxLen: 4 },
  hard: { rows: 9, cols: 9, fill: 0.64, maxLen: 5 },
};

export function generateLevel(
  seed: number,
  rows: number,
  cols: number,
  fill: number,
  maxLen: number,
  minLen = 1,
): Level {
  const rand = mulberry32(seed);
  const target = Math.max(4, Math.floor(rows * cols * fill));
  const arrows: Arrow[] = [];
  const occupied = new Set<string>();
  const maxTries = rows * cols * 120;
  let nextId = 1;
  const shortest = Math.max(1, Math.min(minLen, maxLen));

  for (let tries = 0; tries < maxTries && occupied.size < target; tries += 1) {
    const dir = DIRS[Math.floor(rand() * DIRS.length)];
    const length = shortest + Math.floor(rand() * (maxLen - shortest + 1));
    const head = { r: Math.floor(rand() * rows), c: Math.floor(rand() * cols) };
    const cells = cellsForArrow(head, dir, length, rows, cols);
    if (!cells) continue;
    if (cells.some((cell) => occupied.has(`${cell.r},${cell.c}`))) continue;

    const arrow: Arrow = { id: `a${nextId}`, dir, cells };
    if (!canExit(arrow, occupied, rows, cols)) continue;

    for (const cell of cells) occupied.add(`${cell.r},${cell.c}`);
    arrows.push(arrow);
    nextId += 1;
  }

  return { rows, cols, arrows, seed: seed >>> 0 };
}

export function makeLevel(levelNumber: number): Level {
  const n = Math.max(1, Math.floor(levelNumber));
  if (n <= 5) {
    const config = levelConfig(n);
    return generateLevel(seedForLevel(n), config.rows, config.cols, config.fill, config.maxLen, 2);
  }
  return makeTightSoloLevel(n);
}

/** Winding arrows, like a multiplayer board, with a rising count and at most 40 rows. */
function makeTightSoloLevel(levelNumber: number): Level {
  const rows = soloRows(levelNumber);
  const cols = soloCols(rows);
  const count = soloArrowCount(levelNumber);
  const seed = seedForLevel(levelNumber);
  let best: Level | null = null;
  for (let extra = 0; extra < 24; extra += 1) {
    const level = generateSnakeLevel((seed + extra) >>> 0, rows, cols, count, 4, 6);
    if (!best || level.arrows.length > best.arrows.length) best = level;
    if (level.arrows.length !== count) continue;
    lengthenToFill(level);
    return { ...level, seed, surface: soloSurface(levelNumber) };
  }
  lengthenToFill(best!);
  return { ...best!, seed, surface: soloSurface(levelNumber) };
}

export function makeLevelFromSeed(seed: number, difficulty: Difficulty): Level {
  const config = PRESETS[difficulty];
  return generateLevel(seed, config.rows, config.cols, config.fill, config.maxLen);
}

export function countFilled(level: Level): number {
  return occupancy(level.arrows).size;
}

export const DUEL_PER_PLAYER = 30;
export const DUEL_ARROW_COUNT = DUEL_PER_PLAYER * 2;

function keyOf(cell: Cell): string {
  return `${cell.r},${cell.c}`;
}

function exitRay(head: Cell, dir: Dir, rows: number, cols: number): string[] {
  const step = DELTA[dir];
  const cells: string[] = [];
  let r = head.r + step.r;
  let c = head.c + step.c;
  while (r >= 0 && c >= 0 && r < rows && c < cols) {
    cells.push(`${r},${c}`);
    r += step.r;
    c += step.c;
  }
  return cells;
}

/** Winding arrows: the body turns through the grid, and the head points along the last segment. */
function generateSnakeLevel(
  seed: number,
  rows: number,
  cols: number,
  count: number,
  minLen: number,
  maxLen: number,
  mask?: Set<string>,
): Level {
  const rand = mulberry32(seed);
  const arrows: Arrow[] = [];
  const occupied = new Set<string>();
  const maxTries = rows * cols * 80;
  let nextId = 1;

  for (let tries = 0; tries < maxTries && arrows.length < count; tries += 1) {
    const dir = DIRS[Math.floor(rand() * DIRS.length)];
    const step = DELTA[dir];
    const head = { r: Math.floor(rand() * rows), c: Math.floor(rand() * cols) };
    if (mask && !mask.has(keyOf(head))) continue;
    if (occupied.has(keyOf(head))) continue;

    const ray = new Set(exitRay(head, dir, rows, cols));
    if ([...ray].some((cell) => occupied.has(cell))) continue;

    const neck = { r: head.r - step.r, c: head.c - step.c };
    if (neck.r < 0 || neck.c < 0 || neck.r >= rows || neck.c >= cols) continue;
    if (mask && !mask.has(keyOf(neck))) continue;
    if (occupied.has(keyOf(neck)) || ray.has(keyOf(neck))) continue;

    const grown: Cell[] = [head, neck];
    const target = minLen + Math.floor(rand() * (maxLen - minLen + 1));
    while (grown.length < target) {
      const end = grown[grown.length - 1];
      const prev = grown[grown.length - 2];
      const incoming = { r: end.r - prev.r, c: end.c - prev.c };
      const options: Cell[] = [];
      for (const move of Object.values(DELTA)) {
        const next = { r: end.r + move.r, c: end.c + move.c };
        const key = keyOf(next);
        if (next.r < 0 || next.c < 0 || next.r >= rows || next.c >= cols) continue;
        if (mask && !mask.has(key)) continue;
        if (occupied.has(key) || ray.has(key) || grown.some((cell) => cell.r === next.r && cell.c === next.c)) continue;
        options.push(next);
      }
      if (options.length === 0) break;
      let best = options[0];
      let bestOpen = -1;
      for (const next of options) {
        let open = 0;
        for (const move of Object.values(DELTA)) {
          const near = { r: next.r + move.r, c: next.c + move.c };
          const key = keyOf(near);
          if (near.r < 0 || near.c < 0 || near.r >= rows || near.c >= cols) continue;
          if (mask && !mask.has(key)) continue;
          if (!occupied.has(key) && !grown.some((cell) => cell.r === near.r && cell.c === near.c) && !ray.has(key)) {
            open += 1;
          }
        }
        const turn = next.r - end.r !== incoming.r || next.c - end.c !== incoming.c ? 0.25 : 0;
        const score = open + turn + rand() * 0.4;
        if (score > bestOpen) {
          bestOpen = score;
          best = next;
        }
      }
      grown.push(best);
    }

    if (grown.length < minLen) continue;
    const cells = grown.slice().reverse();
    const arrow: Arrow = { id: `a${nextId}`, dir, cells };
    if (!canExit(arrow, occupied, rows, cols)) continue;
    for (const cell of cells) occupied.add(keyOf(cell));
    arrows.push(arrow);
    nextId += 1;
  }

  return { rows, cols, arrows, seed: seed >>> 0 };
}

/**
 * Stretch tails into leftover cells. An arrow may cover a later arrow's exit,
 * because that later arrow is cleared first and frees the cell.
 */
function lengthenToFill(level: Level, mask?: Set<string>): void {
  const { rows, cols, arrows } = level;
  const occupied = new Set<string>();
  for (const arrow of arrows) {
    for (const cell of arrow.cells) occupied.add(keyOf(cell));
  }
  const rays = arrows.map((arrow) => {
    const head = arrow.cells[arrow.cells.length - 1];
    return new Set(exitRay(head, arrow.dir, rows, cols));
  });

  let grew = true;
  while (grew) {
    grew = false;
    for (let index = arrows.length - 1; index >= 0; index -= 1) {
      const arrow = arrows[index];
      const tail = arrow.cells[0];
      const neck = arrow.cells[1];
      const straight = neck ? { r: tail.r - neck.r, c: tail.c - neck.c } : { r: 0, c: 0 };
      const options: Cell[] = [];
      for (const move of Object.values(DELTA)) {
        const next = { r: tail.r + move.r, c: tail.c + move.c };
        if (next.r < 0 || next.c < 0 || next.r >= rows || next.c >= cols) continue;
        const key = keyOf(next);
        if (mask && !mask.has(key)) continue;
        if (occupied.has(key) || rays[index].has(key)) continue;
        let blocks = false;
        for (let later = index + 1; later < arrows.length; later += 1) {
          if (rays[later].has(key)) {
            blocks = true;
            break;
          }
        }
        if (!blocks) options.push(next);
      }
      if (options.length === 0) continue;
      const scored = options
        .map((next) => {
          let open = 0;
          for (const move of Object.values(DELTA)) {
            const near = { r: next.r + move.r, c: next.c + move.c };
            if (near.r < 0 || near.c < 0 || near.r >= rows || near.c >= cols) continue;
            if (!occupied.has(keyOf(near))) open += 1;
          }
          const turn = next.r - tail.r !== straight.r || next.c - tail.c !== straight.c ? 1 : 0;
          return { next, open, turn };
        })
        .sort((a, b) => b.open - a.open || b.turn - a.turn);
      const pick = scored[0].next;
      arrow.cells.unshift(pick);
      occupied.add(keyOf(pick));
      grew = true;
    }
  }
}

/** One shared board of 60 arrows, 30 each. A legal clear order is black, red, black, red. */
export function makeDuelLevel(seed: number): Level {
  const shape = puzzleShape(seed >>> 0);
  let best = 0;
  for (let extra = 0; extra < 400; extra += 1) {
    const level = generateSnakeLevel((seed + extra) >>> 0, shape.rows, shape.cols, DUEL_ARROW_COUNT, 4, 6, shape.mask);
    if (level.arrows.length > best) best = level.arrows.length;
    if (level.arrows.length !== DUEL_ARROW_COUNT) continue;
    lengthenToFill(level, shape.mask);
    const order = solve(level);
    if (!order || order.length !== DUEL_ARROW_COUNT) continue;
    const stepOf = new Map(order.map((id, index) => [id, index]));
    return {
      ...level,
      seed: seed >>> 0,
      shape: shape.name,
      mask: [...shape.mask],
      arrows: level.arrows.map((arrow) => ({
        ...arrow,
        owner: (stepOf.get(arrow.id)! % 2 === 0 ? 1 : 2) as 1 | 2,
      })),
    };
  }

  throw new Error(`Could not place ${DUEL_ARROW_COUNT} arrows for seed ${seed} (best ${best}, ${shape.name} ${shape.mask.size})`);
}
