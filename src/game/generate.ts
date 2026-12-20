import { canExit, cellsForArrow, firstExitBlocker, occupancy, solve } from './engine';
import {
  detailedShapeForGrid,
  multiplayerDuelShapeFromIndex,
  MULTIPLAYER_SHAPE_COUNT,
  MULTIPLAYER_SHAPE_INDICES,
} from './duelShapes';
import { DUEL_COLS, DUEL_ROWS, fullGridMask, SHAPE_COLS, SHAPE_ROWS } from './shapes';
import { Arrow, Cell, DELTA, Difficulty, Dir, Level } from './types';

const DIRS: Dir[] = ['up', 'down', 'left', 'right'];

export const DAILY_BLITZ_BOARD_COUNT = 10;
export const DAILY_BLITZ_MIN_ARROWS = 10;
export const DAILY_BLITZ_MAX_ARROWS = 28;

export function blitzBoardSpec(boardIndex: number) {
  const idx = Math.max(0, Math.min(DAILY_BLITZ_BOARD_COUNT - 1, Math.floor(boardIndex)));
  const targetCount = Math.min(DAILY_BLITZ_MAX_ARROWS, 10 + idx * 2); // 10, 12, 14, ..., 28
  const rows = idx < 2 ? 8 : idx < 5 ? 10 : idx < 8 ? 12 : 14;
  const cols = rows;
  const minLen = idx >= 4 ? 3 : 2;
  const maxLen = idx >= 7 ? 6 : idx >= 4 ? 5 : 4;
  const maxFreeRatio = Math.max(0.08, 0.28 - idx * 0.02);
  return { idx, targetCount, rows, cols, minLen, maxLen, maxFreeRatio };
}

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

const SOLO_MAX_ROWS = 56;
/** Playable solo levels. The level list ends with a coming-soon note after this. */
export const SOLO_LEVEL_COUNT = 1000;
export type SoloThemeId = 'meadow' | 'forest' | 'winter' | 'desert' | 'ocean';

export type SoloTheme = {
  id: SoloThemeId;
  label: string;
  emoji: string;
  tagline: string;
  /** Level range shown in UI (inclusive). */
  fromLevel: number;
  toLevel: number;
  surfaces: readonly string[];
  /** Play area behind the board. */
  stage: string;
  /** Header banner + progress accent. */
  accent: string;
  accentInk: string;
  /** Frame around the puzzle grid. */
  frame: string;
  /** Faint repeating decor at top of stage. */
  decor: string;
};

const SOLO_THEMES: Record<SoloThemeId, SoloTheme> = {
  meadow: {
    id: 'meadow',
    label: 'Meadow',
    emoji: '🌾',
    tagline: 'Soft fields & gentle puzzles',
    fromLevel: 30,
    toLevel: 59,
    surfaces: ['#FFF8E8', '#F5EDD8', '#EEF6E4', '#F8EDE8', '#E8F0FA'],
    stage: '#C9D8A8',
    accent: '#5C8A3C',
    accentInk: '#FFFDF8',
    frame: '#3D5C2E',
    decor: '🌾 🌼 🦋',
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    emoji: '🌲',
    tagline: 'Deep woods & thicker boards',
    fromLevel: 60,
    toLevel: 89,
    surfaces: ['#DFF0D8', '#C8E6C0', '#B8DDB0', '#A8D4A0', '#E2F0D4'],
    stage: '#6B9B6B',
    accent: '#2D6A4F',
    accentInk: '#F0FFF4',
    frame: '#1B4332',
    decor: '🌲 🌿 🍃',
  },
  winter: {
    id: 'winter',
    label: 'Winter',
    emoji: '❄️',
    tagline: 'Frost, ice arrows & chill',
    fromLevel: 90,
    toLevel: 119,
    surfaces: ['#F0F8FF', '#E3F2FD', '#D6EBFA', '#E8F4FC', '#DCEEF8'],
    stage: '#8BB8D9',
    accent: '#1E6091',
    accentInk: '#F8FCFF',
    frame: '#184E77',
    decor: '❄️ ⛄ 🧊',
  },
  desert: {
    id: 'desert',
    label: 'Desert',
    emoji: '🏜️',
    tagline: 'Sun-baked grids & heat',
    fromLevel: 120,
    toLevel: 149,
    surfaces: ['#FFF3D6', '#F5E6C8', '#EBD4A8', '#F0DFB8', '#F8E8C8'],
    stage: '#D4A574',
    accent: '#C1440E',
    accentInk: '#FFF8F0',
    frame: '#8B4513',
    decor: '🏜️ 🌵 ☀️',
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean',
    emoji: '🌊',
    tagline: 'Tidal twists & deep dives',
    fromLevel: 150,
    toLevel: SOLO_LEVEL_COUNT,
    surfaces: ['#D8F0FF', '#C5E3F6', '#B8DCF0', '#A8D4EC', '#E0F4FF'],
    stage: '#5BA4C9',
    accent: '#0077B6',
    accentInk: '#F0FAFF',
    frame: '#023E8A',
    decor: '🌊 🐚 🐠',
  },
};

