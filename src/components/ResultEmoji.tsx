import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text } from 'react-native';

const nativeDriver = Platform.OS !== 'web';

export function ResultEmoji({ won, active }: { won: boolean; active: boolean }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      progress.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 520,
          easing: Easing.out(Easing.quad),
          useNativeDriver: nativeDriver,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 520,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: nativeDriver,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [active, progress]);

  return (
    <Animated.Text
      accessibilityLabel={won ? 'Heart-eyes face' : 'Crying face'}
      style={{
        fontSize: 48,
        transform: [
          { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) },
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) },
        ],
      }}
    >
      {won ? '😍' : '😭'}
    </Animated.Text>
  );
}
