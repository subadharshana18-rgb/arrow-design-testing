import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { ARROW_LAYER_POP_MS, maxLayerRevealDelay } from '../game/arrowReveal';
import type { Arrow, Level } from '../game/types';

const nativeDriver = Platform.OS !== 'web';

/** Start the depth reveal as the board zoom begins. */
export const INTRO_ARROW_DELAY_MS = 720;
/** Start auto-zoom as soon as the first depth-reveal arrow becomes visible. */
export const INTRO_AUTO_ZOOM_DELAY_MS = INTRO_ARROW_DELAY_MS + 60;
/** HUD fade starts after fragments + board are visible. */
export const INTRO_CHROME_DELAY_MS = 520;

type FragmentSpec = {
  left: number;
  top: number;
  kind: 'h' | 'v' | 'el' | 'er' | 'arrowUp' | 'arrowRight';
  len: number;
  thick: number;
  rotate: number;
};

function fragmentLayout(seed: number, count: number): FragmentSpec[] {
  let state = seed >>> 0 || 1;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const kinds: FragmentSpec['kind'][] = ['h', 'v', 'el', 'er', 'arrowUp', 'arrowRight'];
  return Array.from({ length: count }, () => ({
    left: 4 + rand() * 88,
    top: 5 + rand() * 86,
    kind: kinds[Math.floor(rand() * kinds.length)],
    len: 14 + rand() * 34,
    thick: 2.5 + rand() * 2.5,
    rotate: Math.floor(rand() * 4) * 90,
  }));
}

function hashKey(key: string) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function PathFragment({
  spec,
  color,
  progress,
}: {
  spec: FragmentSpec;
  color: string;
  progress: Animated.Value;
}) {
  const { len, thick } = spec;
  const barStyle = { backgroundColor: color, borderRadius: thick };
  let body: ReactNode = null;
  switch (spec.kind) {
    case 'h':
      body = <View style={[{ width: len, height: thick }, barStyle]} />;
      break;
    case 'v':
      body = <View style={[{ width: thick, height: len }, barStyle]} />;
      break;
    case 'el':
      body = (
        <View style={{ width: len, height: len }}>
          <View style={[{ width: len, height: thick, position: 'absolute', left: 0, top: 0 }, barStyle]} />
          <View style={[{ width: thick, height: len, position: 'absolute', left: 0, top: 0 }, barStyle]} />
        </View>
      );
      break;
    case 'er':
      body = (
        <View style={{ width: len, height: len }}>
          <View style={[{ width: len, height: thick, position: 'absolute', right: 0, top: 0 }, barStyle]} />
          <View style={[{ width: thick, height: len, position: 'absolute', right: 0, top: 0 }, barStyle]} />
        </View>
      );
      break;
    case 'arrowUp':
      body = (
        <View style={{ width: len, height: len + thick * 2, alignItems: 'center' }}>
          <View style={{ width: 0, height: 0, borderLeftWidth: thick * 2.2, borderRightWidth: thick * 2.2, borderBottomWidth: thick * 3.2, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
          <View style={[{ width: thick, height: len, marginTop: -1 }, barStyle]} />
        </View>
      );
      break;
    case 'arrowRight':
      body = (
        <View style={{ flexDirection: 'row', alignItems: 'center', width: len + thick * 4, height: thick * 4 }}>
          <View style={[{ width: len, height: thick }, barStyle]} />
          <View style={{ width: 0, height: 0, borderTopWidth: thick * 2, borderBottomWidth: thick * 2, borderLeftWidth: thick * 2.8, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: color }} />
        </View>
      );
      break;
    default:
      body = null;
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: `${spec.left}%`,
        top: `${spec.top}%`,
        opacity: progress.interpolate({ inputRange: [0, 0.12, 0.55, 1], outputRange: [0, 0.92, 0.55, 0] }),
        transform: [
          { rotate: `${spec.rotate}deg` },
          { scale: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1.25, 1.05, 0.45] }) },
        ],
      }}
    >
      {body}
    </Animated.View>
  );
}

/**
 * Amaze GO–style level open (see reference clip): dark flash, path fragments, board zoom-in, then chrome.
 */
export function GameStageIntro({
  introKey,
  children,
  style,
  shardColor = 'rgba(220,228,240,0.88)',
  pathAccent = 'rgba(255,120,90,0.85)',
}: {
  introKey: string | number;
  children: ReactNode;
  style?: ViewStyle;
  shardColor?: string;
  pathAccent?: string;
}) {
  const board = useRef(new Animated.Value(0)).current;
  const fragments = useRef(Array.from({ length: 26 }, () => new Animated.Value(0))).current;
  const layout = useMemo(
    () => fragmentLayout(typeof introKey === 'number' ? introKey : hashKey(introKey), 26),
    [introKey],
  );

  useEffect(() => {
    board.setValue(0);
    fragments.forEach((value) => value.setValue(0));
    Animated.parallel([
      Animated.timing(board, {
        toValue: 1,
        delay: 200,
        duration: 760,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: nativeDriver,
      }),
      Animated.stagger(
        14,
        fragments.map((value) =>
          Animated.timing(value, {
            toValue: 1,
            duration: 560,
            easing: Easing.out(Easing.quad),
            useNativeDriver: nativeDriver,
          }),
        ),
      ),
    ]).start();
  }, [board, fragments, introKey]);

  return (
    <View style={[styles.stage, style]}>
      {layout.map((spec, index) => (
        <PathFragment
          key={`${introKey}-${index}`}
          spec={spec}
          color={index % 9 === 0 ? pathAccent : shardColor}
          progress={fragments[index]}
        />
      ))}
      <Animated.View
        style={{
          flex: 1,
          width: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: board.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.35, 1] }),
          transform: [{ scale: board.interpolate({ inputRange: [0, 1], outputRange: [0.52, 1] }) }],
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

/** Header / footer — appears after the board zoom (Amaze GO level UI). */
export function GameChromeIntro({ introKey, children, style }: { introKey: string | number; children: ReactNode; style?: ViewStyle }) {
  const chrome = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    chrome.setValue(0);
    Animated.timing(chrome, {
      toValue: 1,
      delay: INTRO_CHROME_DELAY_MS,
      duration: 480,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: nativeDriver,
    }).start();
  }, [chrome, introKey]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: chrome,
          transform: [{ translateY: chrome.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function useStageIntroArrows(introKey: string | number, arrows: Arrow[], level: Level) {
  const [readyKey, setReadyKey] = useState<string | number | null>(null);
  const revealDuration = useMemo(
    () => INTRO_ARROW_DELAY_MS + maxLayerRevealDelay(arrows, level) + ARROW_LAYER_POP_MS + 100,
    [arrows, level],
  );

  useEffect(() => {
    const timer = setTimeout(() => setReadyKey(introKey), revealDuration);
    return () => clearTimeout(timer);
  }, [introKey, revealDuration]);

  return readyKey === introKey;
}

export function useStageAutoZoom(introKey: string | number) {
  const [readyKey, setReadyKey] = useState<string | number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setReadyKey(introKey), INTRO_AUTO_ZOOM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [introKey]);

  return readyKey === introKey;
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    position: 'relative',
  },
});
