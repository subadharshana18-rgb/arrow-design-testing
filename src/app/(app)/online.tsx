import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { io, Socket } from 'socket.io-client';

import { playSfx } from '../../audio/sfx';
import { showMultiplayerInterstitialIfDue } from '../../ads/showMultiplayerInterstitial';
import { SharedDuel } from '../../components/SharedDuel';
import { GameBottomBanner } from '../../components/MultiplayerWaitAds';
import { MatchEntryPrompt } from '../../components/MatchEntryPrompt';
import { StreakEarnedModal, type StreakEarnedInfo } from '../../components/StreakEarnedModal';
import { Button, Chip, TopBar } from '../../components/ui';
import { duelMoveSecondsForUi, duelTurnDeadlineForUi, normalizeWebHumanDuelRoom } from '../../game/duelClock';
import { makeQuickDuelLevel } from '../../game/quickDuel';
import { matchResultLabel, useOnlineMatchPurse } from '../../game/matchPurse';
import { withRockets } from '../../game/rocket';
import { apiBase, SOCKET_OPTIONS } from '../../net/server';
import { shareRoomInvite, shareRoomWatchLink } from '../../net/roomInvite';
import { canAffordMatch, coinBalance, MATCH_ENTRY_COINS, useProgress } from '../../progress';
import {
  colors,
  EMOJIS,
  MOVE_SECONDS,
  type MatchMode,
  type Seat,
  type WinReason,
} from '../../theme';

type RoomPlayer = {
  id: string;
  name: string;
  emoji: string;
  seat: Seat;
  bot?: boolean;
};

type ChatLine = {
  id: number;
  name: string;
  emoji: string;
  text: string;
};

type RoomState = {
  code: string;
  seed: number;
  mode: MatchMode;
  moveSeconds: number;
  started: boolean;
  winnerId: string | null;
  winReason: WinReason | null;
  watcherCount?: number;
  hostId: string;
  turn: Seat;
  turnDeadline: number | null;
  hearts: Record<Seat, number>;
  blasts: Record<Seat, number>;
  removed: string[];
  rocketIds: string[];
  chat: ChatLine[];
  reaction: { seat: Seat; emoji: string; nonce: number } | null;
  rematch?: { fromId: string; expiresAt: number } | null;
  players: RoomPlayer[];
};

const MODES: { id: MatchMode; label: string }[] = [
  { id: 'rocket', label: '1 rocket' },
  { id: 'rocket3', label: 'Rocket 3' },
];

function winLine(room: RoomState, myId: string): string {
  if (room.winReason === 'draw') return 'Draw';
  const won = room.winnerId === myId;
  const title = won ? 'You win' : 'You lost';
  if (room.winReason === 'hearts') return won ? `${title} · opponent out of hearts` : `${title} · out of hearts`;
  if (room.winReason === 'rocket') return `${title} · rocket blast`;
  if (room.winReason === 'stuck') return won ? `${title} · opponent had no move` : `${title} · no moves left`;
  if (room.winReason === 'leave') return won ? `${title} · opponent left` : `${title} · left match`;
  if (room.winReason === 'clear') return won ? `${title} · you cleared` : `${title} · opponent cleared`;
  return title;
}

