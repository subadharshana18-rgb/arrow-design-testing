import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, View, type GestureResponderEvent } from 'react-native';

const MIN_SCALE = 1;
const MAX_SCALE = 3;

type Size = { w: number; h: number };

function pinchDistance(event: GestureResponderEvent) {
  const touches = event.nativeEvent.touches;
  if (touches.length < 2) return 0;
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

function clampPan(x: number, y: number, scale: number, view: Size, content: Size) {
  const maxX = Math.max(0, (content.w * scale - view.w) / 2);
  const maxY = Math.max(0, (content.h * scale - view.h) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

/** Pinch to zoom the board, then drag to look around. A normal tap still selects an arrow. */
export function BoardZoom({ children, fill = true }: { children: ReactNode; fill?: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const startRef = useRef({ scale: 1, x: 0, y: 0, dist: 0 });
  const viewRef = useRef<Size>({ w: 0, h: 0 });
  const contentRef = useRef<Size>({ w: 0, h: 0 });
  const [content, setContent] = useState<Size>({ w: 0, h: 0 });

  function apply(nextScale: number, x: number, y: number) {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    const pan = next <= MIN_SCALE ? { x: 0, y: 0 } : clampPan(x, y, next, viewRef.current, contentRef.current);
    scaleRef.current = next;
    panRef.current = pan;
    scale.setValue(next);
    translateX.setValue(pan.x);
    translateY.setValue(pan.y);
  }

  useEffect(() => {
    apply(1, 0, 0);
  }, [content.w, content.h]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (event, gesture) => {
        if (event.nativeEvent.touches.length >= 2) return true;
        if (scaleRef.current <= 1.02) return false;
        return Math.abs(gesture.dx) > 16 || Math.abs(gesture.dy) > 16;
      },
      onMoveShouldSetPanResponderCapture: () => false,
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
          const dist = pinchDistance(event);
          if (startRef.current.dist > 0 && dist > 0) {
            apply(startRef.current.scale * (dist / startRef.current.dist), startRef.current.x, startRef.current.y);
          }
          return;
        }
        if (scaleRef.current <= 1) return;
        apply(scaleRef.current, startRef.current.x + gesture.dx, startRef.current.y + gesture.dy);
      },
      onPanResponderRelease: () => {
        if (scaleRef.current < 1.05) apply(1, 0, 0);
      },
      onPanResponderTerminate: () => {
        if (scaleRef.current < 1.05) apply(1, 0, 0);
      },
    }),
  ).current;

  function remember(kind: 'view' | 'content', width: number, height: number) {
    const next = { w: Math.round(width), h: Math.round(height) };
    if (next.w <= 0 || next.h <= 0) return;
    if (kind === 'view') {
      viewRef.current = next;
      return;
    }
    contentRef.current = next;
    setContent((current) => (current.w === next.w && current.h === next.h ? current : next));
  }

  function onWheel(event: { preventDefault?: () => void; deltaY?: number; nativeEvent?: { deltaY?: number } }) {
    event.preventDefault?.();
    const delta = event.deltaY ?? event.nativeEvent?.deltaY ?? 0;
    if (!delta) return;
    apply(scaleRef.current * (delta > 0 ? 0.92 : 1.08), panRef.current.x, panRef.current.y);
  }

  return (
    <View
      style={fill ? { flex: 1, alignSelf: 'stretch', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' } : { width: content.w || undefined, height: content.h || undefined, overflow: 'hidden', alignSelf: 'center' }}
      collapsable={false}
      onLayout={(event) => remember('view', event.nativeEvent.layout.width, event.nativeEvent.layout.height)}
      {...responder.panHandlers}
      {...(Platform.OS === 'web' ? { onWheel } : null)}
    >
      <Animated.View
        onLayout={(event) => remember('content', event.nativeEvent.layout.width, event.nativeEvent.layout.height)}
        style={{ transform: [{ translateX }, { translateY }, { scale }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
}
