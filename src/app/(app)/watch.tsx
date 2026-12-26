import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { io, Socket } from 'socket.io-client';

import { Board } from '../../components/Board';
import { BoardZoom } from '../../components/BoardZoom';
import { SharedDuel } from '../../components/SharedDuel';
import { Button, TopBar } from '../../components/ui';
import { duelMoveSecondsForUi, duelTurnDeadlineForUi, normalizeWebHumanDuelRoom } from '../../game/duelClock';
import { makeQuickDuelLevel } from '../../game/quickDuel';
import { withRockets } from '../../game/rocket';
import { apiBase, SOCKET_OPTIONS } from '../../net/server';
import { registerLivePushToken } from '../../net/livePush';
import { shareRoomWatchLink } from '../../net/roomInvite';
import { parseWatchCode } from '../../net/watchLink';
import { colors, type MatchMode, type Seat, type WinReason } from '../../theme';

type WatchRoom = {
  code: string;
  seed: number;
  mode: MatchMode | 'race';
  moveSeconds: number;
  started: boolean;
  winnerId: string | null;
  winReason: WinReason | null;
  turn: Seat;
  turnDeadline: number | null;
  hearts: Record<Seat, number>;
  blasts: Record<Seat, number>;
  removed: string[];
  rocketIds: string[];
  reaction: { seat: Seat; emoji: string; nonce: number } | null;
  players: { id: string; name: string; emoji: string; seat: Seat; bot?: boolean }[];
  watcherCount?: number;
  raceStartAt?: number | null;
  raceLimitMs?: number | null;
  raceRemoved?: Record<Seat, string[]> | null;
};

type NotifyResult = { ok: boolean; error?: string };

