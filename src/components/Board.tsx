import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { playArrowSlide, playSfx } from '../audio/sfx';
import { playMoveHaptic } from '../audio/haptics';
import { ARROW_LAYER_POP_MS, layerRevealDelays } from '../game/arrowReveal';
import type { ArrowVisualStyle } from '../game/arrowStyles';
import { canExit, firstExitBlocker, occupancy, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { DELTA } from '../game/types';
import { colors } from '../theme';
import { ArrowGlyph as BaseArrowGlyph } from './ArrowGlyph';
import { MoonlitTideArrow } from './MoonlitTideArrow';
import { ArrowPathGuides } from './ArrowPathGuides';
import { FestivalArrow } from './FestivalArrow';
import { UnicornCrystalArrow } from './UnicornCrystalArrow';
import { StrangerThingsArrow } from './StrangerThingsArrow';
import { EgyptArrow } from './EgyptArrow';
import { KnotlockArrow } from './KnotlockArrow';
import { DeepSpaceArrow } from './DeepSpaceArrow';
const nativeDriver = Platform.OS !== 'web';
/** Finger pad ~7–10mm; keep a floor so dense boards still catch near-miss taps. */
const MIN_HIT_RADIUS = 24;
const TAP_MOVE_SLOP = 28;
const NO_CLEARED_ARROWS = new Set<string>();
const REVEAL_SPREAD_MS = 4000;
const REVEAL_FADE_MS = 2500;

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

type Props = {
  level: Level;
  arrows: Arrow[];
  cellSize: number;
  hintId?: string | null;
  disabled?: boolean;
  /** When set, only this player's arrows can move. */
  activeOwner?: 1 | 2;
  colorFor?: (arrow: Arrow) => string;
  /** Optional per-theme arrow silhouette, stroke cap/join, halo, and head/tail style. */
  arrowStyle?: ArrowVisualStyle;
  /** Return `false` to reject the move before departure or miss checks. */
  onBeforeTap?: (id: string) => boolean | void;
  /** Return `false` to reject the move (e.g. online input already used). */
  onClear: (id: string) => void | boolean;
  /** Remove the selected arrow without checking whether its path is open. */
  eraserArmed?: boolean;
  onErase?: (id: string) => void | boolean;
  onHammerImpact?: (id: string) => void;
  onMiss?: () => void;
  /** Briefly lock repeated wrong taps while the miss feedback plays. */
  lockMissesDuringFeedback?: boolean;
  /** Allow legal moves while repeated misses remain locked. */
  allowValidTapsDuringFeedback?: boolean;
  /** Animate a blocked arrow hitting its blocker, reversing, then calling `onMiss`. */
  animateBlockedImpact?: boolean;
  onBusyChange?: (busy: boolean) => void;
  /** An arrow the other player already launched. Slide it off instead of deleting it. */
  releaseId?: string | null;
  onReleased?: (id: string) => void;
  /** Slide duration tuned so moves remain visible without delaying the next action. */
  departPace?: 'normal' | 'fast' | 'slow';
  /** Widen tap targets (multiplayer). */
  touchBoost?: number;
  /** Finger slop before a drag cancels the tap (multiplayer). */
  tapSlop?: number;
  /** Only allow hits inside cells occupied by an arrow. */
  strictArrowTouch?: boolean;
  /** Skip the neighboring-arrow ripple when a Solo arrow starts exiting. */
  tapRipple?: boolean;
  /** Cosmetic: rounded frame and shadow (solo featured boards). */
  arena?: boolean;
  /** Render arrows directly on the screen background without a board tile or grid. */
  bare?: boolean;
  /** Render every arrow in black, including frozen arrows. */
  monochrome?: boolean;
  /** Play distinct slide SFX for your arrows vs opponent/bot. */
  viewerSeat?: 1 | 2;
  /** Reveal the initial board from its outer layers toward the center. */
  animateArrowsOnLoad?: boolean;
  /** When to commit `onClear` / `onErase` — `end` keeps the slide-out visible (solo). Sync duel uses `start`. */
  clearOnTap?: 'start' | 'end';
  /** Defer queued taps until the next frame after a slide completes. */
  deferQueuedTap?: boolean;
  /** Light grid lines showing each arrow’s exit path (removed when that arrow clears). */
  showPathGuides?: boolean;
};

type WaterMotion = {
  arrowId: string;
  x: number;
  y: number;
  radius: number;
  progress: Animated.Value;
};

type BlockedCollision = {
  id: number;
  arrow: Arrow;
  blocker: Arrow;
  distance: number;
  duration: number;
  impactX: number;
  impactY: number;
};
const ArrowGlyph = memo(function ArrowGlyph(props: ComponentProps<typeof BaseArrowGlyph>) {
  const id = props.arrowStyle?.id;
  if (
    props.frozen ||
    (id !== 'moonlit-tide' &&
      id !== 'gem-heart' &&
      id !== 'unicorn-crystal' &&
      id !== 'stranger-things' &&
      id !== 'egypt-vault' &&
      id !== 'knotlock-anchor' &&
      id !== 'deep-space-stardust')
  ) {
    return <BaseArrowGlyph {...props} />;
  }
  const Custom =
    id === 'knotlock-anchor'
      ? KnotlockArrow
      : id === 'deep-space-stardust'
        ? DeepSpaceArrow
        : id === 'egypt-vault'
          ? EgyptArrow
          : id === 'gem-heart'
            ? FestivalArrow
            : id === 'unicorn-crystal'
              ? UnicornCrystalArrow
              : id === 'stranger-things'
                ? StrangerThingsArrow
                : MoonlitTideArrow;
  return (
    <Custom
      arrow={props.arrow}
      cell={props.cell}
      width={props.width}
      height={props.height}
      travel={props.travel}
      hit={props.color === colors.ink}
    />
  );
});

function ArrowArrival({
  children,
  enabled,
  delayMs,
}: {
  children: ReactNode;
  enabled: boolean;
  delayMs: number;
}) {
  const [progress] = useState(() => new Animated.Value(enabled ? 0 : 1));

  useEffect(() => {
    if (!enabled) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      delay: delayMs * 0.3,
      duration: 400,
      easing: Easing.inOut(Easing.sin),
      useNativeDriver: nativeDriver,
    });
    animation.start();
    return () => animation.stop();
  }, [delayMs, enabled, progress]);

  if (!enabled) {
    return <View pointerEvents="none">{children}</View>;
  }

  return (
    <Animated.View pointerEvents="none" style={{ opacity: progress }}>
      {children}
    </Animated.View>
  );
}

