import { View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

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

const UNIT = 66; // one board cell in the original HTML design

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The part of the path from `from` to `to`, measured along its length. */
function slicePath(path: Pt[], from: number, to: number): Pt[] {
  const out: Pt[] = [];
  let s = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const len = dist(a, b);
    const at = (v: number): Pt => [
      a[0] + ((b[0] - a[0]) * (v - s)) / len,
      a[1] + ((b[1] - a[1]) * (v - s)) / len,
    ];
    if (!out.length && from <= s + len) out.push(at(from));
    if (out.length) {
      if (to <= s + len) {
        out.push(at(to));
        break;
      }
      out.push(b);
    }
    s += len;
  }
  // Remove repeated points so the tail direction stays correct.
  return out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > 0.01);
}

/** SVG path with softly rounded corners. */
function roundedPath(p: Pt[], radius = 16) {
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i += 1) {
    const c = p[i];
    const toward = (q: Pt): Pt => {
      const length = dist(c, q) || 1;
      const t = Math.min(radius, length / 2) / length;
      return [c[0] + (q[0] - c[0]) * t, c[1] + (q[1] - c[1]) * t];
    };
    const a = toward(p[i - 1]);
    const b = toward(p[i + 1]);
    d += ` L${a[0]} ${a[1]} Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`;
  }
  const end = p[p.length - 1];
  return `${d} L${end[0]} ${end[1]}`;
}

export function FestivalArrow({ arrow, cell, width, height, travel = 0, hit = false }: Props) {
  const scale = cell / UNIT;
  const step = DELTA[arrow.dir];

  // Board cells run from tail (first) to head (last).
  const base: Pt[] = arrow.cells.map((c) => [(c.c + 0.5) * UNIT, (c.r + 0.5) * UNIT]);
  if (base.length === 1) {
    base.unshift([base[0][0] - step.c * UNIT * 0.4, base[0][1] - step.r * UNIT * 0.4]);
  }

  let pts = base;
  if (travel > 0) {
    // The tail follows the same route as the head.
    const units = travel / scale;
    const length = base.slice(1).reduce((sum, p, i) => sum + dist(base[i], p), 0);
    const head = base[base.length - 1];
    const far: Pt = [head[0] + step.c * (units + 200), head[1] + step.r * (units + 200)];
    pts = slicePath([...base, far], units, units + length);
  }
  if (pts.length < 2) return null;

  const [sx, sy] = pts[0];
  const [hx, hy] = pts[pts.length - 1];
  const tailAngle = (Math.atan2(pts[1][1] - sy, pts[1][0] - sx) * 180) / Math.PI;
  const headAngle = (Math.atan2(step.r, step.c) * 180) / Math.PI;
  const line = roundedPath(pts);

  const edge = hit ? '#ff1744' : '#a82a2a';
  const gradientId = `gem-${arrow.id}${travel > 0 ? '-move' : ''}`;

  // Extra drawing room so the glow and the sliding arrow are not clipped.
  const pad = travel > 0 ? Math.max(width, height) : cell;
  const svgW = width + pad * 2;
  const svgH = height + pad * 2;

  const stroke = (color: string, w: number, opacity = 1) => (
    <Path
      d={line}
      fill="none"
      stroke={color}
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
          <LinearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={sx} y1={sy} x2={hx} y2={hy}>
            <Stop offset="0" stopColor="#d9443a" />
            <Stop offset="0.35" stopColor="#ff7a35" />
            <Stop offset="0.7" stopColor="#ffd23f" />
          </LinearGradient>
        </Defs>

        {/* Glow, red edge, golden core, bright centre */}
        {stroke(edge, 28, 0.12)}
        {stroke(edge, 19, 0.25)}
        {stroke(edge, 12)}
        {stroke(`url(#${gradientId})`, 6)}
        {stroke('#fff6d5', 1.5, 0.6)}

        {/* Heart tail */}
        <G transform={`translate(${sx} ${sy}) rotate(${tailAngle})`}>
          <Path d="M14 0 C-2 -22 -24 -10 -9 0 C-24 10 -2 22 14 0Z" fill={hit ? edge : '#a81f38'} />
        </G>

        {/* Gem head */}
        <G transform={`translate(${hx} ${hy}) rotate(${headAngle})`}>
          <Path
            d="M32.5 0 L-2.5 15.2 L-22.5 0 L-2.5 -15.2Z"
            fill="none"
            stroke="#ffc04d"
            strokeWidth={10}
            strokeOpacity={0.3}
            strokeLinejoin="round"
          />
          <Path
            d="M32.5 0 L-2.5 15.2 L-22.5 0 L-2.5 -15.2Z"
            fill="#ffad33"
            stroke="#c8321e"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Path d="M25 0 L-2.5 7.6 L-15 0 L-2.5 -7.6Z" fill="#fff4c2" />
          <Path d="M17.5 -0.95 L0 -6.65 L0 -0.95Z" fill="#ffffff" />
        </G>
      </Svg>
    </View>
  );
}