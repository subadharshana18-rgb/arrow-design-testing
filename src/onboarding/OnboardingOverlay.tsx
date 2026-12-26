import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { SfxPressable as Pressable } from '../components/SfxPressable';
import { useOnboarding } from './context';
import { ONBOARDING_STEPS } from './steps';
import {
  ONBOARDING_STEP_COUNT,
  type OnboardingRect,
  type OnboardingTargetId,
} from './types';

const nativeDriver = Platform.OS !== 'web';
const SPOTLIGHT_PAD = 6;
const SCRIM_COLOR = 'rgba(9, 12, 24, 0.56)';

type Props = {
  currentScreen: string;
  isDailyGame: boolean;
  onFinishHome: () => void;
  onStartPlaying: () => void;
};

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
          duration: 540,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: nativeDriver,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: 540,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: nativeDriver,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);

  const translateX =
    direction === 'left'
      ? bob.interpolate({ inputRange: [0, 1], outputRange: [8, -8] })
      : direction === 'right'
        ? bob.interpolate({ inputRange: [0, 1], outputRange: [-8, 8] })
        : 0;
  const translateY =
    direction === 'up'
      ? bob.interpolate({ inputRange: [0, 1], outputRange: [8, -8] })
      : direction === 'down'
        ? bob.interpolate({ inputRange: [0, 1], outputRange: [-8, 8] })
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
        gap: direction === 'left' || direction === 'right' ? 2 : 0,
        transform: [{ translateX }, { translateY }],
      }}
    >
      <DirectionalArrowSvg direction={direction} large={large && !compact} compact={compact} />
      <Text style={[styles.handGlyph, large && !compact && styles.handGlyphLarge, compact && styles.handGlyphCompact]}>{glyph}</Text>
    </Animated.View>
  );
}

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
    direction === 'up' ? '0deg' : direction === 'right' ? '90deg' : direction === 'down' ? '180deg' : '270deg';
  const w = compact ? 18 : large ? 34 : 26;
  const h = compact ? 15 : large ? 28 : 22;
  return (
    <View style={{ transform: [{ rotate: rotation }], marginBottom: -4 }}>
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
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }) }],
        },
      ]}
    />
  );
}

function SpotlightCutout({
  rect,
  screenW,
  screenH,
}: {
  rect: OnboardingRect;
  screenW: number;
  screenH: number;
}) {
  const left = Math.max(0, rect.x - SPOTLIGHT_PAD);
  const top = Math.max(0, rect.y - SPOTLIGHT_PAD);
  const right = Math.min(screenW, rect.x + rect.width + SPOTLIGHT_PAD);
  const bottom = Math.min(screenH, rect.y + rect.height + SPOTLIGHT_PAD);

  return (
    <>
      <View pointerEvents="auto" style={[styles.scrimPiece, { left: 0, top: 0, width: screenW, height: top }]} />
      <View
        pointerEvents="auto"
        style={[styles.scrimPiece, { left: 0, top, width: left, height: Math.max(0, bottom - top) }]}
      />
      <View
        pointerEvents="auto"
        style={[
          styles.scrimPiece,
          { left: right, top, width: Math.max(0, screenW - right), height: Math.max(0, bottom - top) },
        ]}
      />
      <View
        pointerEvents="auto"
        style={[
          styles.scrimPiece,
          { left: 0, top: bottom, width: screenW, height: Math.max(0, screenH - bottom) },
        ]}
      />
      <GlowFrame rect={rect} />
    </>
  );
}

