import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { LeaveConfirm } from '../components/LeaveConfirm';
import { SfxPressable as Pressable } from '../components/SfxPressable';
import { useOnboarding } from './context';
import { ONBOARDING_STEPS } from './steps';
import {
  ONBOARDING_STEP_COUNT,
  type OnboardingRect,
  type OnboardingTargetId,
} from './types';

const nativeDriver = Platform.OS !== 'web';
const SPOTLIGHT_PAD = 5;

type MultiplayerSubStep = '1v1' | 'friends';

type Props = {
  currentScreen: string;
  isDailyGame: boolean;
  placement?: 'top' | 'bottom';
  pauseAuto?: boolean;
  multiplayerSubStep?: MultiplayerSubStep;
  onMultiplayerSubStepChange?: (next: MultiplayerSubStep) => void;
  onAutoEnter1v1?: () => void;
  onAutoExit1v1?: () => void;
  onAutoOpenFriends?: () => void;
  onExitToHome?: () => void;
  onFinishHome: () => void;
  onStartPlaying: () => void;
};

type PointerProps = {
  currentScreen: string;
  isDailyGame: boolean;
  multiplayerSubStep?: MultiplayerSubStep;
};

function DirectionalArrowSvg({
  direction,
  large = false,
  compact = false,
}: {
  direction: 'up' | 'down' | 'left' | 'right';
  large?: boolean;
  compact?: boolean;
}) {
  const rotation =
    direction === 'up'
      ? '0deg'
      : direction === 'right'
        ? '90deg'
        : direction === 'down'
          ? '180deg'
          : '270deg';
  const w = compact ? 16 : large ? 30 : 22;
  const h = compact ? 14 : large ? 25 : 19;
  return (
    <View style={{ transform: [{ rotate: rotation }] }}>
      <Svg width={w} height={h} viewBox="0 0 28 24" fill="none">
        <Path
          d="M14 2L24 14H17.5V22H10.5V14H4L14 2Z"
          fill="#FF5A3C"
          stroke="#FFFDF8"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

function AnimatedHandPointer({
  direction,
  large = false,
  compact = false,
}: {
  direction: 'up' | 'down' | 'left' | 'right';
  large?: boolean;
  compact?: boolean;
}) {
  const [bob] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {
          toValue: 1,
          duration: 520,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: nativeDriver,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: 520,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: nativeDriver,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);

  const distance = compact ? 4 : 7;
  const translateX =
    direction === 'left'
      ? bob.interpolate({ inputRange: [0, 1], outputRange: [distance, -distance] })
      : direction === 'right'
        ? bob.interpolate({ inputRange: [0, 1], outputRange: [-distance, distance] })
        : 0;
  const translateY =
    direction === 'up'
      ? bob.interpolate({ inputRange: [0, 1], outputRange: [distance, -distance] })
      : direction === 'down'
        ? bob.interpolate({ inputRange: [0, 1], outputRange: [-distance, distance] })
        : 0;

  const glyph =
    direction === 'up' ? '👆' : direction === 'down' ? '👇' : direction === 'left' ? '👈' : '👉';

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        flexDirection: direction === 'left' ? 'row' : direction === 'right' ? 'row-reverse' : 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: compact ? 3 : 6,
        overflow: 'visible',
        gap: direction === 'left' || direction === 'right' ? 4 : 2,
        transform: [{ translateX }, { translateY }],
      }}
    >
      <DirectionalArrowSvg direction={direction} large={large && !compact} compact={compact} />
      <Text
        allowFontScaling={false}
        style={[
          styles.handGlyph,
          large && !compact && styles.handGlyphLarge,
          compact && styles.handGlyphCompact,
        ]}
      >
        {glyph}
      </Text>
    </Animated.View>
  );
}

