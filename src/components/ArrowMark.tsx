import Svg, { Circle, Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
  accent?: string;
};

/**
 * Rush seal: a broken ring and one arrow bursting out.
 */
export function ArrowMark({ size = 88, color, accent }: Props) {
  const highlight = accent ?? color;
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      <Circle cx={80} cy={80} r={72} stroke={color} strokeWidth={3} fill="none" opacity={0.2} strokeDasharray="392 58" />
      <Circle cx={80} cy={80} r={60} fill={color} opacity={0.06} />
      <Path d="M47 106 V70 H98" stroke={color} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M108 46 H128" stroke={highlight} strokeWidth={3.5} strokeLinecap="round" opacity={0.85} />
      <Path d="M114 38 H132" stroke={highlight} strokeWidth={3.5} strokeLinecap="round" opacity={0.45} />
      <Path d="M88 48 L140 70 L88 92 Z" fill={highlight} />
      <Path d="M100 58 L124 70 L100 82 Z" fill="rgba(255,255,255,0.5)" />
    </Svg>
  );
}
