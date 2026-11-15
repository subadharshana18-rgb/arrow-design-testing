import { useEffect, useState } from 'react';
import { Animated, Modal, Platform, StyleSheet, View } from 'react-native';

import { colors, SOLO_HEARTS } from '../theme';

const nativeDriver = Platform.OS !== 'web';

export function HeartMeter({
  hearts,
  impact,
  filledColor,
  emptyColor,
  size = 20,
  maxHearts = SOLO_HEARTS,
}: {
  hearts: number;
  impact?: { id: number; index: number } | null;
  filledColor: string;
  emptyColor: string;
  size?: number;
  maxHearts?: number;
}) {
  const [motion] = useState(() => new Animated.Value(0));
  const impactId = impact?.id;

  useEffect(() => {
    if (impactId == null) return;
    motion.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(motion, { toValue: 1, duration: 90, useNativeDriver: nativeDriver }),
      Animated.timing(motion, { toValue: -1, duration: 90, useNativeDriver: nativeDriver }),
      Animated.timing(motion, { toValue: 0.65, duration: 80, useNativeDriver: nativeDriver }),
      Animated.timing(motion, { toValue: 0, duration: 100, useNativeDriver: nativeDriver }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [impactId, motion]);

  const spacing = maxHearts > 3 ? Math.max(0, size * 0.08) : 2;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap' }}>
      {Array.from({ length: maxHearts }, (_, index) => {
        const isImpact = impact?.index === index;
        return (
          <Animated.Text
            key={index}
            style={{
              color: isImpact ? colors.accent : index < hearts ? filledColor : emptyColor,
              fontSize: size,
              fontWeight: '800',
              letterSpacing: spacing,
              ...(isImpact
                ? {
                    transform: [
                      { translateX: motion.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] }) },
                      { scale: motion.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.9, 1, 1.15] }) },
                    ],
                  }
                : {}),
            }}
          >
            {isImpact ? '💔' : index < hearts ? '♥' : '♡'}
          </Animated.Text>
        );
      })}
    </View>
  );
}

export function HeartBreakImpact({ inline = false }: { inline?: boolean } = {}) {
  const [scale] = useState(() => new Animated.Value(0.55));
  const [opacity] = useState(() => new Animated.Value(0));
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.15, duration: 150, useNativeDriver: nativeDriver }),
        Animated.timing(scale, { toValue: 1, duration: 100, useNativeDriver: nativeDriver }),
      ]),
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 90, useNativeDriver: nativeDriver }),
        Animated.delay(220),
        Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: nativeDriver }),
      ]),
    ]);
    animation.start(({ finished }) => {
      if (finished) setVisible(false);
    });
    return () => animation.stop();
  }, [opacity, scale]);

  if (!visible) return null;

  const impact = (
    <Animated.Text
      accessibilityLabel="Heart broken"
      style={{
        opacity,
        fontSize: 76,
        textShadowColor: 'rgba(0,0,0,0.28)',
        textShadowRadius: 8,
        textShadowOffset: { width: 0, height: 3 },
        transform: [{ scale }],
      }}
    >
      💔
    </Animated.Text>
  );

  if (inline) {
    return <View pointerEvents="none" style={styles.heartBreakInline}>{impact}</View>;
  }

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => setVisible(false)}>
      <View pointerEvents="none" style={styles.heartBreakScreen}>{impact}</View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  heartBreakScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  heartBreakInline: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
  },
});
