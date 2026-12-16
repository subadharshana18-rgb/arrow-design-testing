import { DUEL_COLS, DUEL_ROWS, type PuzzleShape } from './shapes';

export const DUEL_SHAPE_COUNT = 120;
/** Multiplayer outlines with enough playable area for winding arrows. */
export const DETAILED_SHAPE_INDICES = Array.from({ length: DUEL_SHAPE_COUNT }, (_, index) => index);
export const MULTIPLAYER_SHAPE_INDICES = DETAILED_SHAPE_INDICES;
export const MULTIPLAYER_SHAPE_COUNT = MULTIPLAYER_SHAPE_INDICES.length;

export const DUEL_SHAPE_NAMES: string[] = [
  'Rectangle',
  'Heart',
  'Apple',
  'Tree',
  'Pear',
  'Circle',
  'Kite',
  'Bottle',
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
  'Penguin',
  'Dragon',
  'Turtle',
  'Orca',
  'Blossom tree',
  'Cat',
  'Dog',
  'Rabbit',
  'Fox',
  'Lion',
  'Elephant',
  'Giraffe',
  'Horse',
  'Cow',
  'Pig',
  'Sheep',
  'Mouse',
  'Monkey',
  'Panda',
  'Bear',
  'Deer',
  'Kangaroo',
  'Camel',
  'Zebra',
  'Gorilla',
  'Flamingo',
  'Eagle',
  'Owl',
  'Duck',
  'Swan',
  'Peacock',
  'Parrot',
  'Crane',
  'Seagull',
  'Woodpecker',
  'Bat',
  'Butterfly',
  'Ladybug',
  'Bee',
  'Dragonfly',
  'Snail',
  'Octopus',
  'Jellyfish',
  'Seahorse',
  'Clownfish',
  'Shark',
  'Whale',
  'Lobster',
  'Crab',
  'Tropical fish',
  'Banana',
  'Strawberry',
  'Cherry',
  'Orange',
  'Watermelon',
  'Pineapple',
  'Grapes',
  'Peach',
  'Lemon',
  'Avocado',
  'Mushroom',
  'Carrot',
  'Corn',
  'Broccoli',
  'Pumpkin',
  'Runner',
  'Dancer',
  'Walking person',
  'Sitting person',
  'Child',
];

function duelNorm(r: number, c: number, rows = DUEL_ROWS, cols = DUEL_COLS) {
  return {
    x: ((c + 0.5) / cols) * 2 - 1,
    y: 1 - ((r + 0.5) / rows) * 2,
  };
}

function collectDuel(
  test: (r: number, c: number) => boolean,
  rows = DUEL_ROWS,
  cols = DUEL_COLS,
): Set<string> {
  const cells = new Set<string>();
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (test(r, c)) cells.add(`${r},${c}`);
    }
  }
  return cells;
}

function ellipseAt(x: number, y: number, cx: number, cy: number, rx: number, ry: number) {
  return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
}

