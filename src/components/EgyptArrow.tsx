import { View } from 'react-native';
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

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

const UNIT = 66; // one board cell in design units

const HEAD_SHAPE = 'M-18 -21 L-1 -22 Q13 -16 23 0 Q13 16 -1 22 L-18 21 Z';
const FACE_SHAPE = 'M-18 -7 L-9 -7 C-7 -15 11 -13 11 0 C11 13 -7 15 -9 7 L-18 7 Z';
const PETAL = 'M0 0 Q-9 -7 -20 0 Q-9 7 0 0 Z';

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
function roundedPath(p: Pt[], radius = 18) {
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

export function EgyptArrow({ arrow, cell, width, height, travel = 0, hit = false }: Props) {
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

  const edge = hit ? '#ff1744' : '#7a4a12';
  const suffix = `${arrow.id}${travel > 0 ? '-move' : ''}`;
  const goldId = `egypt-gold-${suffix}`;
  const clipId = `egypt-head-${suffix}`;

  // Extra drawing room so the sliding arrow is not clipped.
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
          <LinearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#ffe58a" />
            <Stop offset="0.5" stopColor="#f5b62e" />
            <Stop offset="1" stopColor="#c57f12" />
          </LinearGradient>
          <ClipPath id={clipId}>
            <Path d={HEAD_SHAPE} />
          </ClipPath>
        </Defs>

        {/* Body: dark edge, gold band, turquoise inlay */}
        {stroke(edge, 16)}
        {stroke('#dcae55', 13)}
        {stroke('#8a5a1c', 9)}
        {stroke('#2f9ea8', 6.5)}
        {stroke('#8fe3e0', 1.8, 0.85)}

        {/* Lotus fan tail */}
        <G transform={`translate(${sx} ${sy}) rotate(${tailAngle})`}>
          {[-64, -32, 0, 32, 64].map((angle) => (
            <G key={angle} transform={`rotate(${angle})`}>
              <Path d={PETAL} fill={`url(#${goldId})`} stroke={edge} strokeWidth={1.6} />
              <Path d="M-6 0 L-15 0" stroke="#a8620c" strokeWidth={1} />
            </G>
          ))}
          <Path
            d="M-7 -13 L15 0 L-7 13 L0 0 Z"
            fill={`url(#${goldId})`}
            stroke={edge}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Ellipse cx={-3} cy={0} rx={7} ry={5} fill="#1c8c99" stroke="#ffe58a" strokeWidth={1.8} />
          <Ellipse cx={-5} cy={-1.5} rx={2} ry={1.4} fill="#c9fbf7" />
        </G>

        {/* Pharaoh headdress head */}
        <G transform={`translate(${hx} ${hy}) rotate(${headAngle})`}>
          <G clipPath={`url(#${clipId})`}>
            <Rect x={-19} y={-23} width={43} height={46} fill={`url(#${goldId})`} />
            {[-14, -3, 8].map((x) => (
              <Rect key={x} x={x} y={-23} width={6} height={46} fill="#17758c" />
            ))}
          </G>
          <Path d={HEAD_SHAPE} fill="none" stroke={edge} strokeWidth={2.8} strokeLinejoin="round" />
          <Path d={FACE_SHAPE} fill="#ffe9a0" stroke="#a8620c" strokeWidth={2} strokeLinejoin="round" />
          <Path
            d="M18 0 L25 -7 L33 0 L25 7 Z"
            fill="#ffe58a"
            stroke={edge}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </G>
      </Svg>
    </View>
  );
}