/** Full-size solo challenge boards begin at level 32, then every 8 levels, capped at level 200. */
export function soloIsBossLevel(levelNumber: number): boolean {
  const n = Math.floor(levelNumber);
  return n >= 32 && n <= 200 && n % 8 === 0;
}

export const SOLO_BOSS_ARROW_COUNT = 80;

/** Beat-the-clock limit from how many arrows are on the board (solo timed levels). */
export function soloBeatClockSeconds(arrowCount: number): number {
  const n = Math.max(0, Math.floor(arrowCount));
  return Math.max(20, Math.ceil((n * 4) / 3));
}

export function soloThemeForLevel(levelNumber: number): SoloTheme | null {
  const n = Math.max(1, Math.floor(levelNumber));
  if (n < 30) return null;
  if (n < 60) return SOLO_THEMES.meadow;
  if (n < 90) return SOLO_THEMES.forest;
  if (n < 120) return SOLO_THEMES.winter;
  if (n < 150) return SOLO_THEMES.desert;
  return SOLO_THEMES.ocean;
}

/** Rows grow from 12 at level 6, expanding faster after level 10, capped at 56.
 *  Levels 15–29 get a bigger grid to house the increased arrow density.
 */
export function soloRows(levelNumber: number): number {
  const n = Math.max(6, Math.floor(levelNumber));
  if (n > 10) {
    if (n >= 32) return SOLO_MAX_ROWS;
    if (n <= 14) return 20 + (n - 10) * 1;
    if (n <= 29) return 24 + Math.round(((n - 15) * 20) / 14);
    return SOLO_MAX_ROWS;
  }
  const grown = 12 + Math.round(((n - 6) * (20 - 12)) / 4);
  return Math.min(20, grown);
}

/** Same tall proportion as the multiplayer picture, capped at 40. */
export function soloCols(rows: number): number {
  return Math.max(10, Math.min(SOLO_MAX_ROWS, Math.round((rows * SHAPE_COLS) / SHAPE_ROWS)));
}

/** Arrow count ramps sharply after level 10, then grows each level up to 160. */
export function soloArrowCount(levelNumber: number): number {
  const n = Math.max(6, Math.floor(levelNumber));
  if (n <= 10) {
    const step = n - 6;
    return 16 + step * 2 + (step % 2);
  }
  if (n <= 14) return 48 + (n - 11) * 3;
  if (n <= 29) return 60 + Math.floor(((n - 15) * 20) / 14);
  return Math.min(160, 80 + (n - 30));
}

export function soloSurface(levelNumber: number): string {
  const theme = soloThemeForLevel(levelNumber);
  if (!theme) return '#FFFDF8';
  const step = Math.max(0, Math.floor(levelNumber) - 6);
  return theme.surfaces[step % theme.surfaces.length];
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
  if (soloIsBossLevel(n)) {
    const level = makeBossSoloLevel(n);
    return n >= 10 && n % 5 === 0 ? addHammerAndIce(level) : level;
  }
  const level = makeTightSoloLevel(n);
  return n >= 10 && n % 5 === 0 ? addHammerAndIce(level) : level;
}

function dailyPuzzleSeed(date = new Date()): number {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return Math.imul(y * 10_000 + m * 100 + d, 0x9e3779b1) >>> 0;
}