function polygonAt(x: number, y: number, points: readonly (readonly [number, number])[]) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const crosses = yi > y !== yj > y;
    if (crosses && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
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

function maskForIndex(index: number, rows = DUEL_ROWS, cols = DUEL_COLS): Set<string> {
  const i = index % DUEL_SHAPE_COUNT;
  return collectDuel((r, c) => {
    const { x, y } = duelNorm(r, c, rows, cols);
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
        return polygonAt(x, y, [[0, 0.98], [0.92, 0.05], [0.28, -0.18], [0, -0.98], [-0.28, -0.18], [-0.92, 0.05]]);
      case 7:
        return (
          ellipseAt(x, y, 0, -0.58, 0.48, 0.38) ||
          polygonAt(x, y, [[-0.48, -0.35], [0.48, -0.35], [0.32, 0.42], [-0.32, 0.42]]) ||
          ellipseAt(x, y, 0, 0.48, 0.28, 0.18) ||
          polygonAt(x, y, [[-0.18, 0.58], [0.18, 0.58], [0.18, 0.92], [-0.18, 0.92]])
        );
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
      case 50: {
        const leftWing = polygonAt(x, y, [
          [-0.48, 0.3], [-0.92, 0.52], [-0.83, 0.08], [-0.57, -0.42], [-0.35, -0.35],
        ]);
        const rightWing = polygonAt(x, y, [
          [0.48, 0.3], [0.92, 0.52], [0.83, 0.08], [0.57, -0.42], [0.35, -0.35],
        ]);
        const feet =
          polygonAt(x, y, [[-0.48, -0.75], [-0.08, -0.75], [-0.03, -0.96], [-0.62, -0.96]]) ||
          polygonAt(x, y, [[0.08, -0.75], [0.48, -0.75], [0.62, -0.96], [0.03, -0.96]]);
        return (
          ellipseAt(x, y, 0, -0.03, 0.58, 0.82) ||
          ellipseAt(x, y, 0, 0.62, 0.4, 0.36) ||
          leftWing ||
          rightWing ||
          feet ||
          polygonAt(x, y, [[0.31, 0.55], [0.67, 0.43], [0.31, 0.34]])
        );
      }
      case 51:
        return (
          ellipseAt(x, y, -0.08, 0.02, 0.58, 0.62) ||
          polygonAt(x, y, [[0.24, 0.22], [0.92, 0.1], [0.98, -0.25], [0.55, -0.35], [0.17, -0.24]]) ||
          polygonAt(x, y, [[0.2, -0.22], [0.83, -0.31], [0.53, -0.55], [0.11, -0.43]]) ||
          polygonAt(x, y, [[-0.43, 0.43], [-0.86, 0.98], [-0.1, 0.65]]) ||
          polygonAt(x, y, [[0.02, 0.47], [0.48, 0.98], [0.58, 0.36]]) ||
          polygonAt(x, y, [[-0.56, 0.12], [-0.98, 0.46], [-0.72, -0.08]]) ||
          polygonAt(x, y, [[-0.46, -0.38], [-0.88, -0.68], [-0.23, -0.57]])
        );
      case 52:
        return (
          ellipseAt(x, y, 0, -0.04, 0.58, 0.48) ||
          ellipseAt(x, y, 0, 0.62, 0.31, 0.27) ||
          polygonAt(x, y, [[-0.37, 0.23], [-0.78, 0.62], [-0.98, 0.57], [-0.83, 0.22], [-0.52, -0.12]]) ||
          polygonAt(x, y, [[0.37, 0.23], [0.78, 0.62], [0.98, 0.57], [0.83, 0.22], [0.52, -0.12]]) ||
          polygonAt(x, y, [[-0.38, -0.22], [-0.65, -0.56], [-0.78, -0.92], [-0.43, -0.82], [-0.17, -0.48]]) ||
          polygonAt(x, y, [[0.38, -0.22], [0.65, -0.56], [0.78, -0.92], [0.43, -0.82], [0.17, -0.48]]) ||
          polygonAt(x, y, [[-0.16, -0.43], [0, -0.72], [0.16, -0.43]])
        );
      case 53:
        return (
          ellipseAt(x, y, 0.02, 0.02, 0.82, 0.48) ||
          ellipseAt(x, y, 0.68, -0.12, 0.31, 0.27) ||
          polygonAt(x, y, [[-0.62, 0.12], [-1, 0.7], [-0.9, 0.13], [-0.65, -0.03]]) ||
          polygonAt(x, y, [[-0.65, -0.02], [-0.98, -0.7], [-0.86, -0.08], [-0.62, 0.1]]) ||
          polygonAt(x, y, [[-0.13, 0.4], [0.08, 0.94], [0.38, 0.38]]) ||
          polygonAt(x, y, [[0.12, -0.3], [0.55, -0.85], [0.27, -0.28]])
        );
      case 54:
        return (
          polygonAt(x, y, [
            [-0.2, -0.98], [0.2, -0.98], [0.14, -0.05], [0.47, 0.28],
            [0.33, 0.4], [0.04, 0.12], [-0.08, 0.52], [-0.26, 0.44],
            [-0.1, 0.04], [-0.42, 0.32], [-0.55, 0.17], [-0.18, -0.18],
          ]) ||
          ellipseAt(x, y, -0.43, 0.58, 0.42, 0.36) ||
          ellipseAt(x, y, 0, 0.72, 0.48, 0.31) ||
          ellipseAt(x, y, 0.43, 0.58, 0.42, 0.36) ||
          ellipseAt(x, y, -0.22, 0.89, 0.27, 0.19) ||
          ellipseAt(x, y, 0.25, 0.9, 0.29, 0.18)
        );
      case 55:
        return ellipseAt(x, y, 0, -0.08, 0.62, 0.58) ||
          ellipseAt(x, y, -0.48, 0.58, 0.26, 0.28) ||
          ellipseAt(x, y, 0.48, 0.58, 0.26, 0.28) ||
          ellipseAt(x, y, 0, 0.62, 0.42, 0.34) ||
          polygonAt(x, y, [[-0.58, 0.68], [-0.78, 1], [-0.22, 0.78]]) ||
          polygonAt(x, y, [[0.58, 0.68], [0.78, 1], [0.22, 0.78]]);
      case 56:
        return ellipseAt(x, y, 0, -0.18, 0.68, 0.58) ||
          ellipseAt(x, y, 0, 0.58, 0.44, 0.38) ||
          ellipseAt(x, y, -0.55, 0.72, 0.18, 0.12) ||
          ellipseAt(x, y, 0.55, 0.72, 0.18, 0.12) ||
          polygonAt(x, y, [[-0.38, -0.5], [-0.62, -0.96], [-0.12, -0.78]]) ||
          polygonAt(x, y, [[0.38, -0.5], [0.62, -0.96], [0.12, -0.78]]);
      case 57:
        return ellipseAt(x, y, 0, -0.18, 0.54, 0.68) ||
          ellipseAt(x, y, -0.42, 0.7, 0.28, 0.38) ||
          ellipseAt(x, y, 0.42, 0.7, 0.28, 0.38) ||
          ellipseAt(x, y, 0, 0.82, 0.32, 0.22);
      case 58:
        return ellipseAt(x, y, 0, -0.12, 0.68, 0.56) ||
          ellipseAt(x, y, 0.18, 0.58, 0.42, 0.38) ||
          polygonAt(x, y, [[-0.48, 0.5], [-0.92, 0.82], [-0.7, 0.2]]) ||
          polygonAt(x, y, [[-0.55, -0.28], [-0.98, -0.48], [-0.62, -0.72]]);
      case 59:
        return ellipseAt(x, y, 0, -0.05, 0.74, 0.62) ||
          ellipseAt(x, y, -0.42, 0.72, 0.28, 0.32) ||
          ellipseAt(x, y, 0.42, 0.72, 0.28, 0.32) ||
          polygonAt(x, y, [[-0.2, 0.88], [0, 0.98], [0.2, 0.88]]);
      case 60:
        return ellipseAt(x, y, 0.02, -0.02, 0.82, 0.72) ||
          ellipseAt(x, y, -0.7, 0.32, 0.32, 0.42) ||
          ellipseAt(x, y, 0.7, 0.32, 0.32, 0.42);
      case 61:
        return ellipseAt(x, y, 0, -0.02, 0.58, 0.72) ||
          ellipseAt(x, y, -0.42, 0.7, 0.22, 0.42) ||
          ellipseAt(x, y, 0.42, 0.7, 0.22, 0.42) ||
          polygonAt(x, y, [[-0.28, -0.48], [-0.48, -0.98], [-0.12, -0.56]]) ||
          polygonAt(x, y, [[0.28, -0.48], [0.48, -0.98], [0.12, -0.56]]);
      case 62:
        return ellipseAt(x, y, 0, -0.12, 0.68, 0.58) ||
          ellipseAt(x, y, 0, 0.62, 0.42, 0.34) ||
          polygonAt(x, y, [[-0.28, -0.48], [-0.55, -0.98], [-0.08, -0.62]]) ||
          polygonAt(x, y, [[0.28, -0.48], [0.55, -0.98], [0.08, -0.62]]);
      case 63:
        return ellipseAt(x, y, 0, -0.08, 0.75, 0.62) ||
          ellipseAt(x, y, 0, 0.68, 0.38, 0.32) ||
          polygonAt(x, y, [[-0.58, 0.22], [-0.98, 0.48], [-0.68, -0.12]]) ||
          polygonAt(x, y, [[0.58, 0.22], [0.98, 0.48], [0.68, -0.12]]) ||
          polygonAt(x, y, [[-0.25, -0.55], [-0.5, -0.96], [-0.05, -0.68]]) ||
          polygonAt(x, y, [[0.25, -0.55], [0.5, -0.96], [0.05, -0.68]]);
      case 64:
        return ellipseAt(x, y, 0, -0.12, 0.58, 0.68) ||
          ellipseAt(x, y, 0, 0.72, 0.33, 0.28) ||
          polygonAt(x, y, [[-0.28, -0.45], [-0.48, -0.96], [-0.05, -0.62]]) ||
          polygonAt(x, y, [[0.28, -0.45], [0.48, -0.96], [0.05, -0.62]]);
      case 65:
        return ellipseAt(x, y, 0, -0.05, 0.68, 0.58) ||
          ellipseAt(x, y, 0, 0.72, 0.32, 0.28) ||
          polygonAt(x, y, [[-0.5, -0.35], [-0.88, -0.72], [-0.38, -0.68]]) ||
          polygonAt(x, y, [[0.5, -0.35], [0.88, -0.72], [0.38, -0.68]]);
      case 66:
        return ellipseAt(x, y, 0, -0.12, 0.58, 0.68) ||
          ellipseAt(x, y, 0, 0.68, 0.28, 0.28) ||
          ellipseAt(x, y, -0.38, -0.72, 0.28, 0.32) ||
          ellipseAt(x, y, 0.38, -0.72, 0.28, 0.32);
      case 67:
        return ellipseAt(x, y, 0, -0.1, 0.68, 0.62) ||
          ellipseAt(x, y, 0, 0.72, 0.38, 0.28) ||
          ellipseAt(x, y, -0.72, 0.15, 0.22, 0.42) ||
          ellipseAt(x, y, 0.72, 0.15, 0.22, 0.42);
      case 68:
        return ellipseAt(x, y, 0, -0.12, 0.62, 0.7) ||
          ellipseAt(x, y, 0, 0.72, 0.36, 0.3) ||
          polygonAt(x, y, [[-0.35, 0.45], [-0.78, 0.98], [-0.12, 0.72]]) ||
          polygonAt(x, y, [[0.35, 0.45], [0.78, 0.98], [0.12, 0.72]]);
      case 69:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.62) ||
          ellipseAt(x, y, 0, 0.68, 0.38, 0.34) ||
          polygonAt(x, y, [[-0.48, -0.42], [-0.82, -0.88], [-0.24, -0.78]]) ||
          polygonAt(x, y, [[0.48, -0.42], [0.82, -0.88], [0.24, -0.78]]) ||
          polygonAt(x, y, [[-0.68, 0.18], [-0.98, 0.48], [-0.62, -0.12]]);
      case 70:
        return ellipseAt(x, y, 0, -0.08, 0.68, 0.58) ||
          ellipseAt(x, y, 0, 0.65, 0.38, 0.35) ||
          ellipseAt(x, y, -0.82, -0.12, 0.22, 0.22) ||
          ellipseAt(x, y, 0.82, -0.12, 0.22, 0.22);
      case 71:
        return ellipseAt(x, y, 0, -0.05, 0.75, 0.66) ||
          ellipseAt(x, y, -0.48, 0.68, 0.28, 0.34) ||
          ellipseAt(x, y, 0.48, 0.68, 0.28, 0.34);
      case 72:
        return ellipseAt(x, y, 0, -0.08, 0.75, 0.58) ||
          ellipseAt(x, y, 0.12, 0.64, 0.48, 0.34) ||
          polygonAt(x, y, [[-0.55, -0.2], [-1, -0.5], [-0.62, 0.12]]) ||
          polygonAt(x, y, [[-0.45, 0.35], [-0.92, 0.72], [-0.55, 0]]);
      case 73:
        return ellipseAt(x, y, 0, -0.12, 0.58, 0.52) ||
          ellipseAt(x, y, 0.18, 0.5, 0.38, 0.34) ||
          polygonAt(x, y, [[-0.35, -0.35], [-0.78, -0.78], [-0.18, -0.68]]) ||
          polygonAt(x, y, [[-0.4, 0.55], [-0.82, 0.92], [-0.12, 0.78]]);
      case 74:
        return ellipseAt(x, y, 0, -0.15, 0.72, 0.5) ||
          ellipseAt(x, y, 0.48, 0.5, 0.38, 0.38) ||
          polygonAt(x, y, [[-0.5, -0.35], [-0.98, -0.72], [-0.58, 0.12]]) ||
          polygonAt(x, y, [[0.15, 0.72], [0.48, 1], [0.62, 0.72]]);
      case 75:
        return ellipseAt(x, y, 0, -0.12, 0.68, 0.54) ||
          ellipseAt(x, y, 0.48, 0.58, 0.38, 0.36) ||
          polygonAt(x, y, [[-0.45, -0.2], [-0.95, -0.48], [-0.58, 0.18]]) ||
          polygonAt(x, y, [[-0.35, -0.48], [-0.68, -0.92], [-0.12, -0.68]]);
      case 76:
        return ellipseAt(x, y, 0, -0.05, 0.7, 0.62) ||
          ellipseAt(x, y, 0, 0.72, 0.34, 0.28) ||
          ellipseAt(x, y, -0.35, -0.72, 0.42, 0.2) ||
          ellipseAt(x, y, 0.35, -0.72, 0.42, 0.2);
      case 77:
        return ellipseAt(x, y, 0, -0.08, 0.65, 0.52) ||
          ellipseAt(x, y, 0.2, 0.58, 0.38, 0.34) ||
          starAt(x, y, 8, 0.55) ||
          polygonAt(x, y, [[-0.65, -0.25], [-1, -0.55], [-0.7, 0.12]]);
      case 78:
        return ellipseAt(x, y, 0, -0.12, 0.62, 0.55) ||
          ellipseAt(x, y, 0, 0.62, 0.38, 0.35) ||
          polygonAt(x, y, [[-0.5, 0.28], [-0.98, 0.72], [-0.62, -0.05]]) ||
          polygonAt(x, y, [[0.5, 0.28], [0.98, 0.72], [0.62, -0.05]]);
      case 79:
        return ellipseAt(x, y, 0, -0.15, 0.68, 0.5) ||
          ellipseAt(x, y, 0.45, 0.48, 0.42, 0.38) ||
          polygonAt(x, y, [[-0.52, -0.28], [-0.98, -0.62], [-0.58, 0.08]]) ||
          polygonAt(x, y, [[-0.3, -0.52], [-0.55, -0.98], [-0.05, -0.68]]);
      case 80:
        return ellipseAt(x, y, 0, -0.18, 0.58, 0.62) ||
          ellipseAt(x, y, -0.4, 0.58, 0.28, 0.38) ||
          ellipseAt(x, y, 0.4, 0.58, 0.28, 0.38) ||
          polygonAt(x, y, [[-0.58, -0.4], [-0.92, -0.82], [-0.28, -0.68]]) ||
          polygonAt(x, y, [[0.58, -0.4], [0.92, -0.82], [0.28, -0.68]]);
      case 81:
        return ellipseAt(x, y, 0, -0.08, 0.72, 0.58) ||
          ellipseAt(x, y, 0.48, 0.5, 0.38, 0.36) ||
          polygonAt(x, y, [[-0.5, -0.22], [-0.98, -0.52], [-0.62, 0.12]]) ||
          polygonAt(x, y, [[-0.45, 0.32], [-0.92, 0.78], [-0.35, 0.05]]);
      case 82:
        return ellipseAt(x, y, 0, -0.08, 0.58, 0.5) ||
          ellipseAt(x, y, -0.48, 0.42, 0.28, 0.48) ||
          ellipseAt(x, y, 0.48, 0.42, 0.28, 0.48) ||
          polygonAt(x, y, [[-0.18, 0.68], [0, 1], [0.18, 0.68]]);
      case 83:
        return ellipseAt(x, y, -0.45, 0.1, 0.38, 0.24) ||
          ellipseAt(x, y, 0.45, 0.1, 0.38, 0.24) ||
          ellipseAt(x, y, 0, -0.15, 0.35, 0.5) ||
          ellipseAt(x, y, 0, 0.58, 0.25, 0.18);
      case 84:
        return ellipseAt(x, y, 0, -0.05, 0.68, 0.58) ||
          ellipseAt(x, y, -0.48, -0.48, 0.32, 0.18) ||
          ellipseAt(x, y, 0.48, -0.48, 0.32, 0.18) ||
          ellipseAt(x, y, 0, 0.62, 0.18, 0.18);
      case 85:
        return ellipseAt(x, y, 0, -0.12, 0.58, 0.5) ||
          ellipseAt(x, y, -0.58, 0.42, 0.32, 0.18) ||
          ellipseAt(x, y, 0.58, 0.42, 0.32, 0.18) ||
          ellipseAt(x, y, 0, 0.72, 0.22, 0.22);
      case 86:
        return ellipseAt(x, y, 0, -0.12, 0.68, 0.42) ||
          ellipseAt(x, y, 0.55, 0.32, 0.32, 0.22) ||
          polygonAt(x, y, [[-0.52, -0.28], [-0.98, -0.72], [-0.58, 0.12]]) ||
          ellipseAt(x, y, 0, 0.58, 0.22, 0.22);
      case 87:
        return ellipseAt(x, y, 0, -0.12, 0.58, 0.48) ||
          ellipseAt(x, y, -0.42, -0.58, 0.38, 0.26) ||
          ellipseAt(x, y, 0.42, -0.58, 0.38, 0.26) ||
          ellipseAt(x, y, 0, 0.62, 0.24, 0.32);
      case 88:
        return ellipseAt(x, y, 0, -0.05, 0.62, 0.52) ||
          ellipseAt(x, y, -0.48, 0.55, 0.24, 0.32) ||
          ellipseAt(x, y, 0.48, 0.55, 0.24, 0.32) ||
          ellipseAt(x, y, 0, 0.78, 0.18, 0.18);
      case 89:
        return ellipseAt(x, y, 0, -0.05, 0.68, 0.62) ||
          ellipseAt(x, y, -0.62, -0.45, 0.28, 0.48) ||
          ellipseAt(x, y, 0.62, -0.45, 0.28, 0.48) ||
          ellipseAt(x, y, 0, 0.72, 0.34, 0.26);
      case 90:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.58) ||
          ellipseAt(x, y, 0.62, 0.42, 0.32, 0.32) ||
          ellipseAt(x, y, -0.62, 0.42, 0.32, 0.32);
      case 91:
        return ellipseAt(x, y, 0, -0.08, 0.62, 0.48) ||
          ellipseAt(x, y, -0.38, 0.58, 0.28, 0.34) ||
          ellipseAt(x, y, 0.38, 0.58, 0.28, 0.34) ||
          ellipseAt(x, y, 0, 0.82, 0.18, 0.16);
      case 92:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.5) ||
          ellipseAt(x, y, -0.62, 0.28, 0.32, 0.42) ||
          ellipseAt(x, y, 0.62, 0.28, 0.32, 0.42) ||
          ellipseAt(x, y, 0, 0.65, 0.34, 0.32);
      case 93:
        return ellipseAt(x, y, 0, -0.1, 0.78, 0.52) ||
          ellipseAt(x, y, 0.62, 0.42, 0.32, 0.32) ||
          ellipseAt(x, y, -0.62, 0.42, 0.32, 0.32) ||
          polygonAt(x, y, [[-0.18, 0.68], [0, 1], [0.18, 0.68]]);
      case 94:
        return ellipseAt(x, y, 0, -0.05, 0.68, 0.58) ||
          ellipseAt(x, y, -0.48, -0.55, 0.32, 0.32) ||
          ellipseAt(x, y, 0.48, -0.55, 0.32, 0.32) ||
          ellipseAt(x, y, 0, 0.72, 0.28, 0.28);
      case 95:
        return ellipseAt(x, y, 0, -0.08, 0.68, 0.48) ||
          ellipseAt(x, y, 0.48, 0.52, 0.38, 0.34) ||
          polygonAt(x, y, [[-0.45, -0.28], [-0.95, -0.62], [-0.58, 0.12]]);
      case 96:
        return ellipseAt(x, y, 0, -0.12, 0.68, 0.52) ||
          ellipseAt(x, y, -0.48, 0.48, 0.32, 0.38) ||
          ellipseAt(x, y, 0.48, 0.48, 0.32, 0.38) ||
          ellipseAt(x, y, 0, 0.78, 0.22, 0.22);
      case 97:
        return ellipseAt(x, y, 0, -0.18, 0.68, 0.58) ||
          ellipseAt(x, y, -0.48, 0.52, 0.32, 0.38) ||
          ellipseAt(x, y, 0.48, 0.52, 0.32, 0.38) ||
          ellipseAt(x, y, 0, 0.72, 0.28, 0.28);
      case 98:
        return ellipseAt(x, y, 0, -0.12, 0.62, 0.68) ||
          ellipseAt(x, y, -0.52, 0.55, 0.26, 0.34) ||
          ellipseAt(x, y, 0.52, 0.55, 0.26, 0.34) ||
          ellipseAt(x, y, 0, 0.82, 0.22, 0.18);
      case 99:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.58) ||
          ellipseAt(x, y, 0.5, 0.58, 0.38, 0.34) ||
          ellipseAt(x, y, -0.5, 0.58, 0.38, 0.34);
      case 100:
        return polygonAt(x, y, [
          [-0.92, -0.18], [-0.72, -0.72], [-0.22, -0.92],
          [0.42, -0.62], [0.82, 0.05], [0.62, 0.38],
          [0.42, 0.12], [0.08, -0.08], [-0.32, -0.38],
          [-0.72, -0.42],
        ]);
      case 101:
        return ellipseAt(x, y, 0, -0.12, 0.62, 0.68) ||
          polygonAt(x, y, [[-0.12, 0.58], [0, 0.98], [0.12, 0.58]]);
      case 102:
        return ellipseAt(x, y, -0.38, -0.18, 0.42, 0.42) ||
          ellipseAt(x, y, 0.38, -0.18, 0.42, 0.42) ||
          polygonAt(x, y, [[-0.38, 0.18], [0, 0.98], [0.38, 0.18]]);
      case 103:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.72);
      case 104:
        return ellipseAt(x, y, 0, -0.18, 0.95, 0.62);
      case 105:
        return ellipseAt(x, y, 0, -0.28, 0.68, 0.58) ||
          polygonAt(x, y, [[-0.18, 0.12], [-0.55, 0.62], [-0.18, 0.78], [0.12, 0.45]]) ||
          polygonAt(x, y, [[0.18, 0.12], [0.55, 0.62], [0.18, 0.78], [-0.12, 0.45]]);
      case 106:
        return ellipseAt(x, y, -0.42, -0.42, 0.38, 0.38) ||
          ellipseAt(x, y, 0.42, -0.42, 0.38, 0.38) ||
          ellipseAt(x, y, -0.38, 0.32, 0.38, 0.38) ||
          ellipseAt(x, y, 0.38, 0.32, 0.38, 0.38) ||
          ellipseAt(x, y, 0, -0.02, 0.38, 0.38);
      case 107:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.68);
      case 108:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.62);
      case 109:
        return ellipseAt(x, y, 0, -0.12, 0.72, 0.72);
      case 110:
        return ellipseAt(x, y, 0, -0.28, 0.62, 0.48) ||
          polygonAt(x, y, [[-0.12, 0.08], [0.12, 0.08], [0.05, 0.92], [-0.05, 0.92]]);
      case 111:
        return polygonAt(x, y, [[-0.12, -0.98], [0.12, -0.98], [0.24, 0.18], [0.05, 0.58], [-0.18, 0.12]]);
      case 112:
        return ellipseAt(x, y, 0, -0.18, 0.42, 0.76) ||
          polygonAt(x, y, [[-0.32, 0.25], [-0.68, 0.72], [-0.18, 0.55]]) ||
          polygonAt(x, y, [[0.32, 0.25], [0.68, 0.72], [0.18, 0.55]]);
      case 113:
        return ellipseAt(x, y, 0, -0.18, 0.64, 0.44) ||
          ellipseAt(x, y, -0.48, 0.18, 0.36, 0.38) ||
          ellipseAt(x, y, 0.48, 0.18, 0.36, 0.38) ||
          ellipseAt(x, y, 0, 0.52, 0.42, 0.36);
      case 114:
        return ellipseAt(x, y, 0, -0.18, 0.82, 0.68) ||
          ellipseAt(x, y, -0.72, 0.18, 0.24, 0.24) ||
          ellipseAt(x, y, 0.72, 0.18, 0.24, 0.24);
      case 115:
        return ellipseAt(x, y, 0, 0.72, 0.24, 0.24) ||
          polygonAt(x, y, [[-0.18, 0.52], [0.18, 0.52], [0.38, -0.05], [-0.38, -0.05]]) ||
          polygonAt(x, y, [[-0.28, 0.12], [-0.92, 0.52], [-0.68, -0.02], [-0.18, -0.05]]) ||
          polygonAt(x, y, [[0.28, 0.12], [0.92, -0.18], [0.62, -0.42], [0.18, -0.05]]) ||
          polygonAt(x, y, [[-0.18, -0.18], [-0.58, -0.98], [-0.18, -0.98]]) ||
          polygonAt(x, y, [[0.18, -0.18], [0.58, -0.98], [0.18, -0.98]]);
      case 116:
        return ellipseAt(x, y, 0, 0.72, 0.24, 0.24) ||
          polygonAt(x, y, [[-0.18, 0.52], [0.18, 0.52], [0.28, -0.08], [-0.28, -0.08]]) ||
          polygonAt(x, y, [[-0.22, 0.28], [-0.82, 0.82], [-0.58, 0.28], [-0.12, 0]]) ||
          polygonAt(x, y, [[0.22, 0.28], [0.82, -0.18], [0.58, -0.48], [0.12, 0]]) ||
          polygonAt(x, y, [[-0.18, -0.18], [-0.72, -0.58], [-0.38, -0.82], [0.18, -0.12]]);
      case 117:
        return ellipseAt(x, y, 0, 0.72, 0.24, 0.24) ||
          polygonAt(x, y, [[-0.18, 0.52], [0.18, 0.52], [0.32, -0.12], [-0.32, -0.12]]) ||
          polygonAt(x, y, [[-0.28, 0.35], [-0.92, 0.02], [-0.68, -0.18], [-0.12, 0]]) ||
          polygonAt(x, y, [[0.28, 0.35], [0.92, 0.02], [0.68, -0.18], [0.12, 0]]) ||
          polygonAt(x, y, [[-0.18, -0.18], [-0.38, -0.98], [-0.08, -0.98], [0.18, -0.12]]) ||
          polygonAt(x, y, [[0.18, -0.18], [0.38, -0.98], [0.08, -0.98], [-0.12, -0.12]]);
      case 118:
        return ellipseAt(x, y, 0, 0.72, 0.24, 0.24) ||
          polygonAt(x, y, [[-0.28, 0.52], [0.28, 0.52], [0.38, -0.12], [-0.38, -0.12]]) ||
          polygonAt(x, y, [[-0.32, 0.25], [-0.92, 0.48], [-0.62, 0.05], [-0.12, 0]]) ||
          polygonAt(x, y, [[0.32, 0.25], [0.92, 0.48], [0.62, 0.05], [0.12, 0]]) ||
          polygonAt(x, y, [[-0.25, -0.12], [-0.92, -0.38], [-0.58, -0.58], [-0.08, -0.22]]);
      case 119:
        return ellipseAt(x, y, 0, 0.62, 0.32, 0.32) ||
          polygonAt(x, y, [[-0.32, 0.38], [0.32, 0.38], [0.42, -0.38], [-0.42, -0.38]]) ||
          polygonAt(x, y, [[-0.38, 0.22], [-0.82, 0.62], [-0.62, 0.02], [-0.22, -0.02]]) ||
          polygonAt(x, y, [[0.38, 0.22], [0.82, 0.62], [0.62, 0.02], [0.22, -0.02]]) ||
          polygonAt(x, y, [[-0.28, -0.38], [-0.48, -0.98], [-0.08, -0.98], [0.12, -0.32]]) ||
          polygonAt(x, y, [[0.28, -0.38], [0.48, -0.98], [0.08, -0.98], [-0.12, -0.32]]);
      default:
        return Math.abs(x) <= 0.98 && Math.abs(y) <= 0.98;
    }
  }, rows, cols);
}

