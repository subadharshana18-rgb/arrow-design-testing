import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { playSfx } from '../../audio/sfx';
import { LeaveConfirm } from '../../components/LeaveConfirm';
import { SharedDuel } from '../../components/SharedDuel';
import { TopBar } from '../../components/ui';
import { makeQuickDuelLevel } from '../../game/quickDuel';
import { withRockets } from '../../game/rocket';
import { colors, type WinReason } from '../../theme';

const NAMES = { 1: 'Black', 2: 'Red' } as const;
const EMOJI = { 1: '🚀', 2: '🐯' } as const;

export default function RaceScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [winner, setWinner] = useState<1 | 2 | null>(null);
  const [reason, setReason] = useState<WinReason | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [finishSeconds, setFinishSeconds] = useState<number | null>(null);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000_000));

  const packed = useMemo(() => withRockets(makeQuickDuelLevel(seed), 1), [seed]);

  useEffect(() => {
    playSfx('start');
  }, [seed]);

  function newRound() {
    setWinner(null);
    setReason(null);
    setFinishSeconds(null);
    setStartedAt(Date.now());
    setSeed(Math.floor(Math.random() * 1_000_000_000));
  }

  function win(player: 1 | 2, why: WinReason) {
    setWinner((current) => current ?? player);
    setReason((current) => current ?? why);
    setFinishSeconds((current) => current ?? Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
  }

  function requestBack() {
    if (winner != null) {
      if (router.canGoBack()) router.back();
      else router.replace('/');
      return;
    }
    setLeaveAsk(true);
  }

  const winnerLine =
    winner == null
      ? ''
      : reason === 'rocket'
        ? `${EMOJI[winner]} rocket blast · ${finishSeconds}s`
        : `${EMOJI[winner]} ${NAMES[winner]} wins · ${finishSeconds}s`;

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <View style={[styles.column, { maxWidth: width >= 900 ? 1080 : 460 }]}>
        <TopBar title="Same phone" onBack={requestBack} />

        {winner ? (
          <View style={styles.banner}>
            <Text style={styles.bannerTitle}>{winnerLine}</Text>
          </View>
        ) : null}

        <SharedDuel
          key={seed}
          level={packed.level}
          rocketIds={packed.rocketIds}
          goal={1}
          names={NAMES}
          emoji={EMOJI}
          finished={winner !== null}
          disabled={winner !== null}
          onWin={win}
          onNewPuzzle={newRound}
          onReset={() => {
            setWinner(null);
            setReason(null);
            setFinishSeconds(null);
            setStartedAt(Date.now());
            setSeed(Math.floor(Math.random() * 1_000_000_000));
          }}
        />
      </View>
      <LeaveConfirm
        visible={leaveAsk}
        onLeave={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
        onCancel={() => setLeaveAsk(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
    position: 'relative',
  },
  column: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 6,
  },
  banner: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.rocket,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  bannerTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
});
