import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { HolidayTheme } from '../progress';

type Decoration = {
  emoji: string;
  edge: 'left' | 'right';
  x: number;
  vertical: 'top' | 'bottom';
  y: number;
  delay: number;
};

const CHRISTMAS_DECORATIONS: Decoration[] = [
  { emoji: '🎄', edge: 'left', x: 8, vertical: 'top', y: 112, delay: 0 },
  { emoji: '🎅', edge: 'right', x: 8, vertical: 'top', y: 188, delay: 420 },
  { emoji: '🎁', edge: 'left', x: 8, vertical: 'bottom', y: 128, delay: 860 },
  { emoji: '🍰', edge: 'right', x: 8, vertical: 'bottom', y: 204, delay: 260 },
  { emoji: '🎇', edge: 'right', x: 8, vertical: 'top', y: 300, delay: 680 },
];

const NEW_YEAR_DECORATIONS: Decoration[] = [
  { emoji: '🎆', edge: 'left', x: 8, vertical: 'top', y: 112, delay: 0 },
  { emoji: '🎇', edge: 'right', x: 8, vertical: 'top', y: 188, delay: 420 },
  { emoji: '🎂', edge: 'left', x: 8, vertical: 'bottom', y: 128, delay: 860 },
  { emoji: '🎁', edge: 'right', x: 8, vertical: 'bottom', y: 204, delay: 260 },
  { emoji: '🥂', edge: 'right', x: 8, vertical: 'top', y: 300, delay: 680 },
];

const nativeDriver = Platform.OS !== 'web';

const LIGHT_COLORS = {
  christmas: ['#C8333F', '#1C8B58', '#F2C14E', '#F5F0DC'],
  newYear: ['#F2C14E', '#E987CE', '#76D7E5', '#FFFFFF'],
} as const;

function Snowflake({
  index,
  width,
  height,
}: {
  index: number;
  width: number;
  height: number;
}) {
  const [fall] = useState(() => new Animated.Value(0));
  const duration = 6_800 + ((index * 1_139) % 5_700);
  const delay = (index * 337) % 4_800;
  const left = Math.round(width * (((index * 47 + 13) % 97) / 100));
  const size = 3 + (index % 3);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(fall, {
        toValue: 1,
        duration,
        delay,
        useNativeDriver: nativeDriver,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [delay, duration, fall]);

  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-24, height + 24],
  });
  const translateX = fall.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, index % 2 === 0 ? 11 : -11, 0],
  });
  const opacity = fall.interpolate({
    inputRange: [0, 0.12, 0.88, 1],
    outputRange: [0, 0.78, 0.78, 0],
  });

  return (
    <Animated.View
      style={[
        styles.snowflake,
        {
          left,
          width: size,
          height: size,
          borderRadius: size / 2,
          opacity,
          transform: [{ translateX }, { translateY }],
        },
      ]}
    />
  );
}

function FloatingDecoration({
  decoration,
  index,
  width,
  height,
}: {
  decoration: Decoration;
  index: number;
  width: number;
  height: number;
}) {
  const [float] = useState(() => new Animated.Value(0));
  const duration = 2_500 + index * 190;
  const offset = decoration.edge === 'left' ? decoration.x : width - decoration.x - 30;
  const verticalOffset =
    decoration.vertical === 'top'
      ? decoration.y
      : Math.max(12, height - decoration.y - 30);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay(decoration.delay),
        Animated.timing(float, {
          toValue: 1,
          duration,
          useNativeDriver: nativeDriver,
        }),
        Animated.timing(float, {
          toValue: 0,
          duration,
          useNativeDriver: nativeDriver,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [decoration.delay, duration, float]);

  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -7] });
  const scale = float.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.04] });
  const edgeStyle = decoration.edge === 'left' ? { left: offset } : { right: width - offset - 30 };
  const verticalStyle = decoration.vertical === 'top' ? { top: verticalOffset } : { bottom: height - verticalOffset - 30 };

  return (
    <Animated.Text
      accessible={false}
      style={[
        styles.decoration,
        edgeStyle,
        verticalStyle,
        {
          opacity: 0.7,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      {decoration.emoji}
    </Animated.Text>
  );
}

export function SeasonalEffects({ theme }: { theme: HolidayTheme }) {
  const { width, height } = useWindowDimensions();

  if (theme === 'off') return null;

  const decorations = theme === 'christmas' ? CHRISTMAS_DECORATIONS : NEW_YEAR_DECORATIONS;
  const lights = LIGHT_COLORS[theme];
  const snowCount = width >= 768 ? 26 : 18;

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.overlay, { pointerEvents: 'none' }]}
    >
      <View style={styles.lights}>
        {Array.from({ length: 14 }, (_, index) => (
          <View
            key={index}
            style={[styles.light, { backgroundColor: lights[index % lights.length] }]}
          />
        ))}
      </View>
      {Array.from({ length: snowCount }, (_, index) => (
        <Snowflake key={`snow-${index}`} index={index} width={width} height={height} />
      ))}
      {decorations.map((decoration, index) => (
        <FloatingDecoration
          key={`${theme}-${decoration.emoji}`}
          decoration={decoration}
          index={index}
          width={width}
          height={height}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, overflow: 'hidden', zIndex: 2 },
  lights: {
    position: 'absolute',
    top: 3,
    left: 12,
    right: 12,
    height: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  light: { width: 5, height: 5, borderRadius: 3, opacity: 0.86 },
  snowflake: { position: 'absolute', top: 0, backgroundColor: '#FFFFFF' },
  decoration: {
    position: 'absolute',
    width: 30,
    height: 30,
    fontSize: 24,
    textAlign: 'center',
  },
});