const MIN_DUEL_MASK = 560;
const MIN_MULTIPLAYER_MASK = 840;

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

export function detailedShapeForGrid(index: number, rows: number, cols: number): PuzzleShape {
  const shapeIndex = DETAILED_SHAPE_INDICES[Math.abs(index) % DUEL_SHAPE_COUNT];
  const mask = maskForIndex(shapeIndex, rows, cols);
  const minimum = Math.max(420, Math.floor(rows * cols * 0.34));
  if (mask.size < minimum) {
    const expanded = new Set(mask);
    while (expanded.size < minimum) {
      const before = expanded.size;
      for (const key of [...expanded]) {
        const [row, col] = key.split(',').map(Number);
        for (const [r, c] of [[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]) {
          if (r >= 0 && c >= 0 && r < rows && c < cols) expanded.add(`${r},${c}`);
        }
      }
      if (expanded.size === before) break;
    }
    return {
      name: DUEL_SHAPE_NAMES[shapeIndex],
      rows,
      cols,
      mask: expanded,
    };
  }
  return {
    name: DUEL_SHAPE_NAMES[shapeIndex],
    rows,
    cols,
    mask,
  };
}

/** Preferred shape for a seed (generation may use the next outline if this one cannot fit 50 arrows). */
export function duelShape(seed: number): PuzzleShape {
  return duelShapeFromIndex(Math.abs(seed >>> 0) % DUEL_SHAPE_COUNT);
}
