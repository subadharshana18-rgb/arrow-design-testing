import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { canExit, occupancy } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors } from '../theme';
import { ArrowGlyph } from './ArrowGlyph';

const nativeDriver = Platform.OS !== 'web';

type Props = {
  level: Level;
  arrows: Arrow[];
  cellSize: number;
  hintId?: string | null;
  disabled?: boolean;
  /** When set, only this player's arrows can move. */
  activeOwner?: 1 | 2;
  colorFor?: (arrow: Arrow) => string;
  onClear: (id: string) => void;
  onMiss?: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** An arrow the other player already launched. Slide it off instead of deleting it. */
  releaseId?: string | null;
  onReleased?: (id: string) => void;
};

export function Board({ level, arrows, cellSize, hintId, disabled, activeOwner, colorFor, onClear, onMiss, onBusyChange, releaseId, onReleased }: Props) {
  const [leaving, setLeaving] = useState<Arrow | null>(null);
  const [travel, setTravel] = useState(0);
  const [badId, setBadId] = useState<string | null>(null);
  const shake = useRef(new Animated.Value(0)).current;
  const frameRef = useRef(0);
  const arrowsRef = useRef(arrows);
  const tokenRef = useRef(0);
  const onReleasedRef = useRef(onReleased);
  arrowsRef.current = arrows;
  onReleasedRef.current = onReleased;
  const levelStamp = `${level.seed}:${level.arrows.map((arrow) => arrow.id).join(',')}`;
  const [stamp, setStamp] = useState(levelStamp);
  if (stamp !== levelStamp) {
    setStamp(levelStamp);
    setLeaving(null);
    tokenRef.current += 1;
  }

  function depart(arrow: Arrow, done: () => void) {
    const token = tokenRef.current;
    let body = 0;
    for (let i = 1; i < arrow.cells.length; i += 1) {
      const prev = arrow.cells[i - 1];
      const next = arrow.cells[i];
      body += Math.hypot((next.c - prev.c) * cellSize, (next.r - prev.r) * cellSize);
    }
    const exit = (Math.max(level.rows, level.cols) + 2) * cellSize;
    const total = Math.max(cellSize, body) + exit;
    const duration = Math.min(980, Math.max(320, (total / Math.max(cellSize * 16, 1)) * 1000));
    cancelAnimationFrame(frameRef.current);
    setLeaving(arrow);
    setTravel(0);
    const started = performance.now();
    const tick = (now: number) => {
      if (tokenRef.current !== token) return;
      const t = Math.min(1, (now - started) / duration);
      setTravel(total * t);
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
        return;
      }
      setLeaving(null);
      setTravel(0);
      done();
    };
    frameRef.current = requestAnimationFrame(tick);
  }

  useEffect(() => {
    onBusyChange?.(leaving !== null);
  }, [leaving, onBusyChange]);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  useEffect(() => {
    if (!releaseId) return;
    const arrow = arrowsRef.current.find((item) => item.id === releaseId);
    if (!arrow) return;
    let finished = false;
    depart(arrow, () => {
      finished = true;
      onReleasedRef.current?.(releaseId);
    });
    return () => {
      if (finished) return;
      tokenRef.current += 1;
      cancelAnimationFrame(frameRef.current);
      setLeaving(null);
      setTravel(0);
    };
  }, [releaseId]);

  const width = level.cols * cellSize;
  const height = level.rows * cellSize;
  const mask = level.mask;
  const surface = level.surface;
  const line = surface ? 'rgba(22,22,26,0.14)' : '#E7E1D6';
  const resting = arrows.filter((arrow) => arrow.id !== leaving?.id);

  function paint(arrow: Arrow) {
    if (arrow.id === hintId) return colors.teal;
    return colorFor?.(arrow) ?? colors.ink;
  }

  function reject(id: string) {
    onMiss?.();
    setBadId(id);
    shake.setValue(0);
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 45, useNativeDriver: nativeDriver }),
      Animated.timing(shake, { toValue: -1, duration: 45, useNativeDriver: nativeDriver }),
      Animated.timing(shake, { toValue: 0.6, duration: 40, useNativeDriver: nativeDriver }),
      Animated.timing(shake, { toValue: 0, duration: 40, useNativeDriver: nativeDriver }),
    ]).start(() => setBadId((current) => (current === id ? null : current)));
  }

  function tap(id: string) {
    if (disabled || leaving) return;
    const current = arrowsRef.current;
    const arrow = current.find((item) => item.id === id);
    if (!arrow) return;
    if (activeOwner && arrow.owner && arrow.owner !== activeOwner) {
      reject(id);
      return;
    }
    const occupied = occupancy(current);
    if (!canExit(arrow, occupied, level.rows, level.cols)) {
      reject(id);
      return;
    }

    depart(arrow, () => onClear(id));
  }

  const shakeX = shake.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] });

  return (
    <View
      style={[
        styles.board,
        { width, height, backgroundColor: surface ?? '#FFFcf8', borderColor: surface ? line : '#E4DDD2' },
        mask ? styles.shaped : null,
      ]}
    >
      {mask
        ? mask.map((key) => {
            const [r, c] = key.split(',').map(Number);
            return (
              <View
                key={key}
                style={{
                  position: 'absolute',
                  left: c * cellSize,
                  top: r * cellSize,
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: '#FFFcf8',
                  borderRightWidth: 1,
                  borderBottomWidth: 1,
                  borderColor: '#E7E1D6',
                }}
              />
            );
          })
        : null}
      {mask
        ? null
        : Array.from({ length: level.cols + 1 }, (_, c) => (
            <View key={`v${c}`} style={[styles.gridV, { left: c * cellSize, height, backgroundColor: line }]} />
          ))}
      {mask
        ? null
        : Array.from({ length: level.rows + 1 }, (_, r) => (
            <View key={`h${r}`} style={[styles.gridH, { top: r * cellSize, width, backgroundColor: line }]} />
          ))}

      {resting.map((arrow) => {
        const shaking = badId === arrow.id;
        const color = paint(arrow);
        return (
          <Animated.View
            key={arrow.id}
            style={shaking ? { transform: [{ translateX: shakeX }], pointerEvents: 'none' } : { pointerEvents: 'none' }}
          >
            <ArrowGlyph arrow={arrow} cell={cellSize} width={width} height={height} color={color} />
          </Animated.View>
        );
      })}

      {resting.map((arrow) =>
        arrow.cells.map((cell) => (
          <Pressable
            key={`${arrow.id}-${cell.r}-${cell.c}`}
            accessibilityRole="button"
            accessibilityLabel={`${arrow.owner === 2 ? 'Red' : arrow.owner === 1 ? 'Black' : 'Arrow'} pointing ${arrow.dir}`}
            disabled={disabled || leaving !== null}
            onPress={() => tap(arrow.id)}
            style={{
              position: 'absolute',
              left: cell.c * cellSize,
              top: cell.r * cellSize,
              width: cellSize,
              height: cellSize,
            }}
          />
        )),
      )}

      {leaving ? (
        <View style={{ position: 'absolute', left: 0, top: 0, zIndex: 20, pointerEvents: 'none' }}>
          <ArrowGlyph
            arrow={leaving}
            cell={cellSize}
            width={width}
            height={height}
            color={paint(leaving)}
            travel={travel}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    backgroundColor: '#FFFcf8',
    borderRadius: 8,
    overflow: 'visible',
    borderWidth: 1,
    borderColor: '#E4DDD2',
  },
  shaped: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  gridV: {
    position: 'absolute',
    top: 0,
    width: 1,
    backgroundColor: '#E7E1D6',
  },
  gridH: {
    position: 'absolute',
    left: 0,
    height: 1,
    backgroundColor: '#E7E1D6',
  },
});