function RaceSpectator({
  room,
  level,
}: {
  room: WatchRoom;
  level: ReturnType<typeof makeQuickDuelLevel>;
}) {
  const { width, height } = useWindowDimensions();
  const [selectedSeat, setSelectedSeat] = useState<Seat>(1);
  const selectedPlayer = room.players.find((player) => player.seat === selectedSeat);
  const removed = room.raceRemoved?.[selectedSeat] ?? [];
  const removedIds = new Set(removed);
  const cellSize = Math.max(10, Math.min(24, (width - 56) / level.cols, (height - 320) / level.rows));

  return (
    <View style={styles.raceSpectator}>
      <View style={styles.racePlayers}>
        {([1, 2] as const).map((seat) => {
          const player = room.players.find((item) => item.seat === seat);
          const cleared = room.raceRemoved?.[seat]?.length ?? 0;
          return (
            <Pressable
              key={seat}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedSeat === seat }}
              onPress={() => setSelectedSeat(seat)}
              style={[styles.racePlayer, selectedSeat === seat && styles.racePlayerSelected]}
            >
              <Text style={styles.playerEmoji}>{player?.emoji ?? '🚀'}</Text>
              <Text numberOfLines={1} style={styles.playerName}>{player?.name ?? `Player ${seat}`}</Text>
              <Text style={styles.playerMeta}>{cleared}/{level.arrows.length} cleared</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>{selectedPlayer?.name ?? 'Player'}&apos;s board · view only</Text>
      <BoardZoom cellSize={cellSize} fitScreen autoZoomAfterReveal={level.arrows.length > 30}>
        <View style={{ width: level.cols * cellSize, height: level.rows * cellSize }}>
          <Board
            level={level}
            arrows={level.arrows.filter((arrow) => !removedIds.has(arrow.id))}
            cellSize={cellSize}
            bare
            disabled
            colorFor={() => colors.ink}
            onClear={() => undefined}
            clearOnTap="start"
            tapRipple={false}
          />
        </View>
      </BoardZoom>
    </View>
  );
}

export default function WatchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const socketRef = useRef<Socket | null>(null);
  const rawCode = Array.isArray(params.code) ? params.code[0] : params.code;
  const code = (rawCode || '').trim().toUpperCase().slice(0, 4);
  const hasCode = Boolean(rawCode?.trim());
  const [room, setRoom] = useState<WatchRoom | null>(null);
  const [watchInput, setWatchInput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notifying, setNotifying] = useState(false);
  const seed = room?.seed;
  const mode = room?.mode;
  const invalidCode = hasCode && !/^[A-Z2-9]{4}$/.test(code);

  function openWatchMatch() {
    const watchCode = parseWatchCode(watchInput);
    if (!watchCode) {
      setError('Enter a valid 4-character room code or watch link.');
      return;
    }
    setError('');
    router.replace({ pathname: '/watch', params: { code: watchCode } });
  }

  useEffect(() => {
    if (!/^[A-Z2-9]{4}$/.test(code)) return;

    const socket = io(apiBase(), SOCKET_OPTIONS);
    socketRef.current = socket;
    socket.on('connect', () => socket.emit('spectate', { code }));
    socket.on('connect_error', () => setError('Could not connect to the live match.'));
    socket.on('room', (next: WatchRoom) => {
      const normalized = next.mode === 'duel' ? normalizeWebHumanDuelRoom(next) : next;
      setRoom(normalized);
      setError('');
    });
    socket.on('error_msg', (message: string) => setError(message));
    socket.on('room_closed', () => {
      setRoom(null);
      setError('This match has ended.');
    });

    return () => {
      socket.emit('spectator-leave');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code]);

  const baseLevel = useMemo(() => (seed == null ? null : makeQuickDuelLevel(seed)), [seed]);
  const packed = useMemo(() => {
    if (!baseLevel || !mode || mode === 'race') return null;
    if (mode === 'duel') return { level: baseLevel, rocketIds: [] as string[] };
    return withRockets(baseLevel, mode === 'rocket3' ? 3 : 1);
  }, [baseLevel, mode]);
  const mismatch =
    room?.started &&
    packed != null &&
    room.rocketIds.length > 0 &&
    packed.rocketIds.join('|') !== room.rocketIds.join('|');

  async function shareWatchLink() {
    if (!room) return;
    try {
      await shareRoomWatchLink(room.code);
    } catch {
      setError('Could not open the share menu. Please try again.');
    }
  }

  async function notifyWhenLive() {
    const socket = socketRef.current;
    if (!socket?.connected || notifying) {
      setError('Reconnect to the match before enabling alerts.');
      return;
    }
    setNotifying(true);
    setNotice('');
    setError('');
    try {
      const token = await registerLivePushToken();
      if (!socket.connected) throw new Error('You disconnected before the alert could be saved. Try again.');
      const result = await new Promise<NotifyResult>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Could not confirm the alert subscription. Try again.')), 10000);
        socket.emit('notify-match-start', { token }, (response: NotifyResult) => {
          clearTimeout(timeout);
          resolve(response);
        });
      });
      if (!result.ok) throw new Error(result.error || 'Could not save your notification preference.');
      setNotice("You'll get one alert when this match goes live.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not enable live-match alerts.');
    } finally {
      setNotifying(false);
    }
  }

  const names: Record<Seat, string> = {
    1: room?.players.find((player) => player.seat === 1)?.name ?? 'Black',
    2: room?.players.find((player) => player.seat === 2)?.name ?? 'Red',
  };
  const faces: Record<Seat, string> = {
    1: room?.players.find((player) => player.seat === 1)?.emoji ?? '🚀',
    2: room?.players.find((player) => player.seat === 2)?.emoji ?? '🐯',
  };

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <View style={styles.column}>
        <TopBar
          title="Watch match"
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
        />
        {invalidCode ? <Text style={styles.error}>This watch link is not valid.</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        {room ? (
          <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
            <Text style={styles.liveLabel}>
              {room.started
                ? room.winnerId || room.winReason === 'draw'
                  ? 'FINISHED'
                  : 'LIVE'
                : 'WAITING FOR THE HOST'}
            </Text>
            <Text style={styles.roomCode}>ROOM {room.code}</Text>
            <Text style={styles.watchers}>
              {room.watcherCount ?? 0} {(room.watcherCount ?? 0) === 1 ? 'person' : 'people'} watching
            </Text>
            <View style={styles.players}>
              {([1, 2] as const).map((seat) => {
                const player = room.players.find((item) => item.seat === seat);
                return (
                  <View key={seat} style={styles.player}>
                    <Text style={styles.playerEmoji}>{player?.emoji ?? '...'}</Text>
                    <Text style={styles.playerName}>{player?.name ?? 'Waiting for player'}</Text>
                    <Text style={styles.playerMeta}>{player ? (seat === 1 ? 'Black' : 'Red') : 'Open seat'}</Text>
                  </View>
                );
              })}
            </View>

            {room.started && room.mode === 'race' && baseLevel ? <RaceSpectator room={room} level={baseLevel} /> : null}

            {!room.started && room.mode !== 'race' ? (
              <>
                <Text style={styles.hint}>Spectator mode: moves and match changes are disabled.</Text>
                {Platform.OS !== 'web' ? (
                  <Button
                    label={notifying ? 'Enabling alerts...' : 'Notify me when it starts'}
                    tone="blue"
                    disabled={notifying}
                    onPress={() => void notifyWhenLive()}
                  />
                ) : (
                  <Text style={styles.hint}>Push alerts are available in the installed iOS and Android apps.</Text>
                )}
              </>
            ) : null}

            <Button label="Share watch link" tone="ghost" onPress={() => void shareWatchLink()} />

            {room.started && room.mode !== 'race' && packed && !mismatch ? (
              <SharedDuel
                key={`${room.seed}:${room.mode}`}
                level={packed.level}
                rocketIds={room.rocketIds}
                goal={room.mode === 'rocket3' ? 2 : 1}
                names={names}
                emoji={faces}
                moveSeconds={room.mode === 'duel' ? duelMoveSecondsForUi(room) : room.moveSeconds}
                finished={room.winnerId != null || room.winReason === 'draw'}
                disabled
                sync={{
                  turn: room.turn,
                  hearts: room.hearts,
                  blasts: room.blasts,
                  removed: room.removed,
                  deadline: room.mode === 'duel' ? duelTurnDeadlineForUi(room) : room.turnDeadline,
                }}
                reaction={room.reaction}
                onWin={() => undefined}
              />
            ) : null}
            {mismatch ? <Text style={styles.error}>The boards do not match. Ask the host for a new link.</Text> : null}
            {room.started && room.mode !== 'race' && !packed ? <Text style={styles.hint}>This match mode is not available to spectate yet.</Text> : null}
          </ScrollView>
        ) : !hasCode || invalidCode || error ? (
          <View style={styles.watchForm}>
            <Text style={styles.watchTitle}>Watch a live 1v1</Text>
            <Text style={styles.hint}>Enter a 4-character room code or paste a watch link.</Text>
            <TextInput
              value={watchInput}
              onChangeText={setWatchInput}
              onSubmitEditing={openWatchMatch}
              placeholder="Room code or watch link"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={500}
              returnKeyType="go"
              style={styles.watchInput}
            />
            <Button label="Watch live match" tone="blue" onPress={openWatchMatch} />
          </View>
        ) : !error ? (
          <View style={styles.loading}>
            <Text style={styles.hint}>Connecting to the match...</Text>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16 },
  content: { gap: 12, paddingBottom: 24 },
  watchForm: { flex: 1, justifyContent: 'center', gap: 12 },
  watchTitle: { color: colors.ink, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  watchInput: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 14,
    color: colors.ink,
    backgroundColor: colors.card,
    fontSize: 16,
  },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  liveLabel: { color: colors.rocket, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  roomCode: { color: colors.ink, fontSize: 22, fontWeight: '900', letterSpacing: 4 },
  watchers: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  players: { flexDirection: 'row', gap: 10 },
  raceSpectator: { gap: 10, paddingVertical: 8 },
  racePlayers: { flexDirection: 'row', gap: 8 },
  racePlayer: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  racePlayerSelected: { borderColor: colors.accent },
  player: { flex: 1, minHeight: 92, justifyContent: 'center', gap: 3, padding: 14, borderRadius: 16, backgroundColor: colors.card },
  playerEmoji: { fontSize: 24 },
  playerName: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  playerMeta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.accent, fontSize: 13, fontWeight: '700', paddingVertical: 6 },
  notice: { color: colors.rocket, fontSize: 13, fontWeight: '700', paddingVertical: 6 },
});
