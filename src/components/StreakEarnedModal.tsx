import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, StyleSheet, Text, View } from 'react-native';

import { playSfx } from '../audio/sfx';
import { SfxPressable as Pressable } from './SfxPressable';

export type StreakEarnedInfo = {
  streak: number;
  weekBonus: number;
};

type Props = {
  info: StreakEarnedInfo | null;
  onDismiss: () => void;
  blocking?: boolean;
  cardColor?: string;
  paperColor?: string;
  inkColor?: string;
  muteColor?: string;
  accentColor?: string;
};

/** Shows a short toast, or pauses level progression for the streak celebration. */
export function StreakEarnedModal({
  info,
  onDismiss,
  blocking = false,
  cardColor = '#FFFDF8',
  paperColor = '#F6F3EC',
  inkColor = '#16161A',
  muteColor = '#8D8A82',
  accentColor = '#FF5A3C',
}: Props) {
  const [progress] = useState(() => new Animated.Value(0));
  const dismissRef = useRef(onDismiss);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    const streak = info?.streak;
    if (streak == null) {
      progress.setValue(0);
      return;
    }

    if (blocking) {
      playSfx('start');
      const animation = Animated.spring(progress, {
        toValue: 1,
        useNativeDriver: true,
        speed: 15,
        bounciness: 14,
      });
      animation.start();
      return () => animation.stop();
    }

    const animation = Animated.sequence([
      Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 15, bounciness: 14 }),
      Animated.delay(1100),
      Animated.timing(progress, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => {
      if (finished) dismissRef.current();
    });
    return () => animation.stop();
  }, [blocking, info?.streak, progress]);

  const opacity = progress.interpolate({
    inputRange: [0, 0.18, 0.75, 1],
    outputRange: blocking ? [0, 1, 1, 1] : [0, 1, 1, 0],
  });
  const scale = progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.55, 1.18, 1] });
  const lift = progress.interpolate({ inputRange: [0, 1], outputRange: [12, -8] });

  if (blocking) {
    return (
      <Modal visible={Boolean(info)} transparent animationType="fade" onRequestClose={onDismiss}>
        <View style={styles.gateVeil}>
          {info ? (
            <View style={[styles.gateCard, { backgroundColor: cardColor }]}>
              <Text style={[styles.kicker, { color: accentColor }]}>STREAK UNLOCKED</Text>
              <Animated.View
                accessibilityLabel={`${info.streak} day streak`}
                style={[
                  styles.gateFlare,
                  {
                    opacity,
                    transform: [{ scale }],
                  },
                ]}
              >
                <Text style={styles.fire}>🔥</Text>
              </Animated.View>
              <Text style={[styles.gateCount, { color: inkColor }]}>{info.streak}</Text>
              <Text style={[styles.gateTitle, { color: inkColor }]}>day streak</Text>
              <Text style={[styles.gateMessage, { color: muteColor }]}>
                {info.streak === 1 ? 'Your streak has started. Keep it going!' : 'You showed up again. Keep your streak alive!'}
              </Text>
              {info.weekBonus > 0 ? (
                <Text style={[styles.gateBonus, { color: inkColor, backgroundColor: cardColor, borderColor: accentColor }]}>
                  Weekly reward · +{info.weekBonus} coins
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={onDismiss}
                style={[styles.gateButton, { backgroundColor: accentColor }]}
              >
                <Text style={[styles.gateButtonText, { color: paperColor }]}>
                  Continue
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    );
  }

  if (!info) return null;

  return (
    <View pointerEvents="none" style={styles.anchor}>
      <Animated.View
        accessibilityLabel={`${info.streak}`}
        style={[styles.flare, { backgroundColor: cardColor, opacity, transform: [{ translateY: lift }, { scale }] }]}
      >
        <Text style={styles.fire}>🔥</Text>
        <Text style={[styles.count, { color: inkColor }]}>{info.streak}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  gateVeil: {
    flex: 1,
    backgroundColor: 'rgba(10,12,22,0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  gateCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    padding: 26,
    alignItems: 'center',
  },
  kicker: { fontSize: 13, fontWeight: '900', letterSpacing: 2 },
  gateFlare: {
    width: 112,
    height: 112,
    borderRadius: 56,
    marginTop: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,107,53,0.12)',
  },
  gateCount: { fontSize: 68, lineHeight: 76, fontWeight: '900', marginTop: 2 },
  gateTitle: { fontSize: 20, fontWeight: '900' },
  gateMessage: { fontSize: 15, lineHeight: 22, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  gateBonus: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 16,
    fontSize: 14,
    fontWeight: '900',
  },
  gateButton: {
    alignSelf: 'stretch',
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  gateButtonText: { fontSize: 17, fontWeight: '900' },
  anchor: { position: 'absolute', top: '34%', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  flare: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF6B35',
    shadowOpacity: 0.35,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 5 },
    elevation: 12,
  },
  fire: { fontSize: 48, lineHeight: 54 },
  count: { fontSize: 24, lineHeight: 27, fontWeight: '900' },
});
