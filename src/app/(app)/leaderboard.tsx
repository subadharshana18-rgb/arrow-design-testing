import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '../../auth/session';
import { Button, TopBar } from '../../components/ui';
import { apiBase } from '../../net/server';
import { colors } from '../../theme';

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
  const [board, setBoard] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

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

  const currentPlayer = board?.entries.find((entry) => entry.isYou);

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.column}>
        <TopBar
          title="Leaderboard"
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
        />
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
        >
          <View style={styles.hero}>
            <Text style={styles.eyebrow}>TODAY&apos;S ONLINE BOARD</Text>
            <Text style={styles.title}>Play more. Climb higher.</Text>
            <Text style={styles.subtitle}>Ranked by matches played, then wins.</Text>
            {currentPlayer ? (
              <View style={styles.yourScore}>
                <Text style={styles.yourRank}>YOUR RANK #{currentPlayer.rank}</Text>
                <Text style={styles.yourStats}>
                  {currentPlayer.matchesPlayed} played  ·  {currentPlayer.wins} wins
                </Text>
              </View>
            ) : (
              <Text style={styles.yourStats}>Play an online match to appear on today&apos;s board.</Text>
            )}
          </View>

          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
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
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.meta}>Loading today&apos;s players...</Text>
            </View>
          ) : null}

          {!loading && !board && !error ? <Text style={styles.meta}>No leaderboard data is available.</Text> : null}

          {board && board.entries.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No matches yet today</Text>
              <Text style={styles.meta}>Be the first player on the board.</Text>
            </View>
          ) : null}

          {board?.entries.map((entry, index) => (
            <View key={`${entry.rank}-${entry.name}-${index}`} style={[styles.row, entry.isYou && styles.youRow]}>
              <View style={[styles.rankBox, entry.rank <= 3 && styles.topRank]}>
                <Text style={[styles.rank, entry.rank <= 3 && styles.topRankText]}>
                  {entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : `#${entry.rank}`}
                </Text>
              </View>
              <Text style={styles.emoji}>{entry.emoji}</Text>
              <View style={styles.player}>
                <Text numberOfLines={1} style={styles.name}>
                  {entry.name}{entry.isYou ? '  (You)' : ''}
                </Text>
                <Text style={styles.meta}>
                  {entry.matchesPlayed} {entry.matchesPlayed === 1 ? 'match' : 'matches'} played
                </Text>
              </View>
              <View style={styles.wins}>
                <Text style={styles.winsNumber}>{entry.wins}</Text>
                <Text style={styles.meta}>wins</Text>
              </View>
            </View>
          ))}

          {board ? (
            <Text style={styles.footer}>
              {board.totalPlayers} {board.totalPlayers === 1 ? 'player' : 'players'} today · Resets at midnight UTC
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  column: { flex: 1, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16 },
  content: { gap: 10, paddingBottom: 28 },
  hero: { borderRadius: 24, padding: 20, backgroundColor: colors.ink, gap: 8, marginBottom: 4 },
  eyebrow: { color: colors.mint, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: colors.card, fontSize: 26, lineHeight: 32, fontWeight: '900' },
  subtitle: { color: colors.card, opacity: 0.72, fontSize: 14, fontWeight: '600' },
  yourScore: { marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)', gap: 4 },
  yourRank: { color: colors.mint, fontSize: 16, fontWeight: '900' },
  yourStats: { color: colors.card, fontSize: 13, fontWeight: '700' },
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 10 },
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  youRow: { borderColor: colors.accent, backgroundColor: '#FFF0E8' },
  rankBox: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.bg },
  topRank: { backgroundColor: '#FFF1C7' },
  rank: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  topRankText: { fontSize: 20 },
  emoji: { fontSize: 25 },
  player: { flex: 1, minWidth: 0, gap: 4 },
  name: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  wins: { minWidth: 44, alignItems: 'flex-end' },
  winsNumber: { color: colors.teal, fontSize: 17, fontWeight: '900' },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 28, borderRadius: 20, backgroundColor: colors.card },
  emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
  errorCard: { gap: 10, padding: 14, borderRadius: 18, backgroundColor: '#FFF0E8' },
  errorText: { color: colors.red, fontSize: 13, fontWeight: '700' },
  footer: { color: colors.muted, fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 12 },
});