let cachedDailyLevel: { date: string; level: Level } | null = null;

/** Calendar daily — large board with 100 arrows, often hammer/ice. */
export function makeDailyLevel(date = new Date()): Level {
  const dateKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  if (cachedDailyLevel?.date === dateKey) return cachedDailyLevel.level;

  const seed = dailyPuzzleSeed(date);
  const rows = SOLO_MAX_ROWS;
  const cols = soloCols(rows);
  const count = 100;
  const shape = detailedShapeForGrid(seed, rows, cols);
  for (let extra = 0; extra < 96; extra += 1) {
    const mask = extra < 32 ? shape.mask : undefined;
    const generationSeed = (seed + (extra < 32 ? extra : extra + 32)) >>> 0;
    const level = generateSnakeLevel(
      generationSeed,
      rows,
      cols,
      count,
      5,
      8,
      mask,
    );
    if (level.arrows.length !== count) continue;
    lengthenToFill(level, mask);
    const order = solve(level);
    if (!order || order.length !== count) continue;
    let finished: Level = {
      ...level,
      seed,
      surface: soloSurface(50),
      shape: mask ? `Daily · ${shape.name}` : 'Daily challenge',
      ...(mask ? { mask: [...mask] } : {}),
    };
    try {
      finished = addHammerAndIce(finished);
    } catch {
      /* still playable without power-ups */
    }
    cachedDailyLevel = { date: dateKey, level: finished };
    return finished;
  }
  throw new Error(`Could not generate daily puzzle for seed ${seed}`);
}

