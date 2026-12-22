import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { CLASSIC_ARROW_STYLE } from '../game/arrowStyles';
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
  arrowStyle?: object; // kept so old callers still compile; not used now
  revealDelayMs?: number;
  revealKey?: string | number;
};

type Point = { x: number; y: number };

const TAIL_STUB_RATIO = 0.38;
const BEND_RATIO = 0.2;   // less bend
const REVEAL_MS = 0;    // slower reveal
function isFinitePoint(p: Point | undefined): p is Point {
  return Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y));
}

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

function restingPoints(arrow: Arrow, cell: number): Point[] {
  const step = DELTA[arrow.dir];
  const points = arrow.cells.map((spot) => center(spot, cell));
  if (points.length === 0) return [];
  if (points.length === 1) {
    points.unshift({
      x: points[0].x - step.c * cell * TAIL_STUB_RATIO,
      y: points[0].y - step.r * cell * TAIL_STUB_RATIO,
    });
  }
  return points;
}

function flowedPoints(arrow: Arrow, cell: number, travel: number): Point[] {
  const step = DELTA[arrow.dir];
  const points = restingPoints(arrow, cell);
  if (points.length === 0) return [];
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

function headAngle(arrow: Arrow, points: Point[]) {
  const step = DELTA[arrow.dir];
  if (points.length >= 2) {
    const end = points[points.length - 1];
    const prev = points[points.length - 2];
    return Math.atan2(end.y - prev.y, end.x - prev.x);
  }
  return Math.atan2(step.r, step.c);
}

/** Gentle rounded corners. */
function roundedArcPath(points: Point[], cell: number) {
  const valid = points.filter(isFinitePoint);
  if (valid.length < 2) return '';
  const radiusCap = cell * BEND_RATIO;

  let d = `M ${valid[0].x} ${valid[0].y}`;
  for (let i = 1; i < valid.length - 1; i += 1) {
    const prev = valid[i - 1];
    const curr = valid[i];
    const next = valid[i + 1];

    const lenPrev = span(curr, prev);
    const lenNext = span(curr, next);
    const r = Math.min(radiusCap, lenPrev * 0.45, lenNext * 0.45);

    if (r < 0.5 || lenPrev < 0.001 || lenNext < 0.001) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const startArc = {
      x: curr.x + ((prev.x - curr.x) / lenPrev) * r,
      y: curr.y + ((prev.y - curr.y) / lenPrev) * r,
    };
    const endArc = {
      x: curr.x + ((next.x - curr.x) / lenNext) * r,
      y: curr.y + ((next.y - curr.y) / lenNext) * r,
    };

    d += ` L ${startArc.x} ${startArc.y} Q ${curr.x} ${curr.y} ${endArc.x} ${endArc.y}`;
  }

  const last = valid[valid.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}

function bounds(parts: Point[], pad: number) {
  const flat = parts.filter(isFinitePoint);
  const xs = flat.length ? flat.map((p) => p.x) : [0];
  const ys = flat.length ? flat.map((p) => p.y) : [0];
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  return {
    minX,
    minY,
    width: Math.max(1, Math.max(...xs) + pad - minX),
    height: Math.max(1, Math.max(...ys) + pad - minY),
    local: (p: Point) => ({ x: p.x - minX, y: p.y - minY }),
  };
}

export function ArrowGlyph({
  arrow,
  cell,
  color,
  frozen = false,
  travel = 0,
  revealDelayMs = 0,
  revealKey,
}: Props) {
  const reveal = useRef(new Animated.Value(0)).current;
  const [webRevealed, setWebRevealed] = useState(false);
  const safeDelay = Math.max(0, revealDelayMs);

  useEffect(() => {
    if (Platform.OS === 'web') {
      setWebRevealed(false);
      let innerRaf = 0;
      const outerRaf = requestAnimationFrame(() => {
        innerRaf = requestAnimationFrame(() => setWebRevealed(true));
      });
      return () => {
        cancelAnimationFrame(outerRaf);
        cancelAnimationFrame(innerRaf);
      };
    }

    reveal.setValue(0);
    const anim = Animated.timing(reveal, {
      toValue: 1,
      duration: REVEAL_MS,
      delay: safeDelay,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [reveal, revealKey, safeDelay]);

  if (!Number.isFinite(cell) || cell <= 0) return null;

  const style = CLASSIC_ARROW_STYLE;
  const points = travel > 0 ? flowedPoints(arrow, cell, travel) : restingPoints(arrow, cell);
  if (points.length === 0) return null;

  const { minX, minY, width, height, local } = bounds(points, Math.max(cell * 0.65, 16));
  const localPoints = points.map(local);
  const shaftD = roundedArcPath(localPoints, cell);
  const head = localPoints[localPoints.length - 1];
  const tail = localPoints[0];
  const angle = (headAngle(arrow, points) * 180) / Math.PI;

  const gradient = style.headGradient;
  const gradId = `${gradient.id}-${arrow.id}`;
  const stroke = frozen ? '#6EC8E8' : color || style.shaftColor;
  const shaftWidth = Math.max(1.8, cell * style.shaftWidth);

  // head path is measured in "cells", so scale it up to pixels
  const headTransform = `translate(${head.x} ${head.y}) rotate(${angle}) scale(${style.headScale * cell})`;

  const translateY = reveal.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });

  const webAnimStyle = {
    opacity: webRevealed ? 1 : 0,
    transform: `translateY(${webRevealed ? 0 : 6}px)`,
    transitionProperty: 'opacity, transform',
    transitionDuration: `${REVEAL_MS}ms`,
    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    transitionDelay: `${safeDelay}ms`,
    willChange: 'opacity, transform',
  } as object;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', left: minX, top: minY, width, height },
        Platform.OS === 'web' ? webAnimStyle : { opacity: reveal, transform: [{ translateY }] },
      ]}
    >
      <Svg width={width} height={height} style={{ overflow: 'visible' }}>
        <Defs>
          <RadialGradient
            id={gradId}
            gradientUnits={gradient.gradientUnits}
            cx={gradient.cx}
            cy={gradient.cy}
            fx={gradient.cx}
            fy={gradient.cy}
            r={gradient.r}
          >
            {gradient.stops.map((stop) => (
              <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
            ))}
          </RadialGradient>
        </Defs>

        {shaftD ? (
          <Path
            d={shaftD}
            stroke={stroke}
            strokeWidth={shaftWidth}
            strokeLinecap="round"
            strokeLinejoin={style.shaftJoin}
            fill="none"
          />
        ) : null}

        {travel === 0 ? (
          <Circle
            cx={tail.x}
            cy={tail.y}
            r={Math.max(3.2, cell * style.tailRadius)}
            fill={style.tailFill}
            stroke={stroke}
            strokeWidth={Math.max(1.2, cell * style.tailStrokeWidth)}
          />
        ) : null}

        <G transform={headTransform}>
          <Path d={style.headPath} fill={frozen ? '#6EC8E8' : `url(#${gradId})`} />
        </G>

        {frozen && shaftD ? (
          <Path
            d={shaftD}
            stroke="#E0F7FF"
            strokeWidth={Math.max(1.2, shaftWidth * 0.45)}
            strokeDasharray="4 4"
            strokeLinecap="round"
            fill="none"
            opacity={0.85}
          />
        ) : null}
      </Svg>
    </Animated.View>
  );
}