export function Board({
  level,
  arrows,
  cellSize,
  hintId,
  disabled,
  activeOwner,
  colorFor,
  arrowStyle,
  onBeforeTap,
  onClear,
  eraserArmed = false,
  onErase,
  onHammerImpact,
  onMiss,
  onBusyChange,
  releaseId,
  onReleased,
  departPace = 'normal',
  touchBoost = 1,
  tapSlop = TAP_MOVE_SLOP,
  strictArrowTouch = false,
  tapRipple = true,
  arena = false,
  bare = false,
  monochrome = false,
  viewerSeat,
  lockMissesDuringFeedback = false,
  allowValidTapsDuringFeedback = false,
  animateBlockedImpact = false,
  animateArrowsOnLoad = false,
  clearOnTap = 'end',
  deferQueuedTap = false,
  showPathGuides = false,
}: Props) {
  const [leaving, setLeaving] = useState<Arrow | null>(null);
  const [departure, setDeparture] = useState({ distance: 0, duration: 0, startedAt: 0 });
  const [waterMotion, setWaterMotion] = useState<WaterMotion | null>(null);
  const [blockedCollision, setBlockedCollision] = useState<BlockedCollision | null>(null);
  const [blockedImpact, setBlockedImpact] = useState<{
    id: number;
    x: number;
    y: number;
  } | null>(null);
  const [clearedArrowIds, setClearedArrowIds] = useState<{
    stamp: string;
    ids: Set<string>;
  } | null>(null);
  const missActiveRef = useRef(false);
  const missTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blockedCollisionIdRef = useRef(0);
  const lockMissesRef = useRef(lockMissesDuringFeedback);
  const animateBlockedRef = useRef(animateBlockedImpact);
  lockMissesRef.current = lockMissesDuringFeedback;
  animateBlockedRef.current = animateBlockedImpact;
  const arrowsRef = useRef(arrows);
  const pendingTapIdsRef = useRef<string[]>([]);
  const tokenRef = useRef(0);
  const waterMotionTokenRef = useRef(0);
  const waterAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const onReleasedRef = useRef(onReleased);
  const onHammerImpactRef = useRef(onHammerImpact);
  const departPaceRef = useRef(departPace);
  const viewerSeatRef = useRef(viewerSeat);
  const departureDoneRef = useRef<() => void>(() => { });
  arrowsRef.current = arrows;
  viewerSeatRef.current = viewerSeat;
  onReleasedRef.current = onReleased;
  onHammerImpactRef.current = onHammerImpact;
  departPaceRef.current = departPace;

  const levelStamp = `${level.seed}:${level.arrows.map((arrow) => arrow.id).join(',')}`;
  const [stamp, setStamp] = useState(levelStamp);
  if (stamp !== levelStamp) {
    setStamp(levelStamp);
    setLeaving(null);
    setDeparture({ distance: 0, duration: 0, startedAt: 0 });
    pendingTapIdsRef.current = [];
    tokenRef.current += 1;
  }

  function depart(arrow: Arrow, done: () => void, hammerTargetId?: string) {
    const token = ++tokenRef.current;
    let body = 0;
    for (let i = 1; i < arrow.cells.length; i += 1) {
      const prev = arrow.cells[i - 1];
      const next = arrow.cells[i];
      body += Math.hypot((next.c - prev.c) * cellSize, (next.r - prev.r) * cellSize);
    }
       const exit = (Math.max(level.rows, level.cols) + 2) * cellSize;
    const total = Math.max(cellSize, body) + exit;
    const duration = 900; // bigger = slower slide
    animatingRef.current = true;
    const startedAt = performance.now();
    setLeaving(arrow);
    setDeparture({ distance: total, duration, startedAt });
    departureDoneRef.current = () => {
      if (tokenRef.current !== token) return;
      animatingRef.current = false;
      if (hammerTargetId) onHammerImpactRef.current?.(hammerTargetId);
      done();
      if (tokenRef.current !== token) return;
      setLeaving(null);
      setDeparture({ distance: 0, duration: 0, startedAt: 0 });
      if (clearOnTap === 'start' && pendingTapIdsRef.current.length > 0) {
        const nextId = pendingTapIdsRef.current.shift();
        if (nextId) {
          const startQueuedTap = () => {
            if (!animatingRef.current) tap(nextId);
            else if (!pendingTapIdsRef.current.includes(nextId)) pendingTapIdsRef.current.unshift(nextId);
          };
          if (deferQueuedTap) requestAnimationFrame(startQueuedTap);
          else startQueuedTap();
        }
      }
    };
  }

  const onBusyChangeRef = useRef(onBusyChange);
  onBusyChangeRef.current = onBusyChange;

  useEffect(() => {
    onBusyChangeRef.current?.(leaving !== null);
  }, [leaving]);

  useEffect(
    () => () => {
      waterAnimationRef.current?.stop();
      if (missTimeoutRef.current) clearTimeout(missTimeoutRef.current);
    },
    [],
  );

  useEffect(() => {
    if (tapRipple) return;
    waterAnimationRef.current?.stop();
    waterAnimationRef.current = null;
  }, [tapRipple]);

  const leavingIdRef = useRef<string | null>(null);
  const localDepartRef = useRef(false);
  const releaseIdRef = useRef(releaseId);
  const pendingRemoteReleaseRef = useRef<string | null>(null);
  const animatingRef = useRef(false);
  releaseIdRef.current = releaseId;

  function tryRemoteRelease(id: string | null | undefined) {
    if (!id) return;
    if (leavingIdRef.current === id) return;
    if (localDepartRef.current || animatingRef.current) {
      pendingRemoteReleaseRef.current = id;
      return;
    }
    const arrow = arrowsRef.current.find((item) => item.id === id);
    if (!arrow) {
      pendingRemoteReleaseRef.current = id;
      return;
    }
    pendingRemoteReleaseRef.current = null;
    let finished = false;
    leavingIdRef.current = id;
    slideSound(arrow);
    depart(arrow, () => {
      finished = true;
      if (leavingIdRef.current === id) leavingIdRef.current = null;
      onReleasedRef.current?.(id);
      const next = pendingRemoteReleaseRef.current ?? releaseIdRef.current;
      if (next && next !== id) {
        pendingRemoteReleaseRef.current = null;
        tryRemoteRelease(next);
      }
    });
    return finished;
  }

  useEffect(() => {
    if (!releaseId) {
      if (!localDepartRef.current && !animatingRef.current) pendingRemoteReleaseRef.current = null;
      return;
    }
    tryRemoteRelease(releaseId);
    return () => {
      if (localDepartRef.current) return;
      if (leavingIdRef.current === releaseId) return;
      tokenRef.current += 1;
      animatingRef.current = false;
      setLeaving(null);
      setDeparture({ distance: 0, duration: 0, startedAt: 0 });
    };
  }, [releaseId]);

  const arrowCount = arrows.length;
  useEffect(() => {
    if (!releaseId || leavingIdRef.current === releaseId) return;
    if (!pendingRemoteReleaseRef.current && animatingRef.current) return;
    tryRemoteRelease(releaseId);
  }, [releaseId, arrowCount]);

  const width = level.cols * cellSize;
  const height = level.rows * cellSize;
  const mask = level.mask;
  const surface = level.surface;
  const line = surface ? 'rgba(22,22,26,0.1)' : '#E3DDD2';
  const revealDelays = useMemo(() => layerRevealDelays(level.arrows, level), [level]);
  const clearedIds = clearedArrowIds?.stamp === levelStamp ? clearedArrowIds.ids : NO_CLEARED_ARROWS;
  const resting = arrows.filter(
    (arrow) => arrow.id !== leaving?.id && !clearedIds.has(arrow.id),
  );

  function paint(arrow: Arrow) {
    if (arrow.id === hintId) return colors.teal;
    return colorFor?.(arrow) ?? colors.ink;
  }

  function slideSound(arrow: Arrow) {
    const seat = viewerSeatRef.current;
    if (!seat || !arrow.owner) {
      playArrowSlide('self');
      return;
    }
    playArrowSlide(arrow.owner === seat ? 'self' : 'opponent');
  }

  function lockMissFeedback(ms: number) {
    if (missActiveRef.current) return false;
    missActiveRef.current = true;
    if (missTimeoutRef.current) clearTimeout(missTimeoutRef.current);
    missTimeoutRef.current = setTimeout(() => {
      missActiveRef.current = false;
      missTimeoutRef.current = null;
    }, ms);
    return true;
  }

  function reject(arrow?: Arrow, blocker?: Arrow) {
    const wantsHeartMiss = Boolean(onMiss && (lockMissesRef.current || animateBlockedRef.current));
    const shouldAnimateBlocked = wantsHeartMiss && Boolean(arrow && blocker);
    if (shouldAnimateBlocked && arrow && blocker) {
      const step = DELTA[arrow.dir];
      const head = arrow.cells[arrow.cells.length - 1];
      const blockerDistance = blocker.cells.reduce((nearest, cell) => {
        const distance = (cell.r - head.r) * step.r + (cell.c - head.c) * step.c;
        return distance > 0 ? Math.min(nearest, distance) : nearest;
      }, Infinity);
      if (blockerDistance > 0 && Number.isFinite(blockerDistance)) {
        const duration = Math.min(
          360,
          Math.max(140, (Math.max(cellSize * 0.35, (blockerDistance - 0.45) * cellSize) / (cellSize * 4)) * 1000),
        );
        const returnDuration = Math.min(260, Math.max(160, duration * 0.65));
        const lockMs = duration + returnDuration + 320;
        if (!lockMissFeedback(lockMs)) return;
        const distance = Math.max(cellSize * 0.35, (blockerDistance - 0.45) * cellSize);
        const id = ++blockedCollisionIdRef.current;
        setBlockedCollision({
          id,
          arrow,
          blocker,
          distance,
          duration,
          impactX: head.c * cellSize + cellSize / 2 + step.c * (blockerDistance - 0.5) * cellSize,
          impactY: head.r * cellSize + cellSize / 2 + step.r * (blockerDistance - 0.5) * cellSize,
        });
        return;
      }
    }
    if (lockMissesRef.current && arrow && onMiss) {
      if (!lockMissFeedback(650)) return;
      playSfx('heartBreak');
      onMiss();
      return;
    }
    playSfx(arrow ? 'bump' : 'heartBreak');
    onMiss?.();
  }

  function tap(id: string) {
    if (disabled || (missActiveRef.current && !allowValidTapsDuringFeedback)) return;
    if (blockedCollision || blockedImpact) return;
    if (animatingRef.current) {
      if (clearOnTap === 'start' && !pendingTapIdsRef.current.includes(id)) {
        pendingTapIdsRef.current.push(id);
      }
      return;
    }
    const current = arrowsRef.current;
    const arrow = current.find((item) => item.id === id);
    if (!arrow) return;
    if (!eraserArmed && onBeforeTap?.(id) === false) return;
    if (eraserArmed) {
      if (!onErase) return;
    } else {
      if (activeOwner && arrow.owner && arrow.owner !== activeOwner) {
        reject(arrow);
        return;
      }
      if (arrow.frozen) {
        reject(arrow);
        return;
      }
      const occupied = occupancy(current);
      if (!canExit(arrow, occupied, level.rows, level.cols)) {
        reject(arrow, firstExitBlocker(arrow, current, level.rows, level.cols) ?? undefined);
        return;
      }
    }

    const snapshot = arrow;
    arrowsRef.current = withoutArrow(current, id);
    leavingIdRef.current = id;
    localDepartRef.current = true;

    const commitClear = () => {
      const result = eraserArmed ? onErase?.(id) : onClear(id);
      if (result === false) return false;
      if (!eraserArmed) playMoveHaptic();
      setClearedArrowIds((current) => {
        const ids = current?.stamp === levelStamp ? current.ids : NO_CLEARED_ARROWS;
        const next = new Set(ids);
        next.add(id);
        return { stamp: levelStamp, ids: next };
      });
      return true;
    };

    const rollbackDepart = () => {
      tokenRef.current += 1;
      animatingRef.current = false;
      localDepartRef.current = false;
      leavingIdRef.current = null;
      arrowsRef.current = current;
      setLeaving(null);
      setDeparture({ distance: 0, duration: 0, startedAt: 0 });
    };

    depart(
      snapshot,
      () => {
        localDepartRef.current = false;
        if (leavingIdRef.current === id) leavingIdRef.current = null;
        if (clearOnTap === 'end') commitClear();
        onReleasedRef.current?.(id);
        const next = pendingRemoteReleaseRef.current ?? releaseIdRef.current;
        if (next && next !== id) {
          pendingRemoteReleaseRef.current = null;
          tryRemoteRelease(next);
        }
      },
      !eraserArmed && arrow.hammer ? arrow.hammerTargetId : undefined,
    );

    queueMicrotask(() => slideSound(arrow));

    if (clearOnTap === 'start') {
      queueMicrotask(() => {
        if (!commitClear()) rollbackDepart();
      });
    }
  }

  const touchStart = useRef({ x: 0, y: 0, moved: false, handled: false });
  const lastPress = useRef({ t: 0, x: 0, y: 0 });

  function arrowAt(x: number, y: number) {
    const column = Math.floor(x / cellSize);
    const row = Math.floor(y / cellSize);
    const pool =
      activeOwner != null
        ? resting.filter((arrow) => arrow.owner == null || arrow.owner === activeOwner)
        : resting;

    const onCell = pool.filter((arrow) => arrow.cells.some((cell) => cell.r === row && cell.c === column));
    if (onCell.length === 1) return onCell[0];
    if (onCell.length > 1) {
      const headHit = onCell.find((arrow) => {
        const head = arrow.cells[arrow.cells.length - 1];
        return head.r === row && head.c === column;
      });
      if (headHit) return headHit;
      let best: Arrow | null = null;
      let bestDist = Infinity;
      for (const arrow of onCell) {
        const head = arrow.cells[arrow.cells.length - 1];
        const dx = x - (head.c * cellSize + cellSize / 2);
        const dy = y - (head.r * cellSize + cellSize / 2);
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          best = arrow;
        }
      }
      if (best) return best;
    }

    if (strictArrowTouch) return null;

    const boost = Math.max(1, touchBoost);
    const pickRadius = Math.max(cellSize * 0.55 * boost, MIN_HIT_RADIUS * boost);
    let best: Arrow | null = null;
    let bestScore = pickRadius;
    for (const arrow of pool) {
      const cells = arrow.cells;
      let score = Infinity;
      for (let i = 0; i < cells.length; i += 1) {
        const cx = cells[i].c * cellSize + cellSize / 2;
        const cy = cells[i].r * cellSize + cellSize / 2;
        if (i < cells.length - 1) {
          const nx = cells[i + 1].c * cellSize + cellSize / 2;
          const ny = cells[i + 1].r * cellSize + cellSize / 2;
          score = Math.min(score, distToSegment(x, y, cx, cy, nx, ny));
        } else {
          score = Math.min(score, Math.hypot(x - cx, y - cy) * 0.85);
        }
      }
      if (score < bestScore) {
        bestScore = score;
        best = arrow;
      }
    }
    return best;
  }

  function boardPointFromWebEvent(event: {
    nativeEvent?: { offsetX?: number; offsetY?: number; locationX?: number; locationY?: number; clientX?: number; clientY?: number };
    clientX?: number;
    clientY?: number;
    currentTarget?: { getBoundingClientRect?: () => DOMRect };
  }) {
    const ne = event.nativeEvent || {};
    const target = event.currentTarget as { getBoundingClientRect?: () => DOMRect } | undefined;
    const clientX = Number(ne.clientX ?? event.clientX ?? 0);
    const clientY = Number(ne.clientY ?? event.clientY ?? 0);
    if (target?.getBoundingClientRect && (ne.clientX != null || event.clientX != null)) {
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          x: ((clientX - rect.left) / rect.width) * width,
          y: ((clientY - rect.top) / rect.height) * height,
        };
      }
    }
    return {
      x: Number(ne.offsetX ?? ne.locationX ?? 0),
      y: Number(ne.offsetY ?? ne.locationY ?? 0),
    };
  }

  function pressAt(x: number, y: number) {
    if (disabled || touchStart.current.handled || touchStart.current.moved) return;
    const now = Date.now();
    if (now - lastPress.current.t < 90 && Math.hypot(x - lastPress.current.x, y - lastPress.current.y) < 6) return;
    lastPress.current = { t: now, x, y };
    touchStart.current.handled = true;
    const arrow = arrowAt(x, y);
    if (!arrow) return;

    if (tapRipple) {
      waterAnimationRef.current?.stop();
      const waterMotionToken = ++waterMotionTokenRef.current;
      const head = arrow.cells[arrow.cells.length - 1];
      const progress = new Animated.Value(0);
      const motion: WaterMotion = {
        arrowId: arrow.id,
        x: head.c * cellSize + cellSize / 2,
        y: head.r * cellSize + cellSize / 2,
        radius: cellSize * 3,
        progress,
      };
      setWaterMotion(motion);
      const animation = Animated.timing(progress, {
        toValue: 1,
        duration: 420,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: nativeDriver,
      });
      waterAnimationRef.current = animation;
      animation.start(() => {
        if (waterMotionToken !== waterMotionTokenRef.current) return;
        waterAnimationRef.current = null;
        setWaterMotion(null);
      });
    }
    tap(arrow.id);
  }

  return (
    <View
      collapsable={false}
      style={[
        styles.board,
        {
          width,
          height,
          backgroundColor: bare ? 'transparent' : surface ?? '#FFFcf8',
          borderColor: bare ? 'transparent' : surface ? line : '#E4DDD2',
          borderWidth: bare ? 0 : undefined,
        },
        arena && !mask && !bare ? styles.boardArena : null,
        mask ? styles.shaped : null,
      ]}
    >
      {mask && !bare
        ? mask.map((key) => {
          const [r, c] = key.split(',').map(Number);
          return (
            <View
              key={key}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: c * cellSize,
                top: r * cellSize,
                width: cellSize,
                height: cellSize,
                backgroundColor: '#FFFcf8',
                borderRightWidth: 1,
                borderBottomWidth: 1,
                borderColor: '#E3DDD2',
              }}
            />
          );
        })
        : null}
      {bare || mask || arena
        ? null
        : Array.from({ length: level.cols + 1 }, (_, c) => (
          <View
            key={`v${c}`}
            pointerEvents="none"
            style={[
              styles.gridV,
              {
                left: c * cellSize,
                height,
                backgroundColor: line,
              },
            ]}
          />
        ))}
      {bare || mask || arena
        ? null
        : Array.from({ length: level.rows + 1 }, (_, r) => (
          <View
            key={`h${r}`}
            pointerEvents="none"
            style={[
              styles.gridH,
              {
                top: r * cellSize,
                width,
                backgroundColor: line,
              },
            ]}
          />
        ))}

      {showPathGuides ? <ArrowPathGuides level={level} arrows={arrows} cellSize={cellSize} /> : null}

      {resting.map((arrow) => {
        const color = paint(arrow);
        const rippleActive = Boolean(tapRipple && waterMotion && arrow.id !== waterMotion.arrowId);
        let dx = 0;
        let dy = 0;
        let distance = Infinity;
        if (rippleActive && waterMotion) {
          for (const cell of arrow.cells) {
            const cellDx = cell.c * cellSize + cellSize / 2 - waterMotion.x;
            const cellDy = cell.r * cellSize + cellSize / 2 - waterMotion.y;
            const cellDistance = Math.hypot(cellDx, cellDy);
            if (cellDistance < distance) {
              dx = cellDx;
              dy = cellDy;
              distance = cellDistance;
            }
          }
        }
        const strength =
          rippleActive && waterMotion && distance < waterMotion.radius
            ? 1 - distance / waterMotion.radius
            : 0;
        const moveX =
          strength > 0 && waterMotion
            ? waterMotion.progress.interpolate({
                inputRange: [0, 0.25, 0.5, 0.75, 1],
                outputRange: [
                  0,
                  (dx / Math.max(distance, 1)) * strength * 2.5,
                  (dx / Math.max(distance, 1)) * strength * -1.125,
                  (dx / Math.max(distance, 1)) * strength * 0.875,
                  0,
                ],
              })
            : null;
        const moveY =
          strength > 0 && waterMotion
            ? waterMotion.progress.interpolate({
                inputRange: [0, 0.25, 0.5, 0.75, 1],
                outputRange: [
                  0,
                  (dy / Math.max(distance, 1)) * strength * 2.5,
                  (dy / Math.max(distance, 1)) * strength * -1.125,
                  (dy / Math.max(distance, 1)) * strength * 0.875,
                  0,
                ],
              })
            : null;
        const inner = (
          <ArrowArrival enabled delayMs={revealDelays.get(arrow.id) ?? 0}>
            <ArrowGlyph
              arrow={arrow}
              cell={cellSize}
              width={width}
              height={height}
              color={arrow.id === hintId ? colors.teal : monochrome ? '#000000' : arrow.frozen ? '#8EDCF5' : color}
              frozen={arrow.frozen}
              arrowStyle={arrowStyle}
            />
            {arrow.hammer ? (
              <Text
                accessibilityLabel="Hammer arrow"
                style={{
                  position: 'absolute',
                  left: arrow.cells[0].c * cellSize,
                  top: arrow.cells[0].r * cellSize,
                  fontSize: Math.max(14, Math.min(22, cellSize * 0.68)),
                  textShadowColor: 'rgba(0,0,0,0.35)',
                  textShadowRadius: 2,
                  textShadowOffset: { width: 0, height: 1 },
                  zIndex: 4,
                }}
              >
                🔨
              </Text>
            ) : null}
          </ArrowArrival>
        );
        if (tapRipple) {
          return (
            <Animated.View
              key={`${levelStamp}-${arrow.id}`}
              style={{
                pointerEvents: 'none',
                opacity: arrow.id === blockedCollision?.arrow.id ? 0 : 1,
                transform: moveX && moveY ? [{ translateX: moveX }, { translateY: moveY }] : undefined,
              }}
            >
              {inner}
            </Animated.View>
          );
        }
        return (
          <View
            key={`${levelStamp}-${arrow.id}`}
            pointerEvents="none"
            style={{ opacity: arrow.id === blockedCollision?.arrow.id ? 0 : 1 }}
          >
            {inner}
          </View>
        );
      })}

      <View
        collapsable={false}
        accessibilityLabel="Game board"
        style={{ position: 'absolute', left: 0, top: 0, width, height, zIndex: 5 }}
        {...(Platform.OS === 'web'
          ? {
            onClick: (event: {
              nativeEvent?: { offsetX?: number; offsetY?: number; locationX?: number; locationY?: number; clientX?: number; clientY?: number };
              clientX?: number;
              clientY?: number;
              currentTarget?: { getBoundingClientRect?: () => DOMRect };
            }) => {
              if (disabled) return;
              const { x, y } = boardPointFromWebEvent(event);
              touchStart.current = { x, y, moved: false, handled: false };
              pressAt(x, y);
            },
          }
          : {
            onTouchStart: (event: GestureResponderEvent) => {
              if (disabled || event.nativeEvent.touches.length > 1) return;
              touchStart.current = {
                x: event.nativeEvent.locationX,
                y: event.nativeEvent.locationY,
                moved: false,
                handled: false,
              };
            },
            onTouchMove: (event: GestureResponderEvent) => {
              if (event.nativeEvent.touches.length >= 2) {
                touchStart.current.moved = true;
                return;
              }
              const dx = event.nativeEvent.locationX - touchStart.current.x;
              const dy = event.nativeEvent.locationY - touchStart.current.y;
              if (Math.hypot(dx, dy) > tapSlop) touchStart.current.moved = true;
            },
            onTouchEnd: (event: GestureResponderEvent) => {
              if (event.nativeEvent.touches.length > 0) return;
              const dx = event.nativeEvent.locationX - touchStart.current.x;
              const dy = event.nativeEvent.locationY - touchStart.current.y;
              if (Math.hypot(dx, dy) > tapSlop) touchStart.current.moved = true;
              pressAt(touchStart.current.x, touchStart.current.y);
            },
            onTouchCancel: () => {
              touchStart.current.moved = true;
            },
          })}
      />

      {leaving ? (
        <DepartingArrow
          key={leaving.id}
          arrow={leaving}
          cell={cellSize}
          width={width}
          height={height}
          color={paint(leaving)}
          distance={departure.distance}
          duration={departure.duration}
          startedAt={departure.startedAt}
          arrowStyle={arrowStyle}
          onDone={() => departureDoneRef.current()}
        />
      ) : null}
      {blockedCollision ? (
        <BlockedArrowMotion
          key={blockedCollision.id}
          collision={blockedCollision}
          cell={cellSize}
          width={width}
          height={height}
          arrowStyle={arrowStyle}
          onImpact={() => {
            setBlockedImpact({
              id: blockedCollision.id,
              x: blockedCollision.impactX,
              y: blockedCollision.impactY,
            });
            playSfx('bump');
          }}
          onReturn={() => {
            setBlockedCollision(null);
            setBlockedImpact(null);
            onMiss?.();
          }}
        />
      ) : null}
      {blockedImpact ? (
        <BlockedCollisionBurst key={`${blockedImpact.id}-hit`} x={blockedImpact.x} y={blockedImpact.y} />
      ) : null}
    </View>
  );
}

