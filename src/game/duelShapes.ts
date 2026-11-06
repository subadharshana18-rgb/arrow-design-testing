import { DUEL_COLS, DUEL_ROWS, type PuzzleShape } from './shapes';

export const DUEL_SHAPE_COUNT = 50;
/** Multiplayer outlines with enough playable area for winding arrows. */
export const MULTIPLAYER_SHAPE_INDICES = [0, 1, 2, 3, 4, 5, 9, 10, 13, 14, 19] as const;
export const MULTIPLAYER_SHAPE_COUNT = MULTIPLAYER_SHAPE_INDICES.length;

export const DUEL_SHAPE_NAMES: string[] = [
  'Rectangle',
  'Heart',
  'Apple',
  'Tree',
  'Pear',
  'Circle',
  'Wide oval',
  'Tall oval',
  'Diamond',
  'Soft square',
  'Squircle',
  'Star 5',
  'Star 6',
  'Hexagon',
  'Octagon',
  'Triangle',
  'Wedge',
  'Cross',
  'Plus',
  'Ring',
  'Band',
  'Pillar',
  'Twin',
  'Stadium',
  'Capsule',
  'Cloud',
  'Shield',
  'Arrowhead',
  'Hourglass',
  'Bowtie',
  'Leaf',
  'Gem',
  'Castle',
  'Wave',
  'Ripple',
  'Maze frame',
  'Corner L',
  'Corner R',
  'Steps',
  'Zigzag',
  'Blob A',
  'Blob B',
  'Blob C',
  'Flower',
  'Clover',
  'Spade',
  'Club',
  'Rounded diamond',
  'Tall heart',
  'Wide heart',
];

function duelNorm(r: number, c: number) {
  return {
    x: ((c + 0.5) / DUEL_COLS) * 2 - 1,
    y: 1 - ((r + 0.5) / DUEL_ROWS) * 2,
  };
}

function collectDuel(test: (r: number, c: number) => boolean): Set<string> {
  const cells = new Set<string>();
  for (let r = 0; r < DUEL_ROWS; r += 1) {
    for (let c = 0; c < DUEL_COLS; c += 1) {
      if (test(r, c)) cells.add(`${r},${c}`);
    }
  }
  return cells;
}

function heartAt(x: number, y: number, sx = 1.28, sy = 1.18) {
  const hx = x * sx;
  const hy = y * sy;
  const a = hx * hx + hy * hy - 1;
  return a * a * a - hx * hx * hy * hy * hy <= 0;
}

function starAt(x: number, y: number, points: number, inner = 0.42) {
  const angle = Math.atan2(y, x);
  const radius = Math.hypot(x, y);
  const sector = ((angle + Math.PI) / (Math.PI * 2)) * points;
  const local = (sector % 1) * Math.PI * 2;
  const peak = Math.cos(local - Math.PI / 2);
  const threshold = inner + (1 - inner) * Math.max(0, peak);
  return radius <= threshold * 0.92;
}

function regularPolygon(x: number, y: number, sides: number, radius = 0.92) {
  const angle = Math.atan2(y, x);
  const r = Math.hypot(x, y);
  const slice = (Math.PI * 2) / sides;
  const sector = ((angle + Math.PI / 2 + slice / 2) % (Math.PI * 2)) / slice;
  const dist = Math.cos((sector - Math.floor(sector) - 0.5) * slice) * radius;
  return r <= dist;
}

function roundedRect(x: number, y: number, rx: number, ry: number, cr: number) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax <= rx - cr && ay <= ry - cr) return true;
  if (ax > rx || ay > ry) return false;
  const cx = rx - cr;
  const cy = ry - cr;
  const dx = ax - cx;
  const dy = ay - cy;
  return dx * dx + dy * dy <= cr * cr;
}