function GlowFrame({ rect }: { rect: OnboardingRect }) {
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 820, useNativeDriver: nativeDriver }),
        Animated.timing(pulse, { toValue: 0, duration: 820, useNativeDriver: nativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const left = Math.max(2, rect.x - SPOTLIGHT_PAD);
  const top = Math.max(2, rect.y - SPOTLIGHT_PAD);
  const width = rect.width + SPOTLIGHT_PAD * 2;
  const height = rect.height + SPOTLIGHT_PAD * 2;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.glowBorder,
        {
          left,
          top,
          width,
          height,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }],
        },
      ]}
    />
  );
}

function activeSpotlightFor(
  step: number,
  currentScreen: string,
  multiplayerSubStep: MultiplayerSubStep = '1v1',
): OnboardingTargetId | null {
  if (step === 1 && currentScreen === 'home') return 'home-play';
  if (step === 4 && currentScreen !== 'settings') return 'settings-tab';
  if (step === 4 && currentScreen === 'settings') return 'settings-theme';
  if (step === 5 && currentScreen === 'home') return 'multiplayer-button';
  if (step === 5 && currentScreen === 'multiplayer') {
    return multiplayerSubStep === '1v1' ? 'multiplayer-1v1' : 'multiplayer-add-friend';
  }
  return null;
}

function captionFor(
  step: number,
  canGoNext: boolean,
  currentScreen: string,
  isDailyGame: boolean,
  fallbackTitle: string,
  multiplayerSubStep: MultiplayerSubStep = '1v1',
): string {
  const isInsideRegularGame = step === 1 && currentScreen === 'game' && !isDailyGame;
  const isInsideSettings = step === 4 && currentScreen === 'settings';
  const isInsideMultiplayer = step === 5 && currentScreen === 'multiplayer';
  if (step === 0) return 'Welcome! This is the tutorial — follow the hand';
  if (step === 1 && !isInsideRegularGame) return '1/5 Regular · tap Play';
  if (isInsideRegularGame) return '1/5 Regular · follow the hand to clear Level 1';
  if (step === 2)
    return canGoNext
      ? '2/5 Stranger Things · clear the board to continue'
      : '2/5 Stranger Things · tap the glowing arrow';
  if (step === 3)
    return canGoNext
      ? '3/5 Festival · clear the board to continue'
      : '3/5 Festival · tap the glowing arrow';
  if (step === 4 && !isInsideSettings) return '4/5 Settings · tap the Settings tab';
  if (isInsideSettings) return '4/5 Settings · Daily Blitz themes, next Multiplayer…';
  if (step === 5 && !isInsideMultiplayer) return '5/5 Multiplayer · tap Multiplayer';
  if (step === 5 && currentScreen === 'race') {
    return '5/5 1v1 · returning to Add Friend…';
  }
  if (isInsideMultiplayer) {
    return multiplayerSubStep === '1v1'
      ? '5/5 Multiplayer · opening 1v1…'
      : '5/5 Multiplayer · opening Add Friend…';
  }
  if (step === 6) return 'All done! Opening Level 2…';
  return fallbackTitle;
}

/**
 * In-flow docked top strip rendered ABOVE the app screen inside SafeAreaView.
 * Never overlaps or hides any button on phone portrait, phone landscape, or desktop.
 */
