import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { playSfx } from '../audio/sfx';
import { canExit, occupancy, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors } from '../theme';
import { ArrowGlyph } from './ArrowGlyph';

const nativeDriver = Platform.OS !== 'web';
/** Finger pad ~7–10mm; keep a floor so dense boards still catch near-miss taps. */
const MIN_HIT_RADIUS = 24;
const TAP_MOVE_SLOP = 28;

type Props = {
  level: Level;
  arrows: Arrow[];
  cellSize: number;
  hintId?: string | null;
  disabled?: boolean;
  /** When set, only this player's arrows can move. */
  activeOwner?: 1 | 2;
  colorFor?: (arrow: Arrow) => string;
  /** Return `false` to reject the move (e.g. online input already used). */
  onClear: (id: string) => void | boolean;
  onMiss?: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** An arrow the other player already launched. Slide it off instead of deleting it. */
  releaseId?: string | null;
  onReleased?: (id: string) => void;
  /** Multiplayer: slower slide so both sides can see which arrow left. */
  departPace?: 'normal' | 'slow';
};

export function Board({
  level,
  arrows,
  cellSize,
  hintId,
  disabled,
  activeOwner,
  colorFor,
  onClear,
  onMiss,
  onBusyChange,
  releaseId,
  onReleased,
  departPace = 'normal',
}: Props) {
  const [leaving, setLeaving] = useState<Arrow | null>(null);
  const [travel, setTravel] = useState(0);
  const [badId, setBadId] = useState<string | null>(null);
  const shake = useRef(new Animated.Value(0)).current;
  const frameRef = useRef(0);
  const arrowsRef = useRef(arrows);
  const tokenRef = useRef(0);
  const onReleasedRef = useRef(onReleased);
  const departPaceRef = useRef(departPace);
  arrowsRef.current = arrows;
  onReleasedRef.current = onReleased;
  departPaceRef.current = departPace;
  const levelStamp = `${level.seed}:${level.arrows.map((arrow) => arrow.id).join(',')}`;
  const [stamp, setStamp] = useState(levelStamp);
  if (stamp !== levelStamp) {
    setStamp(levelStamp);
    setLeaving(null);
    tokenRef.current += 1;
  }

  function depart(arrow: Arrow, done: () => void) {
    const token = ++tokenRef.current;
    let body = 0;
    for (let i = 1; i < arrow.cells.length; i += 1) {
      const prev = arrow.cells[i - 1];
      const next = arrow.cells[i];
      body += Math.hypot((next.c - prev.c) * cellSize, (next.r - prev.r) * cellSize);
    }
    const slow = departPaceRef.current === 'slow';
    // Slow pace: longer on-board crawl so multiplayer players can track which arrow moved.
    const exit = (Math.max(level.rows, level.cols) + (slow ? 3 : 2)) * cellSize;
    const total = Math.max(cellSize, body) + exit;
    const speed = cellSize * (slow ? 5.5 : 16);
    const duration = slow
      ? Math.min(2400, Math.max(1100, (total / Math.max(speed, 1)) * 1000))
      : Math.min(980, Math.max(320, (total / Math.max(speed, 1)) * 1000));
    cancelAnimationFrame(frameRef.current);
    setLeaving(arrow);
    setTravel(0);
    const started = performance.now();
    const tick = (now: number) => {
      if (tokenRef.current !== token) return;
      const raw = Math.min(1, (now - started) / duration);
      // Ease-out so the path reads clearly, then eases off the board.
      const t = 1 - (1 - raw) * (1 - raw);
      setTravel(total * t);
      if (raw < 1) {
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

  const leavingIdRef = useRef<string | null>(null);
  /** True while a direct tap owns the slide-out (same path as solo levels). */
  const localDepartRef = useRef(false);

  useEffect(() => {
    if (!releaseId) return;
    // Local tap already running this slide — leave it alone (solo-style animation).
    if (localDepartRef.current || leavingIdRef.current === releaseId) return;
    const arrow = arrowsRef.current.find((item) => item.id === releaseId);
    if (!arrow) {
      onReleasedRef.current?.(releaseId);
      return;
    }
    let finished = false;
    leavingIdRef.current = releaseId;
    // Opponent / remote clear — same slide as a local tap (slow in multiplayer).
    playSfx('move');
    depart(arrow, () => {
      finished = true;
      if (leavingIdRef.current === releaseId) leavingIdRef.current = null;
      onReleasedRef.current?.(releaseId);
    });
    return () => {
      // Keep the in-flight slide alive across parent re-renders; only abort if
      // releaseId changed to a different arrow before this one finished.
      if (finished || localDepartRef.current) return;
      if (leavingIdRef.current === releaseId) return;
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
    // Wrong / blocked arrow — danger buzz.
    playSfx('bump');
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
    if (disabled) return;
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

    // Same order as solo: start the slide, then update parent state.
    playSfx('move');
    const snapshot = arrow;
    arrowsRef.current = withoutArrow(current, id);
    leavingIdRef.current = id;
    localDepartRef.current = true;
    depart(snapshot, () => {
      localDepartRef.current = false;
      if (leavingIdRef.current === id) leavingIdRef.current = null;
      onReleasedRef.current?.(id);
    });

    const accepted = onClear(id);
    if (accepted === false) {
      localDepartRef.current = false;
      tokenRef.current += 1;
      cancelAnimationFrame(frameRef.current);
      leavingIdRef.current = null;
      setLeaving(null);
      setTravel(0);
      arrowsRef.current = current;
      return;
    }
  }

  const shakeX = shake.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] });
  const touchStart = useRef({ x: 0, y: 0, moved: false, handled: false });

  function arrowAt(x: number, y: number) {
    const column = Math.floor(x / cellSize);
    const row = Math.floor(y / cellSize);
    const direct = resting.find((arrow) => arrow.cells.some((cell) => cell.r === row && cell.c === column));
    if (direct) return direct;

    // Nearest body/head cell within a finger-sized radius (not just the tiny visual cell).
    let best: Arrow | null = null;
    let bestDist = Math.max(cellSize * 0.95, MIN_HIT_RADIUS);
    for (const arrow of resting) {
      for (const cell of arrow.cells) {
        const dx = x - (cell.c * cellSize + cellSize / 2);
        const dy = y - (cell.r * cellSize + cellSize / 2);
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          best = arrow;
        }
      }
    }
    return best;
  }

  function pressAt(x: number, y: number) {
    if (touchStart.current.handled || touchStart.current.moved) return;
    touchStart.current.handled = true;
    const arrow = arrowAt(x, y);
    if (arrow) tap(arrow.id);
  }

  return (
    <View
      collapsable={false}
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

      <View
        collapsable={false}
        accessibilityLabel="Game board"
        style={{ position: 'absolute', left: 0, top: 0, width, height, zIndex: 5 }}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => false}
        onResponderTerminationRequest={() => touchStart.current.moved}
        onResponderGrant={(event) => {
          touchStart.current = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY, moved: false, handled: false };
        }}
        onResponderMove={(event: GestureResponderEvent) => {
          const dx = event.nativeEvent.locationX - touchStart.current.x;
          const dy = event.nativeEvent.locationY - touchStart.current.y;
          if (event.nativeEvent.touches.length >= 2 || Math.hypot(dx, dy) > TAP_MOVE_SLOP) touchStart.current.moved = true;
        }}
        onResponderRelease={() => pressAt(touchStart.current.x, touchStart.current.y)}
        onResponderTerminate={() => pressAt(touchStart.current.x, touchStart.current.y)}
      />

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
