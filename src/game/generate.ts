import { canExit, cellsForArrow, firstExitBlocker, occupancy, solve } from './engine';
import { DUEL_SHAPE_COUNT, duelShapeFromIndex } from './duelShapes';
import { SHAPE_COLS, SHAPE_ROWS } from './shapes';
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
export const SOLO_LEVEL_COUNT = 1000;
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
    return makeIntroSoloLevel(n, config);
  }
  const level = makeTightSoloLevel(n);
  return n >= 10 && n % 5 === 0 ? addHammerAndIce(level) : level;
}

function addHammerAndIce(level: Level): Level {
  const order = solve(level);
  if (!order) throw new Error(`Could not solve hammer milestone level seed ${level.seed}`);
  const orderIndex = new Map(order.map((id, index) => [id, index]));
  let best: { hammer: Arrow; ice: Arrow; score: number } | null = null;

  for (const hammer of level.arrows) {
    const blocker = firstExitBlocker(hammer, level.arrows, level.rows, level.cols);
    const hammerStep = orderIndex.get(hammer.id);
    const blockerStep = blocker && orderIndex.get(blocker.id);
    if (!blocker || blocker.frozen || hammerStep == null || blockerStep == null || blockerStep >= hammerStep) continue;

    for (const ice of level.arrows) {
      const iceStep = orderIndex.get(ice.id);
      if (
        ice.id === hammer.id ||
        ice.id === blocker.id ||
        iceStep == null ||
        iceStep <= hammerStep ||
        liesInExitLane(hammer, ice, level.rows, level.cols)
      ) {
        continue;
      }
      const score = hammerStep * 2 + iceStep;
      if (!best || score > best.score) best = { hammer, ice, score };
    }
  }

  if (!best) {
    throw new Error(`Could not place a solvable, blocked hammer and separate ice arrow for level seed ${level.seed}`);
  }
  return {
    ...level,
    arrows: level.arrows.map((arrow) => {
      if (arrow.id === best.hammer.id) return { ...arrow, hammer: true, hammerTargetId: best.ice.id };
      if (arrow.id === best.ice.id) return { ...arrow, frozen: true };
      return arrow;
    }),
  };
}

function liesInExitLane(arrow: Arrow, target: Arrow, rows: number, cols: number): boolean {
  const head = arrow.cells[arrow.cells.length - 1];
  const step = DELTA[arrow.dir];
  const targetCells = new Set(target.cells.map((cell) => `${cell.r},${cell.c}`));
  let r = head.r + step.r;
  let c = head.c + step.c;
  while (r >= 0 && c >= 0 && r < rows && c < cols) {
    if (targetCells.has(`${r},${c}`)) return true;
    r += step.r;
    c += step.c;
  }
  return false;
}

function makeIntroSoloLevel(
  levelNumber: number,
  config: { rows: number; cols: number; fill: number; maxLen: number },
): Level {
  const seed = seedForLevel(levelNumber);
  const count = Math.max(4, Math.ceil((config.rows * config.cols * config.fill) / 3));
  for (let extra = 0; extra < 64; extra += 1) {
    const level = generateSnakeLevel((seed + extra) >>> 0, config.rows, config.cols, count, 3, config.maxLen + 1);
    if (level.arrows.length !== count) continue;
    lengthenToFill(level);
    if (!level.arrows.every(arrowHasTurn)) continue;
    const order = solve(level);
    if (!order || order.length !== count) continue;
    return { ...level, seed };
  }
  throw new Error(`Could not generate winding arrows for level ${levelNumber}`);
}

function arrowHasTurn(arrow: Arrow): boolean {
  return arrow.cells.some((cell, index) => {
    if (index < 2) return false;
    const previous = arrow.cells[index - 1];
    const before = arrow.cells[index - 2];
    return cell.r - previous.r !== previous.r - before.r || cell.c - previous.c !== previous.c - before.c;
  });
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

export const DUEL_PER_PLAYER = 25;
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

/** One shared board of 50 arrows, 25 each. A legal clear order is black, red, black, red. */
export function makeDuelLevel(seed: number): Level {
  const base = seed >>> 0;
  const start = base % DUEL_SHAPE_COUNT;
  let lastBest = 0;
  let lastShape = 'Rectangle';

  for (let offset = 0; offset < DUEL_SHAPE_COUNT; offset += 1) {
    const shape = duelShapeFromIndex(start + offset);
    lastShape = shape.name;
    let best = 0;
    const maxExtra = offset === 0 ? 1200 : 400;
    for (let extra = 0; extra < maxExtra; extra += 1) {
      const level = generateSnakeLevel((base + extra) >>> 0, shape.rows, shape.cols, DUEL_ARROW_COUNT, 5, 10, shape.mask);
      if (level.arrows.length > best) best = level.arrows.length;
      if (extra === 280 && best < DUEL_ARROW_COUNT - 4) break;
      if (level.arrows.length !== DUEL_ARROW_COUNT) continue;
      lengthenToFill(level, shape.mask);
      const order = solve(level);
      if (!order || order.length !== DUEL_ARROW_COUNT) continue;
      const stepOf = new Map(order.map((id, index) => [id, index]));
      return {
        ...level,
        seed: base,
        shape: shape.name,
        mask: [...shape.mask],
        arrows: level.arrows.map((arrow) => ({
          ...arrow,
          owner: (stepOf.get(arrow.id)! % 2 === 0 ? 1 : 2) as 1 | 2,
        })),
      };
    }
    lastBest = Math.max(lastBest, best);
  }

  throw new Error(
    `Could not place ${DUEL_ARROW_COUNT} arrows for seed ${seed} (best ${lastBest}, last shape ${lastShape})`,
  );
}