export function OnboardingBar({
  currentScreen,
  isDailyGame,
  placement = 'top',
  pauseAuto = false,
  multiplayerSubStep = '1v1',
  onMultiplayerSubStepChange,
  onAutoEnter1v1,
  onAutoExit1v1,
  onAutoOpenFriends,
  onExitToHome,
  onFinishHome,
  onStartPlaying,
}: Props) {
  const { width, height } = useWindowDimensions();
  const {
    active,
    step,
    canGoNext,
    nextStep,
    prevStep,
    exitAndPause,
    skipTutorial,
  } = useOnboarding();
  const [autoProgress] = useState(() => new Animated.Value(0));
  const [leavePrompt, setLeavePrompt] = useState<'skip' | 'exit' | null>(null);
  const onStartPlayingRef = useRef(onStartPlaying);
  useEffect(() => {
    onStartPlayingRef.current = onStartPlaying;
  }, [onStartPlaying]);
  const onMpChangeRef = useRef(onMultiplayerSubStepChange);
  useEffect(() => {
    onMpChangeRef.current = onMultiplayerSubStepChange;
  }, [onMultiplayerSubStepChange]);
  const onAutoEnter1v1Ref = useRef(onAutoEnter1v1);
  useEffect(() => {
    onAutoEnter1v1Ref.current = onAutoEnter1v1;
  }, [onAutoEnter1v1]);
  const onAutoExit1v1Ref = useRef(onAutoExit1v1);
  useEffect(() => {
    onAutoExit1v1Ref.current = onAutoExit1v1;
  }, [onAutoExit1v1]);
  const onAutoOpenFriendsRef = useRef(onAutoOpenFriends);
  useEffect(() => {
    onAutoOpenFriendsRef.current = onAutoOpenFriends;
  }, [onAutoOpenFriends]);

  const isNarrow = width < 640;
  const isShort = height < 520;
  const isBottom = placement === 'bottom';
  const isInsideSettings = step === 4 && currentScreen === 'settings';
  const isInsideMultiplayer = step === 5 && currentScreen === 'multiplayer';
  const isInsideRace = step === 5 && currentScreen === 'race';
  const hasSpotlight = activeSpotlightFor(step, currentScreen, multiplayerSubStep) !== null;

  const autoAdvanceMs = active && !pauseAuto && !leavePrompt
    ? isInsideSettings
      ? 4000
      : isInsideMultiplayer
        ? 2200
        : isInsideRace
          ? 3000
          : !hasSpotlight
            ? step === 0
              ? 3200
              : step === 6
                ? 2200
                : 0
            : 0
    : 0;

  useEffect(() => {
    autoProgress.setValue(0);
    if (!autoAdvanceMs) return undefined;
    const anim = Animated.timing(autoProgress, {
      toValue: 1,
      duration: autoAdvanceMs,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start();
    const timer = setTimeout(() => {
      if (step === 6) {
        onStartPlayingRef.current();
      } else if (isInsideMultiplayer && multiplayerSubStep === '1v1') {
        onAutoEnter1v1Ref.current?.();
      } else if (isInsideRace) {
        onAutoExit1v1Ref.current?.();
      } else if (isInsideMultiplayer && multiplayerSubStep === 'friends') {
        onAutoOpenFriendsRef.current?.();
      } else {
        nextStep();
      }
    }, autoAdvanceMs);
    return () => {
      anim.stop();
      clearTimeout(timer);
    };
  }, [autoAdvanceMs, autoProgress, isInsideMultiplayer, isInsideRace, multiplayerSubStep, nextStep, step, currentScreen]);

  if (!active) return null;

  const meta = ONBOARDING_STEPS[step];
  const captionText = captionFor(
    step,
    canGoNext,
    currentScreen,
    isDailyGame,
    meta.title,
    multiplayerSubStep,
  );

  const controls = (
    <View style={[styles.controlsRow, isShort && styles.controlsRowShort]}>
      <View style={styles.dotsWrap}>
        {isShort
          ? null
          : ONBOARDING_STEPS.map((entry) => (
              <View
                key={entry.index}
                style={[
                  styles.dot,
                  entry.index < step
                    ? styles.dotDone
                    : entry.index === step
                      ? styles.dotCurrent
                      : styles.dotPending,
                ]}
              />
            ))}
        <Text style={[styles.stepNum, isShort && styles.pillTextShort]}>
          {step + 1}/{ONBOARDING_STEP_COUNT}
        </Text>
      </View>
      {step === 6 ? (
        <View style={styles.navBtns}>
          <Pressable
            accessibilityRole="button"
            onPress={onFinishHome}
            style={[styles.prevPill, isShort && styles.pillShort]}
          >
            <Text style={[styles.prevText, isShort && styles.pillTextShort]}>Done</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onStartPlaying}
            style={[styles.nextPill, isShort && styles.pillShort]}
          >
            <Text style={[styles.nextText, isShort && styles.pillTextShort]}>Level 2 →</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.navBtns}>
          {step > 0 && !isShort ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous"
              onPress={prevStep}
              style={styles.prevPill}
            >
              <Text style={styles.prevText}>←</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip Tutorial"
            onPress={() => setLeavePrompt('skip')}
            hitSlop={6}
            style={[styles.skipPill, isShort && styles.pillShort]}
          >
            <Text style={[styles.skipText, isShort && styles.pillTextShort]}>Skip</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit tutorial and pause"
            onPress={() => setLeavePrompt('exit')}
            hitSlop={6}
            style={[styles.exitPill, isShort && styles.pillShort]}
          >
            <Text style={[styles.exitText, isShort && styles.pillTextShort]}>Exit</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  const progressLine = autoAdvanceMs > 0 ? (
    <View style={styles.autoTrack}>
      <Animated.View
        style={[
          styles.autoFill,
          {
            width: autoProgress.interpolate({
              inputRange: [0, 1],
              outputRange: ['0%', '100%'],
            }),
          },
        ]}
      />
    </View>
  ) : null;

  const leaveConfirmModal = (
    <LeaveConfirm
      visible={leavePrompt !== null}
      detail={
        leavePrompt === 'skip'
          ? 'Skip the rest of the tutorial?'
          : 'Leave the tutorial? You can resume later from Home.'
      }
      onLeave={() => {
        const action = leavePrompt;
        setLeavePrompt(null);
        if (action === 'skip') skipTutorial();
        else if (action === 'exit') {
          if (onExitToHome) onExitToHome();
          else exitAndPause();
        }
      }}
      onCancel={() => setLeavePrompt(null)}
    />
  );

  if (step === 0 && !isBottom) {
    return (
      <View style={[styles.barRoot, styles.barRootTop, styles.welcomeHero, isShort && styles.welcomeHeroShort]}>
        <View style={styles.welcomeBadge}>
          <Text style={styles.welcomeBadgeText}>TUTORIAL</Text>
        </View>
        <Text style={[styles.welcomeTitle, isShort && styles.welcomeTitleShort]}>
          👋 Welcome! This is the tutorial
        </Text>
        <Text style={[styles.welcomeSub, isShort && styles.welcomeSubShort]}>
          Follow the hand to learn Regular, Daily Blitz, Settings & Multiplayer
        </Text>
        {controls}
        {progressLine}
        {leaveConfirmModal}
      </View>
    );
  }

  if (isNarrow) {
    return (
      <View style={[styles.barRoot, isBottom ? styles.barRootBottom : styles.barRootTop]}>
        {isBottom ? progressLine : null}
        <View style={[styles.barStacked, isShort && styles.barShort]}>
          <Text numberOfLines={1} style={[styles.captionText, isShort && styles.captionTextShort]}>
            {step === 0 ? '👋 ' : ''}
            {captionText}
          </Text>
          {controls}
        </View>
        {isBottom ? null : progressLine}
        {leaveConfirmModal}
      </View>
    );
  }

  return (
    <View style={[styles.barRoot, isBottom ? styles.barRootBottom : styles.barRootTop]}>
      {isBottom ? progressLine : null}
      <View style={[styles.barInline, isShort && styles.barShort]}>
        <Text numberOfLines={1} style={[styles.captionText, styles.captionInline, isShort && styles.captionTextShort]}>
          {step === 0 ? 'Quick guided tour starting now…' : captionText}
        </Text>
        {controls}
      </View>
      {isBottom ? null : progressLine}
      {leaveConfirmModal}
    </View>
  );
}

/**
 * Big top banner displayed on desktop web during Step 0 so users immediately recognize the tutorial.
 */
export function OnboardingWelcomeBanner() {
  const { width, height } = useWindowDimensions();
  const { active, step } = useOnboarding();
  if (!active || step !== 0) return null;
  const isShort = height < 520;
  const isCompact = width < 768;
  return (
    <View style={[styles.welcomeHero, styles.barRootTop, isShort && styles.welcomeHeroShort]}>
      <View style={styles.welcomeBadge}>
        <Text style={styles.welcomeBadgeText}>TUTORIAL</Text>
      </View>
      <Text
        style={[
          styles.welcomeTitle,
          isCompact && styles.welcomeTitleCompact,
          isShort && styles.welcomeTitleShort,
        ]}
      >
        👋 Welcome! This is the tutorial
      </Text>
      <Text style={[styles.welcomeSub, isShort && styles.welcomeSubShort]}>
        Follow the hand to learn Regular, Daily Blitz, Settings & Multiplayer
      </Text>
    </View>
  );
}

/**
 * Compact pill bar placed right next to the `Grid` toggle on desktop web game screens.
 */
export function OnboardingGridRowBar({
  currentScreen,
  isDailyGame,
  onExitToHome,
}: {
  currentScreen: string;
  isDailyGame: boolean;
  onExitToHome?: () => void;
}) {
  const { active, step, canGoNext, exitAndPause, skipTutorial } = useOnboarding();
  const [leavePrompt, setLeavePrompt] = useState<'skip' | 'exit' | null>(null);
  if (!active || step === 6) return null;
  const meta = ONBOARDING_STEPS[step];
  const captionText = captionFor(step, canGoNext, currentScreen, isDailyGame, meta.title);

  return (
    <View pointerEvents="box-none" style={styles.gridRowWrap}>
      <View style={styles.gridRowBar}>
        <Text numberOfLines={1} style={styles.gridRowCaption}>
          {captionText}
        </Text>
        <View style={styles.navBtns}>
          <Text style={styles.stepNum}>
            {step + 1}/{ONBOARDING_STEP_COUNT}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip Tutorial"
            onPress={() => setLeavePrompt('skip')}
            hitSlop={6}
            style={styles.skipPill}
          >
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit tutorial and pause"
            onPress={() => setLeavePrompt('exit')}
            hitSlop={6}
            style={styles.exitPill}
          >
            <Text style={styles.exitText}>Exit</Text>
          </Pressable>
        </View>
      </View>
      <LeaveConfirm
        visible={leavePrompt !== null}
        detail={
          leavePrompt === 'skip'
            ? 'Skip the rest of the tutorial?'
            : 'Leave the tutorial? You can resume later from Home.'
        }
        onLeave={() => {
          const action = leavePrompt;
          setLeavePrompt(null);
          if (action === 'skip') skipTutorial();
          else if (action === 'exit') {
            if (onExitToHome) onExitToHome();
            else exitAndPause();
          }
        }}
        onCancel={() => setLeavePrompt(null)}
      />
    </View>
  );
}

/**
 * Highlights the active tutorial target with a pulsing glow ring and pointing hand,
 * and blocks taps outside the target with a popup message so users follow the tutorial
 * (or use Skip / Exit in the tutorial bar).
 */
export function OnboardingPointers({
  currentScreen,
  isDailyGame,
  multiplayerSubStep = '1v1',
}: PointerProps) {
  const { width, height } = useWindowDimensions();
  const { active, step, targetRects, measureAllTargets } = useOnboarding();
  const layerRef = useRef<View>(null);
  const [layerBox, setLayerBox] = useState<{ x: number; y: number; w: number; h: number; ready: boolean }>({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    ready: false,
  });
  const [blockedNotice, setBlockedNotice] = useState(false);

  const measureLayer = () => {
    layerRef.current?.measureInWindow?.((lx, ly, lw, lh) => {
      if (Number.isFinite(lx) && Number.isFinite(ly) && lw > 0 && lh > 0) {
        setLayerBox((prev) =>
          prev.ready &&
          Math.abs(prev.x - lx) < 1 &&
          Math.abs(prev.y - ly) < 1 &&
          Math.abs(prev.w - lw) < 1 &&
          Math.abs(prev.h - lh) < 1
            ? prev
            : { x: lx, y: ly, w: lw, h: lh, ready: true },
        );
      }
    });
  };

  useEffect(() => {
    if (!active) return;
    const timers = [
      setTimeout(() => {
        measureLayer();
        measureAllTargets();
      }, 60),
      setTimeout(() => {
        measureLayer();
        measureAllTargets();
      }, 260),
      setTimeout(() => {
        measureLayer();
        measureAllTargets();
      }, 600),
      setTimeout(() => {
        measureLayer();
        measureAllTargets();
      }, 960),
    ];
    return () => {
      timers.forEach((t) => clearTimeout(t));
    };
  }, [active, currentScreen, height, isDailyGame, measureAllTargets, multiplayerSubStep, step, width]);

  const blockedPopup = (
    <Modal visible={blockedNotice} transparent animationType="none" onRequestClose={() => setBlockedNotice(false)}>
      <View style={styles.blockedVeil}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close tutorial message"
          sfx="none"
          onPress={() => setBlockedNotice(false)}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.blockedCard}>
          <Text style={styles.blockedTitle}>Tutorial active</Text>
          <Text style={styles.blockedBody}>
            Follow the pointing hand to continue, or tap Skip / Exit in the tutorial bar.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setBlockedNotice(false)}
            style={styles.blockedBtn}
          >
            <Text style={styles.blockedBtnText}>OK</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );

  if (!active) return null;

  const isDesktop = width >= 768;
  const isShort = height < 520;
  const activeTargetId = activeSpotlightFor(step, currentScreen, multiplayerSubStep);
  const rawSpotlightRect = activeTargetId ? targetRects[activeTargetId] ?? null : null;

  // During Welcome (0) and Done (6), block stray taps inside the app viewport and show the popup message.
  // Skip / Exit stay outside this layer in OnboardingBar and remain always clickable.
  if (step === 0 || step === 6) {
    return (
      <View ref={layerRef} onLayout={measureLayer} pointerEvents="box-none" style={styles.pointersLayer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutorial active — use Skip or Exit to stop"
          sfx="none"
          onPress={() => setBlockedNotice(true)}
          style={StyleSheet.absoluteFill}
        />
        {blockedPopup}
      </View>
    );
  }

  if (!rawSpotlightRect) return null;

  const layerW = layerBox.ready ? layerBox.w : width;
  const layerH = layerBox.ready ? layerBox.h : height;
  const spotlightRect: OnboardingRect = {
    x: rawSpotlightRect.x - (layerBox.ready ? layerBox.x : 0),
    y: rawSpotlightRect.y - (layerBox.ready ? layerBox.y : 0),
    width: rawSpotlightRect.width,
    height: rawSpotlightRect.height,
  };
  const holePad = 12;
  const holeLeft = Math.max(0, Math.min(layerW, spotlightRect.x - holePad));
  const holeTop = Math.max(0, Math.min(layerH, spotlightRect.y - holePad));
  const holeRight = Math.max(holeLeft, Math.min(layerW, spotlightRect.x + spotlightRect.width + holePad));
  const holeBottom = Math.max(holeTop, Math.min(layerH, spotlightRect.y + spotlightRect.height + holePad));
  const holeHeight = Math.max(0, holeBottom - holeTop);
  const rightWidth = Math.max(0, layerW - holeRight);
  const showBlockers =
    layerBox.ready &&
    holeBottom > holeTop &&
    holeRight > holeLeft &&
    spotlightRect.width > 0 &&
    spotlightRect.height > 0;

  const roomRight = layerW - (spotlightRect.x + spotlightRect.width);
  const roomLeft = spotlightRect.x;
  const useSidePointer =
    (isDesktop && activeTargetId === 'settings-tab') || isShort;

  const sideW = isShort ? 58 : 82;
  const sideH = isShort ? 40 : 54;
  const vertW = isShort ? 48 : 66;
  const vertH = isShort ? 56 : 86;

  let pointerDirection: 'up' | 'down' | 'left' | 'right' = 'up';
  let pointerStyle: { left: number; top: number };

  if (isDesktop && activeTargetId === 'settings-tab') {
    pointerDirection = 'left';
    pointerStyle = {
      left: Math.max(8, Math.min(layerW - sideW - 8, spotlightRect.x + spotlightRect.width + 8)),
      top: Math.max(8, Math.min(layerH - sideH - 8, spotlightRect.y + spotlightRect.height / 2 - sideH / 2)),
    };
  } else if (activeTargetId === 'settings-theme') {
    if (roomRight >= sideW + 12) {
      pointerDirection = 'left';
      pointerStyle = {
        left: Math.max(8, Math.min(layerW - sideW - 8, spotlightRect.x + spotlightRect.width + 8)),
        top: Math.max(8, Math.min(layerH - sideH - 8, spotlightRect.y + spotlightRect.height / 2 - sideH / 2)),
      };
    } else {
      pointerDirection = 'down';
      pointerStyle = {
        left: Math.max(8, Math.min(layerW - vertW - 8, spotlightRect.x + spotlightRect.width / 2 - vertW / 2)),
        top: Math.max(8, Math.min(layerH - vertH - 8, spotlightRect.y - vertH - 4)),
      };
    }
  } else if (useSidePointer) {
    if (roomRight >= roomLeft && roomRight >= sideW + 10) {
      pointerDirection = 'left';
      pointerStyle = {
        left: Math.max(8, Math.min(layerW - sideW - 8, spotlightRect.x + spotlightRect.width + 8)),
        top: Math.max(8, Math.min(layerH - sideH - 8, spotlightRect.y + spotlightRect.height / 2 - sideH / 2)),
      };
    } else {
      pointerDirection = 'right';
      pointerStyle = {
        left: Math.max(8, Math.min(layerW - sideW - 8, spotlightRect.x - sideW - 8)),
        top: Math.max(8, Math.min(layerH - sideH - 8, spotlightRect.y + spotlightRect.height / 2 - sideH / 2)),
      };
    }
  } else if (spotlightRect.y > layerH * 0.55) {
    pointerDirection = 'down';
    pointerStyle = {
      left: Math.max(8, Math.min(layerW - vertW - 8, spotlightRect.x + spotlightRect.width / 2 - vertW / 2)),
      top: Math.max(8, Math.min(layerH - vertH - 8, spotlightRect.y - vertH - 4)),
    };
  } else {
    pointerDirection = 'up';
    pointerStyle = {
      left: Math.max(8, Math.min(layerW - vertW - 8, spotlightRect.x + spotlightRect.width / 2 - vertW / 2)),
      top: Math.max(8, Math.min(layerH - vertH - 8, spotlightRect.y + spotlightRect.height + 6)),
    };
  }

  const hideGlowFrame = activeTargetId === 'settings-theme';

  return (
    <View ref={layerRef} onLayout={measureLayer} pointerEvents="box-none" style={styles.pointersLayer}>
      {/* Only mount blockers after the container window offset is verified so the target button stays clickable. */}
      {showBlockers ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutorial active — follow the hand"
            sfx="none"
            onPress={() => setBlockedNotice(true)}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, height: holeTop }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutorial active — follow the hand"
            sfx="none"
            onPress={() => setBlockedNotice(true)}
            style={{ position: 'absolute', left: 0, right: 0, top: holeBottom, bottom: 0 }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutorial active — follow the hand"
            sfx="none"
            onPress={() => setBlockedNotice(true)}
            style={{ position: 'absolute', left: 0, top: holeTop, width: holeLeft, height: holeHeight }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutorial active — follow the hand"
            sfx="none"
            onPress={() => setBlockedNotice(true)}
            style={{ position: 'absolute', left: holeRight, top: holeTop, width: rightWidth, height: holeHeight }}
          />
        </>
      ) : null}
      {hideGlowFrame ? null : <GlowFrame rect={spotlightRect} />}
      <View pointerEvents="none" style={[styles.pointerWrap, pointerStyle]}>
        <AnimatedHandPointer direction={pointerDirection} large={!isShort} compact={isShort} />
      </View>
      {blockedPopup}
    </View>
  );
}

/** Backwards-compatible wrapper if anything imports OnboardingOverlay directly. */
export function OnboardingOverlay(props: Props) {
  return (
    <>
      <OnboardingBar {...props} />
      <OnboardingPointers currentScreen={props.currentScreen} isDailyGame={props.isDailyGame} />
    </>
  );
}

const styles = StyleSheet.create({
  barRoot: {
    width: '100%',
    flexShrink: 0,
    backgroundColor: '#111827',
    zIndex: 120,
    elevation: 120,
  },
  barRootTop: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  barRootBottom: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  welcomeHero: {
    width: '100%',
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
  },
  welcomeHeroShort: {
    gap: 3,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  welcomeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.58)',
  },
  welcomeBadgeText: {
    color: '#FDE68A',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  welcomeTitle: {
    color: '#FFFDF8',
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  welcomeTitleCompact: {
    fontSize: 20,
  },
  welcomeTitleShort: {
    fontSize: 16,
  },
  welcomeSub: {
    color: 'rgba(255,253,248,0.82)',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  welcomeSubShort: {
    fontSize: 11.5,
  },
  barInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  barStacked: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  barShort: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    gap: 6,
  },
  captionText: {
    color: '#FFFDF8',
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  captionInline: {
    flex: 1,
    textAlign: 'left',
  },
  captionTextShort: {
    fontSize: 11.5,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    flexShrink: 0,
    gap: 6,
  },
  controlsRowShort: {
    flexWrap: 'nowrap',
    gap: 5,
  },
  dotsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  dotDone: {
    backgroundColor: '#FF7A59',
  },
  dotCurrent: {
    width: 11,
    backgroundColor: '#FBBF24',
  },
  dotPending: {
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  stepNum: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 10.5,
    fontWeight: '800',
    marginLeft: 3,
  },
  navBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 5,
  },
  nextHintWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  skipPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.58)',
  },
  skipText: {
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '800',
  },
  exitPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.42)',
  },
  exitText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  autoTrack: {
    width: '100%',
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  autoFill: {
    height: 3,
    backgroundColor: '#FBBF24',
  },
  gridRowWrap: {
    position: 'absolute',
    left: 78,
    right: 10,
    bottom: 6,
    zIndex: 25,
    elevation: 25,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  gridRowBar: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  gridRowCaption: {
    color: '#FFFDF8',
    fontSize: 12,
    fontWeight: '800',
    flexShrink: 1,
  },
  prevPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  prevText: {
    color: '#FFFDF8',
    fontSize: 12,
    fontWeight: '800',
  },
  nextPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FF5A3C',
  },
  nextText: {
    color: '#FFFDF8',
    fontSize: 12,
    fontWeight: '900',
  },
  pillShort: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pillTextShort: {
    fontSize: 11,
  },
  disabled: {
    opacity: 0.38,
  },
  pointersLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 110,
    elevation: 110,
  },
  glowBorder: {
    position: 'absolute',
    borderRadius: 20,
    borderWidth: 3.5,
    borderColor: '#FF8A65',
    backgroundColor: 'transparent',
    shadowColor: '#FF5A3C',
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  pointerWrap: {
    position: 'absolute',
    zIndex: 115,
    overflow: 'visible',
  },
  handGlyph: {
    fontSize: 28,
    lineHeight: 38,
    includeFontPadding: true,
    textAlign: 'center',
  },
  handGlyphLarge: {
    fontSize: 34,
    lineHeight: 46,
  },
  handGlyphCompact: {
    fontSize: 20,
    lineHeight: 28,
  },
  blockedVeil: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  blockedCard: {
    width: '100%',
    maxWidth: 330,
    borderRadius: 22,
    backgroundColor: '#FFFDF8',
    padding: 20,
    gap: 10,
    alignItems: 'center',
  },
  blockedTitle: {
    color: '#111827',
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  blockedBody: {
    color: '#4B5563',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'center',
  },
  blockedBtn: {
    marginTop: 4,
    minWidth: 120,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 999,
    backgroundColor: '#FF5A3C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockedBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