function maskForIndex(index: number): Set<string> {
  const i = index % DUEL_SHAPE_COUNT;
  return collectDuel((r, c) => {
    const { x, y } = duelNorm(r, c);
    switch (i) {
      case 0:
        return Math.abs(x) <= 0.98 && Math.abs(y) <= 0.98;
      case 1:
        return heartAt(x, y);
      case 2: {
        const body = (x / 0.92) ** 2 + ((y + 0.06) / 0.78) ** 2 <= 1;
        const leaf = Math.abs(x - 0.16) <= 0.34 && y > 0.55 && y < 0.9;
        return body || leaf;
      }
      case 3: {
        const canopy = (x / 0.98) ** 2 + ((y - 0.22) / 0.62) ** 2 <= 1;
        const trunk = Math.abs(x) <= 0.28 && y < 0.02 && y > -0.98;
        return canopy || trunk;
      }
      case 4: {
        const lower = (x / 0.94) ** 2 + ((y + 0.18) / 0.66) ** 2 <= 1;
        const upper = (x / 0.62) ** 2 + ((y - 0.34) / 0.4) ** 2 <= 1;
        const stem = Math.abs(x) <= 0.12 && y > 0.68 && y < 0.96;
        return lower || upper || stem;
      }
      case 5:
        return x * x + y * y <= 0.88 ** 2;
      case 6:
        return (x / 0.95) ** 2 + (y / 0.62) ** 2 <= 1;
      case 7:
        return (x / 0.62) ** 2 + (y / 0.95) ** 2 <= 1;
      case 8:
        return Math.abs(x) / 0.92 + Math.abs(y) / 0.88 <= 1;
      case 9:
        return roundedRect(x, y, 0.9, 0.88, 0.22);
      case 10:
        return roundedRect(x, y, 0.86, 0.86, 0.38);
      case 11:
        return starAt(x, y, 5, 0.4);
      case 12:
        return starAt(x, y, 6, 0.45);
      case 13:
        return regularPolygon(x, y, 6);
      case 14:
        return regularPolygon(x, y, 8);
      case 15:
        return y >= -0.95 && y <= 0.2 - x * 0.3 && Math.abs(x) <= 0.9;
      case 16:
        return y <= 0.95 && y >= -0.2 + x * 0.3 && Math.abs(x) <= 0.9;
      case 17:
        return (Math.abs(x) <= 0.22 || Math.abs(y) <= 0.22) && Math.abs(x) <= 0.92 && Math.abs(y) <= 0.92;
      case 18:
        return (Math.abs(x) <= 0.14 || Math.abs(y) <= 0.14) && Math.abs(x) <= 0.95 && Math.abs(y) <= 0.95;
      case 19: {
        const r = Math.hypot(x, y);
        return r <= 0.92 && r >= 0.22;
      }
      case 20:
        return Math.abs(y) <= 0.35 && Math.abs(x) <= 0.95;
      case 21:
        return Math.abs(x) <= 0.35 && Math.abs(y) <= 0.95;
      case 22:
        return (x + 0.42) ** 2 + y * y <= 0.42 ** 2 || (x - 0.42) ** 2 + y * y <= 0.42 ** 2;
      case 23:
        return x * x + (y + 0.42) ** 2 <= 0.42 ** 2 || x * x + (y - 0.42) ** 2 <= 0.42 ** 2;
      case 24:
        return roundedRect(x, y, 0.95, 0.55, 0.45);
      case 25:
        return roundedRect(x, y, 0.55, 0.95, 0.45);
      case 26:
        return x * x + y * y <= 0.9 ** 2 && Math.abs(Math.sin(x * 4) * Math.cos(y * 3)) < 0.55;
      case 27:
        return Math.abs(x) <= 0.75 && y >= -0.85 && y <= 0.55 - Math.abs(x) * 0.35;
      case 28:
        return Math.abs(x) <= 0.55 && (Math.abs(y) <= 0.35 || (Math.abs(y) > 0.35 && Math.abs(y) <= 0.9 && Math.abs(x) <= 0.35));
      case 29:
        return Math.abs(x * y) <= 0.35 && Math.abs(x) <= 0.92 && Math.abs(y) <= 0.92;
      case 30:
        return (x / 0.7) ** 2 + ((y - 0.15) / 1.05) ** 2 <= 1 || (Math.abs(x - 0.35) < 0.25 && y > 0.5);
      case 31:
        return Math.abs(x) / 0.55 + Math.abs(y) / 0.95 <= 1.05;
      case 32:
        return Math.abs(x) <= 0.9 && y >= -0.9 && (Math.abs(x) <= 0.55 || y >= -0.15);
      case 33:
        return Math.abs(y - Math.sin(x * 3.2) * 0.22) <= 0.28 && Math.abs(x) <= 0.95;
      case 34:
        return Math.abs(y - Math.cos(x * 2.8) * 0.25) <= 0.26 && Math.abs(x) <= 0.95;
      case 35:
        return Math.abs(x) > 0.12 && Math.abs(y) > 0.12 && Math.abs(x) <= 0.95 && Math.abs(y) <= 0.95;
      case 36:
        return (x >= -0.95 && x <= 0.2 && y >= -0.95 && y <= 0.2) || (Math.abs(x) <= 0.95 && Math.abs(y) <= 0.95 && x > 0.2 && y > 0.2);
      case 37:
        return (x >= -0.2 && x <= 0.95 && y >= -0.95 && y <= 0.2) || (Math.abs(x) <= 0.95 && Math.abs(y) <= 0.95 && x < -0.2 && y > 0.2);
      case 38:
        return (x + y >= -0.3 && x + y <= 1.2) || (x - y >= -0.3 && x - y <= 1.2);
      case 39:
        return Math.abs(Math.sin((x + y) * 4)) * 0.35 + Math.abs(x) * 0.5 + Math.abs(y) * 0.5 <= 0.95;
      case 40:
        return x * x + y * y <= 0.85 ** 2 && Math.abs(Math.sin(x * 5 + y * 3)) < 0.62;
      case 41:
        return x * x + y * y <= 0.88 ** 2 && Math.abs(Math.cos(x * 4 - y * 5)) < 0.58;
      case 42:
        return Math.hypot(x * 1.1, y * 0.9) <= 0.88 && Math.abs(Math.sin(Math.atan2(y, x) * 5)) > 0.2;
      case 43:
        return starAt(x, y, 8, 0.55) || (x * x + y * y <= 0.18 ** 2);
      case 44:
        return (x * x + y * y <= 0.35 ** 2) || (Math.abs(x - 0.45) ** 2 + y * y <= 0.32 ** 2) || (Math.abs(x + 0.45) ** 2 + y * y <= 0.32 ** 2);
      case 45:
        return heartAt(x, y - 0.12, 1.1, 1.05) || (Math.abs(x) <= 0.2 && y > 0.55);
      case 46:
        return regularPolygon(x, y, 4, 0.75) || (x * x + (y + 0.55) ** 2 <= 0.22 ** 2);
      case 47:
        return Math.abs(x) / 0.7 + Math.abs(y) / 0.95 <= 1;
      case 48:
        return heartAt(x, y, 1.05, 1.35);
      case 49:
        return heartAt(x, y, 1.45, 1.05);
      default:
        return Math.abs(x) <= 0.98 && Math.abs(y) <= 0.98;
    }
  });
}