export default function OnlineScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const socketRef = useRef<Socket | null>(null);
  const packedRef = useRef<{ rocketIds: string[] } | null>(null);
  const pendingEntryActionRef = useRef<(() => void) | null>(null);
  const entryConfirmationRef = useRef(false);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>('🚀');
  const [serverUrl, setServerUrl] = useState(apiBase());
  const [joinCode, setJoinCode] = useState('');
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<MatchMode>('rocket');
  const [moveSeconds, setMoveSeconds] = useState<number>(8);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState('');
  const [myId, setMyId] = useState('');
  const [entryPromptVisible, setEntryPromptVisible] = useState(false);
  const [streakEarned, setStreakEarned] = useState<StreakEarnedInfo | null>(null);
  const progress = useProgress();

  function requestMatchEntry(action: () => void) {
    pendingEntryActionRef.current = action;
    setEntryPromptVisible(true);
  }

  async function confirmMatchEntry() {
    if (!canAffordMatch(coinBalance()) || entryConfirmationRef.current) return;
    const action = pendingEntryActionRef.current;
    if (!action) return;
    pendingEntryActionRef.current = null;
    entryConfirmationRef.current = true;
    try {
      await showMultiplayerInterstitialIfDue();
      setEntryPromptVisible(false);
      action();
    } finally {
      entryConfirmationRef.current = false;
    }
  }

  function cancelMatchEntry() {
    if (entryConfirmationRef.current) return;
    pendingEntryActionRef.current = null;
    setEntryPromptVisible(false);
  }

  useEffect(() => {
    const incomingCode = Array.isArray(params.code) ? params.code[0] : params.code;
    if (incomingCode) setJoinCode(incomingCode.toUpperCase().slice(0, 4));
  }, [params.code]);

  useOnlineMatchPurse(
    room,
    myId,
    () => {
      setError('You need 50 coins to play online.');
      socketRef.current?.disconnect();
      socketRef.current = null;
      setRoom(null);
    },
    undefined,
    (clear) => {
      if (clear.streakCredited) setStreakEarned({ streak: clear.streak, weekBonus: clear.weekBonus });
    },
    () => router.push('/leaderboard'),
  );

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  function attach(socket: Socket) {
    socket.on('connect', () => {
      setMyId(socket.id ?? '');
      setError('');
    });
    socket.on('connect_error', (error) => {
      setError(`Cannot reach ${serverUrl.trim()}: ${error.message}`);
    });
    socket.on('room', (next: RoomState) => {
      setRoom(next.mode === 'duel' ? normalizeWebHumanDuelRoom(next) : next);
      setError('');
    });
    socket.on('error_msg', (message: string) => setError(message));
    socket.on('rematch_failed', (payload: { reason?: string } | undefined) => {
      setError(payload?.reason === 'declined' ? 'Rematch declined' : 'Rematch not accepted');
    });
  }

  function ensureSocket() {
    const existing = socketRef.current;
    if (existing && existing.connected) return existing;
    existing?.disconnect();
    const socket = io(serverUrl.trim(), SOCKET_OPTIONS);
    socketRef.current = socket;
    attach(socket);
    return socket;
  }

  function createRoom() {
    const socket = ensureSocket();
    const send = () =>
      socket.emit('create', {
        name: name.trim() || 'Player 1',
        emoji,
        mode,
        moveSeconds,
        coins: coinBalance(),
      });
    if (socket.connected) send();
    else socket.once('connect', send);
  }

  function joinRoom() {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      setError('Enter the 4-character room code.');
      return;
    }

    const socket = ensureSocket();
    const send = () => socket.emit('join', { code, name: name.trim() || 'Player 2', emoji, coins: coinBalance() });
    if (socket.connected) send();
    else socket.once('connect', send);
  }

  async function shareRoom(code: string) {
    try {
      await shareRoomInvite(code);
    } catch {
      setError('Could not open the share menu. Please try again.');
    }
  }

  async function shareWatchLink(code: string) {
    try {
      await shareRoomWatchLink(code);
    } catch {
      setError('Could not open the share menu. Please try again.');
    }
  }

  const boardSeed = room?.seed;
  const boardMode = room?.mode;
  const baseLevel = useMemo(() => (boardSeed == null ? null : makeQuickDuelLevel(boardSeed)), [boardSeed]);
  const packed = useMemo(() => {
    if (!baseLevel || boardMode == null) return null;
    if (boardMode === 'duel') return { level: baseLevel, rocketIds: [] as string[] };
    const count = boardMode === 'rocket3' ? 3 : 1;
    return withRockets(baseLevel, count);
  }, [baseLevel, boardMode]);

  useEffect(() => {
    packedRef.current = packed;
  }, [packed]);

  const me = room?.players.find((player) => player.id === myId);
  const you: Seat = me?.seat === 2 ? 2 : 1;
  const names = {
    1: room?.players.find((player) => player.seat === 1)?.name ?? 'Black',
    2: room?.players.find((player) => player.seat === 2)?.name ?? 'Red',
  };
  const faces = {
    1: room?.players.find((player) => player.seat === 1)?.emoji ?? '🚀',
    2: room?.players.find((player) => player.seat === 2)?.emoji ?? '🐯',
  };
  const host = myId !== '' && room?.hostId === myId;
  const rematch = room?.rematch ?? null;
  const [rematchNow, setRematchNow] = useState(() => Date.now());
  useEffect(() => {
    if (!rematch) return;
    const timer = setInterval(() => setRematchNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [rematch]);
  const rematchSeconds = rematch ? Math.max(0, Math.ceil((rematch.expiresAt - rematchNow) / 1000)) : 0;
  const iAskedRematch = Boolean(rematch && rematch.fromId === myId);
  const theyAskedRematch = Boolean(rematch && rematch.fromId !== myId);
  const matchStartKey = room?.started ? `${room.code}:${room.seed}:${room.mode}` : '';
  useEffect(() => {
    if (matchStartKey) playSfx('start');
  }, [matchStartKey]);
  const mismatch =
    room?.started &&
    packed != null &&
    room.rocketIds.length > 0 &&
    packed.rocketIds.join('|') !== room.rocketIds.join('|');

  function askRematch() {
    setError('Waiting for opponent…');
    socketRef.current?.emit('rematch-ask', { coins: coinBalance() });
  }

  function acceptRematch() {
    socketRef.current?.emit('rematch-accept', { coins: coinBalance() });
  }

  function declineRematch() {
    socketRef.current?.emit('rematch-decline');
    setError('Rematch declined');
  }

  function pushSettings(nextMode: MatchMode, seconds: number) {
    if (!room || !host || room.started) return;
    setMode(nextMode);
    setMoveSeconds(seconds);
    socketRef.current?.emit('settings', { mode: nextMode, moveSeconds: seconds });
  }

  function startMatch() {
    const ids = packedRef.current?.rocketIds ?? [];
    socketRef.current?.emit('start', { rocketIds: ids, coins: coinBalance() });
  }

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.column}>
          <TopBar
            title="Online match"
            onBack={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/');
            }}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {!room ? (
            <ScrollView style={styles.flex} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
              <Text style={styles.kicker}>Same board on both phones</Text>
              <Text style={styles.label}>Name</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Alex"
                placeholderTextColor={colors.muted}
                style={styles.input}
                maxLength={16}
              />
              <Text style={styles.label}>Emoji</Text>
              <View style={styles.row}>
                {EMOJIS.map((item) => (
                  <Chip key={item} label={item} active={item === emoji} onPress={() => setEmoji(item)} />
                ))}
              </View>
              <Text style={styles.label}>Win rule</Text>
              <View style={styles.row}>
                {MODES.map((item) => (
                  <Chip
                    key={item.id}
                    label={item.label}
                    active={item.id === mode}
                    onPress={() => setMode(item.id)}
                  />
                ))}
              </View>
              <Text style={styles.label}>Move clock</Text>
              <View style={styles.row}>
                {MOVE_SECONDS.map((seconds) => (
                  <Chip
                    key={seconds}
                    label={seconds === 0 ? 'Off' : `${seconds}s`}
                    active={seconds === moveSeconds}
                    onPress={() => setMoveSeconds(seconds)}
                  />
                ))}
              </View>
              <Text style={styles.hint}>
                One blue arrow is common. On your turn you can launch your arrow, or the blue one if its lane is
                open. Launching the blue one wins. A wrong tap costs a heart. If the clock hits zero you lose a
                heart and the turn.
              </Text>
              <Text style={styles.label}>Server</Text>
              <TextInput
                value={serverUrl}
                onChangeText={setServerUrl}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <Text style={styles.hint}>
                On a phone, replace localhost with your computer&apos;s address. Start it with npm run server.
              </Text>
              <Text style={styles.hint}>
                Each player spends {MATCH_ENTRY_COINS} coins when the match starts. A winner gets their 50 back. A draw
                returns 50 to each player. You have {progress.coins} coins.
              </Text>
              <Button label="Create room" onPress={() => requestMatchEntry(createRoom)} />
              <Text style={styles.or}>or join</Text>
              <TextInput
                value={joinCode}
                onChangeText={(value) => setJoinCode(value.toUpperCase())}
                placeholder="CODE"
                placeholderTextColor={colors.muted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={4}
                style={[styles.input, styles.codeInput]}
              />
              <Button label="Join room" tone="blue" onPress={() => requestMatchEntry(joinRoom)} />
            </ScrollView>
          ) : null}

          {room && !room.started ? (
            <ScrollView style={styles.flex} contentContainerStyle={styles.lobby} keyboardShouldPersistTaps="handled">
              <Text style={styles.kicker}>Room code</Text>
              <Text style={styles.code}>{room.code}</Text>
              {host ? (
                <>
                  <Button label="Share invite link" onPress={() => void shareRoom(room.code)} />
                  <Button label="Share watch link" tone="blue" onPress={() => void shareWatchLink(room.code)} />
                </>
              ) : null}
              <View style={styles.seatRow}>
                {([1, 2] as const).map((seat) => {
                  const player = room.players.find((item) => item.seat === seat);
                  return (
                    <View key={seat} style={styles.seat}>
                      <Text style={styles.seatEmoji}>{player?.emoji ?? '…'}</Text>
                      <Text style={styles.seatName}>{player?.name ?? 'Waiting'}</Text>
                      <Text style={styles.seatMeta}>{player?.id === room.hostId ? 'Host' : player ? 'Guest' : 'Open'}</Text>
                    </View>
                  );
                })}
              </View>
              <Text style={styles.label}>Your emoji</Text>
              <View style={styles.row}>
                {EMOJIS.map((item) => (
                  <Chip
                    key={item}
                    label={item}
                    active={item === (me?.emoji ?? emoji)}
                    onPress={() => socketRef.current?.emit('emoji', { emoji: item })}
                  />
                ))}
              </View>
              <Text style={styles.label}>Win rule</Text>
              <View style={styles.row}>
                {MODES.map((item) => (
                  <Chip
                    key={item.id}
                    label={item.label}
                    active={room.mode === item.id}
                    onPress={() => pushSettings(item.id, room.moveSeconds)}
                  />
                ))}
              </View>
              <Text style={styles.label}>Move clock</Text>
              <View style={styles.row}>
                {MOVE_SECONDS.map((seconds) => (
                  <Chip
                    key={seconds}
                    label={seconds === 0 ? 'Off' : `${seconds}s`}
                    active={room.moveSeconds === seconds}
                    onPress={() => pushSettings(room.mode, seconds)}
                  />
                ))}
              </View>
              <Text style={styles.hint}>
                {room.mode === 'rocket3'
                  ? 'Three blue arrows. First to two blasts wins.'
                  : 'One blue arrow. Whoever launches it wins.'}{' '}
                {host ? 'You pick the rules.' : 'The host picks the rules.'}
              </Text>
              <View style={styles.chat}>
                {room.chat.length === 0 ? <Text style={styles.hint}>Chat before the match starts.</Text> : null}
                {room.chat.map((line) => (
                  <Text key={line.id} style={styles.chatLine}>
                    {line.emoji} {line.name}: {line.text}
                  </Text>
                ))}
              </View>
              <View style={styles.chatSend}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder="Message"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, styles.chatInput]}
                  maxLength={80}
                />
                <View style={styles.send}>
                  <Button
                    label="Send"
                    tone="ghost"
                    onPress={() => {
                      const text = draft.trim();
                      if (!text) return;
                      socketRef.current?.emit('chat', { text });
                      setDraft('');
                    }}
                  />
                </View>
              </View>
              {host ? (
                <Button
                  label={room.players.length < 2 ? 'Waiting for player 2' : 'Start match'}
                  disabled={room.players.length < 2}
                  onPress={() => requestMatchEntry(startMatch)}
                />
              ) : (
                <Text style={styles.hint}>Waiting for the host to start.</Text>
              )}
            </ScrollView>
          ) : null}

          {room && room.started && packed && !mismatch ? (
            <View style={styles.match}>
              <Button
                label={`Share watch link · ${room.watcherCount ?? 0} watching`}
                tone="ghost"
                onPress={() => void shareWatchLink(room.code)}
              />
              {room.winnerId || room.winReason === 'draw' ? (
                <View style={styles.banner}>
                  <Text style={styles.bannerTitle}>{winLine(room, myId)}</Text>
                  <Text style={styles.bannerWait}>{matchResultLabel(room.winReason === 'draw' ? 'draw' : room.winnerId === myId ? 'win' : 'lose')}</Text>
                  {theyAskedRematch ? (
                    <>
                      <Text style={styles.bannerWait}>Opponent wants a rematch ({rematchSeconds}s)</Text>
                      <View style={styles.rematchRow}>
                        <Button label="Accept" tone="primary" onPress={() => requestMatchEntry(acceptRematch)} />
                        <Button label="Decline" tone="ghost" onPress={declineRematch} />
                      </View>
                    </>
                  ) : iAskedRematch ? (
                    <Text style={styles.bannerWait}>Waiting for opponent… ({rematchSeconds}s)</Text>
                  ) : (
                    <Button label="Rematch" tone="primary" onPress={() => requestMatchEntry(askRematch)} />
                  )}
                </View>
              ) : null}
              <SharedDuel
                key={`${room.seed}:${room.mode}`}
                level={packed.level}
                rocketIds={room.rocketIds}
                goal={room.mode === 'rocket3' ? 2 : 1}
                names={names}
                emoji={faces}
                you={you}
                moveSeconds={room.mode === 'duel' ? duelMoveSecondsForUi(room) : room.moveSeconds}
                finished={room.winnerId != null}
                disabled={room.winnerId != null || room.turn !== you}
                sync={{
                  turn: room.turn,
                  hearts: room.hearts,
                  blasts: room.blasts,
                  removed: room.removed,
                  deadline: room.mode === 'duel' ? duelTurnDeadlineForUi(room) : room.turnDeadline,
                }}
                reaction={room.reaction}
                onLaunch={(id, info) => socketRef.current?.emit('launch', { id, ownedLeft: info.ownedLeft })}
                onMiss={() => socketRef.current?.emit('miss')}
                onStuck={() => socketRef.current?.emit('stuck')}
                onReact={(item) => socketRef.current?.emit('react', { emoji: item })}
                onWin={() => undefined}
              />
            </View>
          ) : null}

          {mismatch ? (
            <Text style={styles.error}>The boards do not match. Ask the host for a rematch.</Text>
          ) : null}
          {room?.started ? <GameBottomBanner ink={colors.muted} soft={colors.line} /> : null}
        </View>
      </KeyboardAvoidingView>
      <MatchEntryPrompt
        visible={entryPromptVisible}
        balance={progress.coins}
        onConfirm={confirmMatchEntry}
        onCancel={cancelMatchEntry}
        cardColor={colors.card}
        inkColor={colors.ink}
        softColor={colors.line}
        accentColor={colors.accent}
      />
      <StreakEarnedModal info={streakEarned} onDismiss={() => setStreakEarned(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  form: {
    gap: 10,
    paddingBottom: 28,
  },
  lobby: {
    gap: 10,
    paddingBottom: 28,
  },
  match: {
    flex: 1,
    minHeight: 0,
    gap: 8,
  },
  rematchRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  kicker: {
    color: colors.rocket,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  label: {
    color: colors.text,
    fontWeight: '800',
    marginTop: 4,
  },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  codeInput: {
    textAlign: 'center',
    letterSpacing: 6,
    fontWeight: '800',
    fontSize: 22,
  },
  hint: {
    color: colors.muted,
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  or: {
    textAlign: 'center',
    color: colors.muted,
    fontWeight: '800',
  },
  error: {
    color: colors.danger,
    fontWeight: '700',
    marginBottom: 8,
  },
  code: {
    textAlign: 'center',
    color: colors.text,
    fontSize: 46,
    fontWeight: '800',
    letterSpacing: 8,
  },
  seatRow: {
    flexDirection: 'row',
    gap: 10,
  },
  seat: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 2,
  },
  seatEmoji: {
    fontSize: 28,
  },
  seatName: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
  },
  seatMeta: {
    color: colors.muted,
    fontWeight: '700',
    fontSize: 12,
  },
  chat: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 6,
    minHeight: 72,
  },
  chatLine: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  chatSend: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  chatInput: {
    flex: 1,
  },
  send: {
    width: 92,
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
    textAlign: 'center',
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  bannerWait: {
    textAlign: 'center',
    color: colors.muted,
    fontWeight: '700',
    marginTop: 4,
  },
});
