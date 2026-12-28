import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  BackHandler,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '../../auth/session';
import { LeaveConfirm } from '../../components/LeaveConfirm';
import { SfxPressable as Pressable } from '../../components/SfxPressable';
import { Button } from '../../components/ui';
import { apiBase } from '../../net/server';
import { useProgress, type HolidayTheme } from '../../progress';

type ThemePalette = {
  paper: string;
  ink: string;
  mute: string;
  soft: string;
  acc: string;
  card: string;
};

const PALETTE: Record<'paper' | 'ink' | 'sage', ThemePalette> = {
  paper: { paper: '#F6F3EC', ink: '#16161A', mute: '#8D8A82', soft: '#E9E5DA', acc: '#FF5A3C', card: '#FFFDF8' },
  ink: { paper: '#111114', ink: '#F1EFE8', mute: '#77756E', soft: '#26262B', acc: '#FF5A3C', card: '#1A1A1F' },
  sage: { paper: '#E3EBE0', ink: '#1C2B20', mute: '#78897B', soft: '#CFDCCB', acc: '#2F9E6B', card: '#EEF4EC' },
};

const HOLIDAY_PALETTES: Partial<Record<HolidayTheme, ThemePalette>> = {
  christmas: {
    paper: '#F4F2E9',
    ink: '#174734',
    mute: '#687C70',
    soft: '#DCE5D8',
    acc: '#B52A32',
    card: '#FFFCF5',
  },
  newYear: {
    paper: '#17182E',
    ink: '#FFF4D6',
    mute: '#B5B1C9',
    soft: '#343553',
    acc: '#F2C14E',
    card: '#22243D',
  },
};

type LeaderboardEntry = {
  rank: number;
  name: string;
  emoji: string;
  matchesPlayed: number;
  wins: number;
  isYou: boolean;
};

type LeaderboardData = {
  date: string;
  resetsAt: string;
  totalPlayers: number;
  entries: LeaderboardEntry[];
};