const MIN_DUEL_MASK = 320;
const MIN_MULTIPLAYER_MASK = 480;

function ensurePlayable(mask: Set<string>): Set<string> {
  if (mask.size >= MIN_DUEL_MASK) return mask;
  const full = maskForIndex(0);
  for (const key of full) mask.add(key);
  return mask;
}

function ensureMultiplayerPlayable(mask: Set<string>): Set<string> {
  // Grow narrow outlines outward without turning them into a rectangular block.
  while (mask.size < MIN_MULTIPLAYER_MASK) {
    const expanded = new Set(mask);
    for (const key of mask) {
      const [row, col] = key.split(',').map(Number);
      for (const [r, c] of [[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]) {
        if (r >= 0 && c >= 0 && r < DUEL_ROWS && c < DUEL_COLS) expanded.add(`${r},${c}`);
      }
    }
    if (expanded.size === mask.size) break;
    for (const key of expanded) mask.add(key);
  }
  return mask;
}

export function duelShapeFromIndex(index: number): PuzzleShape {
  const i = Math.abs(index) % DUEL_SHAPE_COUNT;
  const mask = ensurePlayable(maskForIndex(i));
  return {
    name: DUEL_SHAPE_NAMES[i] ?? `Shape ${i + 1}`,
    rows: DUEL_ROWS,
    cols: DUEL_COLS,
    mask,
  };
}

export function multiplayerDuelShapeFromIndex(index: number): PuzzleShape {
  const i = Math.abs(index) % DUEL_SHAPE_COUNT;
  const mask = ensureMultiplayerPlayable(maskForIndex(i));
  return {
    name: DUEL_SHAPE_NAMES[i] ?? `Shape ${i + 1}`,
    rows: DUEL_ROWS,
    cols: DUEL_COLS,
    mask,
  };
}

/** Preferred shape for a seed (generation may use the next outline if this one cannot fit 50 arrows). */
export function duelShape(seed: number): PuzzleShape {
  return duelShapeFromIndex(Math.abs(seed >>> 0) % DUEL_SHAPE_COUNT);
}