function BlockedArrowMotion({
  collision,
  cell,
  width,
  height,
  arrowStyle,
  onImpact,
  onReturn,
}: {
  collision: BlockedCollision;
  cell: number;
  width: number;
  height: number;
  arrowStyle?: ArrowVisualStyle;
  onImpact: () => void;
  onReturn: () => void;
}) {
  const [travel, setTravel] = useState(0);
  const callbacksRef = useRef({ onImpact, onReturn });

  useEffect(() => {
    callbacksRef.current = { onImpact, onReturn };
  }, [onImpact, onReturn]);

  useEffect(() => {
    let frame = 0;
    let startedAt: number | null = null;
    let impactAt: number | null = null;
    let impacted = false;
    const returnDuration = Math.min(260, Math.max(160, collision.duration * 0.65));
    const tick = (now: number) => {
      if (startedAt == null) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / collision.duration);
      if (progress < 1) {
        setTravel(collision.distance * progress);
        frame = requestAnimationFrame(tick);
        return;
      }
      if (!impacted) {
        impacted = true;
        impactAt = now;
        setTravel(collision.distance);
        callbacksRef.current.onImpact();
        frame = requestAnimationFrame(tick);
        return;
      }
      const returnProgress = Math.min(1, (now - (impactAt ?? now)) / returnDuration);
      setTravel(collision.distance * (1 - returnProgress));
      if (returnProgress < 1) frame = requestAnimationFrame(tick);
      else callbacksRef.current.onReturn();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [collision.distance, collision.duration]);

  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'visible', zIndex: 22 }}>
      <ArrowGlyph arrow={collision.arrow} cell={cell} width={width} height={height} color={colors.ink} travel={travel} arrowStyle={arrowStyle} />
    </View>
  );
}

