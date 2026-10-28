import fixture from './duel-level.json';
import type { Arrow, Cell, Dir, Level } from './types';

const baseLevel = JSON.parse(JSON.stringify(fixture)) as Level;

function mirrorDirection(dir: Dir): Dir {
  if (dir === 'left') return 'right';
  if (dir === 'right') return 'left';
  return dir;
}

function rotateDirection(dir: Dir): Dir {
  if (dir === 'up') return 'right';
  if (dir === 'right') return 'down';
  if (dir === 'down') return 'left';
  return 'up';
}

function transformCell(cell: Cell, mirror: boolean, rotations: number): Cell {
  let { r, c } = cell;
  let rows = baseLevel.rows;
  let cols = baseLevel.cols;
  if (mirror) c = cols - 1 - c;
  for (let i = 0; i < rotations; i += 1) {
    [r, c] = [c, rows - 1 - r];
    [rows, cols] = [cols, rows];
  }
  return { r, c };
}

function transformArrow(arrow: Arrow, mirror: boolean, rotations: number): Arrow {
  let dir = mirror ? mirrorDirection(arrow.dir) : arrow.dir;
  for (let i = 0; i < rotations; i += 1) dir = rotateDirection(dir);
  return {
    ...arrow,
    dir,
    cells: arrow.cells.map((cell) => transformCell(cell, mirror, rotations)),
  };
}

export function makeQuickDuelLevel(seed: number): Level {
  const normalizedSeed = seed >>> 0;
  const mirror = (normalizedSeed & 4) !== 0;
  const rotations = normalizedSeed & 3;
  const rows = rotations % 2 === 0 ? baseLevel.rows : baseLevel.cols;
  const cols = rotations % 2 === 0 ? baseLevel.cols : baseLevel.rows;

  return {
    ...baseLevel,
    rows,
    cols,
    seed: normalizedSeed,
    mask: baseLevel.mask?.map((key) => {
      const [r, c] = key.split(',').map(Number);
      const cell = transformCell({ r, c }, mirror, rotations);
      return `${cell.r},${cell.c}`;
    }),
    arrows: baseLevel.arrows.map((arrow) => transformArrow(arrow, mirror, rotations)),
  };
}
