import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import type { Arrow } from '../game/types';
import { DELTA } from '../game/types';

type Pt = [number, number];

type TrailSpark = {
  x: number;
  y: number;
  radius: number;
  phase: number;
  warm: boolean;
};

type Props = {
  arrow: Arrow;
  cell: number;
  width: number;
  height: number;
  travel?: number;
  hit?: boolean;
};

const UNIT = 72;

function useClock() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    let frame = 0;
    let last = 0;
    const tick = (time: number) => {
      if (time - last >= 50) {
        last = time;
        setNow(time);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return now;
}

function rounded(points: Pt[], radius = 24): Pt[] {
  if (points.length < 3) return points;
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const corner = points[i];
    const toward = (point: Pt): Pt => {
      const distance = Math.hypot(point[0] - corner[0], point[1] - corner[1]) || 1;
      const amount = Math.min(radius, distance / 2) / distance;
      return [
        corner[0] + (point[0] - corner[0]) * amount,
        corner[1] + (point[1] - corner[1]) * amount,
      ];
    };
    const start = toward(points[i - 1]);
    const end = toward(points[i + 1]);
    for (let step = 0; step <= 10; step += 1) {
      const t = step / 10;
      const inverse = 1 - t;
      out.push([
        inverse * inverse * start[0] + 2 * inverse * t * corner[0] + t * t * end[0],
        inverse * inverse * start[1] + 2 * inverse * t * corner[1] + t * t * end[1],
      ]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function sample(points: Pt[]): Pt[] {
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const count = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 4);
    for (let part = 1; part <= count; part += 1) {
      out.push([
        start[0] + ((end[0] - start[0]) * part) / count,
        start[1] + ((end[1] - start[1]) * part) / count,
      ]);
    }
  }
  return out;
}

const toPath = (points: Pt[]) =>
  points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

export function DeepSpaceArrow({
  arrow,
  cell,
  width,
  height,
  travel = 0,
  hit = false,
}: Props) {
  const now = useClock();
  const scale = cell / UNIT;
  const base: Pt[] = arrow.cells.map((part) => [(part.c + 0.5) * UNIT, (part.r + 0.5) * UNIT]);
  const trailSparks = useMemo(() => {
    let seed = 2166136261;
    for (const character of String(arrow.id)) {
      seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
    }
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const sparks: TrailSpark[] = [];
    for (let index = 1; index < base.length; index += 1) {
      const start = base[index - 1];
      const end = base[index];
      const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
      const count = Math.floor(length / 14);
      for (let spark = 0; spark < count; spark += 1) {
        const t = random();
        sparks.push({
          x: start[0] + (end[0] - start[0]) * t + (random() - 0.5) * 26,
          y: start[1] + (end[1] - start[1]) * t + (random() - 0.5) * 26,
          radius: random() * 1.8 + 0.6,
          phase: random() * Math.PI * 2,
          warm: t > 0.55 || index === base.length - 1,
        });
      }
    }
    return sparks;
  }, [arrow.id, arrow.cells]);
  const step = DELTA[arrow.dir];
  if (base.length === 1) {
    base.unshift([base[0][0] - step.c * UNIT * 0.4, base[0][1] - step.r * UNIT * 0.4]);
  }

  let points = sample(rounded(base));
  if (travel > 0) {
    const units = travel / scale;
    const last = base[base.length - 1];
    const far: Pt = [last[0] + step.c * (units + 200), last[1] + step.r * (units + 200)];
    const offset = Math.round(units / 4);
    points = sample(rounded([...base, far])).slice(offset, offset + points.length);
  }
  if (points.length < 2) return null;

  const [tailX, tailY] = points[0];
  const [headX, headY] = points[points.length - 1];
  const angle = (Math.atan2(step.r, step.c) * 180) / Math.PI;
  const shaft = toPath(points);
  const gradientId = `space-arrow-${String(arrow.id).replace(/[^a-zA-Z0-9_-]/g, '-')}${hit ? '-hit' : ''}`;
  const headGradientId = `${gradientId}-head`;
  const flareGradientId = `${gradientId}-flare`;
  const pad = travel > 0 ? Math.max(width, height) : cell;
  const svgWidth = width + pad * 2;
  const svgHeight = height + pad * 2;
  const warmTail = [2, 4, 5].includes(Number(String(arrow.id).match(/\d+$/)?.[0] ?? 0));
  const sparksVisible = travel === 0;

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: -pad, top: -pad, width: svgWidth, height: svgHeight }}
    >
      <Svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`${-pad / scale} ${-pad / scale} ${svgWidth / scale} ${svgHeight / scale}`}
      >
        <Defs>
          <LinearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={tailX} y1={tailY} x2={headX} y2={headY}>
            <Stop offset="0" stopColor={hit ? '#fb7185' : '#38bdf8'} />
            {hit ? (
              <Stop offset="1" stopColor="#ff1744" />
            ) : (
              <>
                <Stop offset="0.45" stopColor="#818cf8" />
                <Stop offset="0.78" stopColor="#e879f9" />
                <Stop offset="1" stopColor="#fb923c" />
              </>
            )}
          </LinearGradient>
          <LinearGradient
            id={headGradientId}
            gradientUnits="userSpaceOnUse"
            x1="-12"
            y1="0"
            x2="34"
            y2="0"
          >
            {hit
              ? [
                  <Stop key="hit-start" offset="0" stopColor="#f43f5e" />,
                  <Stop key="hit-end" offset="1" stopColor="#ffe4e6" />,
                ]
              : [
                  <Stop key="space-start" offset="0" stopColor="#e879f9" />,
                  <Stop key="space-middle" offset="0.45" stopColor="#fb923c" />,
                  <Stop key="space-end" offset="1" stopColor="#fef08a" />,
                ]}
          </LinearGradient>
          <RadialGradient
            id={flareGradientId}
            gradientUnits="userSpaceOnUse"
            cx={tailX}
            cy={tailY}
            r={24}
            fx={tailX}
            fy={tailY}
          >
            <Stop offset="0" stopColor="#ffffff" />
            <Stop
              offset="0.35"
              stopColor={warmTail ? '#fb923c' : '#38bdf8'}
              stopOpacity={0.85}
            />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {sparksVisible && trailSparks.map((spark, index) => {
          const pulse = 0.4 + 0.6 * Math.sin(now * 0.004 + spark.phase);
          return (
            <Circle
              key={`${index}-${spark.x}-${spark.y}`}
              cx={spark.x}
              cy={spark.y}
              r={spark.radius}
              fill={spark.warm ? '#FDBA74' : '#7dd3fc'}
              fillOpacity={Math.max(0, pulse)}
            />
          );
        })}

        <Path d={shaft} fill="none" stroke={hit ? '#ff1744' : '#38bdf8'} strokeOpacity={0.35} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={shaft} fill="none" stroke={`url(#${gradientId})`} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={shaft} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />

        <Circle cx={tailX} cy={tailY} r={24} fill={`url(#${flareGradientId})`} />
        <Path
          d={`M${tailX} ${tailY - 18}L${tailX + 2.5} ${tailY - 2.5}L${tailX + 18} ${tailY}L${tailX + 2.5} ${tailY + 2.5}L${tailX} ${tailY + 18}L${tailX - 2.5} ${tailY + 2.5}L${tailX - 18} ${tailY}L${tailX - 2.5} ${tailY - 2.5}Z`}
          fill="#ffffff"
        />

        <G transform={`translate(${headX} ${headY}) rotate(${angle})`}>
          <Path
            d="M32 0L-10 -19L-4 0L-10 19Z"
            fill="none"
            stroke={hit ? '#ff1744' : '#fb7185'}
            strokeOpacity={0.16}
            strokeWidth={24}
            strokeLinejoin="round"
          />
          <Path
            d="M32 0L-10 -19L-4 0L-10 19Z"
            fill="none"
            stroke={hit ? '#ff1744' : '#fb7185'}
            strokeOpacity={0.3}
            strokeWidth={12}
            strokeLinejoin="round"
          />
          <Path d="M32 0L-10 -19L-4 0L-10 19Z" fill={`url(#${headGradientId})`} />
          <Path d="M22 0L-4 -9L-1 0L-4 9Z" fill="#ffffff" fillOpacity={0.75} />
        </G>
      </Svg>
    </View>
  );
}
