import { useEffect, useState } from 'react';
import { Animated, Modal, StyleSheet, Text, View } from 'react-native';

import { DAILY_CHALLENGE_COINS, DAILY_GIFT_COINS } from '../progress';
import { playSfx } from '../audio/sfx';
import { SfxPressable as Pressable } from './SfxPressable';

type Step = 'claim' | 'reward' | 'challenge' | 'complete';

type Props = {
  visible: boolean;
  claimAvailable: boolean;
  challengeComplete: boolean;
  palette: { paper: string; ink: string; mute: string; soft: string; acc: string; card: string };
  onClaim: () => boolean;
  onPlayChallenge: () => void;
  onDismiss: () => void;
};

export function DailyClaimFlow({
  visible,
  claimAvailable,
  challengeComplete,
  palette,
  onClaim,
  onPlayChallenge,
  onDismiss,
}: Props) {
  const [afterClaim, setAfterClaim] = useState<Exclude<Step, 'claim'> | null>(null);
  const [motion] = useState(() => new Animated.Value(0));
  const initialStep: Step = claimAvailable ? 'claim' : challengeComplete ? 'complete' : 'challenge';
  const step = visible ? afterClaim ?? initialStep : null;

  useEffect(() => {
    if (!step) {
      motion.setValue(0);
      return;
    }

    motion.setValue(0);
    const entrance = Animated.spring(motion, {
      toValue: 1,
      useNativeDriver: true,
      speed: 15,
      bounciness: 12,
    });

    if (step === 'reward') {
      playSfx('start');
      const animation = Animated.sequence([entrance, Animated.delay(1400)]);
      animation.start(({ finished }) => {
        if (finished) setAfterClaim(challengeComplete ? 'complete' : 'challenge');
      });
      return () => animation.stop();
    }

    if (step === 'claim' || step === 'challenge') playSfx('popup');
    entrance.start();
    return () => entrance.stop();
  }, [challengeComplete, motion, step]);

  function dismiss() {
    setAfterClaim(null);
    onDismiss();
  }

  function claim() {
    if (onClaim()) setAfterClaim('reward');
  }

  function startChallenge() {
    setAfterClaim(null);
    onPlayChallenge();
  }

  const opacity = motion.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] });
  const scale = motion.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.72, 1.06, 1] });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        {step ? (
          <Animated.View
            style={[
              styles.card,
              { backgroundColor: palette.card, opacity, transform: [{ scale }] },
            ]}
          >
            {step === 'claim' ? (
              <>
                <Text style={styles.illustration}>🎁</Text>
                <Text style={[styles.eyebrow, { color: palette.acc }]}>DAILY GIFT</Text>
                <Text style={[styles.title, { color: palette.ink }]}>Your daily claim is ready</Text>
                <Text style={[styles.detail, { color: palette.mute }]}>
                  Collect {DAILY_GIFT_COINS} coins and a hint to start your day.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={claim}
                  style={[styles.primaryButton, { backgroundColor: palette.acc }]}
                >
                  <Text style={[styles.primaryText, { color: palette.paper }]}>Claim reward</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={dismiss} style={styles.secondaryButton}>
                  <Text style={[styles.secondaryText, { color: palette.mute }]}>Not now</Text>
                </Pressable>
              </>
            ) : null}
            {step === 'reward' ? (
              <>
                <Animated.Text
                  style={[styles.illustration, { transform: [{ scale }] }]}
                >
                  🪙
                </Animated.Text>
                <Text style={[styles.eyebrow, { color: palette.acc }]}>CLAIMED</Text>
                <Text style={[styles.rewardAmount, { color: palette.ink }]}>+{DAILY_GIFT_COINS}</Text>
                <Text style={[styles.title, { color: palette.ink }]}>coins</Text>
                <Text style={[styles.detail, { color: palette.mute }]}>+1 hint added</Text>
                <Text style={[styles.nextHint, { color: palette.acc }]}>Your daily challenge is next…</Text>
              </>
            ) : null}
            {step === 'challenge' ? (
              <>
                <Text style={styles.illustration}>🧩</Text>
                <Text style={[styles.eyebrow, { color: palette.acc }]}>DAILY CHALLENGE</Text>
                <Text style={[styles.title, { color: palette.ink }]}>A new challenge is waiting</Text>
                <Text style={[styles.detail, { color: palette.mute }]}>
                  Clear all 10 boards to earn a grade reward of up to {DAILY_CHALLENGE_COINS} coins.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={startChallenge}
                  style={[styles.primaryButton, { backgroundColor: palette.acc }]}
                >
                  <Text style={[styles.primaryText, { color: palette.paper }]}>Play Daily Blitz</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={dismiss} style={styles.secondaryButton}>
                  <Text style={[styles.secondaryText, { color: palette.mute }]}>Later</Text>
                </Pressable>
              </>
            ) : null}
            {step === 'complete' ? (
              <>
                <Text style={styles.illustration}>✅</Text>
                <Text style={[styles.eyebrow, { color: palette.acc }]}>ALL DONE</Text>
                <Text style={[styles.title, { color: palette.ink }]}>Daily challenge complete</Text>
                <Text style={[styles.detail, { color: palette.mute }]}>
                  Your daily reward and challenge are already collected.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={dismiss}
                  style={[styles.primaryButton, { backgroundColor: palette.acc }]}
                >
                  <Text style={[styles.primaryText, { color: palette.paper }]}>Close</Text>
                </Pressable>
              </>
            ) : null}
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,12,22,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    borderRadius: 28,
    padding: 26,
  },
  illustration: { fontSize: 58, lineHeight: 68, marginBottom: 8 },
  eyebrow: { fontSize: 12, fontWeight: '900', letterSpacing: 2, marginBottom: 8 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'center' },
  detail: { fontSize: 15, lineHeight: 22, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  rewardAmount: { fontSize: 54, lineHeight: 60, fontWeight: '900' },
  nextHint: { fontSize: 14, fontWeight: '900', marginTop: 20 },
  primaryButton: {
    alignSelf: 'stretch',
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    marginTop: 22,
  },
  primaryText: { fontSize: 16, fontWeight: '900', textAlign: 'center' },
  secondaryButton: { paddingHorizontal: 16, paddingVertical: 12, marginTop: 4 },
  secondaryText: { fontSize: 14, fontWeight: '800' },
});