function BlockedCollisionBurst({ x, y }: { x: number; y: number }) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 1, duration: 220, useNativeDriver: nativeDriver });
    animation.start();
    return () => animation.stop();
  }, [progress]);

  return (
    <Animated.Text
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - 18,
        top: y - 22,
        zIndex: 23,
        fontSize: 36,
        opacity: progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 1, 0] }),
        transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1.2] }) }],
      }}
    >
      💥
    </Animated.Text>
  );
}

function DepartingArrow({
  arrow,
  cell,
  width,
  height,
  color,
  distance,
  duration,
  startedAt,
  arrowStyle,
  onDone,
}: {
  arrow: Arrow;
  cell: number;
  width: number;
  height: number;
  color: string;
  distance: number;
  duration: number;
  startedAt: number;
  arrowStyle?: ArrowVisualStyle;
  onDone: () => void;
}) {
  const [travel, setTravel] = useState(0);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useLayoutEffect(() => {
    let frame = 0;
    const origin = startedAt > 0 ? startedAt : performance.now();
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - origin) / duration));
      const eased = (1 - Math.cos(Math.PI * progress)) / 2; // soft start and stop
      setTravel(distance * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else onDoneRef.current();
    };
    tick(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [distance, duration, startedAt]);
  // fully visible for the first 30% of the path, gone by 60%
  const moved = distance > 0 ? travel / distance : 0;
  const opacity = Math.max(0, Math.min(1, (0.6 - moved) / 0.3));

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'visible', zIndex: 20, opacity }}
    >
      <ArrowGlyph arrow={arrow} cell={cell} width={width} height={height} color={color} travel={travel} arrowStyle={arrowStyle} />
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
  boardArena: {
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#C8C2B6',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#16161A',
        shadowOffset: { width: 0, height: 8 },
        shadowRadius: 16,
        shadowOpacity: 0.12,
      },
      android: { elevation: 6 },
      default: {},
    }),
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