export function OnboardingOverlay({
  currentScreen,
  isDailyGame,
  onFinishHome,
  onStartPlaying,
}: Props) {
  const { width, height } = useWindowDimensions();
  const {
    active,
    step,
    canGoNext,
    targetRects,
    measureAllTargets,
    nextStep,
    prevStep,
    exitAndPause,
    skipTutorial,
  } = useOnboarding();

  useEffect(() => {
    if (!active) return;
    const timers = [
      setTimeout(measureAllTargets, 60),
      setTimeout(measureAllTargets, 280),
      setTimeout(measureAllTargets, 620),
      setTimeout(measureAllTargets, 980),
    ];
    return () => {
      timers.forEach((t) => clearTimeout(t));
    };
  }, [active, currentScreen, height, isDailyGame, measureAllTargets, step, width]);

  if (!active) return null;

  const meta = ONBOARDING_STEPS[step];
  const isCompact = width < 520;
  const isShort = height < 520;
  const isDesktop = width >= 768;

  let activeTargetId: OnboardingTargetId | null = null;
  if (step === 1 && currentScreen === 'home') activeTargetId = 'home-play';
  else if (step === 4 && currentScreen !== 'settings') activeTargetId = 'settings-tab';
  else if (step === 5 && currentScreen === 'home') activeTargetId = 'multiplayer-button';

  const spotlightRect = activeTargetId ? targetRects[activeTargetId] ?? null : null;
  const isThemeStage = step === 2 || step === 3;
  const isInsideRegularGame = step === 1 && currentScreen === 'game' && !isDailyGame;
  const isInsideSettings = step === 4 && currentScreen === 'settings';
  const isInsideMultiplayer = step === 5 && currentScreen === 'multiplayer';

  const roomRight = spotlightRect ? width - (spotlightRect.x + spotlightRect.width) : 0;
  const useSidePointer =
    Boolean(spotlightRect) &&
    ((isDesktop && activeTargetId === 'settings-tab') || isShort);

  const pointerDirection: 'up' | 'down' | 'left' | 'right' = spotlightRect
    ? isDesktop && activeTargetId === 'settings-tab'
      ? 'left'
      : useSidePointer
        ? roomRight >= 64
          ? 'left'
          : 'right'
        : spotlightRect.y > height * 0.55
          ? 'down'
          : 'up'
    : 'up';

  // Position animated hand pointer right beside the spotlighted real button.
  let pointerStyle: { left: number; top: number } | null = null;
  if (spotlightRect) {
    if (isDesktop && activeTargetId === 'settings-tab') {
      pointerStyle = {
        left: spotlightRect.x + spotlightRect.width + 12,
        top: spotlightRect.y + spotlightRect.height / 2 - (isShort ? 20 : 28),
      };
    } else if (useSidePointer) {
      pointerStyle =
        roomRight >= 64
          ? {
              left: Math.min(width - 48, spotlightRect.x + spotlightRect.width + 8),
              top: Math.max(4, Math.min(height - 56, spotlightRect.y + spotlightRect.height / 2 - 20)),
            }
          : {
              left: Math.max(4, spotlightRect.x - 48),
              top: Math.max(4, Math.min(height - 56, spotlightRect.y + spotlightRect.height / 2 - 20)),
            };
    } else if (spotlightRect.y > height * 0.55) {
      pointerStyle = {
        left: Math.max(10, Math.min(width - 60, spotlightRect.x + spotlightRect.width / 2 - 22)),
        top: Math.max(8, spotlightRect.y - 76),
      };
    } else {
      pointerStyle = {
        left: Math.max(10, Math.min(width - 60, spotlightRect.x + spotlightRect.width / 2 - 22)),
        top: Math.min(height - 76, spotlightRect.y + spotlightRect.height + 10),
      };
    }
  }

  // Exact 1-5 guided sequence:
  // 1. Regular -> 2. Stranger Things -> 3. Festival -> 4. Settings -> 5. Multiplayer
  let captionText = meta.title;
  if (step === 0) captionText = 'Welcome to The Dual Dart — tap Next to start';
  else if (step === 1 && !isInsideRegularGame) captionText = '1/5 Regular Game · tap the glowing Play button';
  else if (isInsideRegularGame) captionText = '1/5 Regular Game · follow the tapping hand to clear Level 1';
  else if (step === 2)
    captionText = canGoNext
      ? '2/5 Stranger Things — keep tapping or tap Next'
      : '2/5 Stranger Things · follow the tapping hand';
  else if (step === 3)
    captionText = canGoNext
      ? '3/5 Festival — keep tapping or tap Next'
      : '3/5 Festival · follow the tapping hand';
  else if (step === 4 && !isInsideSettings) captionText = '4/5 Settings · tap the glowing Settings tab';
  else if (isInsideSettings)
    captionText = '4/5 Settings · explore your options — tap Next for Multiplayer';
  else if (step === 5 && !isInsideMultiplayer) captionText = '5/5 Multiplayer · tap the glowing Multiplayer button';
  else if (isInsideMultiplayer) {
    captionText = '5/5 Multiplayer · Two player includes Add Friend — tap Next';
  } else if (step === 6) captionText = 'All done! Tap Start Playing or Finish Tutorial';

  // Strictly ONE hand on screen at a time: only show the Next hand when no spotlight hand is showing.
  const showNextArrow =
    !spotlightRect &&
    (step === 0 ||
      step === 6 ||
      isInsideSettings ||
      isInsideMultiplayer ||
      ((step === 2 || step === 3) && canGoNext));

  const captionTop = isShort
    ? 6
    : spotlightRect && spotlightRect.y < height * 0.35
      ? Math.min(height - 160, spotlightRect.y + spotlightRect.height + 78)
      : isThemeStage || isInsideRegularGame
        ? isCompact
          ? 74
          : 64
        : isDesktop
          ? 22
          : 54;

  const bottomOffset = isShort
    ? 6
    : isInsideSettings && !isDesktop
      ? 86
      : isCompact
        ? 12
        : 18;

  return (
    <View pointerEvents="box-none" style={styles.root}>
      {/* Spotlight cutout only when guiding the user to click a specific real button */}
      {spotlightRect ? (
        <SpotlightCutout rect={spotlightRect} screenW={width} screenH={height} />
      ) : null}

      {/* Animated hand pointer & directional arrow on spotlighted buttons */}
      {pointerStyle ? (
        <View pointerEvents="none" style={[styles.pointerWrap, pointerStyle]}>
          <AnimatedHandPointer direction={pointerDirection} large={!isShort} compact={isShort} />
        </View>
      ) : null}

      {/* Single floating caption pill (no heavy enclosing box) */}
      <View
        pointerEvents="none"
        style={[
          styles.captionHost,
          { top: captionTop, paddingHorizontal: isCompact || isShort ? 10 : 24 },
        ]}
      >
        <View
          style={[
            styles.captionPill,
            step === 0 && !isShort && styles.welcomePill,
            isShort && styles.captionPillShort,
          ]}
        >
          {step === 0 && !isShort ? <Text style={styles.welcomeWave}>👋</Text> : null}
          <Text
            numberOfLines={isShort ? 1 : undefined}
            style={[
              styles.captionText,
              (isCompact || isShort) && { fontSize: isShort ? 11.5 : 12.5 },
            ]}
          >
            {captionText}
          </Text>
        </View>
      </View>

      {/* Bottom floating controls — compact pill strip */}
      <View
        pointerEvents="box-none"
        style={[styles.bottomDock, { bottom: bottomOffset, paddingHorizontal: isCompact || isShort ? 8 : 20 }]}
      >
        {/* Slim step navigation pill */}
        <View style={[styles.controlBar, isShort && styles.controlBarShort]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip Tutorial"
            onPress={skipTutorial}
            hitSlop={8}
            style={styles.ghostPill}
          >
            <Text style={styles.ghostText}>Skip</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit tutorial and pause"
            onPress={exitAndPause}
            hitSlop={8}
            style={styles.ghostPill}
          >
            <Text style={styles.ghostText}>Exit</Text>
          </Pressable>

          <View style={styles.dotsWrap}>
            {ONBOARDING_STEPS.map((entry) => (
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
            <Text style={styles.stepNum}>
              {step + 1}/{ONBOARDING_STEP_COUNT}
            </Text>
          </View>

          {step === 6 ? (
            <View style={styles.finishBtns}>
              <Pressable accessibilityRole="button" onPress={onFinishHome} style={styles.prevPill}>
                <Text style={styles.prevText}>Finish Tutorial</Text>
              </Pressable>
              <View style={styles.anchoredBtnWrap}>
                {showNextArrow ? (
                  <View
                    pointerEvents="none"
                    style={isShort ? styles.anchoredHandSide : styles.anchoredHand}
                  >
                    <AnimatedHandPointer
                      direction={isShort ? 'left' : 'down'}
                      compact={isShort}
                    />
                  </View>
                ) : null}
                <Pressable accessibilityRole="button" onPress={onStartPlaying} style={[styles.nextPill, isShort && styles.pillShort]}>
                  <Text style={[styles.nextText, isShort && styles.pillTextShort]}>Start Playing</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.navBtns}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous"
                accessibilityState={{ disabled: step === 0 }}
                disabled={step === 0}
                onPress={prevStep}
                style={[styles.prevPill, isShort && styles.pillShort, step === 0 && styles.disabled]}
              >
                <Text style={[styles.prevText, isShort && styles.pillTextShort]}>←</Text>
              </Pressable>
              <View style={styles.anchoredBtnWrap}>
                {showNextArrow ? (
                  <View
                    pointerEvents="none"
                    style={isShort ? styles.anchoredHandSide : styles.anchoredHand}
                  >
                    <AnimatedHandPointer
                      direction={isShort ? 'left' : 'down'}
                      compact={isShort}
                    />
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next"
                  accessibilityState={{ disabled: !canGoNext }}
                  disabled={!canGoNext}
                  onPress={nextStep}
                  style={[styles.nextPill, isShort && styles.pillShort, !canGoNext && styles.disabled]}
                >
                  <Text style={[styles.nextText, isShort && styles.pillTextShort]}>Next →</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 100,
  },
  scrimPiece: {
    position: 'absolute',
    backgroundColor: SCRIM_COLOR,
  },
  glowBorder: {
    position: 'absolute',
    borderRadius: 24,
    borderWidth: 3.5,
    borderColor: '#FF8A65',
    backgroundColor: 'transparent',
    shadowColor: '#FF5A3C',
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  pointerWrap: {
    position: 'absolute',
    zIndex: 108,
  },
  boardHandWrap: {
    position: 'absolute',
    zIndex: 108,
  },
  handGlyph: {
    fontSize: 28,
    textAlign: 'center',
  },
  handGlyphLarge: {
    fontSize: 38,
  },
  handGlyphCompact: {
    fontSize: 20,
  },
  captionHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 109,
  },
  captionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 560,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(17, 24, 39, 0.86)',
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  welcomePill: {
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  welcomeWave: {
    fontSize: 18,
  },
  captionText: {
    color: '#FFFDF8',
    fontSize: 13.5,
    fontWeight: '800',
    textAlign: 'center',
    flexShrink: 1,
  },
  anchoredBtnWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  anchoredHand: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 120,
  },
  anchoredHandSide: {
    position: 'absolute',
    left: '100%',
    marginLeft: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 120,
  },
  captionPillShort: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    maxWidth: '92%',
  },
  controlBarShort: {
    flexWrap: 'nowrap',
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 5,
  },
  pillShort: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillTextShort: {
    fontSize: 11.5,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 8,
    zIndex: 110,
  },
  dockArrow: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: -4,
  },
  nextArrowOffset: {
    marginLeft: 168,
  },
  inlineChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  mpPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(17,24,39,0.82)',
  },
  mpPillActive: {
    backgroundColor: '#FBBF24',
    borderColor: '#FBBF24',
  },
  mpPillRead: {
    borderColor: '#34D399',
  },
  mpPillText: {
    color: '#FFFDF8',
    fontSize: 12.5,
    fontWeight: '800',
  },
  controlBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(17, 24, 39, 0.88)',
    shadowColor: '#000',
    shadowOpacity: 0.32,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 16,
  },
  dotsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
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
    width: 12,
    backgroundColor: '#FBBF24',
  },
  dotPending: {
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  stepNum: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 4,
  },
  navBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  finishBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ghostPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  ghostText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '700',
  },
  prevPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  prevText: {
    color: '#FFFDF8',
    fontSize: 12.5,
    fontWeight: '800',
  },
  nextPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FF5A3C',
  },
  nextText: {
    color: '#FFFDF8',
    fontSize: 12.5,
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.38,
  },
});
