import { THEME_ARROW_STYLES, type ArrowVisualStyle } from '../game/arrowStyles';
import { KnotOverlay } from './KnotOverlay';
import { createLevelKnotBindings } from '../game/knotThemeConfig';
import { findBlockingBinding, getNewlyUnlockedKnots, type KnotBinding } from '../game/knotLock';
import { knotAudio } from '../game/knotAudio';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  Animated,
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  Easing,
} from 'react-native';

import { playableCellSize } from '../game/boardLayout';
import {
  DAILY_BLITZ_BOARD_COUNT,
  DAILY_BLITZ_REWARDS,
  DAILY_BLITZ_THEME_LIST,
  dailyBlitzGrade,
  dailyBlitzThemeIndex,
  type DailyBlitzGrade,
  type DailyBlitzThemeId,
} from '../game/dailyBlitz';
import { makeDailyBlitzLevel, makeLevel } from '../game/generate';
import { freeArrows, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { playSfx, setSuppressDefaultSfx, startDreamAmbient, stopDreamAmbient } from '../audio/sfx';

import {
  playBulbShatterAudio,
  releaseBulbShatterAudio,
  releaseRoundAmbientAudio,
  startRoundAmbientAudio,
  stopRoundAmbientAudio,
} from '../audio/bulbRoundAudio';
import {
  playVaultUnlockAudio,
  releaseVaultAmbientAudio,
  releaseVaultCueAudio,
  startVaultAmbientAudio,
  stopVaultAmbientAudio,
} from '../audio/vaultRoundAudio';
import {
  playBeachUnlockAudio,
  releaseBeachAmbientAudio,
  releaseBeachCueAudio,
  startBeachAmbientAudio,
  stopBeachAmbientAudio,
} from '../audio/beachRoundAudio';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import {
  AnimatedCartoonFestivalBg as FestivalBg,
  ExplosionsLayer as FestivalExplosions,
  StationaryCrackersGroup as FestivalTargets,
  StrikeBeamsLayer as FestivalBeams,
  type CrackerExplosion,
  type CrackerTarget,
  type StrikeBeam,
} from './DailyBlitzFestival';
import {
  AnimatedCartoonFestivalBg as StrangerBg,
  ExplosionsLayer as StrangerExplosions,
  StationaryCrackersGroup as StrangerTargets,
  StrikeBeamsLayer as StrangerBeams,
} from './DailyBlitzBulbStage';
import {
  AnimatedCartoonFestivalBg as VaultBg,
  ExplosionsLayer as VaultExplosions,
  StationaryCrackersGroup as VaultTargets,
  StrikeBeamsLayer as VaultBeams,
} from './DailyBlitzEgyptVault';
import {
  AnimatedCartoonFestivalBg as BeachBg,
  ExplosionsLayer as BeachExplosions,
  StationaryCrackersGroup as BeachTargets,
  StrikeBeamsLayer as BeachBeams,
} from './DailyBlitzNightBeach';
import {
  PirateBeamsLayer as KnotBeams,
  PirateExplosionsLayer as KnotExplosions,
  PirateRiggingBg as KnotBg,
  PirateTargetsGroup as KnotTargets,
} from './DailyBlitzKnotLock';
import {
  DeepSpaceBg,
  DeepSpaceTargets,
  DeepSpaceBeams,
  DeepSpaceExplosions,
} from './DailyBlitzSpaceStage';
import {
  startSpaceAmbientAudio,
  stopSpaceAmbientAudio,
  releaseSpaceAmbientAudio,
} from '../audio/spaceAudio';
import {
  DreamlandBg,
  DreamlandTargets,
  DreamlandBeams,
  DreamlandExplosions,
} from './DailyBlitzDreamland';

import { HeartBreakImpact, HeartMeter } from './HeartMeter';
import { LeaveConfirm } from './LeaveConfirm';
import { SfxPressable as Pressable } from './SfxPressable';

const STARTING_HEARTS = 3;
const PENALTY_MS = 3_000;
const STRIKE_EVERY_N_ARROWS = 5; // 4 arrows skipped, 5th arrow strikes
const nativeDriver = Platform.OS !== 'web';
const BOARD_CRACKER_COUNTS = [2, 4, 1, 5, 3, 2, 5, 1, 4, 3];

type BgProps = {
  width: number;
  height: number;
  celebrating: boolean;
  completed?: boolean;
  boardBox?: { x: number; y: number; w: number; h: number };
  boardSize?: number;
};

type TargetsProps = {
  targets: CrackerTarget[];
  drainedIds?: ReadonlySet<number>;
};

type BeamsProps = {
  beams: StrikeBeam[];
  onBeamDone: (id: number) => void;
};

type ExplosionsProps = {
  bursts: CrackerExplosion[];
  width: number;
  height: number;
  onBurstDone: (id: number) => void;
};

type ArrowPalette = {
  even: string;
  odd: string;
  beamAccent: string;
};

type DailyThemeConfig = {
  id: DailyBlitzThemeId;
  label: string;
  Bg: ComponentType<BgProps>;
  Targets: ComponentType<TargetsProps>;
  Beams: ComponentType<BeamsProps>;
  Explosions: ComponentType<ExplosionsProps>;
  arrowPalette: ArrowPalette;
  arrowStyle: ArrowVisualStyle;
  startAmbient?: () => Promise<void> | void;
  stopAmbient?: () => Promise<void> | void;
  playStrike?: (isFinale: boolean) => Promise<void> | void;
  releaseAudio?: () => Promise<void> | void;
};

const FESTIVAL_THEME: DailyThemeConfig = {
  id: 'festival',
  label: 'Festival',
  Bg: FestivalBg,
  Targets: FestivalTargets,
  Beams: FestivalBeams,
  Explosions: FestivalExplosions,
  arrowPalette: { even: '#FFE169', odd: '#FFFDF5', beamAccent: '#FFE169' },
  arrowStyle: { ...THEME_ARROW_STYLES[0], id: 'gem-heart' },
  startAmbient: () => {
    playSfx('fireworks');
  },
  playStrike: (isFinale) => {
    playSfx(isFinale ? 'fireworks' : 'cracker');
  },
};

const STRANGER_THINGS_THEME: DailyThemeConfig = {
  id: 'stranger-things',
  label: 'Stranger Things',
  Bg: StrangerBg,
  Targets: StrangerTargets,
  Beams: StrangerBeams,
  Explosions: StrangerExplosions,
  arrowPalette: { even: '#EF4444', odd: '#F8FAFC', beamAccent: '#FB7185' },
  arrowStyle: THEME_ARROW_STYLES[1],
  startAmbient: startRoundAmbientAudio,
  stopAmbient: stopRoundAmbientAudio,
  playStrike: () => playSfx('glitch'),
  releaseAudio: async () => {
    await releaseRoundAmbientAudio();
  },
};

const EGYPT_VAULT_THEME: DailyThemeConfig = {
  id: 'egypt-vault',
  label: 'Egypt Vault',
  Bg: VaultBg,
  Targets: VaultTargets,
  Beams: VaultBeams,
  Explosions: VaultExplosions,
  arrowPalette: { even: '#FBBF24', odd: '#FEF3C7', beamAccent: '#2DD4BF' },
   arrowStyle: { ...THEME_ARROW_STYLES[2], id: 'egypt-vault' },
  startAmbient: startVaultAmbientAudio,
  stopAmbient: stopVaultAmbientAudio,
  playStrike: playVaultUnlockAudio,
  releaseAudio: async () => {
    await releaseVaultAmbientAudio();
    await releaseVaultCueAudio();
  },
};

const NIGHT_BEACH_THEME: DailyThemeConfig = {
  id: 'night-beach',
  label: 'Night Beach',
  Bg: BeachBg,
  Targets: BeachTargets,
  Beams: BeachBeams,
  Explosions: BeachExplosions,
  arrowPalette: { even: '#67E8F9', odd: '#F0FDFA', beamAccent: '#22D3EE' },
 arrowStyle: { ...THEME_ARROW_STYLES[3], id: 'moonlit-tide' },
  startAmbient: startBeachAmbientAudio,
  stopAmbient: stopBeachAmbientAudio,
  playStrike: playBeachUnlockAudio,
  releaseAudio: async () => {
    await releaseBeachAmbientAudio();
    await releaseBeachCueAudio();
  },
};

function MistDriftLayer() {
  const mist = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(mist, {
          toValue: 1,
          duration: 11000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(mist, {
          toValue: 0,
          duration: 11000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [mist]);

  const mistShiftX = mist.interpolate({ inputRange: [0, 1], outputRange: [-28, 28] });
  const mistOpacity = mist.interpolate({ inputRange: [0, 1], outputRange: [0.08, 0.2] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={{
          position: 'absolute',
          top: '14%',
          left: '-18%',
          right: '-18%',
          height: '42%',
          borderRadius: 999,
          backgroundColor: '#E2E8F0',
          opacity: mistOpacity,
          transform: [{ translateX: mistShiftX }],
        }}
      />
      <View
        style={{
          ...StyleSheet.absoluteFill,
          backgroundColor: 'rgba(10, 13, 28, 0.35)',
        }}
      />
    </View>
  );
}

function KnotBgWithMist(props: React.ComponentProps<typeof KnotBg>) {
  return (
    <View style={{ flex: 1 }}>
      <KnotBg {...props} />
      <MistDriftLayer />
    </View>
  );
}

const KNOT_LOCK_THEME: DailyThemeConfig = {
  id: 'knot-lock',
  label: 'Black Flag Rigging',
  Bg: KnotBg,
  Targets: KnotTargets,
  Beams: KnotBeams,
  Explosions: KnotExplosions,
  arrowPalette: {
    even: '#312E81',
    odd: '#0F172A',
    beamAccent: '#F8FAFC',
  },
  arrowStyle: { ...THEME_ARROW_STYLES[4], id: 'knotlock-anchor' },
  startAmbient: () => knotAudio.startAmbient(0.3),
  stopAmbient: () => knotAudio.stopAmbient(),
  playStrike: () => knotAudio.playSfx('untie', 0.95),
  releaseAudio: () => knotAudio.releaseAmbient(),
};

const DEEP_SPACE_THEME: DailyThemeConfig = {
  id: 'deep-space',
  label: 'Deep Space',
  Bg: DeepSpaceBg,
  Targets: DeepSpaceTargets,
  Beams: DeepSpaceBeams,
  Explosions: DeepSpaceExplosions,
  arrowPalette: {
    even: '#38BDF8',
    odd: '#F8FAFC',
    beamAccent: '#818CF8',
  },
  arrowStyle: { ...THEME_ARROW_STYLES[0], id: 'deep-space-stardust' },
  startAmbient: () => startSpaceAmbientAudio(true),
  stopAmbient: stopSpaceAmbientAudio,
  playStrike: () => {
    playSfx('spacePulse');
    playSfx('spaceLock');
  },
  releaseAudio: releaseSpaceAmbientAudio,
};
const DREAMLAND_THEME: DailyThemeConfig = {
  id: 'dreamland',
  label: 'Dreamland',
  Bg: DreamlandBg,
  Targets: DreamlandTargets,
  Beams: DreamlandBeams,
  Explosions: DreamlandExplosions,
  arrowPalette: {
    even: '#F472B6',
    odd: '#FDF2F8',
    beamAccent: '#67E8F9',
  },
arrowStyle: { ...THEME_ARROW_STYLES[3], id: 'unicorn-crystal' },
  playStrike: (isFinale) => {
    playSfx('dreamFairy');
    if (isFinale) playSfx('fireworks');
  },
};

const DAILY_THEME_ROTATION: readonly DailyThemeConfig[] = [
  FESTIVAL_THEME,        // Slot 0 -> Day 1, 8, 15...
  STRANGER_THINGS_THEME, // Slot 1 -> Day 2, 9, 16...
  EGYPT_VAULT_THEME,     // Slot 2 -> Day 3, 10, 17...
  NIGHT_BEACH_THEME,     // Slot 3 -> Day 4, 11, 18...
  KNOT_LOCK_THEME,       // Slot 4 -> Day 5, 12, 19...
  DEEP_SPACE_THEME,      // Slot 5 -> Day 6, 13, 20, 27...
  DREAMLAND_THEME,       // Slot 6 -> Day 7, 14, 21...
];

export function getDailyBlitzThemeConfig(id: DailyBlitzThemeId): DailyThemeConfig | undefined {
  return DAILY_THEME_ROTATION.find((theme) => theme.id === id);
}

export function stopAllDailyBlitzAmbients(keepId?: DailyBlitzThemeId) {
  if (keepId !== 'dreamland') stopDreamAmbient();
  DAILY_THEME_ROTATION.forEach((theme) => {
    if (theme.id === keepId) return;
    if (theme.stopAmbient) void theme.stopAmbient();
  });
}

export function startDailyBlitzThemeAmbient(id: DailyBlitzThemeId) {
  stopAllDailyBlitzAmbients(id);
  if (id === 'dreamland') {
    startDreamAmbient();
    return;
  }
  const config = getDailyBlitzThemeConfig(id);
  if (config?.startAmbient) void config.startAmbient();
}

export type DailyBlitzResult = {
  completed: boolean;
  boardsCompleted: number;
  elapsedMs: number;
  penalties: number;
  grade: DailyBlitzGrade | null;
  coinsEarned: number;
};

export const DAILY_BLITZ_THEMES = DAILY_BLITZ_THEME_LIST;

type Props = {
  palette: { paper: string; ink: string; mute: string; soft: string; acc: string; card: string };
  wide: boolean;
  onBack: () => void;
  onComplete: (result: DailyBlitzResult) => number;
  onContinue: () => void;
  /** Optional theme override used only during interactive onboarding preview. */
  previewThemeId?: DailyBlitzThemeId;
  /** Safe sandboxed mode used during onboarding: no timer, heart loss, or reward writes. */
  tutorialMode?: boolean;
  /** Controls whether the animated tapping hand shows on the preview board. */
  showTutorialHand?: boolean;
  /** Fired when the player interacts with a real arrow during tutorialMode. */
  onTutorialInteract?: () => void;
  /** Fired when the player clears the entire preview board during tutorialMode. */
  onTutorialBoardClear?: () => void;
};

function formatTime(milliseconds: number) {
  const tenths = Math.floor(Math.max(0, milliseconds) / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor(tenths / 10) % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}

function buildBoardCrackers(
  boardIndex: number,
  runKey: number,
  stageLeft: number,
  stageTop: number,
  stageW: number,
  stageH: number,
  boardW: number,
  boardH: number,
  screenW: number,
  screenH: number,
  isFinale: boolean,
): CrackerTarget[] {
  const baseCount = BOARD_CRACKER_COUNTS[boardIndex % BOARD_CRACKER_COUNTS.length];
  const count = Math.min(5, Math.max(1, ((baseCount - 1 + (runKey % 5)) % 5) + 1));

  const bLeft = stageLeft + (stageW - boardW) / 2;
  const bTop = stageTop + (stageH - boardH) / 2;
  const bRight = bLeft + boardW;
  const bBottom = bTop + boardH;

  const padX = 36;
  const padY = 32;
  const clampX = (val: number) => Math.max(44, Math.min(screenW - 44, val));
  const clampY = (val: number) => Math.max(145, Math.min(screenH - 92, val));

  const slots = [
    { x: clampX(bLeft - padX), y: clampY(bTop + 12) },
    { x: clampX(bLeft + boardW * 0.35), y: clampY(bTop - padY) },
    { x: clampX(bLeft + boardW * 0.72), y: clampY(bTop - padY) },
    { x: clampX(bRight + padX), y: clampY(bTop + 16) },
    { x: clampX(bRight + padX), y: clampY(bTop + boardH * 0.45) },
    { x: clampX(bRight + padX), y: clampY(bBottom - 16) },
    { x: clampX(bLeft + boardW * 0.78), y: clampY(bBottom + padY) },
    { x: clampX(bLeft + boardW * 0.42), y: clampY(bBottom + padY) },
    { x: clampX(bLeft + boardW * 0.14), y: clampY(bBottom + padY) },
    { x: clampX(bLeft - padX), y: clampY(bBottom - 18) },
    { x: clampX(bLeft - padX), y: clampY(bTop + boardH * 0.54) },
    { x: clampX(bLeft + boardW * 0.52), y: clampY(bTop - padY) },
    { x: clampX(bRight + padX - 8), y: clampY(bTop + boardH * 0.24) },
    { x: clampX(bLeft - padX + 8), y: clampY(bTop + boardH * 0.34) },
  ];

  const start = (boardIndex * 5 + runKey * 3) % slots.length;
  const stride = 7;
  const picked: CrackerTarget[] = [];
  const used = new Set<number>();

  for (let i = 0; i < count; i++) {
    let idx = (start + i * stride) % slots.length;
    while (used.has(idx)) {
      idx = (idx + 1) % slots.length;
    }
    used.add(idx);
    picked.push({
      id: i,
      x: slots[idx].x,
      y: slots[idx].y,
      vanished: false,
      isFinale,
    });
  }
  return picked;
}
export const THEME_INSTANT_BG: Record<DailyBlitzThemeId, string> = {
  festival: '#2B0D06',
  'stranger-things': '#1B0910',
  'egypt-vault': '#2A1D0B',
  'night-beach': '#051E30',
  'knot-lock': '#1E150E',
  'deep-space': '#080C22',
  dreamland: '#2B103B',
};

export function DailyBlitz({
  palette,
  wide,
  onBack,
  onComplete,
  onContinue,
  previewThemeId,
  tutorialMode = false,
  showTutorialHand = true,
  onTutorialInteract,
  onTutorialBoardClear,
}: Props) {
  const { width, height } = useWindowDimensions();
  const [date] = useState(() => new Date());
  const activeTheme = useMemo(() => {
    if (previewThemeId) {
      const match = DAILY_THEME_ROTATION.find((theme) => theme.id === previewThemeId);
      if (match) return match;
    }
    return DAILY_THEME_ROTATION[dailyBlitzThemeIndex(date, DAILY_THEME_ROTATION.length)];
  }, [date, previewThemeId]);
  const ActiveBg = activeTheme.Bg as ComponentType<BgProps>;
  const ActiveTargets = activeTheme.Targets;
  const ActiveBeams = activeTheme.Beams;
  const ActiveExplosions = activeTheme.Explosions;
  const isKnotTheme = activeTheme.id === 'knot-lock';

  const levelsCacheRef = useRef<Record<number, Level>>({});
  const getLevel = useCallback(
    (index: number): Level => {
      const cached = levelsCacheRef.current[index];
      if (cached) return cached;
      const built = tutorialMode ? makeLevel(1) : makeDailyBlitzLevel(date, index);
      levelsCacheRef.current[index] = built;
      return built;
    },
    [date, tutorialMode],
  );
  const firstLevel = useMemo(() => getLevel(0), [getLevel]);
  const [runKey, setRunKey] = useState(0);
  const [boardIndex, setBoardIndex] = useState(0);
  const [arrows, setArrows] = useState<Arrow[]>(firstLevel.arrows);
  const [knotBindings, setKnotBindings] = useState<KnotBinding[]>([]);
  const [clearedArrowIds, setClearedArrowIds] = useState<Set<string>>(() => new Set());
  const [blockedKnotIds, setBlockedKnotIds] = useState<Set<string>>(() => new Set());
  const [snappingKnotIds, setSnappingKnotIds] = useState<Set<string>>(() => new Set());
  const [hearts, setHearts] = useState(STARTING_HEARTS);
  const [heartImpact, setHeartImpact] = useState<{ id: number; index: number } | null>(null);
  const [penalties, setPenalties] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [runActive, setRunActive] = useState(true);
  const [transitioning, setTransitioning] = useState(false);

  const [targets, setTargets] = useState<CrackerTarget[]>([]);
  const [beams, setBeams] = useState<StrikeBeam[]>([]);
  const [bursts, setBursts] = useState<CrackerExplosion[]>([]);

  const [result, setResult] = useState<DailyBlitzResult | null>(null);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [boardBox, setBoardBox] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [celebration] = useState(() => new Animated.Value(0));

  const arrowsRef = useRef(firstLevel.arrows);
  const knotBindingsRef = useRef<KnotBinding[]>([]);
  const clearedArrowIdsRef = useRef<Set<string>>(new Set());
  const heartsRef = useRef(STARTING_HEARTS);
  const penaltiesRef = useRef(0);
  const releaseStrikeCountRef = useRef(0);
  const clearedArrowsRunRef = useRef(0);
  const activeRef = useRef(false);
  const transitioningRef = useRef(false);
  const startedAtRef = useRef(0);
  const heartImpactIdRef = useRef(0);
  const nextIdRef = useRef(1);
  const targetsRef = useRef<CrackerTarget[]>([]);
  const heartImpactTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hitTimeoutsRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const currentLevel: Level = useMemo(() => getLevel(boardIndex), [boardIndex, getLevel]);
  const isLastBoard = boardIndex + 1 >= DAILY_BLITZ_BOARD_COUNT;
  const stageW = boardBox.w || Math.min(width - 28, 640);
  const stageH = boardBox.h || Math.min(height * 0.58, 520);
  const cellSize = playableCellSize(stageW, stageH, currentLevel.cols, currentLevel.rows, wide ? 76 : 56);
  const boardW = currentLevel.cols * cellSize;
  const boardH = currentLevel.rows * cellSize;

  useEffect(() => {
    // Keep board state and strike cadence aligned whenever a new run or board loads.
    arrowsRef.current = currentLevel.arrows;
    setArrows(currentLevel.arrows);
    releaseStrikeCountRef.current = 0;

    if (!isKnotTheme) {
      knotBindingsRef.current = [];
      clearedArrowIdsRef.current = new Set();
      setKnotBindings([]);
      setClearedArrowIds(new Set());
      setBlockedKnotIds(new Set());
      setSnappingKnotIds(new Set());
      return;
    }
    const bindings = createLevelKnotBindings(currentLevel);
    knotBindingsRef.current = bindings;
    clearedArrowIdsRef.current = new Set();
    setKnotBindings(bindings);
    setClearedArrowIds(new Set());
    setBlockedKnotIds(new Set());
    setSnappingKnotIds(new Set());
  }, [boardIndex, currentLevel, isKnotTheme, runKey]);

  useEffect(() => {
    const initialTargets = buildBoardCrackers(
      boardIndex,
      runKey,
      boardBox.x,
      boardBox.y,
      stageW,
      stageH,
      boardW,
      boardH,
      width,
      height,
      isLastBoard,
    );
    const nextTargets = tutorialMode ? initialTargets.slice(0, 5) : initialTargets;
    targetsRef.current = nextTargets;
    setTargets(nextTargets);
  }, [boardBox.x, boardBox.y, boardIndex, boardH, boardW, height, isLastBoard, runKey, stageH, stageW, tutorialMode, width]);

  useEffect(() => {
    const stopOtherAmbients = (keepId?: DailyBlitzThemeId) => {
      if (keepId !== 'dreamland') stopDreamAmbient();
      DAILY_THEME_ROTATION.forEach((theme) => {
        if (theme.id === keepId) return;
        if (theme.stopAmbient) void theme.stopAmbient();
      });
    };

    activeRef.current = true;
    startedAtRef.current = Date.now();
    // Silence default app sounds and any other theme's ambient so only this theme's sound plays.
    setSuppressDefaultSfx(true);
    stopOtherAmbients(activeTheme.id);

    if (!tutorialMode) {
      if (activeTheme.id === 'dreamland') {
        startDreamAmbient();
      } else if (activeTheme.startAmbient) {
        void activeTheme.startAmbient();
      }
    }
    if (tutorialMode) {
      return () => {
        activeRef.current = false;
        stopOtherAmbients();
        setSuppressDefaultSfx(false);
      };
    }
    const timer = setInterval(() => {
      if (activeRef.current) setElapsedMs(Date.now() - startedAtRef.current);
    }, 100);
    return () => {
      activeRef.current = false;
      clearInterval(timer);
      stopOtherAmbients();
      setSuppressDefaultSfx(false);
    };
  }, [activeTheme, runKey, tutorialMode]);

  useEffect(
    () => () => {
      if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
      hitTimeoutsRef.current.forEach((t) => clearTimeout(t));
      hitTimeoutsRef.current = [];
      const uniqueReleases = new Set(
        DAILY_THEME_ROTATION.map((theme) => theme.releaseAudio).filter(Boolean),
      );
      uniqueReleases.forEach((release) => {
        void release?.();
      });
    },
    [],
  );

  useEffect(() => {
    if (!result) {
      celebration.setValue(0);
      return;
    }
    const animation = Animated.spring(celebration, {
      toValue: 1,
      useNativeDriver: nativeDriver,
      speed: 13,
      bounciness: 12,
    });
    animation.start();
    return () => animation.stop();
  }, [celebration, result]);

  const handleBeamDone = useCallback((id: number) => {
    setBeams((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleBurstDone = useCallback((id: number) => {
    setBursts((prev) => prev.filter((b) => b.id !== id));
  }, []);

  function finishRun(completed: boolean) {
    if (!activeRef.current) return;
    activeRef.current = false;
    if (activeTheme.stopAmbient) {
      void activeTheme.stopAmbient();
    }
    setRunActive(false);
    transitioningRef.current = false;
    setTransitioning(false);
    const elapsed = Date.now() - startedAtRef.current + penaltiesRef.current * PENALTY_MS;
    const grade = completed ? dailyBlitzGrade(elapsed) : null;
    const potentialCoins = grade ? DAILY_BLITZ_REWARDS[grade] : 0;
    const summary: DailyBlitzResult = {
      completed,
      boardsCompleted: completed ? DAILY_BLITZ_BOARD_COUNT : boardIndex,
      elapsedMs: elapsed,
      penalties: penaltiesRef.current,
      grade,
      coinsEarned: potentialCoins,
    };
    if (completed && activeTheme.id === 'deep-space') {
      playSfx('spaceReveal');
    }
    const coinsEarned = completed ? onComplete(summary) : 0;
    setResult({ ...summary, coinsEarned });
  }

  function releaseArrowToHitCracker(releasedArrow: Arrow | undefined, boardDone: boolean) {
    releaseStrikeCountRef.current += 1;
    const isFinale = boardDone && isLastBoard;

    // Skip beam/burst/strike SFX on arrows 1–4; strike on every 5th released arrow (always strike in tutorialMode).
    if (!tutorialMode && releaseStrikeCountRef.current % STRIKE_EVERY_N_ARROWS !== 0) {
      if (isFinale) {
        if (activeTheme.playStrike) {
          void activeTheme.playStrike(true);
        } else {
          playSfx('fireworks');
        }
      }
      return;
    }

    const available = targetsRef.current.filter((t) => !t.vanished);
    if (available.length === 0) return;

    const bLeft = boardBox.x + (stageW - boardW) / 2;
    const bTop = boardBox.y + (stageH - boardH) / 2;
    const head = releasedArrow?.cells[releasedArrow.cells.length - 1];
    const prev = releasedArrow && releasedArrow.cells.length > 1
      ? releasedArrow.cells[releasedArrow.cells.length - 2]
      : head;

    const fromX = head ? bLeft + head.c * cellSize + cellSize / 2 : bLeft + boardW / 2;
    const fromY = head ? bTop + head.r * cellSize + cellSize / 2 : bTop + boardH / 2;

    let dirX = head && prev ? head.c - prev.c : 0;
    let dirY = head && prev ? head.r - prev.r : -1;
    if (dirX === 0 && dirY === 0) dirY = -1;
    const dirLen = Math.hypot(dirX, dirY) || 1;
    const ux = dirX / dirLen;
    const uy = dirY / dirLen;

    const hitTarget = available.reduce((best, curr) => {
      const score = (spot: CrackerTarget) => {
        const vx = spot.x - fromX;
        const vy = spot.y - fromY;
        const dist = Math.hypot(vx, vy) || 1;
        const alignment = (vx * ux + vy * uy) / dist;
        return dist * (alignment > 0 ? 1.25 - alignment * 0.7 : 2.5);
      };
      return score(curr) < score(best) ? curr : best;
    });

    targetsRef.current = targetsRef.current.map((t) =>
      t.id === hitTarget.id ? { ...t, vanished: true } : t,
    );
    setTargets(targetsRef.current);

    const beamColor =
      releasedArrow && releasedArrow.cells.length % 2 === 0
        ? activeTheme.arrowPalette.beamAccent
        : activeTheme.arrowPalette.odd;
    const angleDeg = (Math.atan2(hitTarget.y - fromY, hitTarget.x - fromX) * 180) / Math.PI;
    const beamId = nextIdRef.current++;

    setBeams((prevBeams) => [
      ...prevBeams,
      {
        id: beamId,
        fromX,
        fromY,
        toX: hitTarget.x,
        toY: hitTarget.y,
        angleDeg,
        color: beamColor,
      },
    ]);

    const hitTimer = setTimeout(() => {
      const burstId = nextIdRef.current++;
      setBursts((prevBursts) => [
        ...prevBursts,
        {
          id: burstId,
          x: hitTarget.x,
          y: hitTarget.y,
          c1: '#FFD166',
          c2: '#FF4D6D',
          c3: '#4CC9F0',
          isFinale,
        },
      ]);
      if (activeTheme.playStrike) {
        void activeTheme.playStrike(isFinale);
      } else {
        playSfx(isFinale ? 'fireworks' : 'cracker');
      }
    }, 105);

    hitTimeoutsRef.current.push(hitTimer);
  }

  function triggerBlockedKnot(blockerId: string) {
    setBlockedKnotIds((prev) => new Set(prev).add(blockerId));
    void knotAudio.playSfx('lockedThud', 0.9);
    const blockedTimer = setTimeout(() => {
      setBlockedKnotIds((prev) => {
        const nextBlocked = new Set(prev);
        nextBlocked.delete(blockerId);
        return nextBlocked;
      });
    }, 220);
    hitTimeoutsRef.current.push(blockedTimer);
  }

  function handleBeforeArrowTap(id: string) {
    void knotAudio.unlockAfterGesture();
    if (!activeRef.current || transitioningRef.current) return false;
    if (!isKnotTheme) return true;
    const activeIds = new Set(arrowsRef.current.map((a) => a.id));
    const blocker = findBlockingBinding(
      id,
      knotBindingsRef.current,
      clearedArrowIdsRef.current,
      activeIds,
    );
    if (blocker) {
      triggerBlockedKnot(blocker.id);
      return false;
    }
    return true;
  }

  function clearArrow(id: string) {
    void knotAudio.unlockAfterGesture();
    if (!activeRef.current || transitioningRef.current) return false;
    if (isKnotTheme) {
      const activeBeforeClear = new Set(arrowsRef.current.map((a) => a.id));
      const blocker = findBlockingBinding(
        id,
        knotBindingsRef.current,
        clearedArrowIdsRef.current,
        activeBeforeClear,
      );
      if (blocker) {
        triggerBlockedKnot(blocker.id);
        return false;
      }
    }

    const releasedArrow = arrowsRef.current.find((a) => a.id === id);
    const next = withoutArrow(arrowsRef.current, id);
    if (next.length === arrowsRef.current.length) return false;
    arrowsRef.current = next;
    setArrows(next);
    if (tutorialMode) {
      onTutorialInteract?.();
    }
    clearedArrowsRunRef.current += 1;

    if (isKnotTheme) {
      const prevCleared = clearedArrowIdsRef.current;
      const nextCleared = new Set(prevCleared);
      nextCleared.add(id);
      clearedArrowIdsRef.current = nextCleared;
      setClearedArrowIds(nextCleared);

      const remainingIds = new Set(next.map((a) => a.id));
      const unlocked = getNewlyUnlockedKnots(
        knotBindingsRef.current,
        prevCleared,
        nextCleared,
        remainingIds,
      );
      if (unlocked.length > 0) {
        void knotAudio.playSfx('untie', 0.95);
        setSnappingKnotIds((snapPrev) => {
          const snapNext = new Set(snapPrev);
          unlocked.forEach((b) => snapNext.add(b.id));
          return snapNext;
        });
        const snapTimer = setTimeout(() => {
          setSnappingKnotIds((snapPrev) => {
            const snapNext = new Set(snapPrev);
            unlocked.forEach((b) => snapNext.delete(b.id));
            return snapNext;
          });
        }, 260);
        hitTimeoutsRef.current.push(snapTimer);
      }
    }

    const boardDone = next.length === 0;
    releaseArrowToHitCracker(releasedArrow, boardDone);

    if (boardDone) {
      if (tutorialMode) {
        transitioningRef.current = true;
        setTransitioning(true);
        if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
        transitionTimeoutRef.current = setTimeout(() => {
          transitionTimeoutRef.current = null;
          if (onTutorialBoardClear) {
            onTutorialBoardClear();
            return;
          }
          const resetLevel = getLevel(boardIndex);
          arrowsRef.current = resetLevel.arrows;
          setArrows(resetLevel.arrows);
          transitioningRef.current = false;
          setTransitioning(false);
        }, 550);
        return true;
      }
      transitioningRef.current = true;
      setTransitioning(true);

      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
      transitionTimeoutRef.current = setTimeout(() => {
        transitionTimeoutRef.current = null;
        if (isLastBoard) {
          finishRun(true);
          return;
        }
        const nextIndex = boardIndex + 1;
        const nextLevel = getLevel(nextIndex);
        arrowsRef.current = nextLevel.arrows;
        setArrows(nextLevel.arrows);
        setBoardIndex(nextIndex);
        transitioningRef.current = false;
        setTransitioning(false);
      }, isLastBoard ? 1150 : 500);
    }
    return true;
  }

  function handleMiss() {
    if (!activeRef.current || transitioningRef.current) return;
    if (tutorialMode) {
      onTutorialInteract?.();
      return;
    }
    const nextPenalties = penaltiesRef.current + 1;
    penaltiesRef.current = nextPenalties;
    setPenalties(nextPenalties);

    const nextHearts = Math.max(0, heartsRef.current - 1);
    heartsRef.current = nextHearts;
    setHearts(nextHearts);
    const id = ++heartImpactIdRef.current;
    setHeartImpact({ id, index: STARTING_HEARTS - nextHearts });
    if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
    heartImpactTimeoutRef.current = setTimeout(() => {
      setHeartImpact((current) => (current?.id === id ? null : current));
      heartImpactTimeoutRef.current = null;
    }, 650);

    if (nextHearts === 0) {
      transitionTimeoutRef.current = setTimeout(() => finishRun(false), 420);
    }
  }

  function requestBack() {
    if (result && !tutorialMode) {
      onContinue();
      return;
    }
    setLeaveAsk(true);
  }

  function confirmLeave() {
    setLeaveAsk(false);
    if (activeTheme.stopAmbient) {
      void activeTheme.stopAmbient();
    }
    onBack();
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaveAsk) {
        setLeaveAsk(false);
        return true;
      }
      if (result && !tutorialMode) onContinue();
      else setLeaveAsk(true);
      return true;
    });
    return () => sub.remove();
  }, [leaveAsk, onContinue, result, tutorialMode]);

  function replay() {
    if (activeTheme.stopAmbient) {
      void activeTheme.stopAmbient();
    }
    if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
    transitionTimeoutRef.current = null;
    hitTimeoutsRef.current.forEach((t) => clearTimeout(t));
    hitTimeoutsRef.current = [];
    activeRef.current = false;
    setRunActive(true);
    transitioningRef.current = false;
    releaseStrikeCountRef.current = 0;
    clearedArrowsRunRef.current = 0;
    setBeams([]);
    setBursts([]);
    setBoardIndex(0);
    const startLevel = getLevel(0);
    arrowsRef.current = startLevel.arrows;
    setArrows(startLevel.arrows);
    heartsRef.current = STARTING_HEARTS;
    setHearts(STARTING_HEARTS);
    penaltiesRef.current = 0;
    setPenalties(0);
    setElapsedMs(0);
    setHeartImpact(null);
    setTransitioning(false);
    setLeaveAsk(false);
    setResult(null);
    setRunKey((current) => current + 1);
  }

  const time = result?.elapsedMs ?? elapsedMs + penalties * PENALTY_MS;
  const runTotalArrows = currentLevel.arrows.length;
  const tutorialGuideArrow = useMemo(() => {
    if (!tutorialMode || transitioning || arrows.length === 0) return undefined;
    const open = freeArrows({ rows: currentLevel.rows, cols: currentLevel.cols, arrows });
    if (!isKnotTheme) return open[0];
    const activeIds = new Set(arrows.map((a) => a.id));
    return (
      open.find(
        (candidate) =>
          !findBlockingBinding(candidate.id, knotBindings, clearedArrowIds, activeIds),
      ) ?? open[0]
    );
  }, [arrows, clearedArrowIds, currentLevel.cols, currentLevel.rows, isKnotTheme, knotBindings, transitioning, tutorialMode]);
  const tutorialGuideHead = tutorialGuideArrow?.cells[tutorialGuideArrow.cells.length - 1];

  if (result) {
    const scale = celebration.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] });
    const opacity = celebration.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
    return (
      <ScrollView
        contentContainerStyle={[styles.resultPage, { backgroundColor: palette.paper }]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable accessibilityRole="button" onPress={onContinue} style={[styles.backButton, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontWeight: '800' }}>← Daily</Text>
        </Pressable>
        <Animated.View
          style={[
            styles.resultCard,
            { backgroundColor: palette.card, opacity, transform: [{ scale }] },
          ]}
        >
          <Text style={styles.celebrationEmoji}>{result.completed ? '🎉' : '💪'}</Text>
          <Text style={[styles.eyebrow, { color: palette.acc }]}>DAILY BLITZ</Text>
          <Text style={[styles.resultTitle, { color: palette.ink }]}>
            {result.completed ? `All ${DAILY_BLITZ_BOARD_COUNT} boards cleared!` : 'Run over'}
          </Text>
          {result.completed ? (
            <>
              <Text style={[styles.grade, { color: palette.acc }]}>{result.grade}</Text>
              <Text style={[styles.resultSub, { color: palette.ink }]}>Grade</Text>
            </>
          ) : (
            <Text style={[styles.grade, { color: palette.ink, fontSize: 28, lineHeight: 34 }]}>
              {result.boardsCompleted} / {DAILY_BLITZ_BOARD_COUNT} boards
            </Text>
          )}
          <View style={[styles.stats, { borderColor: palette.soft }]}>
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: palette.ink }]}>{formatTime(result.elapsedMs)}</Text>
              <Text style={[styles.statLabel, { color: palette.mute }]}>TOTAL TIME</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: palette.soft }]} />
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: palette.ink }]}>
                +{result.penalties * 3}s
              </Text>
              <Text style={[styles.statLabel, { color: palette.mute }]}>PENALTIES</Text>
            </View>
          </View>
          <View style={[styles.rewardBox, { backgroundColor: palette.soft }]}>
            <Text style={[styles.rewardAmount, { color: palette.ink }]}>+{result.coinsEarned} 🪙</Text>
            <Text style={[styles.rewardCaption, { color: palette.mute }]}>
              {result.completed
                ? result.coinsEarned > 0
                  ? 'Daily reward earned'
                  : 'Today’s daily reward was already claimed'
                : `Clear all ${DAILY_BLITZ_BOARD_COUNT} boards to earn a grade reward`}
            </Text>
          </View>
          <View style={styles.tiers}>
            {(['S', 'A', 'B', 'C'] as const).map((grade) => (
              <View
                key={grade}
                style={[
                  styles.tier,
                  { backgroundColor: palette.paper },
                  result.grade === grade && result.completed
                    ? { borderColor: palette.acc, backgroundColor: palette.card }
                    : { borderColor: palette.soft },
                ]}
              >
                <Text style={[styles.tierGrade, { color: palette.ink }]}>{grade}</Text>
                <Text style={[styles.tierReward, { color: palette.mute }]}>{DAILY_BLITZ_REWARDS[grade]} 🪙</Text>
              </View>
            ))}
          </View>
          <Pressable accessibilityRole="button" onPress={replay} style={[styles.primaryButton, { backgroundColor: palette.ink }]}>
            <Text style={[styles.primaryText, { color: palette.paper }]}>Play again</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onContinue} style={styles.secondaryButton}>
            <Text style={[styles.secondaryText, { color: palette.mute }]}>Back to daily</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    );
  }

  return (
    <View style={[styles.page, { backgroundColor: THEME_INSTANT_BG[activeTheme.id] ?? '#080C22' }]}>
      <ActiveBg
        width={width}
        height={height}
        celebrating={bursts.length > 0}
        completed={transitioning && isLastBoard}
        boardBox={boardBox}
        boardSize={Math.max(boardW, boardH) || undefined}
      />

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={requestBack}
          style={[styles.backButton, { backgroundColor: 'rgba(255,209,102,0.18)', borderWidth: 1, borderColor: 'rgba(255,209,102,0.4)' }]}
        >
          <Text style={{ color: '#FFE169', fontWeight: '800', fontSize: 18 }}>←</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.title, { color: '#FFFDF5' }]}>
            {tutorialMode ? activeTheme.label : 'Daily Blitz'}
          </Text>
          {tutorialMode ? null : (
            <Text style={[styles.subtitle, { color: '#FFD166' }]}>
              Clear {DAILY_BLITZ_BOARD_COUNT} arrow boards
            </Text>
          )}
        </View>
        {tutorialMode ? (
          <View style={styles.noHints}>
            <Text style={styles.noHintsText}>PREVIEW</Text>
          </View>
        ) : (
          <View style={styles.noHints}>
            <Text style={styles.noHintsText}>NO HINTS</Text>
          </View>
        )}
      </View>

      {tutorialMode ? null : (
        <>
          <View style={styles.progressRow}>
            <Text style={[styles.boardLabel, { color: '#FFD166' }]}>
              BOARD {String(boardIndex + 1).padStart(2, '0')} / {DAILY_BLITZ_BOARD_COUNT}
            </Text>
            <Text style={[styles.timer, { color: '#FFFDF5' }]}>{formatTime(time)}</Text>
          </View>
          <View style={styles.progressTrack}>
            {Array.from({ length: DAILY_BLITZ_BOARD_COUNT }, (_, index) => (
              <View
                key={index}
                style={[
                  styles.progressSegment,
                  {
                    backgroundColor:
                      index < boardIndex
                        ? '#FFD166'
                        : index === boardIndex
                          ? 'rgba(255, 209, 102, 0.55)'
                          : 'rgba(255, 255, 255, 0.16)',
                  },
                ]}
              />
            ))}
          </View>

          <View style={styles.statsRow}>
            <HeartMeter
              hearts={hearts}
              maxHearts={STARTING_HEARTS}
              impact={heartImpact}
              filledColor="#FF4D6D"
              emptyColor="rgba(255,255,255,0.28)"
              size={22}
            />
            <View style={[styles.penaltyPill, { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }]}>
              <Text style={{ color: '#FFFDF5', fontWeight: '800' }}>+{penalties * 3}s penalty</Text>
            </View>
            <Text style={[styles.arrowCount, { color: '#FFD166' }]}>
              {arrows.length} left · {runTotalArrows} total
            </Text>
          </View>
        </>
      )}

      <ActiveTargets targets={targets} />
      <ActiveBeams beams={beams} onBeamDone={handleBeamDone} />

      <View
        style={styles.boardStage}
        onLayout={(event) => {
          const { x, y, width: w, height: h } = event.nativeEvent.layout;
          setBoardBox({ x, y, w, h });
        }}
      >
        <BoardZoom cellSize={cellSize} fitScreen>
          <View
            style={{
              width: boardW,
              height: boardH,
              position: 'relative',
            }}
          >
            <Board
              key={`${boardIndex}-${runKey}`}
              level={currentLevel}
              arrows={arrows}
              cellSize={cellSize}
              bare
              colorFor={(arrow) =>
                arrow.cells.length % 2 === 0
                  ? activeTheme.arrowPalette.even
                  : activeTheme.arrowPalette.odd
              }
              animateArrowsOnLoad
              disabled={!runActive || transitioning}
              onBeforeTap={handleBeforeArrowTap}
              onClear={clearArrow}
              onMiss={handleMiss}
              lockMissesDuringFeedback
              animateBlockedImpact
              strictArrowTouch
              tapRipple={false}
              clearOnTap="end"
              departPace="fast"
              arrowStyle={activeTheme.arrowStyle}
            />
            {isKnotTheme && (
              <KnotOverlay
                bindings={knotBindings}
                clearedArrowIds={clearedArrowIds}
                blockedKnotIds={blockedKnotIds}
                snappingKnotIds={snappingKnotIds}
                cellSize={cellSize}
                offsetX={0}
                offsetY={0}
              />
            )}
            {showTutorialHand && tutorialGuideHead ? (
              <TutorialTapFinger
                x={tutorialGuideHead.c * cellSize}
                y={tutorialGuideHead.r * cellSize}
                cell={cellSize}
              />
            ) : null}
          </View>
        </BoardZoom>
      </View>

      <ActiveExplosions
        bursts={bursts}
        width={width}
        height={height}
        onBurstDone={handleBurstDone}
      />

      {heartImpact ? <HeartBreakImpact key={heartImpact.id} /> : null}

      <LeaveConfirm
        visible={leaveAsk}
        title={tutorialMode ? 'Do you want to skip?' : 'Do you want to leave?'}
        leaveLabel={tutorialMode ? 'Skip' : 'Leave'}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        detail={
          tutorialMode
            ? 'Skip the tutorial and go to Home.'
            : 'Your current Daily Blitz run will not be saved.'
        }
        onLeave={confirmLeave}
        onCancel={() => setLeaveAsk(false)}
      />
    </View>
  );
}

