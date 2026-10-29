import Svg, { Path } from 'react-native-svg';

import { DELTA } from '../game/types';
import type { Arrow, Cell } from '../game/types';

type Props = {
  arrow: Arrow;
  cell: number;
  width: number;
  height: number;
  color: string;
  frozen?: boolean;
  travel?: number;
};

type Point = { x: number; y: number };

const TAIL_STUB_RATIO = 0.35;

function center(cellPos: Cell, size: number): Point {
  return {
    x: cellPos.c * size + size / 2,
    y: cellPos.r * size + size / 2,
  };
}

function span(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function strokeWidth(cell: number) {
  return Math.max(5.5, cell * 0.36);
}

function flowedPoints(arrow: Arrow, cell: number, travel: number): Point[] {
  const step = DELTA[arrow.dir];
  const points = arrow.cells.map((spot) => center(spot, cell));
  if (points.length === 1) {
    points.unshift({
      x: points[0].x - step.c * cell * TAIL_STUB_RATIO,
      y: points[0].y - step.r * cell * TAIL_STUB_RATIO,
    });
  }
  let length = 0;
  for (let i = 1; i < points.length; i += 1) length += span(points[i - 1], points[i]);
  const head = points[points.length - 1];
  const extra = Math.max(cell * 4, travel + length + cell);
  points.push({ x: head.x + step.c * extra, y: head.y + step.r * extra });

  const start = travel;
  const end = travel + length;
  const slice: Point[] = [];
  let cursor = 0;
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1];
    const to = points[i];
    const segment = span(from, to);
    const segEnd = cursor + segment;
    if (segEnd < start - 0.01) {
      cursor = segEnd;
      continue;
    }
    if (cursor > end + 0.01) break;
    const enter = Math.max(start, cursor);
    const leave = Math.min(end, segEnd);
    const t0 = segment === 0 ? 0 : (enter - cursor) / segment;
    const t1 = segment === 0 ? 1 : (leave - cursor) / segment;
    const p0 = { x: from.x + (to.x - from.x) * t0, y: from.y + (to.y - from.y) * t0 };
    const p1 = { x: from.x + (to.x - from.x) * t1, y: from.y + (to.y - from.y) * t1 };
    if (slice.length === 0 || span(slice[slice.length - 1], p0) > 0.4) slice.push(p0);
    if (span(slice[slice.length - 1], p1) > 0.4) slice.push(p1);
    if (segEnd >= end - 0.01) break;
    cursor = segEnd;
  }
  return slice.length >= 2 ? slice : points.slice(0, 2);
}

function restingPoints(arrow: Arrow, cell: number): Point[] {
  const step = DELTA[arrow.dir];
  const points = arrow.cells.map((spot) => center(spot, cell));
  if (points.length === 1) {
    points.unshift({
      x: points[0].x - step.c * cell * TAIL_STUB_RATIO,
      y: points[0].y - step.r * cell * TAIL_STUB_RATIO,
    });
  }
  return points;
}

function headAngle(arrow: Arrow, points: Point[]) {
  const step = DELTA[arrow.dir];
  if (points.length >= 2) {
    const end = points[points.length - 1];
    const prev = points[points.length - 2];
    return Math.atan2(end.y - prev.y, end.x - prev.x);
  }
  return Math.atan2(step.r, step.c);
}

/** Simple solid triangle — classic puzzle style. */
function headTriangle(anchor: Point, angle: number, cell: number, shaftW: number): Point[] {
  const tipLen = Math.max(shaftW * 1.05, cell * 0.44);
  const halfBase = shaftW * 0.52;
  const base = {
    x: anchor.x - Math.cos(angle) * tipLen * 0.72,
    y: anchor.y - Math.sin(angle) * tipLen * 0.72,
  };
  const tip = {
    x: anchor.x + Math.cos(angle) * tipLen,
    y: anchor.y + Math.sin(angle) * tipLen,
  };
  const left = {
    x: base.x + Math.cos(angle + Math.PI / 2) * halfBase,
    y: base.y + Math.sin(angle + Math.PI / 2) * halfBase,
  };
  const right = {
    x: base.x + Math.cos(angle - Math.PI / 2) * halfBase,
    y: base.y + Math.sin(angle - Math.PI / 2) * halfBase,
  };
  return [left, tip, right];
}

function polylinePath(points: Point[]) {
  if (points.length < 2) return '';
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
}

function pathFromPoints(points: Point[]) {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ') + ' Z';
}

function bounds(parts: Point[][], pad: number) {
  const flat = parts.flat();
  if (flat.length === 0) {
    return { minX: 0, minY: 0, maxX: pad, maxY: pad, local: (p: Point) => p };
  }
  const xs = flat.map((p) => p.x);
  const ys = flat.map((p) => p.y);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const maxX = Math.max(...xs) + pad;
  const maxY = Math.max(...ys) + pad;
  return {
    minX,
    minY,
    maxX,
    maxY,
    local: (p: Point) => ({ x: p.x - minX, y: p.y - minY }),
  };
}

function localPath(d: string, local: (p: Point) => Point) {
  return d.replace(/([ML])\s*([\d.-]+)\s+([\d.-]+)/g, (_, cmd, x, y) => {
    const p = local({ x: Number(x), y: Number(y) });
    return `${cmd} ${p.x} ${p.y}`;
  });
}

function renderArrow(points: Point[], angle: number, cell: number, color: string, frozen: boolean) {
  const shaftW = strokeWidth(cell);
  const anchor = points[points.length - 1];
  const head = headTriangle(anchor, angle, cell, shaftW);
  const tipLen = Math.max(shaftW * 1.05, cell * 0.44);
  const shaftEnd = {
    x: anchor.x - Math.cos(angle) * tipLen * 0.72,
    y: anchor.y - Math.sin(angle) * tipLen * 0.72,
  };
  const shaftPts = points.length >= 2 ? [...points.slice(0, -1), shaftEnd] : points;
  const shaftD = polylinePath(shaftPts);

  const fill = frozen ? '#6EC8E8' : color;
  const { minX, minY, maxX, maxY, local } = bounds([head, shaftPts], cell * 0.65);
  const headLocal = head.map(local);
  const shaftLocal = localPath(shaftD, local);

  return (
    <Svg
      width={maxX - minX}
      height={maxY - minY}
      style={{ position: 'absolute', left: minX, top: minY, overflow: 'visible' }}
    >
      {shaftLocal ? (
        <Path
          d={shaftLocal}
          stroke={fill}
          strokeWidth={shaftW}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : null}
      <Path d={pathFromPoints(headLocal)} fill={fill} />
    </Svg>
  );
}

export function ArrowGlyph({ arrow, cell, color, frozen = false, travel = 0 }: Props) {
  const points = travel > 0 ? flowedPoints(arrow, cell, travel) : restingPoints(arrow, cell);
  const angle = headAngle(arrow, points);
  return renderArrow(points, angle, cell, color, frozen);
}
