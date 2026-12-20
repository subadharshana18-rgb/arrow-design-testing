import Svg, { Circle, G, Line, Path, Polygon, Polyline } from 'react-native-svg';

import {
  DEFAULT_ARROW_STYLE,
  type ArrowHeadShape,
  type ArrowTailShape,
  type ArrowVisualStyle,
} from '../game/arrowStyles';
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
  arrowStyle?: ArrowVisualStyle;
};

type Point = { x: number; y: number };
type RenderPass = 'glow' | 'outline' | 'body' | 'core';

const TAIL_STUB_RATIO = 0.38;

function center(cellPos: Cell, size: number): Point {
  return {
    x: cellPos.c * size + size / 2,
    y: cellPos.r * size + size / 2,
  };
}

function span(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function polylineLength(points: Point[]) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += span(points[i - 1], points[i]);
  return total;
}

function strokeWidth(cell: number, shaftScale = 1) {
  return Math.max(5.5, cell * 0.34) * shaftScale;
}

function unitVec(from: Point, to: Point): Point {
  const len = span(from, to);
  if (len < 0.0001) return { x: 1, y: 0 };
  return { x: (to.x - from.x) / len, y: (to.y - from.y) / len };
}

function simplifyPoints(raw: Point[]): Point[] {
  const deduped: Point[] = [];
  for (const pt of raw) {
    if (deduped.length === 0 || span(deduped[deduped.length - 1], pt) > 0.5) {
      deduped.push(pt);
    }
  }
  if (deduped.length <= 2) return deduped;

  const out: Point[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i += 1) {
    const prev = out[out.length - 1];
    const curr = deduped[i];
    const next = deduped[i + 1];
    const u1 = unitVec(prev, curr);
    const u2 = unitVec(curr, next);
    const dot = u1.x * u2.x + u1.y * u2.y;
    const cross = Math.abs(u1.x * u2.y - u1.y * u2.x);
    if (cross < 0.03 && dot > 0) continue;
    out.push(curr);
  }
  out.push(deduped[deduped.length - 1]);
  return out;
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
  const length = polylineLength(points);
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

function trimShaftEnd(points: Point[], pullBack: number, minKeep: number): Point[] {
  if (points.length < 2 || pullBack <= 0) return points;
  const total = polylineLength(points);
  const actualTrim = Math.min(pullBack, Math.max(0, total - minKeep));
  if (actualTrim <= 0.1) return points;

  const result = points.map((p) => ({ ...p }));
  let remaining = actualTrim;
  while (result.length > 2 && remaining > 0) {
    const lastIdx = result.length - 1;
    const segLen = span(result[lastIdx - 1], result[lastIdx]);
    if (segLen <= remaining) {
      remaining -= segLen;
      result.pop();
    } else {
      break;
    }
  }
  const lastIdx = result.length - 1;
  const prev = result[lastIdx - 1];
  const end = result[lastIdx];
  const segLen = span(prev, end);
  if (segLen > 0.01 && remaining > 0) {
    const ratio = Math.max(0, (segLen - remaining) / segLen);
    result[lastIdx] = {
      x: prev.x + (end.x - prev.x) * ratio,
      y: prev.y + (end.y - prev.y) * ratio,
    };
  }
  return result;
}

function trimShaftStart(points: Point[], pullForward: number, minKeep: number): Point[] {
  if (points.length < 2 || pullForward <= 0) return points;
  const total = polylineLength(points);
  const actualTrim = Math.min(pullForward, Math.max(0, total - minKeep));
  if (actualTrim <= 0.1) return points;

  const result = points.map((p) => ({ ...p }));
  let remaining = actualTrim;
  while (result.length > 2 && remaining > 0) {
    const segLen = span(result[0], result[1]);
    if (segLen <= remaining) {
      remaining -= segLen;
      result.shift();
    } else {
      break;
    }
  }
  const start = result[0];
  const next = result[1];
  const segLen = span(start, next);
  if (segLen > 0.01 && remaining > 0) {
    const ratio = Math.min(1, remaining / segLen);
    result[0] = {
      x: start.x + (next.x - start.x) * ratio,
      y: start.y + (next.y - start.y) * ratio,
    };
  }
  return result;
}

function pointsAlongSegments(points: Point[], spacing: number): Point[] {
  if (points.length < 2 || spacing <= 1) return [];
  const total = polylineLength(points);
  const out: Point[] = [];
  let nextAt = spacing * 0.65;
  let traveled = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = span(a, b);
    while (nextAt <= traveled + segLen && nextAt < total - spacing * 0.35) {
      const t = segLen === 0 ? 0 : (nextAt - traveled) / segLen;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      nextAt += spacing;
    }
    traveled += segLen;
  }
  return out;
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

function tailAngle(arrow: Arrow, points: Point[]) {
  const step = DELTA[arrow.dir];
  if (points.length >= 2) {
    const tail = points[0];
    const next = points[1];
    return Math.atan2(tail.y - next.y, tail.x - next.x);
  }
  return Math.atan2(-step.r, -step.c);
}

function polylinePath(points: Point[]) {
  if (points.length < 2) return '';
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
}

function closedPathFromPoints(points: Point[]) {
  if (points.length < 3) return '';
  return (
    points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ') + ' Z'
  );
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

/**
 * Builds one seamless closed polygon perimeter around the entire arrow:
 * left rail -> corners -> arrowhead wing -> sharp tip -> opposite wing -> right rail -> flat tail -> Z.
 * Eliminates all overlapping seams between shaft, corners, and head.
 */
function buildClosedArrowOutline(
  rawPoints: Point[],
  halfShaft: number,
  halfWing: number,
  tipForward: number,
  shoulderBack: number,
): Point[] | null {
  const pts = simplifyPoints(rawPoints);
  if (pts.length < 2) return null;

  const anchor = pts[pts.length - 1];
  const prevEnd = pts[pts.length - 2];
  const lastSegLen = span(prevEnd, anchor);
  if (lastSegLen < 1) return null;

  const uLast = unitVec(prevEnd, anchor);
  const nLast = { x: -uLast.y, y: uLast.x };

  // Keep the last segment alive so the arrowhead never kinks around corners during animation.
  const safeBack = Math.min(shoulderBack, Math.max(0, lastSegLen - 1.5));
  const shoulder = {
    x: anchor.x - uLast.x * safeBack,
    y: anchor.y - uLast.y * safeBack,
  };
  const bodyPts = [...pts.slice(0, -1), shoulder];
  const m = bodyPts.length;

  const left: Point[] = [];
  const right: Point[] = [];

  for (let i = 0; i < m; i += 1) {
    if (i === 0) {
      const u = unitVec(bodyPts[0], bodyPts[1]);
      const n = { x: -u.y, y: u.x };
      left.push({ x: bodyPts[0].x + n.x * halfShaft, y: bodyPts[0].y + n.y * halfShaft });
      right.push({ x: bodyPts[0].x - n.x * halfShaft, y: bodyPts[0].y - n.y * halfShaft });
      continue;
    }

    if (i === m - 1) {
      left.push({ x: shoulder.x + nLast.x * halfShaft, y: shoulder.y + nLast.y * halfShaft });
      right.push({ x: shoulder.x - nLast.x * halfShaft, y: shoulder.y - nLast.y * halfShaft });
      continue;
    }

    const prev = bodyPts[i - 1];
    const curr = bodyPts[i];
    const next = bodyPts[i + 1];
    const prevLen = span(prev, curr);
    const nextLen = span(curr, next);
    const uPrev = unitVec(prev, curr);
    const uNext = unitVec(curr, next);
    const nPrev = { x: -uPrev.y, y: uPrev.x };
    const nNext = { x: -uNext.y, y: uNext.x };
    const denom = 1 + nPrev.x * nNext.x + nPrev.y * nNext.y;

    let mx = nPrev.x * halfShaft;
    let my = nPrev.y * halfShaft;
    if (denom > 0.25) {
      const rawMx = (nPrev.x + nNext.x) * (halfShaft / denom);
      const rawMy = (nPrev.y + nNext.y) * (halfShaft / denom);
      const mag = Math.hypot(rawMx, rawMy);
      const maxMag = halfShaft * 2.4;
      const cap = mag > maxMag ? maxMag / mag : 1;
      mx = rawMx * cap;
      my = rawMy * cap;
    }

    // Clamp only inward corners if an adjacent segment is shorter than halfShaft (e.g. mid-slide tail).
    const clampSide = (sign: 1 | -1): Point => {
      const ox = sign * mx;
      const oy = sign * my;
      const backPrev = -(ox * uPrev.x + oy * uPrev.y);
      const fwdNext = ox * uNext.x + oy * uNext.y;
      let scale = 1;
      if (backPrev > prevLen * 0.92 && backPrev > 0.001) {
        scale = Math.min(scale, (prevLen * 0.92) / backPrev);
      }
      if (fwdNext > nextLen * 0.92 && fwdNext > 0.001) {
        scale = Math.min(scale, (nextLen * 0.92) / fwdNext);
      }
      return { x: curr.x + ox * scale, y: curr.y + oy * scale };
    };

    left.push(clampSide(1));
    right.push(clampSide(-1));
  }

  const tip = {
    x: anchor.x + uLast.x * tipForward,
    y: anchor.y + uLast.y * tipForward,
  };
  const wingLeft = {
    x: shoulder.x + nLast.x * halfWing,
    y: shoulder.y + nLast.y * halfWing,
  };
  const wingRight = {
    x: shoulder.x - nLast.x * halfWing,
    y: shoulder.y - nLast.y * halfWing,
  };

  return [...left, wingLeft, tip, wingRight, ...right.reverse()];
}

function renderNeonOutlineArrow(
  points: Point[],
  cell: number,
  color: string,
  frozen: boolean,
  style: ArrowVisualStyle,
) {
  const rimColor = frozen ? '#6EC8E8' : color;
  const innerFill = frozen ? '#08202E' : (style.innerFillColor ?? '#120306');
  const gapColor = frozen ? '#0A2838' : (style.gapColor ?? '#160407');

  const halfShaft = Math.max(4.6, cell * 0.148) * style.shaftScale;
  const halfWing = halfShaft * 1.92 * style.headSizeScale;
  const tipForward = cell * 0.34 * style.headSizeScale;
  const shoulderBack = cell * 0.14 * style.headSizeScale;

  const outlinePts = buildClosedArrowOutline(points, halfShaft, halfWing, tipForward, shoulderBack);
  if (!outlinePts) return null;

  const haloScale = Math.max(0.75, Math.min(1.3, cell / 48));
  const outerStrokeW = Math.max(3.2, Math.min(5.0, cell * 0.082));
  const splitGapW = Math.max(1.05, outerStrokeW * 0.34);

  const glowLayers = style.glowLayers ?? [];
  const maxGlowW = glowLayers.reduce(
    (max, layer) => Math.max(max, layer.widthAdd * haloScale),
    0,
  );
  const pad = Math.max(maxGlowW * 0.65, outerStrokeW * 2) + 8;

  const { minX, minY, maxX, maxY, local } = bounds([outlinePts], pad);
  const localOutlineD = closedPathFromPoints(outlinePts.map(local));
  if (!localOutlineD) return null;

  return (
    <Svg
      width={maxX - minX}
      height={maxY - minY}
      style={{ position: 'absolute', left: minX, top: minY, overflow: 'visible' }}
    >
      {/* 1. Wide atmospheric red mist bloom (rounded joins keep glow organic) */}
      {glowLayers.map((glow, idx) => (
        <Path
          key={`neon-halo-${idx}`}
          d={localOutlineD}
          fill="none"
          stroke={frozen ? '#38BDF8' : glow.color}
          strokeWidth={glow.widthAdd * haloScale}
          strokeOpacity={glow.opacity}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}

      {/* 2. Dark smoky translucent hollow interior (suppresses haze bleed while staying hollow) */}
      <Path d={localOutlineD} fill={innerFill} fillOpacity={0.78} stroke="none" />

      {/* 3. Subtle backlit inner edge glow */}
      <Path
        d={localOutlineD}
        fill="none"
        stroke={rimColor}
        strokeWidth={Math.max(4.5, cell * 0.09)}
        strokeOpacity={0.2}
        strokeLinejoin="round"
      />

      {/* 4. Crisp outer double-line border (solid rim split by narrow dark center channel) */}
      <Path
        d={localOutlineD}
        fill="none"
        stroke={rimColor}
        strokeWidth={outerStrokeW}
        strokeLinejoin="miter"
        strokeMiterlimit={3.2}
      />
      <Path
        d={localOutlineD}
        fill="none"
        stroke={gapColor}
        strokeWidth={splitGapW}
        strokeLinejoin="miter"
        strokeMiterlimit={3.2}
        strokeOpacity={0.94}
      />

      {frozen ? (
        <Path
          d={localOutlineD}
          fill="none"
          stroke="#E0F7FF"
          strokeWidth={Math.max(1.0, outerStrokeW * 0.25)}
          strokeDasharray="4 4"
          strokeOpacity={0.8}
        />
      ) : null}
    </Svg>
  );
}

function shaftPullBackRatio(shape: ArrowHeadShape): number {
  switch (shape) {
    case 'chevron':
      return 0.24;
    case 'haloTip':
      return 0.2;
    case 'spear':
      return 0.14;
    case 'diamond':
      return 0.16;
    case 'fin':
      return 0.16;
    case 'bolt':
      return 0.18;
    case 'crest':
      return 0.14;
    case 'dart':
      return 0.14;
  }
}

function renderObsidianEdgeArrow(
  points: Point[],
  angle: number,
  cell: number,
  color: string,
  frozen: boolean,
  style: ArrowVisualStyle,
) {
  const rimColor = frozen ? '#6EC8E8' : color;
  const innerFill = frozen ? '#0E2433' : (style.innerFillColor ?? '#0B0609');

  const shaftW = Math.max(8, cell * 0.26) * style.shaftScale;
  const rimW = Math.max(1.8, shaftW * 0.2);
  const innerW = Math.max(2.6, shaftW - rimW * 2);

  const headLen = Math.max(shaftW * 1.48, cell * 0.48) * style.headSizeScale;
  const halfWing = Math.max(shaftW * 0.9, cell * 0.28) * style.headSizeScale;
  const tipX = headLen * 0.58;
  const wingX = -headLen * 0.42;
  const notchX = -headLen * 0.3;
  const dartPts = `${tipX},0 ${wingX},${halfWing} ${notchX},0 ${wingX},${-halfWing}`;

  const anchor = points[points.length - 1];
  const tailAnchor = points[0];
  const pullBack = Math.max(0, -notchX - Math.max(2, rimW * 1.1));
  const outerShaftPts = trimShaftEnd(points, pullBack, Math.max(3, cell * 0.16));
  const innerShaftPts = trimShaftStart(outerShaftPts, rimW, Math.max(2, cell * 0.1));

  const veinEnabled =
    !frozen &&
    Boolean(style.coreColor) &&
    polylineLength(outerShaftPts) > rimW * 6 + 6;
  const veinPts = veinEnabled
    ? trimShaftEnd(trimShaftStart(outerShaftPts, rimW * 2.5, 4), rimW * 2.4, 4)
    : [];

  const maxGlowAdd = !frozen && style.glowLayers
    ? style.glowLayers.reduce((max, layer) => Math.max(max, layer.widthAdd), 0)
    : 0;
  const pad =
    Math.max(cell * 0.85, headLen * 1.15, halfWing * 1.6) + maxGlowAdd * 0.75 + rimW * 2.5;

  const { minX, minY, maxX, maxY, local } = bounds(
    [outerShaftPts, [anchor, tailAnchor]],
    pad,
  );

  const outerShaftD = polylinePath(outerShaftPts.map(local));
  const innerShaftD = polylinePath(innerShaftPts.map(local));
  const veinD = veinPts.length >= 2 ? polylinePath(veinPts.map(local)) : '';
  const headLocal = local(anchor);
  const headAngleDeg = (angle * 180) / Math.PI;
  const headTransform = `translate(${headLocal.x}, ${headLocal.y}) rotate(${headAngleDeg})`;

  return (
    <Svg
      width={maxX - minX}
      height={maxY - minY}
      style={{ position: 'absolute', left: minX, top: minY, overflow: 'visible' }}
    >
      {!frozen && style.glowLayers?.map((glow, idx) => (
        <G key={`obs-glow-${idx}`}>
          {outerShaftD ? (
            <Path
              d={outerShaftD}
              stroke={rimColor}
              strokeWidth={shaftW + glow.widthAdd}
              strokeOpacity={glow.opacity}
              strokeLinecap="butt"
              strokeLinejoin="miter"
              strokeMiterlimit={3.5}
              fill="none"
            />
          ) : null}
          <G transform={headTransform}>
            <Polygon
              points={dartPts}
              fill={rimColor}
              fillOpacity={glow.opacity * 0.35}
              stroke={rimColor}
              strokeWidth={rimW * 2 + glow.widthAdd * 0.72}
              strokeOpacity={glow.opacity}
              strokeLinejoin="miter"
              strokeMiterlimit={3.5}
            />
          </G>
        </G>
      ))}

      {outerShaftD ? (
        <Path
          d={outerShaftD}
          stroke={rimColor}
          strokeWidth={shaftW}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          strokeMiterlimit={3.5}
          fill="none"
        />
      ) : null}
      <G transform={headTransform}>
        <Polygon
          points={dartPts}
          fill={rimColor}
          stroke={rimColor}
          strokeWidth={rimW * 2}
          strokeLinejoin="miter"
          strokeMiterlimit={3.5}
        />
      </G>

      {innerShaftD ? (
        <Path
          d={innerShaftD}
          stroke={innerFill}
          strokeWidth={innerW}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          strokeMiterlimit={3.5}
          fill="none"
        />
      ) : null}
      <G transform={headTransform}>
        <Polygon points={dartPts} fill={innerFill} />
      </G>

      {veinD ? (
        <Path
          d={veinD}
          stroke={rimColor}
          strokeWidth={Math.max(1.2, shaftW * (style.coreWidthRatio ?? 0.16))}
          strokeLinecap="round"
          strokeLinejoin="miter"
          strokeMiterlimit={3.5}
          opacity={style.coreOpacity ?? 0.72}
          fill="none"
        />
      ) : null}

      {frozen && innerShaftD ? (
        <Path
          d={innerShaftD}
          stroke="#E0F7FF"
          strokeWidth={Math.max(1.6, innerW * 0.36)}
          strokeDasharray="4 4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={0.85}
        />
      ) : null}
    </Svg>
  );
}

function HeadGlyph({
  shape,
  size,
  color,
  pass,
  strokeW = 0,
  opacity = 1,
  accentColor,
}: {
  shape: ArrowHeadShape;
  size: number;
  color: string;
  pass: RenderPass;
  strokeW?: number;
  opacity?: number;
  accentColor?: string;
}) {
  const isGlow = pass === 'glow';
  const isOutline = pass === 'outline';
  const isCore = pass === 'core';

  const shapeProps = isGlow
    ? {
      fill: color,
      fillOpacity: opacity * 0.45,
      stroke: color,
      strokeWidth: Math.max(1.5, strokeW * 0.72),
      strokeOpacity: opacity,
      strokeLinejoin: 'round' as const,
    }
    : isOutline
      ? {
        fill: color,
        stroke: color,
        strokeWidth: Math.max(2, strokeW),
        strokeOpacity: opacity,
        strokeLinejoin: 'miter' as const,
      }
      : {
        fill: color,
      };

  switch (shape) {
    case 'dart':
      return null;

    case 'diamond': {
      const pts = `${size * 1.1},0 0,${size * 0.84} ${-size * 0.7},0 0,${-size * 0.84}`;
      if (isCore) {
        return (
          <Polygon
            points={`${size * 0.56},0 0,${size * 0.34} ${-size * 0.28},0 0,${-size * 0.34}`}
            fill={accentColor ?? '#FFF3B0'}
            opacity={0.92}
          />
        );
      }
      return <Polygon points={pts} {...shapeProps} />;
    }

    case 'spear': {
      const pts = `${size * 1.5},0 ${-size * 0.68},${size * 0.74} ${-size * 0.16},0 ${-size * 0.68},${-size * 0.74}`;
      if (isCore) {
        return (
          <G stroke={color} strokeWidth={Math.max(1.6, size * 0.14)} strokeLinecap="round" opacity={opacity}>
            <Line x1={-size * 0.18} y1={0} x2={size * 1.2} y2={0} />
            <Line x1={-size * 0.44} y1={-size * 0.44} x2={size * 0.7} y2={0} />
            <Line x1={-size * 0.44} y1={size * 0.44} x2={size * 0.7} y2={0} />
          </G>
        );
      }
      return <Polygon points={pts} {...shapeProps} />;
    }

    case 'chevron': {
      const pts = `${size * 0.98},0 ${-size * 0.34},${size * 1.02} ${size * 0.22},0 ${-size * 0.34},${-size * 1.02}`;
      if (isCore) {
        return (
          <Polyline
            points={`${-size * 0.16},${-size * 0.72} ${size * 0.66},0 ${-size * 0.16},${size * 0.72}`}
            fill="none"
            stroke={accentColor ?? '#FEF08A'}
            strokeWidth={Math.max(1.4, size * 0.12)}
            strokeLinejoin="miter"
            opacity={0.78}
          />
        );
      }
      return <Polygon points={pts} {...shapeProps} />;
    }

    case 'fin': {
      const d = `M ${size * 1.22} 0 Q ${-size * 0.1} ${size * 1.04} ${-size * 0.72} ${size * 0.48} Q ${-size * 0.25} 0 ${-size * 0.72} ${-size * 0.48} Q ${-size * 0.1} ${-size * 1.04} ${size * 1.22} 0 Z`;
      if (isCore) {
        return (
          <Path
            d={`M ${size * 0.85} 0 Q 0 ${size * 0.46} ${-size * 0.3} ${size * 0.18}`}
            fill="none"
            stroke={accentColor ?? '#ECFEFF'}
            strokeWidth={Math.max(1.5, size * 0.12)}
            strokeLinecap="round"
            opacity={0.85}
          />
        );
      }
      return <Path d={d} {...shapeProps} />;
    }

    case 'bolt': {
      const pts = `${size * 1.32},0 ${-size * 0.22},${size * 0.92} ${size * 0.16},${size * 0.08} ${-size * 0.72},${-size * 0.66} ${size * 0.12},${-size * 0.32}`;
      if (isCore) {
        return (
          <Line
            x1={-size * 0.3}
            y1={-size * 0.24}
            x2={size * 0.95}
            y2={0}
            stroke={accentColor ?? '#EDE9FE'}
            strokeWidth={Math.max(1.4, size * 0.12)}
            strokeLinecap="round"
            opacity={0.88}
          />
        );
      }
      return <Polygon points={pts} {...shapeProps} />;
    }

    case 'crest': {
      const pts = `${size * 1.12},0 ${size * 0.22},${size * 0.92} ${-size * 0.48},${size * 0.56} ${-size * 0.24},0 ${-size * 0.48},${-size * 0.56} ${size * 0.22},${-size * 0.92}`;
      if (isCore) {
        return (
          <Line
            x1={-size * 0.1}
            y1={0}
            x2={size * 0.85}
            y2={0}
            stroke={accentColor ?? '#D1FAE5'}
            strokeWidth={Math.max(1.5, size * 0.14)}
            strokeLinecap="round"
            opacity={0.88}
          />
        );
      }
      return <Polygon points={pts} {...shapeProps} />;
    }

    case 'haloTip': {
      const ringW = Math.max(2.2, size * 0.2);
      if (isCore) return null;
      return (
        <G>
          <Circle
            cx={size * 0.08}
            cy={0}
            r={size * 0.74}
            fill="none"
            stroke={color}
            strokeWidth={isGlow ? Math.max(ringW, strokeW * 0.65) : isOutline ? ringW + strokeW * 0.6 : ringW}
            strokeOpacity={isGlow || isOutline ? opacity : 1}
          />
          <Polygon
            points={`${size * 1.38},0 ${size * 0.16},${size * 0.44} ${size * 0.16},${-size * 0.44}`}
            {...shapeProps}
          />
        </G>
      );
    }

    default:
      return null;
  }
}

function TailGlyph({
  shape,
  size,
  color,
  pass,
  strokeW = 0,
  opacity = 1,
  trenchColor,
  accentColor,
}: {
  shape: ArrowTailShape;
  size: number;
  color: string;
  pass: RenderPass;
  strokeW?: number;
  opacity?: number;
  trenchColor?: string;
  accentColor?: string;
}) {
  const isGlow = pass === 'glow';
  const isOutline = pass === 'outline';
  const isCore = pass === 'core';

  switch (shape) {
    case 'flush':
      return null;

    case 'dot': {
      const r = size * 0.62;
      if (isCore) {
        return <Circle cx={0} cy={0} r={r * 0.42} fill={accentColor ?? '#FFF3B0'} opacity={0.9} />;
      }
      return (
        <Circle
          cx={0}
          cy={0}
          r={isGlow ? r + strokeW * 0.38 : isOutline ? r + strokeW * 0.45 : r}
          fill={color}
          fillOpacity={isGlow ? opacity : 1}
        />
      );
    }

    case 'bar': {
      const barW = Math.max(3.2, size * 0.34);
      const yMax = size * 0.96;
      if (isCore) {
        return (
          <Line
            x1={0}
            y1={-yMax * 0.78}
            x2={0}
            y2={yMax * 0.78}
            stroke={color}
            strokeWidth={Math.max(1.4, barW * 0.42)}
            strokeLinecap="round"
            opacity={opacity}
          />
        );
      }
      return (
        <Line
          x1={0}
          y1={-yMax}
          x2={0}
          y2={yMax}
          stroke={color}
          strokeWidth={isGlow ? barW + strokeW * 0.7 : isOutline ? barW + strokeW : barW}
          strokeOpacity={isGlow || isOutline ? opacity : 1}
          strokeLinecap="round"
        />
      );
    }

    case 'diamond': {
      const d = size * 0.9;
      if (isCore) {
        return (
          <Polygon
            points={`${d * 0.45},0 0,${d * 0.45} ${-d * 0.45},0 0,${-d * 0.45}`}
            fill={trenchColor ?? '#2A1708'}
          />
        );
      }
      return (
        <Polygon
          points={`${d},0 0,${d} ${-d},0 0,${-d}`}
          fill={color}
          stroke={isGlow || isOutline ? color : undefined}
          strokeWidth={isGlow ? strokeW * 0.7 : isOutline ? strokeW : 0}
          strokeOpacity={isGlow || isOutline ? opacity : 1}
          strokeLinejoin="miter"
        />
      );
    }

    case 'finTail': {
      const pts = `${-size * 0.88},0 ${size * 0.44},${size * 0.86} ${size * 0.08},0 ${size * 0.44},${-size * 0.86}`;
      if (isCore) return null;
      return (
        <Polygon
          points={pts}
          fill={color}
          stroke={isGlow || isOutline ? color : undefined}
          strokeWidth={isGlow ? strokeW * 0.6 : isOutline ? strokeW : 0}
          strokeOpacity={isGlow || isOutline ? opacity : 1}
        />
      );
    }

    case 'notch': {
      const w = Math.max(2.6, size * 0.28);
      if (isCore) return null;
      return (
        <Polyline
          points={`${size * 0.64},${-size * 0.86} ${-size * 0.34},0 ${size * 0.64},${size * 0.86}`}
          fill="none"
          stroke={color}
          strokeWidth={isGlow ? w + strokeW * 0.65 : isOutline ? w + strokeW : w}
          strokeOpacity={isGlow || isOutline ? opacity : 1}
          strokeLinejoin="bevel"
          strokeLinecap="butt"
        />
      );
    }

    case 'ring': {
      const w = Math.max(2.4, size * 0.24);
      if (isCore) return null;
      return (
        <Circle
          cx={0}
          cy={0}
          r={size * 0.68}
          fill="none"
          stroke={color}
          strokeWidth={isGlow ? w + strokeW * 0.65 : isOutline ? w + strokeW : w}
          strokeOpacity={isGlow || isOutline ? opacity : 1}
        />
      );
    }

    case 'spark': {
      const w = Math.max(2.2, size * 0.22);
      if (isCore) return null;
      return (
        <G
          stroke={color}
          strokeWidth={isGlow ? w + strokeW * 0.55 : isOutline ? w + strokeW : w}
          strokeOpacity={isGlow || isOutline ? opacity : 1}
          strokeLinecap="round"
        >
          <Line x1={-size * 0.88} y1={0} x2={size * 0.58} y2={0} />
          <Line x1={0} y1={-size * 0.88} x2={0} y2={size * 0.88} />
          <Line x1={-size * 0.5} y1={-size * 0.5} x2={size * 0.5} y2={size * 0.5} />
          <Line x1={-size * 0.5} y1={size * 0.5} x2={size * 0.5} y2={-size * 0.5} />
        </G>
      );
    }

    default:
      return null;
  }
}

function renderArrow(
  points: Point[],
  angle: number,
  tailRad: number,
  cell: number,
  color: string,
  frozen: boolean,
  travel: number,
  style: ArrowVisualStyle,
) {
  if (style.shaftMode === 'neonOutline') {
    return renderNeonOutlineArrow(points, cell, color, frozen, style);
  }

  if (style.shaftMode === 'obsidianEdge') {
    return renderObsidianEdgeArrow(points, angle, cell, color, frozen, style);
  }

  const shaftW = strokeWidth(cell, style.shaftScale);
  const anchor = points[points.length - 1];
  const tailAnchor = points[0];
  const pullBack = cell * shaftPullBackRatio(style.headShape);
  const shaftPts = trimShaftEnd(points, pullBack, Math.max(2.5, cell * 0.14));

  const fill = frozen ? '#6EC8E8' : color;
  const glyphSize = Math.max(8, cell * 0.36) * style.headSizeScale;
  const tailSize = Math.max(7.5, cell * 0.32) * style.tailSizeScale;

  const maxGlowAdd = !frozen && style.glowLayers
    ? style.glowLayers.reduce((max, layer) => Math.max(max, layer.widthAdd), 0)
    : 0;
  const outlineAdd = !frozen && style.outline ? style.outline.widthAdd : 0;
  const pad = Math.max(cell * 0.85, glyphSize * 1.65, tailSize * 1.2) + Math.max(maxGlowAdd, outlineAdd) * 0.65;

  const { minX, minY, maxX, maxY, local } = bounds([shaftPts, [anchor, tailAnchor]], pad);

  const shaftLocalPts = shaftPts.map(local);
  const shaftLocalD = polylinePath(shaftLocalPts);
  const headLocal = local(anchor);
  const tailLocal = local(tailAnchor);
  const headAngleDeg = (angle * 180) / Math.PI;
  const tailAngleDeg = (tailRad * 180) / Math.PI;
  const showTail = travel === 0 && style.tailShape !== 'flush';
  const beadPts =
    !frozen && style.shaftMode === 'beaded'
      ? pointsAlongSegments(shaftLocalPts, Math.max(8, cell * 0.36))
      : [];

  return (
    <Svg
      width={maxX - minX}
      height={maxY - minY}
      style={{ position: 'absolute', left: minX, top: minY, overflow: 'visible' }}
    >
      {!frozen && style.glowLayers?.map((glow, idx) => (
        <G key={`glow-${idx}`}>
          {shaftLocalD ? (
            <Path
              d={shaftLocalD}
              stroke={glow.color}
              strokeWidth={shaftW + glow.widthAdd}
              strokeOpacity={glow.opacity}
              strokeDasharray={travel === 0 ? style.dashArray : undefined}
              strokeLinecap={style.strokeCap}
              strokeLinejoin={style.strokeJoin}
              fill="none"
            />
          ) : null}
          {showTail ? (
            <G transform={`translate(${tailLocal.x}, ${tailLocal.y}) rotate(${tailAngleDeg})`}>
              <TailGlyph
                shape={style.tailShape}
                size={tailSize}
                color={glow.color}
                pass="glow"
                strokeW={glow.widthAdd}
                opacity={glow.opacity}
              />
            </G>
          ) : null}
          <G transform={`translate(${headLocal.x}, ${headLocal.y}) rotate(${headAngleDeg})`}>
            <HeadGlyph
              shape={style.headShape}
              size={glyphSize}
              color={glow.color}
              pass="glow"
              strokeW={glow.widthAdd}
              opacity={glow.opacity}
            />
          </G>
        </G>
      ))}

      {!frozen && style.outline ? (
        <G>
          {shaftLocalD ? (
            <Path
              d={shaftLocalD}
              stroke={style.outline.color}
              strokeWidth={shaftW + style.outline.widthAdd}
              strokeOpacity={style.outline.opacity}
              strokeLinecap={style.strokeCap}
              strokeLinejoin={style.strokeJoin}
              fill="none"
            />
          ) : null}
          {showTail ? (
            <G transform={`translate(${tailLocal.x}, ${tailLocal.y}) rotate(${tailAngleDeg})`}>
              <TailGlyph
                shape={style.tailShape}
                size={tailSize}
                color={style.outline.color}
                pass="outline"
                strokeW={style.outline.widthAdd * 0.85}
                opacity={style.outline.opacity}
              />
            </G>
          ) : null}
          <G transform={`translate(${headLocal.x}, ${headLocal.y}) rotate(${headAngleDeg})`}>
            <HeadGlyph
              shape={style.headShape}
              size={glyphSize}
              color={style.outline.color}
              pass="outline"
              strokeW={style.outline.widthAdd * 0.85}
              opacity={style.outline.opacity}
            />
          </G>
        </G>
      ) : null}

      {shaftLocalD ? (
        <Path
          d={shaftLocalD}
          stroke={fill}
          strokeWidth={shaftW}
          strokeDasharray={travel === 0 ? style.dashArray : undefined}
          strokeLinecap={style.strokeCap}
          strokeLinejoin={style.strokeJoin}
          fill="none"
        />
      ) : null}

      {!frozen && shaftLocalD && style.shaftMode === 'carvedRail' ? (
        <Path
          d={shaftLocalD}
          stroke={style.trenchColor ?? '#2A1708'}
          strokeWidth={Math.max(2.2, shaftW * (style.trenchWidthRatio ?? 0.34))}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          fill="none"
        />
      ) : null}

      {!frozen && shaftLocalD && style.shaftMode === 'hollowFrame' ? (
        <Path
          d={shaftLocalD}
          stroke={style.trenchColor ?? '#1E1B18'}
          strokeWidth={Math.max(2.8, shaftW * (style.trenchWidthRatio ?? 0.48))}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          fill="none"
        />
      ) : null}

      {!frozen && shaftLocalD && style.shaftMode === 'ribbon' ? (
        <Path
          d={shaftLocalD}
          stroke={style.accentColor ?? '#FFF3B0'}
          strokeWidth={Math.max(1.4, shaftW * 0.2)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={0.72}
        />
      ) : null}

      {!frozen && shaftLocalD && style.shaftMode === 'liquidGlow' ? (
        <Path
          d={shaftLocalD}
          stroke={style.accentColor ?? '#ECFEFF'}
          strokeWidth={Math.max(1.4, shaftW * 0.22)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={0.75}
        />
      ) : null}

      {!frozen && style.shaftMode === 'beaded' && beadPts.map((pt, i) => (
        <Circle
          key={`bead-${i}`}
          cx={pt.x}
          cy={pt.y}
          r={Math.max(2.6, shaftW * 0.62)}
          fill={style.accentColor ?? '#D1FAE5'}
          stroke={fill}
          strokeWidth={1.2}
        />
      ))}

      {showTail ? (
        <G transform={`translate(${tailLocal.x}, ${tailLocal.y}) rotate(${tailAngleDeg})`}>
          <TailGlyph shape={style.tailShape} size={tailSize} color={fill} pass="body" />
        </G>
      ) : null}

      <G transform={`translate(${headLocal.x}, ${headLocal.y}) rotate(${headAngleDeg})`}>
        <HeadGlyph shape={style.headShape} size={glyphSize} color={fill} pass="body" />
      </G>

      {!frozen && style.coreColor && shaftLocalD ? (
        <G>
          <Path
            d={shaftLocalD}
            stroke={style.coreColor}
            strokeWidth={Math.max(1.6, shaftW * (style.coreWidthRatio ?? 0.34))}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            opacity={style.coreOpacity ?? 0.95}
          />
          {showTail ? (
            <G transform={`translate(${tailLocal.x}, ${tailLocal.y}) rotate(${tailAngleDeg})`}>
              <TailGlyph
                shape={style.tailShape}
                size={tailSize}
                color={style.coreColor}
                pass="core"
                opacity={style.coreOpacity ?? 0.95}
              />
            </G>
          ) : null}
          <G transform={`translate(${headLocal.x}, ${headLocal.y}) rotate(${headAngleDeg})`}>
            <HeadGlyph
              shape={style.headShape}
              size={glyphSize}
              color={style.coreColor}
              pass="core"
              opacity={style.coreOpacity ?? 0.95}
            />
          </G>
        </G>
      ) : null}

      {!frozen && !style.coreColor ? (
        <G>
          {showTail && (style.tailShape === 'dot' || style.tailShape === 'diamond') ? (
            <G transform={`translate(${tailLocal.x}, ${tailLocal.y}) rotate(${tailAngleDeg})`}>
              <TailGlyph
                shape={style.tailShape}
                size={tailSize}
                color={fill}
                pass="core"
                trenchColor={style.trenchColor}
                accentColor={style.accentColor}
              />
            </G>
          ) : null}
          {style.headShape !== 'haloTip' ? (
            <G transform={`translate(${headLocal.x}, ${headLocal.y}) rotate(${headAngleDeg})`}>
              <HeadGlyph
                shape={style.headShape}
                size={glyphSize}
                color={fill}
                pass="core"
                accentColor={style.accentColor}
              />
            </G>
          ) : null}
        </G>
      ) : null}

      {frozen && shaftLocalD ? (
        <Path
          d={shaftLocalD}
          stroke="#E0F7FF"
          strokeWidth={Math.max(1.8, shaftW * 0.32)}
          strokeDasharray="4 4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={0.85}
        />
      ) : null}
    </Svg>
  );
}

export function ArrowGlyph({
  arrow,
  cell,
  color,
  frozen = false,
  travel = 0,
  arrowStyle,
}: Props) {
  const style = arrowStyle ?? DEFAULT_ARROW_STYLE;
  const points = travel > 0 ? flowedPoints(arrow, cell, travel) : restingPoints(arrow, cell);
  const angle = headAngle(arrow, points);
  const tailRad = tailAngle(arrow, points);
  return renderArrow(points, angle, tailRad, cell, color, frozen, travel, style);
}