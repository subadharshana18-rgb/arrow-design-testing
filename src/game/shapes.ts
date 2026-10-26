export const SHAPE_ROWS = 34;
export const SHAPE_COLS = 26;
/** Smaller duel grid so 50 long arrows fill the board instead of a huge empty lattice. */
export const DUEL_ROWS = 28;
export const DUEL_COLS = 22;

export type PuzzleShape = {
  name: string;
  rows: number;
  cols: number;
  mask: Set<string>;
};

const NAMES = ['Heart', 'Apple', 'Tree', 'Pear'] as const;

/** Full rectangular grid — used for online duel boards (easier to read and tap). */
export function fullGridMask(rows = SHAPE_ROWS, cols = SHAPE_COLS): Set<string> {
  const cells = new Set<string>();
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      cells.add(`${r},${c}`);
    }
  }
  return cells;
}

export function duelRectangleShape(): PuzzleShape {
  return {
    name: 'Rectangle',
    rows: DUEL_ROWS,
    cols: DUEL_COLS,
    mask: fullGridMask(DUEL_ROWS, DUEL_COLS),
  };
}

function collect(test: (r: number, c: number) => boolean): Set<string> {
  const cells = new Set<string>();
  for (let r = 0; r < SHAPE_ROWS; r += 1) {
    for (let c = 0; c < SHAPE_COLS; c += 1) {
      if (test(r, c)) cells.add(`${r},${c}`);
    }
  }
  return cells;
}

function norm(r: number, c: number) {
  return {
    x: ((c + 0.5) / SHAPE_COLS) * 2 - 1,
    y: 1 - ((r + 0.5) / SHAPE_ROWS) * 2,
  };
}

function heartMask(): Set<string> {
  return collect((r, c) => {
    const { x, y } = norm(r, c);
    const hx = x * 1.28;
    const hy = y * 1.18;
    const a = hx * hx + hy * hy - 1;
    return a * a * a - hx * hx * hy * hy * hy <= 0;
  });
}

function appleMask(): Set<string> {
  return collect((r, c) => {
    const { x, y } = norm(r, c);
    const body = (x / 0.92) ** 2 + ((y + 0.06) / 0.78) ** 2 <= 1;
    const leaf = Math.abs(x - 0.16) <= 0.34 && y > 0.55 && y < 0.9;
    return body || leaf;
  });
}

function pearMask(): Set<string> {
  return collect((r, c) => {
    const { x, y } = norm(r, c);
    const lower = (x / 0.94) ** 2 + ((y + 0.18) / 0.66) ** 2 <= 1;
    const upper = (x / 0.62) ** 2 + ((y - 0.34) / 0.4) ** 2 <= 1;
    const stem = Math.abs(x) <= 0.12 && y > 0.68 && y < 0.96;
    return lower || upper || stem;
  });
}

function treeMask(): Set<string> {
  return collect((r, c) => {
    const { x, y } = norm(r, c);
    const canopy = (x / 0.98) ** 2 + ((y - 0.22) / 0.62) ** 2 <= 1;
    const trunk = Math.abs(x) <= 0.28 && y < 0.02 && y > -0.98;
    return canopy || trunk;
  });
}

const BUILDERS = [heartMask, appleMask, treeMask, pearMask];

export function puzzleShape(seed: number): PuzzleShape {
  const index = Math.abs(seed) % NAMES.length;
  return {
    name: NAMES[index],
    rows: SHAPE_ROWS,
    cols: SHAPE_COLS,
    mask: BUILDERS[index](),
  };
}
