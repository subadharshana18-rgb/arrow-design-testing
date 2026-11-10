import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import type { Arrow, Level } from '../game/types';
import { SfxPressable as Pressable } from './SfxPressable';

const GUIDE_STROKE = 'rgba(0, 0, 0, 0.28)';

export function ArrowPathGuides({
  level,
  arrows,
  cellSize,
}: {
  level: Pick<Level, 'rows' | 'cols' | 'mask'>;
  arrows: readonly Arrow[];
  cellSize: number;
}) {
  const width = level.cols * cellSize;
  const height = level.rows * cellSize;

  const segments = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
    for (const arrow of arrows) {
      const head = arrow.cells[arrow.cells.length - 1];
      const horizontal = arrow.dir === 'left' || arrow.dir === 'right';
      const centerX = head.c * cellSize + cellSize / 2;
      const centerY = head.r * cellSize + cellSize / 2;
      lines.push({
        x1: horizontal ? 0 : centerX,
        y1: horizontal ? centerY : 0,
        x2: horizontal ? width : centerX,
        y2: horizontal ? centerY : height,
        key: arrow.id,
      });
    }
    return lines;
  }, [arrows, cellSize, height, width]);

  if (segments.length === 0) return null;

  return (
    <Svg
      pointerEvents="none"
      width={width}
      height={height}
      style={styles.guides}
    >
      {segments.map((seg) => (
        <Line
          key={seg.key}
          x1={seg.x1}
          y1={seg.y1}
          x2={seg.x2}
          y2={seg.y2}
          stroke={GUIDE_STROKE}
          strokeWidth={Math.max(1, cellSize * 0.045)}
        />
      ))}
    </Svg>
  );
}

export function PathGuideToggle({
  active,
  onPress,
  ink,
  accent,
}: {
  active: boolean;
  onPress: () => void;
  ink: string;
  accent: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? 'Hide path grid lines' : 'Show path grid lines'}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.toggle}
    >
      <Text style={[styles.toggleIcon, { color: active ? accent : ink }]}>⊞</Text>
      <Text style={[styles.toggleLabel, { color: ink }]}>Grid</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  guides: {
    position: 'absolute',
    left: 0,
    top: 0,
    zIndex: 2,
  },
  toggle: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    zIndex: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 4,
  },
  toggleIcon: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 18,
  },
  toggleLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
});
