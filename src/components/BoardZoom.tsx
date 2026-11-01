import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Text,
  View,
  type GestureResponderEvent,
  type NativeTouchEvent,
} from 'react-native';

import { TARGET_SCREEN_CELL } from '../game/boardLayout';

type Size = { w: number; h: number };

function pinchDistance(event: GestureResponderEvent) {
  const touches = event.nativeEvent.touches;
  if (touches.length < 2) return 0;
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

function fitScaleOf(view: Size, content: Size) {
  if (view.w <= 0 || view.h <= 0 || content.w <= 0 || content.h <= 0) return 1;
  return Math.min(1, view.w / content.w, view.h / content.h);
}

function clampPan(x: number, y: number, scale: number, view: Size, content: Size) {
  const maxX = Math.max(0, (content.w * scale - view.w) / 2);
  const maxY = Math.max(0, (content.h * scale - view.h) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

const PAN_SLOP = 6;

function touchPairDistance(touches: NativeTouchEvent[]) {
  if (touches.length < 2) return 0;
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

function shouldPanBoard(event: GestureResponderEvent, gesture: { dx: number; dy: number }, scale: number, minScale: number) {
  if (event.nativeEvent.touches.length >= 2) return true;
  if (scale <= minScale + 0.04) return false;
  return Math.abs(gesture.dx) > PAN_SLOP || Math.abs(gesture.dy) > PAN_SLOP;
}

/**
 * Pinch to zoom / drag to pan, like commercial arrow puzzles.
 * Board cells stay playable-sized; this opens zoomed in enough to tap, with pinch-out to see the whole shape.
 */
export function BoardZoom({
  children,
  fill = true,
  cellSize = 32,
  openPlayable = false,
  fitScreen = false,
  duelOpening = false,
  introZoom = false,
  autoZoomAfterReveal = false,
  autoZoomDuration = 900,
  showZoomHint = false,
}: {
  children: ReactNode;
  fill?: boolean;
  /** Used to pick an opening zoom so cells land near a finger-friendly size. */
  cellSize?: number;
  /** Start zoomed for tap-friendly cells. Pinch still zooms out to the full board. */
  openPlayable?: boolean;
  /** Fit the whole board in the view (multiplayer). Pinch still zooms in. */
  fitScreen?: boolean;
  /** Multiplayer: start slightly zoomed in for drama; pinch out to full fit. */
  duelOpening?: boolean;
  /** Briefly zoom dense boards out, then settle back to their opening scale. */
  introZoom?: boolean;
  /** Gently zoom in once the opening arrow reveal has completed. */
  autoZoomAfterReveal?: boolean;
  /** Duration of the automatic opening zoom. */
  autoZoomDuration?: number;
  /** Briefly demonstrate the pinch-out gesture with animated fingers. */
  showZoomHint?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const introZoomPlayedRef = useRef(false);
  const autoZoomPlayedRef = useRef(false);
  const introAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const startRef = useRef({ scale: 1, x: 0, y: 0, dist: 0 });
  const viewRef = useRef<Size>({ w: 0, h: 0 });
  const contentRef = useRef<Size>({ w: 0, h: 0 });
  const minScaleRef = useRef(1);
  const maxScaleRef = useRef(4);
  const [view, setView] = useState<Size>({ w: 0, h: 0 });
  const [content, setContent] = useState<Size>({ w: 0, h: 0 });
  const [gestureHintVisible, setGestureHintVisible] = useState(showZoomHint);
  const [hintOpacity] = useState(() => new Animated.Value(1));
  const [handSpread] = useState(() => new Animated.Value(0));
  const cellSizeRef = useRef(cellSize);
  const openPlayableRef = useRef(openPlayable);
  const fitScreenRef = useRef(fitScreen);
  const duelOpeningRef = useRef(duelOpening);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({ active: false, lastX: 0, lastY: 0 });
  const touchRef = useRef<
    | { kind: 'idle' }
    | { kind: 'pinch'; dist: number; scale: number; panX: number; panY: number }
    | { kind: 'pan'; lastX: number; lastY: number; originX: number; originY: number }
  >({ kind: 'idle' });
  cellSizeRef.current = cellSize;
  openPlayableRef.current = openPlayable;
  fitScreenRef.current = fitScreen;
  duelOpeningRef.current = duelOpening;

  function limits(view: Size, board: Size, cell: number) {
    const fit = fitScaleOf(view, board);
    const minScale = Math.max(0.2, fit * 0.92);
    const playable = TARGET_SCREEN_CELL / Math.max(1, cell);
    const maxScale = Math.max(2.8, playable * 1.35, fit * 4);
    return { fit, minScale, maxScale, playable };
  }

  function openingScale(view: Size, board: Size, cell: number) {
    const { fit, minScale, maxScale, playable } = limits(view, board, cell);
    if (duelOpeningRef.current) {
      return Math.min(maxScale, Math.max(minScale, fit * 1.18, playable * 0.92));
    }
    if (fitScreenRef.current) {
      // Multiplayer: always show the full board; pinch-in only if the player wants detail.
      return Math.min(maxScale, Math.max(minScale, fit));
    }
    if (openPlayableRef.current) {
      return Math.min(maxScale, Math.max(minScale, playable, fit * 1.15));
    }
    // Solo: start with the whole board visible (level 6+ gets too zoomed if we force playable cells).
    // Only nudge in a little when fitted cells are tiny; pinch still zooms further.
    const fittedCell = cell * fit;
    if (fittedCell >= 26) {
      return Math.min(maxScale, Math.max(minScale, fit));
    }
    const gentle = Math.min(playable, fit * 1.12, 1.08);
    return Math.min(maxScale, Math.max(minScale, Math.max(fit, gentle)));
  }

  function syncLimits() {
    const { minScale, maxScale } = limits(viewRef.current, contentRef.current, cellSizeRef.current);
    minScaleRef.current = minScale;
    maxScaleRef.current = maxScale;
  }

  function apply(nextScale: number, x: number, y: number) {
    introAnimationRef.current?.stop();
    introAnimationRef.current = null;
    syncLimits();
    const next = Math.min(maxScaleRef.current, Math.max(minScaleRef.current, nextScale));
    const pan =
      next <= minScaleRef.current + 0.02
        ? { x: 0, y: 0 }
        : clampPan(x, y, next, viewRef.current, contentRef.current);
    scaleRef.current = next;
    panRef.current = pan;
    scale.setValue(next);
    translateX.setValue(pan.x);
    translateY.setValue(pan.y);
  }

  function resetToOpening() {
    const view = viewRef.current;
    const board = contentRef.current;
    if (view.w <= 0 || board.w <= 0) return;
    syncLimits();
    const targetScale = openingScale(view, board, cellSizeRef.current);
    if (introZoom && !introZoomPlayedRef.current) {
      introZoomPlayedRef.current = true;
      const startScale = targetScale * 0.88;
      scaleRef.current = startScale;
      panRef.current = { x: 0, y: 0 };
      scale.setValue(startScale);
      translateX.setValue(0);
      translateY.setValue(0);
      const animation = Animated.sequence([
        Animated.delay(180),
        Animated.timing(scale, {
          toValue: targetScale,
          duration: 520,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      introAnimationRef.current = animation;
      animation.start(({ finished }) => {
        if (introAnimationRef.current !== animation) return;
        introAnimationRef.current = null;
        if (finished) scaleRef.current = targetScale;
      });
      return;
    }
    apply(targetScale, 0, 0);
  }

  useEffect(() => {
    resetToOpening();
  }, [content.w, content.h, cellSize, openPlayable, fitScreen, duelOpening, introZoom]);

  useEffect(() => {
    if (
      !autoZoomAfterReveal ||
      autoZoomPlayedRef.current ||
      view.w <= 0 ||
      view.h <= 0 ||
      content.w <= 0 ||
      content.h <= 0
    ) return;
    syncLimits();
    const startScale = Math.min(maxScaleRef.current, Math.max(minScaleRef.current, scaleRef.current));
    const targetScale = Math.min(maxScaleRef.current, startScale * 2);
    if (targetScale <= startScale + 0.01) return;
    autoZoomPlayedRef.current = true;
    scaleRef.current = startScale;
    scale.setValue(startScale);

    const animation = Animated.timing(scale, {
      toValue: targetScale,
      duration: autoZoomDuration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    introAnimationRef.current = animation;
    animation.start(({ finished }) => {
      if (introAnimationRef.current !== animation) return;
      introAnimationRef.current = null;
      if (!finished) return;
      scaleRef.current = targetScale;
      const pan = clampPan(0, 0, targetScale, viewRef.current, contentRef.current);
      panRef.current = pan;
      translateX.setValue(pan.x);
      translateY.setValue(pan.y);
    });
  }, [autoZoomAfterReveal, autoZoomDuration, view.w, view.h, content.w, content.h]);

  useEffect(
    () => () => {
      introAnimationRef.current?.stop();
    },
    [],
  );

  useEffect(() => {
    if (!showZoomHint || !gestureHintVisible) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(handSpread, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(handSpread, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    const timeout = setTimeout(() => {
      animation.stop();
      Animated.timing(hintOpacity, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setGestureHintVisible(false);
      });
    }, 2000);
    return () => {
      clearTimeout(timeout);
      animation.stop();
    };
  }, [showZoomHint, gestureHintVisible, handSpread, hintOpacity]);

  function dismissGestureHint() {
    if (!gestureHintVisible) return;
    setGestureHintVisible(false);
  }

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
      onStartShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponder: (event, gesture) =>
        shouldPanBoard(event, gesture, scaleRef.current, minScaleRef.current),
      onMoveShouldSetPanResponderCapture: (event, gesture) =>
        shouldPanBoard(event, gesture, scaleRef.current, minScaleRef.current),
      onPanResponderTerminationRequest: () => true,
      onShouldBlockNativeResponder: () => false,
      onPanResponderGrant: (event) => {
        startRef.current = {
          scale: scaleRef.current,
          x: panRef.current.x,
          y: panRef.current.y,
          dist: pinchDistance(event),
        };
      },
      onPanResponderMove: (event, gesture) => {
        if (event.nativeEvent.touches.length >= 2) {
          dismissGestureHint();
          const dist = pinchDistance(event);
          if (startRef.current.dist > 0 && dist > 0) {
            apply(startRef.current.scale * (dist / startRef.current.dist), startRef.current.x, startRef.current.y);
          }
          return;
        }
        if (scaleRef.current <= minScaleRef.current + 0.02) return;
        apply(scaleRef.current, startRef.current.x + gesture.dx, startRef.current.y + gesture.dy);
      },
      onPanResponderRelease: () => {
        if (scaleRef.current < minScaleRef.current + 0.03) apply(minScaleRef.current, 0, 0);
      },
      onPanResponderTerminate: () => {
        if (scaleRef.current < minScaleRef.current + 0.03) apply(minScaleRef.current, 0, 0);
      },
    }),
  ).current;

  function remember(kind: 'view' | 'content', width: number, height: number) {
    const next = { w: Math.round(width), h: Math.round(height) };
    if (next.w <= 0 || next.h <= 0) return;
    if (kind === 'view') {
      const changed = viewRef.current.w !== next.w || viewRef.current.h !== next.h;
      viewRef.current = next;
      setView((current) => (current.w === next.w && current.h === next.h ? current : next));
      if (changed && contentRef.current.w > 0) {
        syncLimits();
        apply(scaleRef.current, panRef.current.x, panRef.current.y);
      }
      return;
    }
    contentRef.current = next;
    setContent((current) => (current.w === next.w && current.h === next.h ? current : next));
  }

  function endTouchGesture() {
    touchRef.current = { kind: 'idle' };
    if (scaleRef.current < minScaleRef.current + 0.03) apply(minScaleRef.current, 0, 0);
  }

  function onTouchStart(event: { nativeEvent: { touches: NativeTouchEvent[] } }) {
    const touches = event.nativeEvent.touches;
    syncLimits();
    if (touches.length >= 2) {
      dismissGestureHint();
      touchRef.current = {
        kind: 'pinch',
        dist: touchPairDistance(touches),
        scale: scaleRef.current,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      return;
    }
    if (touches.length === 1 && scaleRef.current > minScaleRef.current + 0.04) {
      touchRef.current = {
        kind: 'pan',
        lastX: touches[0].pageX,
        lastY: touches[0].pageY,
        originX: panRef.current.x,
        originY: panRef.current.y,
      };
    }
  }

  function onTouchMove(event: { nativeEvent: { touches: NativeTouchEvent[] }; preventDefault?: () => void }) {
    const touches = event.nativeEvent.touches;
    const session = touchRef.current;
    if (session.kind === 'pinch' && touches.length >= 2) {
      event.preventDefault?.();
      dismissGestureHint();
      const dist = touchPairDistance(touches);
      if (session.dist > 0 && dist > 0) {
        apply(session.scale * (dist / session.dist), session.panX, session.panY);
      }
      return;
    }
    if (session.kind === 'pan' && touches.length === 1) {
      const dx = touches[0].pageX - session.lastX;
      const dy = touches[0].pageY - session.lastY;
      if (Math.abs(dx) > PAN_SLOP || Math.abs(dy) > PAN_SLOP) {
        event.preventDefault?.();
        dismissGestureHint();
        apply(scaleRef.current, session.originX + (touches[0].pageX - session.lastX), session.originY + (touches[0].pageY - session.lastY));
      }
    }
    if (touches.length >= 2 && session.kind !== 'pinch') {
      onTouchStart(event);
    }
  }

  const touchHandlers = {
    onTouchStart,
    onTouchMove,
    onTouchEnd: endTouchGesture,
    onTouchCancel: endTouchGesture,
  };

  function onWheel(event: { preventDefault?: () => void; deltaY?: number; nativeEvent?: { deltaY?: number } }) {
    event.preventDefault?.();
    const delta = event.deltaY ?? event.nativeEvent?.deltaY ?? 0;
    if (!delta) return;
    apply(scaleRef.current * (delta > 0 ? 0.92 : 1.08), panRef.current.x, panRef.current.y);
  }

  function canPanNow() {
    syncLimits();
    return scaleRef.current > minScaleRef.current + 0.04;
  }

  function onWebPointerDown(event: { button?: number; clientX?: number; clientY?: number; nativeEvent?: { button?: number; clientX?: number; clientY?: number } }) {
    if (!canPanNow()) return;
    const button = event.button ?? event.nativeEvent?.button ?? 0;
    if (button !== 0) return;
    dragRef.current = {
      active: true,
      lastX: event.clientX ?? event.nativeEvent?.clientX ?? 0,
      lastY: event.clientY ?? event.nativeEvent?.clientY ?? 0,
    };
    dismissGestureHint();
  }

  function onWebPointerMove(event: { buttons?: number; clientX?: number; clientY?: number; nativeEvent?: { buttons?: number; clientX?: number; clientY?: number } }) {
    if (!dragRef.current.active) return;
    const buttons = event.buttons ?? event.nativeEvent?.buttons ?? 0;
    if ((buttons & 1) === 0) {
      dragRef.current.active = false;
      return;
    }
    const x = event.clientX ?? event.nativeEvent?.clientX ?? 0;
    const y = event.clientY ?? event.nativeEvent?.clientY ?? 0;
    const dx = x - dragRef.current.lastX;
    const dy = y - dragRef.current.lastY;
    dragRef.current.lastX = x;
    dragRef.current.lastY = y;
    if (!dx && !dy) return;
    apply(scaleRef.current, panRef.current.x + dx, panRef.current.y + dy);
  }

  function onWebPointerEnd() {
    dragRef.current.active = false;
  }

  const webPanHandlers =
    Platform.OS === 'web'
      ? {
          onMouseDown: onWebPointerDown,
          onMouseMove: onWebPointerMove,
          onMouseUp: onWebPointerEnd,
          onMouseLeave: onWebPointerEnd,
        }
      : null;

  return (
    <View
      style={
        fill
          ? { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }
          : {
              width: '100%',
              height: Math.max(280, content.h || 280),
              alignSelf: 'stretch',
              alignItems: 'center',
              justifyContent: 'center',
            }
      }
      collapsable={false}
      onLayout={(event) => remember('view', event.nativeEvent.layout.width, event.nativeEvent.layout.height)}
      {...responder.panHandlers}
      {...touchHandlers}
      {...webPanHandlers}
      {...(Platform.OS === 'web' ? { onWheel } : null)}
    >
      <Animated.View
        onLayout={(event) => remember('content', event.nativeEvent.layout.width, event.nativeEvent.layout.height)}
        style={{ transform: [{ translateX }, { translateY }, { scale }], overflow: 'visible' as const }}
      >
        {children}
      </Animated.View>
      {showZoomHint && gestureHintVisible ? (
        <Animated.View pointerEvents="none" style={[styles.zoomHint, { opacity: hintOpacity }]}>
          <Text style={styles.zoomHintLabel}>Pinch in to zoom out</Text>
          <View style={styles.handsRow}>
            <Animated.View
              style={{
                transform: [
                  {
                    translateX: handSpread.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-27, -5],
                    }),
                  },
                ],
              }}
            >
              <Text style={styles.handIcon}>🤏</Text>
            </Animated.View>
            <Animated.View
              style={{
                transform: [
                  {
                    translateX: handSpread.interpolate({
                      inputRange: [0, 1],
                      outputRange: [27, 5],
                    }),
                  },
                  { scaleX: -1 },
                ],
              }}
            >
              <Text style={styles.handIcon}>🤏</Text>
            </Animated.View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = {
  zoomHint: {
    position: 'absolute' as const,
    alignSelf: 'center' as const,
    top: '42%' as const,
    alignItems: 'center' as const,
    gap: 2,
  },
  zoomHintLabel: {
    color: '#242424',
    fontSize: 13,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
    textShadowColor: 'rgba(255,255,255,0.95)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
  },
  handsRow: {
    height: 38,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  handIcon: {
    fontSize: 28,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
};
