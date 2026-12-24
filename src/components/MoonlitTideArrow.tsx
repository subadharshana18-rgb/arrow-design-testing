import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

import type { Arrow } from '../game/types';
import { DELTA } from '../game/types';

type Pt = [number, number];

type Props = {
  arrow: Arrow;
  cell: number;
  width: number;
  height: number;
  /** Distance moved along the exit path, in screen pixels. */
  travel?: number;
  /** True while the arrow is showing a blocked move. */
  hit?: boolean;
};

const UNIT = 72; // one board cell in the original HTML design

/** Redraw clock, about 30 frames per second. */
function useClock() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    let frame = 0;
    let last = 0;
    const tick = (t: number) => {
      if (t - last >= 33) {
        last = t;
        setNow(t);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return now;
}

function sample(p: Pt[]): Pt[] {
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length; i += 1) {
    const a = p[i - 1];
    const b = p[i];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
    for (let k = 1; k <= n; k += 1) {
      out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return out;
}

/** Turns each sharp corner into a smooth bend. */
function rounded(p: Pt[], radius = 24): Pt[] {
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length - 1; i += 1) {
    const c = p[i];
    const toward = (q: Pt): Pt => {
      const d = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
      const t = Math.min(radius, d / 2) / d;
      return [c[0] + (q[0] - c[0]) * t, c[1] + (q[1] - c[1]) * t];
    };
    const a = toward(p[i - 1]);
    const b = toward(p[i + 1]);
    for (let k = 0; k <= 10; k += 1) {
      const t = k / 10;
      const u = 1 - t;
      out.push([
        u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
        u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
      ]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

const toPath = (pts: Pt[]) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

function starPath(x: number, y: number, r: number) {
  return (
    `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} ` +
    `Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`
  );
}

export function MoonlitTideArrow({ arrow, cell, width, height, travel = 0, hit = false }: Props) {
  const now = useClock();
  const scale = cell / UNIT;

  // Board cells run from tail (first) to head (last).
  const base: Pt[] = arrow.cells.map((c) => [(c.c + 0.5) * UNIT, (c.r + 0.5) * UNIT]);
  const step = DELTA[arrow.dir];
  if (base.length === 1) {
    base.unshift([base[0][0] - step.c * UNIT * 0.4, base[0][1] - step.r * UNIT * 0.4]);
  }

  let pts = sample(rounded(base));
  if (travel > 0) {
    // Snake out: the tail follows the same route as the head.
    const units = travel / scale;
    const last = base[base.length - 1];
    const far: Pt = [last[0] + step.c * (units + 200), last[1] + step.r * (units + 200)];
    const offset = Math.round(units / 4);
    pts = sample(rounded([...base, far])).slice(offset, offset + pts.length);
  }
  const n = pts.length;
  if (n < 3) return null;

  const color = hit ? '#ff9aa4' : '#fbffff';
  const glow = hit ? '#ff4d5e' : '#c4f8ff';

  const ribbon = pts.map(([x, y], i) => {
    const [ax, ay] = pts[Math.max(0, i - 1)];
    const [bx, by] = pts[Math.min(n - 1, i + 1)];
    const d = Math.hypot(bx - ax, by - ay) || 1;
    const wave =
      6 * Math.sin(i / 3.6 - now / 450) * Math.max(0, Math.min(1, (i - 3) / 8, (n - 1 - i) / 10));
    const i0 = Math.max(0, i - 7);
    const i1 = Math.min(n - 1, i + 7);
    const straight = Math.min(
      1,
      Math.hypot(pts[i1][0] - pts[i0][0], pts[i1][1] - pts[i0][1]) / ((i1 - i0) * 3.9 || 1),
    );
    const half = 1.5 + 5 * Math.max(0, Math.min(1, (i - 6) / 18));
    return { x, y, nx: -(by - ay) / d, ny: (bx - ax) / d, wave: wave * straight ** 8, half };
  });

  const edge = (k: number): Pt[] =>
    ribbon.map((r) => [r.x + r.nx * (r.wave + k * r.half), r.y + r.ny * (r.wave + k * r.half)]);
  const upper = edge(-1);
  const lower = edge(1);
  const band = `${toPath([...upper, ...[...lower].reverse()])}Z`;

  const wisp = (phase: number): Pt[] =>
    ribbon.map((r, i) => {
      const taper = Math.max(0, Math.min(1, i / 7, (n - 1 - i) / 8));
      const w =
        r.wave +
        taper *
          (11 * Math.sin(i / 6.5 + phase - now / 300) + 3 * Math.sin(i / 2.9 + phase - now / 500));
      return [r.x + r.nx * w, r.y + r.ny * w];
    });

  const sparkles: string[] = [];
  for (let k = 0; k < n; k += 8) {
    const r = ribbon[(k + Math.floor(now / 70)) % n];
    const side = r.wave + Math.sin(k * 7) * 15;
    sparkles.push(
      starPath(r.x + r.nx * side, r.y + r.ny * side, 1 + 2.5 * Math.abs(Math.sin(now / 220 + k))),
    );
  }

  const [sx, sy] = pts[0];
  const [hx, hy] = pts[n - 1];
  const [px, py] = pts[n - 3];
  const angle = (Math.atan2(hy - py, hx - px) * 180) / Math.PI;
  const gradientId = `tide-${arrow.id}${hit ? '-hit' : ''}`;

  // Extra drawing room so the glow and the sliding arrow are not clipped.
  const pad = travel > 0 ? Math.max(width, height) : cell;
  const svgW = width + pad * 2;
  const svgH = height + pad * 2;

  const stroke = (d: string, w: number, opacity = 1, c = color) => (
    <Path
      d={d}
      fill="none"
      stroke={c}
      strokeWidth={w}
      strokeOpacity={opacity}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: -pad, top: -pad, width: svgW, height: svgH }}
    >
      <Svg
        width={svgW}
        height={svgH}
        viewBox={`${-pad / scale} ${-pad / scale} ${svgW / scale} ${svgH / scale}`}
      >
        <Defs>
          <LinearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="-13" y1="0" x2="27" y2="0">
            <Stop offset="0" stopColor={color} />
            <Stop offset="0.6" stopColor={hit ? '#ffb3bb' : '#eeeee0'} />
            <Stop offset="1" stopColor={color} />
          </LinearGradient>
        </Defs>

        {/* Ribbon and soft glow */}
        <Path d={band} fill={color} fillOpacity={0.45} />
        {stroke(toPath(upper), 11, 0.18, glow)}
        {stroke(toPath(upper), 3)}
        {stroke(toPath(lower), 6, 0.18, glow)}
        {stroke(toPath(lower), 1.8)}
        {stroke(toPath(edge(0.15)), 2, 0.7)}

        {/* Wisps and sparkles */}
        {stroke(toPath(wisp(0)), 1.5, 0.85)}
        {stroke(toPath(wisp(2.6)), 1, 0.6)}
        <Path d={sparkles.join(' ')} fill={color} />

        {/* Dot tail */}
        <Circle cx={sx} cy={sy} r={13} fill={color} fillOpacity={0.35} />
        <Circle cx={sx} cy={sy} r={10} fill={color} />

        {/* Winged arrowhead */}
        <G transform={`translate(${hx} ${hy}) rotate(${angle})`}>
          <Path
            d="M27 0 Q9 -13 -13 -20 Q-7 -12 -3 -6 L-3 6 Q-5 13 -10 21 Q10 13 27 0Z"
            fill={`url(#${gradientId})`}
            stroke={color}
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        </G>
      </Svg>
    </View>
  );
}