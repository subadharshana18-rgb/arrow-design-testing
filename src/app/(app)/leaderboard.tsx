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
import Svg, { Path } from 'react-native-svg';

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

const MEDAL_COLORS = {
  1: { ring: '#F59E0B', bg: 'rgba(245,158,11,0.18)', badge: '#D97706', label: '1st' },
  2: { ring: '#94A3B8', bg: 'rgba(148,163,184,0.2)', badge: '#64748B', label: '2nd' },
  3: { ring: '#D97706', bg: 'rgba(217,119,6,0.16)', badge: '#B45309', label: '3rd' },
} as const;

async function loadDailyLeaderboard(userId?: string): Promise<LeaderboardData> {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${apiBase()}/api/leaderboard/daily${query}`);
  if (!response.ok) throw new Error(`Leaderboard request failed (${response.status}).`);
  return response.json();
}

function TrophyIcon({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" />
      <Path d="M7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3" />
    </Svg>
  );
}

function PodiumCard({
  entry,
  palette,
  place,
}: {
  entry: LeaderboardEntry;
  palette: ThemePalette;
  place: 1 | 2 | 3;
}) {
  const first = place === 1;
  const medal = MEDAL_COLORS[place];
  return (
    <View
      style={[
        styles.podiumSlot,
        first && styles.podiumSlotFirst,
      ]}
    >
      {first ? <Text style={styles.crown}>👑</Text> : <View style={styles.crownSpacer} />}
      <View
        style={[
          styles.podiumCard,
          first && styles.podiumCardFirst,
          {
            backgroundColor: entry.isYou ? `${palette.acc}18` : palette.card,
            borderColor: first ? medal.ring : entry.isYou ? palette.acc : palette.soft,
            borderWidth: first || entry.isYou ? 2 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.podiumAvatar,
            first && styles.podiumAvatarFirst,
            { backgroundColor: medal.bg, borderColor: medal.ring },
          ]}
        >
          <Text style={first ? styles.podiumEmojiFirst : styles.podiumEmoji}>{entry.emoji}</Text>
          <View style={[styles.podiumBadge, { backgroundColor: medal.badge }]}>
            <Text style={styles.podiumBadgeText}>{place}</Text>
          </View>
        </View>
        <Text numberOfLines={1} style={[styles.podiumName, { color: palette.ink }]}>
          {entry.name}
        </Text>
        {entry.isYou ? (
          <View style={[styles.youChip, { backgroundColor: palette.acc }]}>
            <Text style={styles.youChipText}>YOU</Text>
          </View>
        ) : (
          <Text style={[styles.podiumMeta, { color: palette.mute }]} numberOfLines={1}>
            {entry.matchesPlayed} played
          </Text>
        )}
        <View style={[styles.podiumWinsPill, { backgroundColor: `${palette.acc}1E` }]}>
          <Text style={[styles.podiumWinsText, { color: palette.acc }]}>
            {entry.wins} {entry.wins === 1 ? 'win' : 'wins'}
          </Text>
        </View>
      </View>
    </View>
  );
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
  const topThree = board?.entries.slice(0, 3) ?? [];
  const rest = board?.entries.slice(3) ?? [];
  const podiumOrder: { entry: LeaderboardEntry; place: 1 | 2 | 3 }[] = [];
  if (topThree[1]) podiumOrder.push({ entry: topThree[1], place: 2 });
  if (topThree[0]) podiumOrder.push({ entry: topThree[0], place: 1 });
  if (topThree[2]) podiumOrder.push({ entry: topThree[2], place: 3 });

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: palette.paper }]}>
      <View style={styles.column}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            sfx="option"
            onPress={() => setLeaveAsk(true)}
            style={[styles.backBtn, { backgroundColor: palette.card, borderColor: palette.soft }]}
          >
            <Text style={[styles.backText, { color: palette.ink }]}>← Back</Text>
          </Pressable>
          <Text style={[styles.topTitle, { color: palette.ink }]}>Leaderboard</Text>
          <View style={[styles.livePill, { backgroundColor: `${palette.acc}20` }]}>
            <View style={[styles.liveDot, { backgroundColor: palette.acc }]} />
            <Text style={[styles.liveText, { color: palette.acc }]}>TODAY</Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.acc} />
          }
        >
          {/* Hero banner matching app theme */}
          <View style={[styles.hero, { backgroundColor: palette.ink }]}>
            <View style={styles.heroTop}>
              <View style={[styles.trophyBadge, { backgroundColor: palette.acc }]}>
                <TrophyIcon color="#FFFDF8" size={22} />
              </View>
              <View style={styles.heroCopy}>
                <Text style={[styles.eyebrow, { color: palette.acc }]}>DAILY RANKINGS</Text>
                <Text style={[styles.title, { color: palette.paper }]}>Climb to the Top</Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { color: palette.paper }]}>
              Ranked by online matches played, then wins.
            </Text>

            {currentPlayer ? (
              <View style={styles.statsStrip}>
                <View style={styles.statCell}>
                  <Text style={[styles.statVal, { color: palette.acc }]}>#{currentPlayer.rank}</Text>
                  <Text style={[styles.statKey, { color: palette.paper }]}>RANK</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={[styles.statVal, { color: palette.paper }]}>
                    {currentPlayer.matchesPlayed}
                  </Text>
                  <Text style={[styles.statKey, { color: palette.paper }]}>PLAYED</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={[styles.statVal, { color: palette.paper }]}>{currentPlayer.wins}</Text>
                  <Text style={[styles.statKey, { color: palette.paper }]}>WINS</Text>
                </View>
              </View>
            ) : (
              <View style={styles.unrankedBar}>
                <Text style={[styles.unrankedText, { color: palette.paper }]}>
                  Play an online match today to claim your rank.
                </Text>
              </View>
            )}
          </View>

          {error ? (
            <View
              style={[
                styles.errorCard,
                { backgroundColor: `${palette.acc}18`, borderColor: `${palette.acc}44` },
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
              <ActivityIndicator color={palette.acc} size="large" />
              <Text style={[styles.meta, { color: palette.mute }]}>Loading today&apos;s champions…</Text>
            </View>
          ) : null}

          {!loading && !board && !error ? (
            <Text style={[styles.meta, { color: palette.mute, textAlign: 'center', marginTop: 20 }]}>
              No leaderboard data is available.
            </Text>
          ) : null}

          {board && board.entries.length === 0 ? (
            <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.soft }]}>
              <Text style={styles.emptyIcon}>🏆</Text>
              <Text style={[styles.emptyTitle, { color: palette.ink }]}>No matches yet today</Text>
              <Text style={[styles.meta, { color: palette.mute }]}>
                Win a match to take the #1 crown!
              </Text>
            </View>
          ) : null}

          {/* Top 3 Podium */}
          {podiumOrder.length > 0 ? (
            <View style={styles.podiumWrap}>
              {podiumOrder.map(({ entry, place }) => (
                <PodiumCard
                  key={`podium-${place}-${entry.name}`}
                  entry={entry}
                  palette={palette}
                  place={place}
                />
              ))}
            </View>
          ) : null}

          {/* Ranks #4+ */}
          {rest.length > 0 ? (
            <View style={styles.listSection}>
              <Text style={[styles.sectionLabel, { color: palette.mute }]}>ALL PLAYERS</Text>
              {rest.map((entry, index) => (
                <View
                  key={`${entry.rank}-${entry.name}-${index}`}
                  style={[
                    styles.row,
                    {
                      borderColor: entry.isYou ? palette.acc : palette.soft,
                      borderWidth: entry.isYou ? 1.8 : 1,
                      backgroundColor: entry.isYou ? `${palette.acc}16` : palette.card,
                    },
                  ]}
                >
                  <View style={[styles.rankBox, { backgroundColor: palette.paper }]}>
                    <Text style={[styles.rank, { color: palette.ink }]}>#{entry.rank}</Text>
                  </View>
                  <View style={[styles.avatarCircle, { backgroundColor: palette.soft }]}>
                    <Text style={styles.emoji}>{entry.emoji}</Text>
                  </View>
                  <View style={styles.player}>
                    <View style={styles.nameLine}>
                      <Text numberOfLines={1} style={[styles.name, { color: palette.ink }]}>
                        {entry.name}
                      </Text>
                      {entry.isYou ? (
                        <View style={[styles.youChip, { backgroundColor: palette.acc }]}>
                          <Text style={styles.youChipText}>YOU</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.meta, { color: palette.mute }]}>
                      {entry.matchesPlayed} {entry.matchesPlayed === 1 ? 'match' : 'matches'} played
                    </Text>
                  </View>
                  <View style={[styles.winsPill, { backgroundColor: `${palette.acc}1A` }]}>
                    <Text style={[styles.winsNumber, { color: palette.acc }]}>{entry.wins}</Text>
                    <Text style={[styles.winsLabel, { color: palette.mute }]}>
                      {entry.wins === 1 ? 'win' : 'wins'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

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
  column: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 8,
  },
  backBtn: {
    borderRadius: 99,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 78,
    alignItems: 'center',
  },
  backText: { fontSize: 13.5, fontWeight: '800' },
  topTitle: { fontSize: 19, fontWeight: '900', textAlign: 'center', flex: 1 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 78,
    justifyContent: 'center',
  },
  liveDot: { width: 7, height: 7, borderRadius: 99 },
  liveText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1 },
  content: { gap: 14, paddingBottom: 32 },
  hero: {
    borderRadius: 26,
    padding: 20,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trophyBadge: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: { flex: 1, gap: 2 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  title: { fontSize: 25, lineHeight: 30, fontWeight: '900' },
  subtitle: { opacity: 0.72, fontSize: 13.5, fontWeight: '600' },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  statCell: { flex: 1, alignItems: 'center', gap: 2 },
  statVal: { fontSize: 21, fontWeight: '900' },
  statKey: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, opacity: 0.65 },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.16)' },
  unrankedBar: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  unrankedText: { fontSize: 13, fontWeight: '700', opacity: 0.88, textAlign: 'center' },
  podiumWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  podiumSlot: { flex: 1, alignItems: 'center', maxWidth: 185 },
  podiumSlotFirst: { flex: 1.12 },
  crown: { fontSize: 22, marginBottom: 2 },
  crownSpacer: { height: 24 },
  podiumCard: {
    width: '100%',
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  podiumCardFirst: {
    paddingVertical: 18,
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },
  podiumAvatar: {
    width: 52,
    height: 52,
    borderRadius: 99,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 2,
  },
  podiumAvatarFirst: {
    width: 64,
    height: 64,
    borderWidth: 2.5,
  },
  podiumEmoji: { fontSize: 24 },
  podiumEmojiFirst: { fontSize: 30 },
  podiumBadge: {
    position: 'absolute',
    bottom: -5,
    width: 20,
    height: 20,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFDF8',
  },
  podiumBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  podiumName: { fontSize: 13, fontWeight: '900', maxWidth: '100%' },
  podiumMeta: { fontSize: 11, fontWeight: '700' },
  podiumWinsPill: {
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 2,
  },
  podiumWinsText: { fontSize: 11.5, fontWeight: '900' },
  listSection: { gap: 9 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1.4, marginLeft: 4 },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 20,
  },
  rankBox: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  rank: { fontSize: 13, fontWeight: '900' },
  avatarCircle: { width: 42, height: 42, borderRadius: 99, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 21 },
  player: { flex: 1, minWidth: 0, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 14.5, fontWeight: '900', flexShrink: 1 },
  youChip: { borderRadius: 99, paddingHorizontal: 6, paddingVertical: 2 },
  youChipText: { color: '#fff', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  meta: { fontSize: 12, fontWeight: '600' },
  winsPill: {
    minWidth: 54,
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  winsNumber: { fontSize: 16, lineHeight: 18, fontWeight: '900' },
  winsLabel: { fontSize: 10, fontWeight: '700' },
  loading: { minHeight: 140, alignItems: 'center', justifyContent: 'center', gap: 10 },
  empty: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 34,
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1,
  },
  emptyIcon: { fontSize: 38, marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontWeight: '900' },
  errorCard: { gap: 10, padding: 14, borderRadius: 18, borderWidth: 1 },
  errorText: { fontSize: 13, fontWeight: '700' },
  footer: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 10 },
});