/** Daily Blitz — 10 escalating boards per theme (10 → 28 arrows, rising difficulty). */
export function makeDailyBlitzLevel(date = new Date(), boardIndex = 0): Level {
  const spec = blitzBoardSpec(boardIndex);
  const index = spec.idx;
  const seed = (dailyPuzzleSeed(date) ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;

  const { rows, cols, targetCount, minLen, maxLen, maxFreeRatio } = spec;
  const minAcceptable = Math.max(8, targetCount - 2);

  let bestSolvable: { level: Level; freeCount: number; branching: number } | null = null;
  let bestAny: Level | null = null;

  for (let extra = 0; extra < 120; extra += 1) {
    const generationSeed = (seed + Math.imul(extra + 1, 0x9e3779b1)) >>> 0;
    const level = generateSnakeLevel(generationSeed, rows, cols, targetCount, minLen, maxLen);
    if (!bestAny || level.arrows.length > bestAny.arrows.length) {
      bestAny = level;
    }
    if (level.arrows.length < minAcceptable) continue;

    lengthenToFill(level);
    const order = solve(level);
    if (!order || order.length !== level.arrows.length) continue;

    const freeCount = initiallyFreeArrowCount(level);
    const branching = solutionBranchingScore(level, order);

    if (
      !bestSolvable ||
      level.arrows.length > bestSolvable.level.arrows.length ||
      (level.arrows.length === bestSolvable.level.arrows.length &&
        (freeCount < bestSolvable.freeCount ||
          (freeCount === bestSolvable.freeCount && branching < bestSolvable.branching)))
    ) {
      bestSolvable = { level, freeCount, branching };
    }

    if (
      level.arrows.length >= targetCount &&
      freeCount <= Math.max(2, Math.floor(level.arrows.length * maxFreeRatio))
    ) {
      break;
    }
  }

  if (bestSolvable) {
    return {
      ...bestSolvable.level,
      seed,
      surface: soloSurface(50),
      shape: `Daily Blitz · Board ${index + 1}`,
    };
  }

  for (const [fbRows, fbCols, fbTarget] of [
    [rows + 2, cols + 2, targetCount],
    [14, 14, Math.max(10, targetCount)],
    [12, 12, 10],
  ] as const) {
    for (let extra = 0; extra < 64; extra += 1) {
      const generationSeed = (seed + extra + 900) >>> 0;
      const level = generateSnakeLevel(generationSeed, fbRows, fbCols, fbTarget, 2, 4);
      if (level.arrows.length < Math.min(10, fbTarget)) continue;
      lengthenToFill(level);
      const order = solve(level);
      if (!order || order.length !== level.arrows.length) continue;
      return {
        ...level,
        seed,
        surface: soloSurface(50),
        shape: `Daily Blitz · Board ${index + 1}`,
      };
    }
  }

  if (bestAny && bestAny.arrows.length > 0) {
    lengthenToFill(bestAny);
    return {
      ...bestAny,
      seed,
      surface: soloSurface(50),
      shape: `Daily Blitz · Board ${index + 1}`,
    };
  }

  throw new Error(`Could not generate Daily Blitz board ${index + 1} for seed ${seed}`);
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

function initiallyFreeArrowCount(level: Level): number {
  const occupied = occupancy(level.arrows);
  return level.arrows.reduce(
    (count, arrow) => count + (canExit(arrow, occupied, level.rows, level.cols) ? 1 : 0),
    0,
  );
}

function solutionBranchingScore(level: Level, solution: readonly string[]): number {
  let remaining = level.arrows;
  let availableMoves = 0;
  for (const id of solution) {
    const occupied = occupancy(remaining);
    availableMoves += remaining.reduce(
      (count, arrow) => count + (canExit(arrow, occupied, level.rows, level.cols) ? 1 : 0),
      0,
    );
    remaining = remaining.filter((arrow) => arrow.id !== id);
  }
  return availableMoves / Math.max(1, solution.length);
}

function makeBossSoloLevel(levelNumber: number): Level {
  const rows = SOLO_MAX_ROWS;
  const cols = soloCols(rows);
  const count = soloArrowCount(levelNumber);
  const seed = seedForLevel(levelNumber);
  const shape = levelNumber === 32 ? detailedShapeForGrid(levelNumber, rows, cols) : null;
  const minLen = levelNumber >= 30 ? 6 : 5;
  const maxLen = levelNumber >= 60 ? 12 : levelNumber >= 40 ? 10 : 9;
  const maxExtra = 128;
  let best: Level | null = null;
  for (let extra = 0; extra < maxExtra; extra += 1) {
    const level = generateSnakeLevel(
      (seed + extra) >>> 0,
      rows,
      cols,
      count,
      minLen,
      maxLen,
      shape?.mask,
    );
    if (!best || level.arrows.length > best.arrows.length) best = level;
    if (level.arrows.length !== count) continue;
    lengthenToFill(level, shape?.mask);
    const order = solve(level);
    if (!order || order.length !== count) continue;
    const theme = soloThemeForLevel(levelNumber);
    return {
      ...level,
      seed,
      surface: soloSurface(levelNumber),
      ...(shape ? { shape: `${theme ? `${theme.emoji} ` : ''}${shape.name}`, mask: [...shape.mask] } : {}),
    };
  }
  const tolerance = Math.max(10, Math.round(count * 0.12));
  if (best && best.arrows.length >= count - tolerance) {
    lengthenToFill(best, shape?.mask);
    const theme = soloThemeForLevel(levelNumber);
    return {
      ...best,
      seed,
      surface: soloSurface(levelNumber),
      ...(shape ? { shape: `${theme ? `${theme.emoji} ` : ''}${shape.name}`, mask: [...shape.mask] } : {}),
    };
  }
  throw new Error(`Could not generate boss solo level ${levelNumber}`);
}

/** Winding arrows, like a multiplayer board, with a rising count and at most SOLO_MAX_ROWS rows. */
function makeTightSoloLevel(levelNumber: number): Level {
  const rows = soloRows(levelNumber);
  const cols = soloCols(rows);
  const count = soloArrowCount(levelNumber);
  const seed = seedForLevel(levelNumber);
  const hasSilhouette = levelNumber >= 30;
  const shape = hasSilhouette ? detailedShapeForGrid(levelNumber - 30, rows, cols) : null;
  const minLen = levelNumber >= 30 ? 6 : levelNumber >= 15 ? 3 : 4;
  const maxLen = levelNumber >= 30 ? 10 : levelNumber >= 20 ? 8 : levelNumber >= 15 ? 7 : levelNumber >= 11 ? 6 : 7;
  const maxExtra = shape && levelNumber <= 35 ? 128 : 32;
  let best: Level | null = null;
  for (let extra = 0; extra < maxExtra; extra += 1) {
    const level = generateSnakeLevel(
      (seed + extra) >>> 0,
      rows,
      cols,
      count,
      minLen,
      maxLen,
      shape?.mask,
    );
    if (!best || level.arrows.length > best.arrows.length) best = level;
    if (level.arrows.length !== count) continue;
    lengthenToFill(level, shape?.mask);
    return {
      ...level,
      seed,
      surface: soloSurface(levelNumber),
      ...(shape ? { shape: shape.name, mask: [...shape.mask] } : {}),
    };
  }
  if (!shape) {
    lengthenToFill(best!);
    return { ...best!, seed, surface: soloSurface(levelNumber) };
  }
  for (let extra = 0; extra < 32; extra += 1) {
    const level = generateSnakeLevel(
      (seed + 32 + extra) >>> 0,
      rows,
      cols,
      count,
      minLen,
      maxLen,
      undefined,
    );
    if (level.arrows.length !== count) continue;
    lengthenToFill(level);
    return { ...level, seed, surface: soloSurface(levelNumber) };
  }
  if (best && best.arrows.length >= count - Math.max(4, Math.round(count * 0.12))) {
    lengthenToFill(best, shape.mask);
    return {
      ...best,
      seed,
      surface: soloSurface(levelNumber),
      shape: shape.name,
      mask: [...shape.mask],
    };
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
export const MULTIPLAYER_MIN_ARROWS = 80;
export const MULTIPLAYER_MAX_ARROWS = 140;

/** Deterministic arrow count for online 1v1 / Speed Race (always even, 80–140). */
export function multiplayerArrowCount(seed: number): number {
  const base = seed >>> 0;
  const span = MULTIPLAYER_MAX_ARROWS - MULTIPLAYER_MIN_ARROWS + 1;
  let count = MULTIPLAYER_MIN_ARROWS + (base % span);
  if (count % 2 !== 0) count -= 1;
  return Math.max(MULTIPLAYER_MIN_ARROWS, count);
}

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

/**
 * Shared online board: deterministic winding arrows use a rotating outline
 * while keeping generation bounded on mobile and server.
 */
export function makeMultiplayerLevel(seed: number): Level {
  const base = seed >>> 0;
  const target = multiplayerArrowCount(base);
  const preferredShape = base % MULTIPLAYER_SHAPE_COUNT;
  let seedAttempt = 0;
  let bestOverall: Level | null = null;
  let overallBranchingScore = Number.POSITIVE_INFINITY;
  let overallFreeCount = Number.POSITIVE_INFINITY;

  for (let shapeOffset = 0; shapeOffset < Math.min(MULTIPLAYER_SHAPE_COUNT, 4); shapeOffset += 1) {
    const shapePosition = (preferredShape + shapeOffset) % MULTIPLAYER_SHAPE_COUNT;
    const shape = multiplayerDuelShapeFromIndex(MULTIPLAYER_SHAPE_INDICES[shapePosition]);
    const tries = shapeOffset === 0 ? 3 : 2;
    let bestForShape: Level | null = null;
    let bestBranchingScore = Number.POSITIVE_INFINITY;
    let bestFreeCount = Number.POSITIVE_INFINITY;

    for (let attempt = 0; attempt < tries; attempt += 1) {
      const level = generateSnakeLevel(
        (base + seedAttempt++ * 0x9e3779b1) >>> 0,
        DUEL_ROWS,
        DUEL_COLS,
        target,
        5,
        6,
        shape.mask,
      );
      if (level.arrows.length < MULTIPLAYER_MIN_ARROWS || level.arrows.length % 2 !== 0) continue;

      lengthenToFill(level, shape.mask);
      const order = solve(level);
      if (!order || order.length !== level.arrows.length) continue;
      const stepOf = new Map(order.map((id, index) => [id, index]));
      for (const arrow of level.arrows) {
        const step = stepOf.get(arrow.id);
        if (step === undefined) throw new Error(`Missing multiplayer arrow in solution for seed ${seed}`);
        arrow.owner = step % 2 === 0 ? 1 : 2;
      }
      const candidate = {
        ...level,
        seed: base,
        shape: shape.name,
        mask: [...shape.mask],
      };
      const score = solutionBranchingScore(candidate, order);
      const freeCount = initiallyFreeArrowCount(candidate);
      if (
        !bestForShape ||
        candidate.arrows.length > bestForShape.arrows.length ||
        (candidate.arrows.length === bestForShape.arrows.length &&
          (score < bestBranchingScore || (score === bestBranchingScore && freeCount < bestFreeCount)))
      ) {
        bestForShape = candidate;
        bestBranchingScore = score;
        bestFreeCount = freeCount;
      }
    }
    if (!bestForShape) continue;
    if (bestForShape.arrows.length === target) return bestForShape;
    const score = bestBranchingScore;
    const freeCount = bestFreeCount;
    if (
      !bestOverall ||
      bestForShape.arrows.length > bestOverall.arrows.length ||
      (bestForShape.arrows.length === bestOverall.arrows.length &&
        (score < overallBranchingScore || (score === overallBranchingScore && freeCount < overallFreeCount)))
    ) {
      bestOverall = bestForShape;
      overallBranchingScore = score;
      overallFreeCount = freeCount;
    }
  }

  if (bestOverall) return bestOverall;

  const rectangle = multiplayerDuelShapeFromIndex(0);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const level = generateSnakeLevel(
      (base + seedAttempt++ * 0x9e3779b1) >>> 0,
      DUEL_ROWS,
      DUEL_COLS,
      MULTIPLAYER_MIN_ARROWS,
      5,
      6,
      rectangle.mask,
    );
    if (level.arrows.length !== MULTIPLAYER_MIN_ARROWS) continue;
    lengthenToFill(level, rectangle.mask);
    const order = solve(level);
    if (!order) continue;
    const stepOf = new Map(order.map((id, index) => [id, index]));
    for (const arrow of level.arrows) {
      const step = stepOf.get(arrow.id);
      if (step === undefined) throw new Error(`Missing multiplayer arrow in solution for seed ${seed}`);
      arrow.owner = step % 2 === 0 ? 1 : 2;
    }
    const candidate = {
      ...level,
      seed: base,
      shape: rectangle.name,
      mask: [...rectangle.mask],
    };
    return candidate;
  }

  return makeFallbackMultiplayerLevel(base, target);
}

function makeFallbackMultiplayerLevel(seed: number, target: number): Level {
  const arrows: Arrow[] = [];
  const solutionOrder: string[] = [];

  for (let col = 0; col < DUEL_COLS; col += 1) {
    const columnArrowCount = Math.floor(target / DUEL_COLS) + (col < target % DUEL_COLS ? 1 : 0);
    const dir: Dir = col % 2 === 0 ? 'up' : 'down';
    const columnArrows: Arrow[] = [];

    for (let slot = 0; slot < columnArrowCount; slot += 1) {
      const start = Math.floor((slot * DUEL_ROWS) / columnArrowCount);
      const end = Math.floor(((slot + 1) * DUEL_ROWS) / columnArrowCount) - 1;
      const head = { r: dir === 'up' ? start : end, c: col };
      const cells = cellsForArrow(head, dir, end - start + 1, DUEL_ROWS, DUEL_COLS);
      if (!cells) continue;
      const arrow = { id: `a${arrows.length + 1}`, dir, cells };
      arrows.push(arrow);
      columnArrows.push(arrow);
    }
    const removalOrder = dir === 'up' ? columnArrows : columnArrows.reverse();
    solutionOrder.push(...removalOrder.map((arrow) => arrow.id));
  }

  const level: Level = {
    rows: DUEL_ROWS,
    cols: DUEL_COLS,
    seed,
    shape: 'Rectangle',
    mask: [...fullGridMask(DUEL_ROWS, DUEL_COLS)],
    arrows: [],
  };
  const stepOf = new Map(solutionOrder.map((id, index) => [id, index]));
  level.arrows = arrows.map((arrow) => ({
    ...arrow,
    owner: stepOf.get(arrow.id)! % 2 === 0 ? 1 : 2,
  }));
  return level;
}

/** @deprecated alias — use makeMultiplayerLevel */
export function makeDuelLevel(seed: number): Level {
  return makeMultiplayerLevel(seed);
}