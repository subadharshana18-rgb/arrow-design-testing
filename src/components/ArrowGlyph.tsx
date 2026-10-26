import Svg, { Path, Polygon } from 'react-native-svg';

import { DELTA } from '../game/types';
import type { Arrow, Cell } from '../game/types';

type Props = {
  arrow: Arrow;
  cell: number;
  width: number;
  height: number;
  color: string;
  frozen?: boolean;
  /** How far the arrow has slid forward along its path, in pixels. */
  travel?: number;
};

type Point = { x: number; y: number };

function center(cellPos: Cell, size: number): Point {
  return {
    x: cellPos.c * size + size / 2,
    y: cellPos.r * size + size / 2,
  };
}

function span(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** The part of the path from `start` to `end`, then continuing straight off the head. */
function flowedPoints(arrow: Arrow, cell: number, travel: number): Point[] {
  const step = DELTA[arrow.dir];
  const points = arrow.cells.map((spot) => center(spot, cell));
  if (points.length === 1) {
    points.unshift({
      x: points[0].x - step.c * cell * 0.2,
      y: points[0].y - step.r * cell * 0.2,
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

function draw(points: Point[], angle: number, cell: number, color: string, frozen = false) {
  const end = points[points.length - 1];
  const tipX = end.x + Math.cos(angle) * cell * 0.5;
  const tipY = end.y + Math.sin(angle) * cell * 0.5;
  const headLen = cell * 0.62;
  const headW = cell * 0.28;
  const baseX = tipX - Math.cos(angle) * headLen;
  const baseY = tipY - Math.sin(angle) * headLen;
  const leftX = baseX + Math.cos(angle + Math.PI / 2) * (headW / 2);
  const leftY = baseY + Math.sin(angle + Math.PI / 2) * (headW / 2);
  const rightX = baseX + Math.cos(angle - Math.PI / 2) * (headW / 2);
  const rightY = baseY + Math.sin(angle - Math.PI / 2) * (headW / 2);
  const shaft = points.slice();
  shaft[shaft.length - 1] = { x: baseX, y: baseY };
  const hiX = tipX + (leftX - tipX) * 0.22;
  const hiY = tipY + (leftY - tipY) * 0.22;
  const hiBaseX = tipX - Math.cos(angle) * headLen * 0.2 + Math.cos(angle + Math.PI / 2) * headW * 0.02;
  const hiBaseY = tipY - Math.sin(angle) * headLen * 0.2 + Math.sin(angle + Math.PI / 2) * headW * 0.02;

  const shaftW = Math.max(2.25, cell * 0.19);

  const xs = [tipX, leftX, rightX, ...shaft.map((point) => point.x)];
  const ys = [tipY, leftY, rightY, ...shaft.map((point) => point.y)];
  const minX = Math.min(...xs) - cell;
  const minY = Math.min(...ys) - cell;
  const maxX = Math.max(...xs) + cell;
  const maxY = Math.max(...ys) + cell;
  const local = (point: Point) => ({ x: point.x - minX, y: point.y - minY });
  const moved = shaft.map(local);
  const tip = local({ x: tipX, y: tipY });
  const left = local({ x: leftX, y: leftY });
  const right = local({ x: rightX, y: rightY });
  const hi = local({ x: hiX, y: hiY });
  const hiBase = local({ x: hiBaseX, y: hiBaseY });
  const d = moved.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  const headPoints = `${tip.x},${tip.y} ${left.x},${left.y} ${right.x},${right.y}`;

  return (
    <Svg width={maxX - minX} height={maxY - minY} style={{ position: 'absolute', left: minX, top: minY, overflow: 'visible' }}>
      <Path
        d={d}
        stroke={color}
        strokeWidth={shaftW}
        strokeOpacity={0.88}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {frozen ? (
        <Path
          d={d}
          stroke="#E8FAFF"
          strokeWidth={Math.max(1, shaftW * 0.3)}
          strokeOpacity={0.82}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : null}
      <Polygon points={headPoints} fill={color} fillOpacity={0.92} />
      {frozen ? <Polygon points={headPoints} fill="#E8FAFF" fillOpacity={0.72} /> : null}
      <Polygon points={`${tip.x},${tip.y} ${hi.x},${hi.y} ${hiBase.x},${hiBase.y}`} fill="rgba(255,255,255,0.35)" />
    </Svg>
  );
}

export function ArrowGlyph({ arrow, cell, color, frozen = false, travel = 0 }: Props) {
  const step = DELTA[arrow.dir];
  const angle = Math.atan2(step.r, step.c);
  if (travel > 0) {
    return draw(flowedPoints(arrow, cell, travel), angle, cell, color, frozen);
  }

  const head = center(arrow.cells[arrow.cells.length - 1], cell);
  const points = arrow.cells.map((spot) => center(spot, cell));
  if (points.length === 1) {
    points.unshift({
      x: head.x - step.c * cell * 0.2,
      y: head.y - step.r * cell * 0.2,
    });
  }
  return draw(points, angle, cell, color, frozen);
}