function TutorialTapFinger({ x, y, cell }: { x: number; y: number; cell: number }) {
  const [press] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(240),
        Animated.timing(press, {
          toValue: 1,
          duration: 380,
          easing: Easing.out(Easing.quad),
          useNativeDriver: nativeDriver,
        }),
        Animated.timing(press, {
          toValue: 0,
          duration: 260,
          useNativeDriver: nativeDriver,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [press]);
  const size = Math.max(36, Math.min(48, cell * 1.1));
  const glyphBoxW = Math.ceil(size * 1.4);
  const glyphLineH = Math.ceil(size * 1.32);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: cell,
        height: cell,
        zIndex: 35,
        overflow: 'visible',
      }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: cell / 2 - 18,
          top: cell / 2 - 18,
          width: 36,
          height: 36,
          borderRadius: 18,
          borderWidth: 3,
          borderColor: '#FFE169',
          opacity: press.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0, 0.25, 0.85] }),
          transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.4] }) }],
        }}
      />
      <Animated.Text
        allowFontScaling={false}
        style={{
          position: 'absolute',
          left: cell / 2 - glyphBoxW / 2,
          top: cell * 0.14,
          width: glyphBoxW,
          fontSize: size,
          lineHeight: glyphLineH,
          includeFontPadding: true,
          textAlign: 'center',
          transform: [
            { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [-6, 8] }) },
            { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] }) },
          ],
        }}
      >
        👆
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 20 },
  backButton: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 21, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  noHints: { minWidth: 68, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12, backgroundColor: '#FFE7C2' },
  noHintsText: { color: '#814400', fontSize: 10, fontWeight: '900', textAlign: 'center', letterSpacing: 0.4 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, zIndex: 20 },
  boardLabel: { fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  timer: { fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'] },
  progressTrack: { flexDirection: 'row', gap: 4, marginTop: 8, zIndex: 20 },
  progressSegment: { flex: 1, height: 6, borderRadius: 3 },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, zIndex: 20 },
  penaltyPill: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12 },
  arrowCount: { marginLeft: 'auto', fontSize: 12, fontWeight: '800' },
  boardStage: { flex: 1, minHeight: 180, marginTop: 6, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  instructions: { textAlign: 'center', fontSize: 12, fontWeight: '700', lineHeight: 17, paddingHorizontal: 14, paddingBottom: 2, zIndex: 20 },
  resultPage: { flexGrow: 1, minHeight: '100%', padding: 18, alignItems: 'center', justifyContent: 'center' },
  resultCard: { width: '100%', maxWidth: 440, alignItems: 'center', borderRadius: 28, padding: 24 },
  celebrationEmoji: { fontSize: 46, lineHeight: 54, marginBottom: 2 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 2, marginBottom: 6 },
  resultTitle: { fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'center' },
  grade: { fontSize: 74, lineHeight: 82, fontWeight: '900', marginTop: 4 },
  resultSub: { fontSize: 13, fontWeight: '800', marginTop: -4 },
  stats: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, marginTop: 18, paddingVertical: 14, width: '100%' },
  stat: { flex: 1, alignItems: 'center', gap: 3 },
  statDivider: { width: 1, height: 34 },
  statValue: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  rewardBox: { width: '100%', alignItems: 'center', borderRadius: 16, padding: 12, marginTop: 14 },
  rewardAmount: { fontSize: 23, fontWeight: '900' },
  rewardCaption: { fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 3 },
  tiers: { flexDirection: 'row', gap: 6, width: '100%', marginTop: 12 },
  tier: { flex: 1, alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingVertical: 8 },
  tierGrade: { fontSize: 16, fontWeight: '900' },
  tierReward: { fontSize: 9, fontWeight: '800', marginTop: 2 },
  primaryButton: { width: '100%', minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  primaryText: { fontSize: 16, fontWeight: '900' },
  secondaryButton: { paddingHorizontal: 16, paddingVertical: 12, marginTop: 2 },
  secondaryText: { fontSize: 14, fontWeight: '800' },
});