async function loadDailyLeaderboard(userId?: string): Promise<LeaderboardData> {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${apiBase()}/api/leaderboard/daily${query}`);
  if (!response.ok) throw new Error(`Leaderboard request failed (${response.status}).`);
  return response.json();
}

export default function LeaderboardScreen() {
  const router = useRouter();
  const { user } = useSession();
  const progress = useProgress();
  const palette = useMemo(
    () => HOLIDAY_PALETTES[progress.holidayTheme] ?? PALETTE[progress.theme],
    [progress.holidayTheme, progress.theme],
  );
  const [board, setBoard] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [leaveAsk, setLeaveAsk] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaveAsk) {
        setLeaveAsk(false);
        return true;
      }
      setLeaveAsk(true);
      return true;
    });
    return () => sub.remove();
  }, [leaveAsk]);

  useEffect(() => {
    let active = true;
    void loadDailyLeaderboard(user?.id)
      .then((result) => {
        if (active) {
          setBoard(result);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load the leaderboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [retryCount, user?.id]);

  async function refresh() {
    setRefreshing(true);
    setError('');
    try {
      setBoard(await loadDailyLeaderboard(user?.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not refresh the leaderboard.');
    } finally {
      setRefreshing(false);
    }
  }

  function confirmLeave() {
    setLeaveAsk(false);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const currentPlayer = board?.entries.find((entry) => entry.isYou);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: palette.paper }]}>
      <View style={styles.column}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            sfx="option"
            onPress={() => setLeaveAsk(true)}
            style={[styles.backBtn, { backgroundColor: palette.soft }]}
          >
            <Text style={[styles.backText, { color: palette.ink }]}>← Back</Text>
          </Pressable>
          <Text style={[styles.topTitle, { color: palette.ink }]}>Leaderboard</Text>
          <View style={styles.topSpacer} />
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.acc} />
          }
        >
          <View style={[styles.hero, { backgroundColor: palette.ink }]}>
            <Text style={[styles.eyebrow, { color: palette.acc }]}>TODAY&apos;S ONLINE BOARD</Text>
            <Text style={[styles.title, { color: palette.paper }]}>Play more. Climb higher.</Text>
            <Text style={[styles.subtitle, { color: palette.paper }]}>
              Ranked by matches played, then wins.
            </Text>
            {currentPlayer ? (
              <View style={styles.yourScore}>
                <Text style={[styles.yourRank, { color: palette.acc }]}>
                  YOUR RANK #{currentPlayer.rank}
                </Text>
                <Text style={[styles.yourStats, { color: palette.paper }]}>
                  {currentPlayer.matchesPlayed} played  ·  {currentPlayer.wins} wins
                </Text>
              </View>
            ) : (
              <Text style={[styles.yourStats, { color: palette.paper }]}>
                Play an online match to appear on today&apos;s board.
              </Text>
            )}
          </View>

          {error ? (
            <View
              style={[
                styles.errorCard,
                { backgroundColor: `${palette.acc}18`, borderColor: `${palette.acc}44`, borderWidth: 1 },
              ]}
            >
              <Text style={[styles.errorText, { color: palette.acc }]}>{error}</Text>
              {!board ? (
                <Button
                  label="Try again"
                  onPress={() => {
                    setLoading(true);
                    setRetryCount((count) => count + 1);
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {loading && !board ? (
            <View style={styles.loading}>
              <ActivityIndicator color={palette.acc} />
              <Text style={[styles.meta, { color: palette.mute }]}>Loading today&apos;s players...</Text>
            </View>
          ) : null}

          {!loading && !board && !error ? (
            <Text style={[styles.meta, { color: palette.mute }]}>No leaderboard data is available.</Text>
          ) : null}

          {board && board.entries.length === 0 ? (
            <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.soft, borderWidth: 1 }]}>
              <Text style={[styles.emptyTitle, { color: palette.ink }]}>No matches yet today</Text>
              <Text style={[styles.meta, { color: palette.mute }]}>Be the first player on the board.</Text>
            </View>
          ) : null}

          {board?.entries.map((entry, index) => (
            <View
              key={`${entry.rank}-${entry.name}-${index}`}
              style={[
                styles.row,
                {
                  borderColor: entry.isYou ? palette.acc : palette.soft,
                  backgroundColor: entry.isYou ? `${palette.acc}16` : palette.card,
                },
              ]}
            >
              <View
                style={[
                  styles.rankBox,
                  {
                    backgroundColor:
                      entry.rank <= 3 ? `${palette.acc}22` : palette.paper,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.rank,
                    { color: palette.ink },
                    entry.rank <= 3 && styles.topRankText,
                  ]}
                >
                  {entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : `#${entry.rank}`}
                </Text>
              </View>
              <Text style={styles.emoji}>{entry.emoji}</Text>
              <View style={styles.player}>
                <Text numberOfLines={1} style={[styles.name, { color: palette.ink }]}>
                  {entry.name}{entry.isYou ? '  (You)' : ''}
                </Text>
                <Text style={[styles.meta, { color: palette.mute }]}>
                  {entry.matchesPlayed} {entry.matchesPlayed === 1 ? 'match' : 'matches'} played
                </Text>
              </View>
              <View style={styles.wins}>
                <Text style={[styles.winsNumber, { color: palette.acc }]}>{entry.wins}</Text>
                <Text style={[styles.meta, { color: palette.mute }]}>wins</Text>
              </View>
            </View>
          ))}

          {board ? (
            <Text style={[styles.footer, { color: palette.mute }]}>
              {board.totalPlayers} {board.totalPlayers === 1 ? 'player' : 'players'} today · Resets at midnight UTC
            </Text>
          ) : null}
        </ScrollView>
      </View>
      <LeaveConfirm
        visible={leaveAsk}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        onLeave={confirmLeave}
        onCancel={() => setLeaveAsk(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 8,
  },
  backBtn: {
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 74,
    alignItems: 'center',
  },
  backText: { fontSize: 14, fontWeight: '800' },
  topTitle: { fontSize: 19, fontWeight: '900', textAlign: 'center', flex: 1 },
  topSpacer: { minWidth: 74 },
  content: { gap: 10, paddingBottom: 28 },
  hero: { borderRadius: 24, padding: 20, gap: 8, marginBottom: 4 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '900' },
  subtitle: { opacity: 0.74, fontSize: 14, fontWeight: '600' },
  yourScore: { marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)', gap: 4 },
  yourRank: { fontSize: 16, fontWeight: '900' },
  yourStats: { fontSize: 13, fontWeight: '700' },
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 10 },
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  rankBox: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  rank: { fontSize: 14, fontWeight: '900' },
  topRankText: { fontSize: 20 },
  emoji: { fontSize: 25 },
  player: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 14, fontWeight: '900' },
  meta: { fontSize: 12, fontWeight: '600' },
  wins: { minWidth: 44, alignItems: 'flex-end' },
  winsNumber: { fontSize: 17, fontWeight: '900' },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 28, borderRadius: 20 },
  emptyTitle: { fontSize: 17, fontWeight: '900' },
  errorCard: { gap: 10, padding: 14, borderRadius: 18 },
  errorText: { fontSize: 13, fontWeight: '700' },
  footer: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 12 },
});
