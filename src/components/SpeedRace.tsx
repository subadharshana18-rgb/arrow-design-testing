import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { BackHandler, Modal, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { playSfx } from '../audio/sfx';
import { useSession } from '../auth/session';
import { makeQuickDuelLevel } from '../game/quickDuel';
import {
  chooseSpeedRaceBotMove,
  hasClearedSpeedRaceBoard,
  hasDeclaredSpeedRaceWinner,
  makeSpeedRaceBotPlan,
  RACE_LIMIT_MS,
  RACE_QUEUE_SECONDS,
  speedRaceLimitMs,
  type SpeedRaceBotPlan,
} from '../game/speedRace';
import { matchResultLabel, useOnlineMatchPurse } from '../game/matchPurse';
import { MULTIPLAYER_HEARTS, type Seat, type WinReason } from '../theme';
import { canAffordMatch, coinBalance, useProgress } from '../progress';
import { apiBase, SOCKET_OPTIONS } from '../net/server';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import { ResultEmoji } from './ResultEmoji';
import { GameChromeIntro, GameStageIntro } from './GameStageIntro';
import { HeartBreakImpact, HeartMeter } from './HeartMeter';
import { GameBottomBanner, MultiplayerWaitAds, MultiplayerWaitBanner } from './MultiplayerWaitAds';
import { LeaveConfirm } from './LeaveConfirm';
import { StreakEarnedModal, type StreakEarnedInfo } from './StreakEarnedModal';
import { MatchEntryPrompt } from './MatchEntryPrompt';
import { SfxPressable as Pressable } from './SfxPressable';
import { showMultiplayerInterstitialIfDue } from '../ads/showMultiplayerInterstitial';
import { shareRoomWatchLink } from '../net/roomInvite';
import { io, type Socket } from 'socket.io-client';

type RacePlayer = { id: string; name: string; emoji: string; seat: Seat; bot?: boolean };

type RaceRoom = {
  code: string;
  seed: number;
  mode: 'race';
  started: boolean;
  winnerId: string | null;
  winReason: WinReason | null;
  raceStartAt: number;
  raceLimitMs?: number;
  raceRemoved: Record<Seat, string[]>;
  watcherCount?: number;
  players: RacePlayer[];
};

const OPPONENT_MILESTONES = [10, 20, 30, 40, 50];
const BOT_MOVE_FALLBACK_MS = 1200;
const BOT_NAMES = [
  'Saravanan', 'Liam', 'Arlo', 'Ravi', 'Milan', 'Soren', 'Malik', 'Mateo', 'Kiran', 'Rafael',
  'Magnus', 'Callum', 'Xavier', 'Nikolai', 'Leandro', 'Giovanni', 'Santiago', 'Alistair', 'Leonardo', 'Benjamin',
];
const BOT_EMOJIS = ['🚀', '🐯', '👑', '🐸', '🦊', '🐼', '🦄', '🐺'];

/** Opponent may be server-driven or local fallback — never show as a bot in UI. */
function isAutomatedOpponent(player: RacePlayer | undefined) {
  if (!player) return false;
  return Boolean(player.bot) || player.id.startsWith('bot:');
}

/** Server only stores human race moves; keep client-simulated bot progress when a room update arrives. */
function mergeRaceRoomFromServer(next: RaceRoom, prev: RaceRoom | null, mySocketId: string | undefined): RaceRoom {
  if (!prev || prev.code !== next.code || !mySocketId) return next;
  const mySeat = next.players.find((player) => player.id === mySocketId)?.seat;
  if (mySeat == null) return next;
  const opponent = next.players.find((player) => player.seat !== mySeat);
  if (!opponent || !isAutomatedOpponent(opponent)) return next;
  const seat = opponent.seat;
  const localRemoved = prev.raceRemoved[seat] ?? [];
  const serverRemoved = next.raceRemoved[seat] ?? [];
  const keepLocalBot =
    localRemoved.length > serverRemoved.length ||
    (prev.winnerId && prev.winnerId === opponent.id && !next.winnerId);
  if (!keepLocalBot) return next;
  return {
    ...next,
    raceRemoved: { ...next.raceRemoved, [seat]: localRemoved },
    winnerId: prev.winnerId ?? next.winnerId,
    winReason: prev.winReason ?? next.winReason,
  };
}

function RacerProfile({
  emoji,
  name,
  cleared,
  total,
  selected,
  onPress,
  palette,
}: {
  emoji: string;
  name: string;
  cleared: number;
  total: number;
  selected: boolean;
  onPress: () => void;
  palette: { card: string; ink: string; mute: string; soft: string; acc: string };
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${cleared} of ${total} arrows cleared`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.racerCard, { backgroundColor: palette.card, borderColor: selected ? palette.acc : palette.soft }]}
    >
      <View style={[styles.racerAvatar, { backgroundColor: palette.soft }]}>
        <Text style={styles.racerEmoji}>{emoji}</Text>
      </View>
      <View style={styles.racerMeta}>
        <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{name}</Text>
        <Text style={{ color: palette.mute, fontWeight: '700', fontSize: 13 }}>{cleared}/{total}</Text>
      </View>
    </Pressable>
  );
}

export function SpeedRace({
  palette,
  tutorialMode = false,
  onTutorialSkip,
  onBack,
}: {
  palette: { paper: string; ink: string; mute: string; soft: string; acc: string; card: string };
  tutorialMode?: boolean;
  onTutorialSkip?: () => void;
  onBack: () => void;
}) {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { user } = useSession();
  const playerName = user?.name || 'Player';
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const progress = useProgress();
  const socketRef = useRef<Socket | null>(null);
  const roomRef = useRef<RaceRoom | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const searchAttemptRef = useRef(0);
  const [room, setRoom] = useState<RaceRoom | null>(null);
  const [myId, setMyId] = useState('');
  const [botReleaseId, setBotReleaseId] = useState<string | null>(null);
  const [searching, setSearching] = useState(true);
  const searchingRef = useRef(searching);
  searchingRef.current = searching;
  const [entryConfirmed, setEntryConfirmed] = useState(false);
  const [entryPromptVisible, setEntryPromptVisible] = useState(true);
  const entryConfirmationRef = useRef(false);
  const [secondsLeft, setSecondsLeft] = useState(RACE_QUEUE_SECONDS);
  const [serverReachable, setServerReachable] = useState(false);
  const [inQueue, setInQueue] = useState(false);
  const serverConnectedRef = useRef(false);
  const [now, setNow] = useState(0);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [watchingOpponent, setWatchingOpponent] = useState(false);
  const [rivalFeed, setRivalFeed] = useState<{ emoji: string; name: string; count: number } | null>(null);
  const opponentMilestonesRef = useRef<Set<number>>(new Set());
  const rivalFeedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const raceBotPlanRef = useRef<SpeedRaceBotPlan | null>(null);
  const botMovePendingRef = useRef<{ id: string; seat: Seat } | null>(null);
  const botMoveFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [streakEarned, setStreakEarned] = useState<StreakEarnedInfo | null>(null);
  const [hearts, setHearts] = useState(MULTIPLAYER_HEARTS);
  const [heartImpact, setHeartImpact] = useState<{ id: number; index: number } | null>(null);
  const heartsRef = useRef(MULTIPLAYER_HEARTS);
  const heartImpactIdRef = useRef(0);
  const heartImpactTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useOnlineMatchPurse(
    room,
    myId,
    () => {
      setNote('You need 50 coins to play online.');
      socketRef.current?.disconnect();
      socketRef.current = null;
      setRoom(null);
    },
    (result) => {
      if (room?.winReason === 'draw' && !room.winnerId) {
        setNote('Time ran out — no coins');
        return;
      }
      setNote(matchResultLabel(result));
    },
    (clear) => {
      if (clear.streakCredited) setStreakEarned({ streak: clear.streak, weekBonus: clear.weekBonus });
    },
    () => router.push('/leaderboard'),
  );

  function stopQueueCountdown() {
    if (!countdownRef.current) return;
    clearInterval(countdownRef.current);
    countdownRef.current = null;
  }

  function startLocalBotRace(expectedAttempt = searchAttemptRef.current) {
    if (searchAttemptRef.current !== expectedAttempt || roomRef.current?.started) return;
    searchAttemptRef.current += 1;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
    stopQueueCountdown();

    const socket = socketRef.current;
    socket?.emit('race-queue-leave');
    socket?.disconnect();
    if (socketRef.current === socket) socketRef.current = null;

    serverConnectedRef.current = false;
    searchingRef.current = false;
    setServerReachable(false);
    setSearching(false);
    setInQueue(false);
    setSecondsLeft(0);

    const localId = `local:${Date.now()}`;
    const seed = Math.floor(Math.random() * 1_000_000_000);
    const rivalName = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    const rivalEmoji = BOT_EMOJIS[Math.floor(Math.random() * BOT_EMOJIS.length)];
    const localRoom: RaceRoom = {
      code: `LOCAL-${Date.now()}`,
      seed,
      mode: 'race',
      started: true,
      winnerId: null,
      winReason: null,
      raceStartAt: Date.now() + 2500,
      raceLimitMs: speedRaceLimitMs(makeQuickDuelLevel(seed).arrows.length),
      raceRemoved: { 1: [], 2: [] },
      players: [
        { id: localId, name: playerNameRef.current, emoji: '🚀', seat: 1 },
        { id: `bot:${localId}`, name: rivalName, emoji: rivalEmoji, seat: 2, bot: true },
      ],
    };
    roomRef.current = localRoom;
    setRoom(localRoom);
    setMyId(localId);
    setNow(Date.now());
  }

  const seed = room?.seed;
  const level = useMemo(() => (seed == null ? null : makeQuickDuelLevel(seed)), [seed]);
  const raceLimitMs = useMemo(() => {
    if (room?.raceLimitMs) return room.raceLimitMs;
    if (level) return speedRaceLimitMs(level.arrows.length);
    return RACE_LIMIT_MS;
  }, [room?.raceLimitMs, level]);
  const myPlayer = room?.players.find((player) => player.id === myId);
  const mySeat: Seat = myPlayer?.seat ?? 1;
  const opponent = room?.players.find((player) => player.seat !== mySeat);
  const myRemoved = room?.raceRemoved[mySeat] ?? [];
  const opponentRemoved = room?.raceRemoved[mySeat === 1 ? 2 : 1] ?? [];
  const boardRemoved = watchingOpponent ? opponentRemoved : myRemoved;
  const progressRemoved = watchingOpponent ? opponentRemoved : myRemoved;
  const myLabel = myPlayer?.name?.trim() || playerName;
  const myEmoji = myPlayer?.emoji || '🚀';
  const startIn = room ? Math.max(0, Math.ceil((room.raceStartAt - now) / 1000)) : 0;
  const raceDeadline = room ? room.raceStartAt + raceLimitMs : 0;
  const raceSecondsLeft = room && startIn <= 0 ? Math.max(0, Math.ceil((raceDeadline - now) / 1000)) : Math.ceil(raceLimitMs / 1000);
  const raceTimedOut = Boolean(room?.started && !room.winnerId && room.winReason === 'draw');
  const winner = room?.players.find((player) => player.id === room.winnerId);
  const raceOver = Boolean(winner || raceTimedOut);
  const liveOpponent = Boolean(opponent && !isAutomatedOpponent(opponent));
  const cellSize = Math.max(10, Math.min(24, (width - 28) / (level?.cols ?? 1), (height - 230) / (level?.rows ?? 1)));

  const resultPopup = useMemo(() => {
    if (!room?.started) return null;
    if (winner) {
      if (winner.id === myId) {
        if (room.winReason === 'hearts') {
          return { title: 'You win!', detail: 'Opponent ran out of hearts.', won: true };
        }
        if (room.winReason === 'clear') {
          return { title: 'You win!', detail: 'You cleared the board first.', won: true };
        }
        if (room.winReason === 'leave') {
          return { title: 'You win!', detail: 'Your opponent left the race.', won: true };
        }
        return { title: 'You win!', detail: 'The race is over.', won: true };
      }
      if (room.winReason === 'hearts') {
        return { title: 'You lose', detail: 'Out of hearts — blocked arrow taps.', won: false };
      }
      if (room.winReason === 'leave') {
        return { title: 'You lose', detail: 'You left the race.', won: false };
      }
      if (room.winReason !== 'clear') {
        return { title: 'You lose', detail: 'The race is over.', won: false };
      }
      return { title: 'You lose', detail: `${winner.name} finished before you.`, won: false };
    }
    if (raceTimedOut) {
      return { title: "Time's up!", detail: 'You both lose — nobody cleared in 60 seconds.', won: false };
    }
    return null;
  }, [myId, raceTimedOut, room?.started, winner]);

  const endedKeyRef = useRef('');
  useEffect(() => {
    if (!resultPopup) return;
    const key = `${room?.code}:${room?.seed}:${resultPopup.title}`;
    if (endedKeyRef.current === key) return;
    endedKeyRef.current = key;
    playSfx(resultPopup.won ? 'popup' : 'heartBreak');
  }, [resultPopup, room?.code, room?.seed]);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    opponentMilestonesRef.current = new Set();
    if (botMoveFallbackRef.current) clearTimeout(botMoveFallbackRef.current);
    botMoveFallbackRef.current = null;
    botMovePendingRef.current = null;
    setBotReleaseId(null);
    setRivalFeed(null);
    if (room?.started) {
      raceBotPlanRef.current = makeSpeedRaceBotPlan();
      heartsRef.current = MULTIPLAYER_HEARTS;
      setHearts(MULTIPLAYER_HEARTS);
      setHeartImpact(null);
    }
  }, [room?.code, room?.seed, room?.started]);

  useEffect(() => {
    if (!opponent || !level || raceOver || startIn > 0) return;
    const count = opponentRemoved.length;
    let newest: number | null = null;
    for (const milestone of OPPONENT_MILESTONES) {
      if (count < milestone) continue;
      if (opponentMilestonesRef.current.has(milestone)) continue;
      opponentMilestonesRef.current.add(milestone);
      newest = milestone;
    }
    if (newest == null) return;
    const name = opponent.name?.trim() || 'Opponent';
    setRivalFeed({ emoji: opponent.emoji || '👤', name, count: newest });
    playSfx('heartBreak');
    if (rivalFeedTimerRef.current) clearTimeout(rivalFeedTimerRef.current);
    rivalFeedTimerRef.current = setTimeout(() => setRivalFeed(null), 2400);
  }, [level, opponent, opponentRemoved.length, raceOver, startIn]);

  useEffect(
    () => () => {
      if (rivalFeedTimerRef.current) clearTimeout(rivalFeedTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!entryConfirmed) return;
    if (!canAffordMatch(coinBalance())) return;
    const attemptId = ++searchAttemptRef.current;
    const socket = io(apiBase(), SOCKET_OPTIONS);
    socketRef.current = socket;

    const startOfflineFallback = () => {
      if (searchAttemptRef.current !== attemptId || roomRef.current?.started) return;
      startLocalBotRace(attemptId);
    };

    const applyRoom = (next: RaceRoom) => {
      if (searchAttemptRef.current !== attemptId) return;
      if (next?.mode !== 'race' || !next.started) return;
      stopQueueCountdown();
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
      let merged = mergeRaceRoomFromServer(next, roomRef.current, socket.id);
      const invalidClearResult =
        merged.winReason === 'clear' &&
        !hasDeclaredSpeedRaceWinner(merged.winnerId, merged.players);
      if (invalidClearResult) {
        merged = { ...merged, winnerId: null, winReason: null };
      }
      roomRef.current = merged;
      setRoom(merged);
      if (socket.id) setMyId(socket.id);
      setNow(Date.now());
      setSearching(false);
      setInQueue(false);
      setSecondsLeft(0);
      const vsHuman = next.players.some(
        (player) => player.id !== socket.id && !isAutomatedOpponent(player),
      );
      setNote(
        invalidClearResult
          ? 'Invalid win result ignored. Match continues.'
          : vsHuman
            ? 'Live player connected!'
            : '',
      );
    };

    searchTimerRef.current = setTimeout(startOfflineFallback, RACE_QUEUE_SECONDS * 1000 + 2000);
    countdownRef.current = setInterval(() => {
      setSecondsLeft((value) => Math.max(0, value - 1));
      setNow(Date.now());
    }, 1000);

    const joinQueue = () => {
      socket.emit('race-queue', {
        name: playerNameRef.current,
        emoji: '🚀',
        coins: coinBalance(),
      });
    };

    socket.on('connect', () => {
      serverConnectedRef.current = true;
      setServerReachable(true);
      setMyId(socket.id ?? '');
      setNote('');
      joinQueue();
    });
    socket.on('queue', () => {
      setInQueue(true);
      setSecondsLeft(RACE_QUEUE_SECONDS);
    });
    socket.on('room', applyRoom);
    socket.on('connect_error', (error) => {
      setServerReachable(false);
      setNote(
        Platform.OS === 'web'
          ? `Cannot connect to ${apiBase()}: ${error.message}`
          : `Cannot connect to game server: ${error.message}`,
      );
    });
    socket.on('disconnect', () => {
      serverConnectedRef.current = false;
      setServerReachable(false);
    });
    socket.on('error_msg', (message: string) => {
      stopQueueCountdown();
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
      setSearching(false);
      setInQueue(false);
      setNote(message);
    });
    socket.on('race_move_rejected', (message: string) => {
      setNote(message || 'Move was not accepted. Please try again.');
      socket.emit('race-state');
    });

    return () => {
      stopQueueCountdown();
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      const liveOnline =
        roomRef.current?.started &&
        roomRef.current.mode === 'race' &&
        !roomRef.current.code.startsWith('LOCAL-');
      if (liveOnline) return;
      if (searchingRef.current) {
        socket.emit('race-queue-leave');
      }
      socket.off('room', applyRoom);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [attempt, entryConfirmed]);

  useEffect(() => {
    if (!room?.started || raceOver) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [raceOver, room?.started]);

  useEffect(() => {
    if (!room?.started || raceOver || startIn > 0) return;
    if (now < raceDeadline) return;
    setRoom((current) => {
      if (!current || current.winnerId || current.winReason === 'draw') return current;
      const ended = { ...current, winnerId: null, winReason: 'draw' as const };
      roomRef.current = ended;
      return ended;
    });
  }, [now, raceDeadline, raceOver, room?.started, startIn]);

  const botCleared = opponentRemoved.length;
  const myClearedRef = useRef(myRemoved.length);
  myClearedRef.current = myRemoved.length;

  function finishBotMove(id: string) {
    const pending = botMovePendingRef.current;
    if (!pending || pending.id !== id) return;
    botMovePendingRef.current = null;
    if (botMoveFallbackRef.current) clearTimeout(botMoveFallbackRef.current);
    botMoveFallbackRef.current = null;
    setBotReleaseId(null);
    setRoom((current) => {
      if (!current || current.winnerId || current.winReason === 'draw') return current;
      const racer = current.players.find((player) => player.seat === pending.seat);
      if (!racer || !isAutomatedOpponent(racer)) return current;
      const currentRemoved = current.raceRemoved[pending.seat];
      if (currentRemoved.includes(id)) return current;
      const nextRemoved = [...currentRemoved, id];
      const nextRaceRemoved = { ...current.raceRemoved, [pending.seat]: nextRemoved };
      const nextRoom =
        level && hasClearedSpeedRaceBoard(level.arrows, nextRemoved)
          ? { ...current, raceRemoved: nextRaceRemoved, winnerId: racer.id, winReason: 'clear' as const }
          : { ...current, raceRemoved: nextRaceRemoved };
      roomRef.current = nextRoom;
      return nextRoom;
    });
  }

  useEffect(() => {
    if (!room || !level || !room.started || raceOver || startIn > 0) return;
    if (botMovePendingRef.current) return;
    const deadline = room.raceStartAt + raceLimitMs;
    const auto = room.players.find((player) => player.seat !== mySeat && isAutomatedOpponent(player));
    if (!auto) return;
    const autoRemoved = room.raceRemoved[auto.seat];
    const plan = raceBotPlanRef.current ?? makeSpeedRaceBotPlan();
    raceBotPlanRef.current = plan;
    const turn = chooseSpeedRaceBotMove(level, autoRemoved, {
      plan,
      humanCleared: myClearedRef.current,
    });
    if (!turn) return;
    const botSeat = auto.seat;
    const timer = setTimeout(() => {
      if (Date.now() >= deadline) return;
      botMovePendingRef.current = { id: turn.id, seat: botSeat };
      if (watchingOpponent) {
        setBotReleaseId(turn.id);
        botMoveFallbackRef.current = setTimeout(() => finishBotMove(turn.id), BOT_MOVE_FALLBACK_MS);
        return;
      }
      finishBotMove(turn.id);
    }, turn.thinkMs);
    return () => clearTimeout(timer);
  }, [botCleared, level, mySeat, raceLimitMs, raceOver, room?.code, room?.raceStartAt, room?.started, startIn, watchingOpponent]);

  function raceMiss() {
    if (raceOver || startIn > 0 || watchingOpponent || !roomRef.current) return;
    playSfx('heartBreak');
    const left = Math.max(0, heartsRef.current - 1);
    heartsRef.current = left;
    setHearts(left);
    const id = ++heartImpactIdRef.current;
    setHeartImpact({ id, index: left });
    if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
    heartImpactTimeoutRef.current = setTimeout(() => {
      setHeartImpact((current) => (current?.id === id ? null : current));
      heartImpactTimeoutRef.current = null;
    }, 650);
    if (left > 0) return;
    const foe = roomRef.current.players.find((player) => player.id !== myId);
    const next: RaceRoom = {
      ...roomRef.current,
      winnerId: foe?.id ?? null,
      winReason: 'hearts',
    };
    roomRef.current = next;
    setRoom(next);
  }

  function clearArrow(id: string) {
    const current = roomRef.current;
    if (!current || current.winnerId || current.winReason === 'draw' || startIn > 0) return false;
    const tick = now > 0 ? now : Date.now();
    const limitMs =
      current.raceLimitMs ?? (level ? speedRaceLimitMs(level.arrows.length) : RACE_LIMIT_MS);
    if (tick >= current.raceStartAt + limitMs) return false;
    const removed = current.raceRemoved[mySeat];
    if (removed.includes(id)) return false;
    const nextRemoved = [...removed, id];
    const nextRaceRemoved = { ...current.raceRemoved, [mySeat]: nextRemoved };
    const onlineHuman =
      Boolean(socketRef.current?.connected) &&
      !current.players.some((player) => player.seat !== mySeat && isAutomatedOpponent(player));
    const next: RaceRoom = level && hasClearedSpeedRaceBoard(level.arrows, nextRemoved)
      ? { ...current, raceRemoved: nextRaceRemoved, winnerId: myId, winReason: 'clear' }
      : { ...current, raceRemoved: nextRaceRemoved };
    roomRef.current = next;
    setRoom(next);
    if (onlineHuman) socketRef.current?.emit('race-launch', { id });
    return true;
  }

  async function shareWatchLink() {
    if (!room?.code) return;
    try {
      await shareRoomWatchLink(room.code);
    } catch {
      setNote('Could not open the share menu. Please try again.');
    }
  }

  function stopAndBack() {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (botMoveFallbackRef.current) clearTimeout(botMoveFallbackRef.current);
    botMoveFallbackRef.current = null;
    botMovePendingRef.current = null;
    socketRef.current?.emit('race-queue-leave');
    if (roomRef.current?.started && !roomRef.current.winnerId) socketRef.current?.emit('leave-match');
    socketRef.current?.disconnect();
    socketRef.current = null;
    onBack();
  }

  function requestBack() {
    if (tutorialMode) {
      if (leaveAsk) {
        setLeaveAsk(false);
        return;
      }
      setLeaveAsk(true);
      return;
    }
    if (entryPromptVisible) {
      setEntryPromptVisible(false);
      setSearching(false);
      onBack();
      return;
    }
    if (leaveAsk) {
      setLeaveAsk(false);
      return;
    }
    if (raceOver) {
      stopAndBack();
      return;
    }
    setLeaveAsk(true);
  }

  function confirmLeave() {
    setLeaveAsk(false);
    if (tutorialMode && onTutorialSkip) {
      socketRef.current?.emit('race-queue-leave');
      socketRef.current?.disconnect();
      socketRef.current = null;
      onTutorialSkip();
      return;
    }
    stopAndBack();
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      requestBack();
      return true;
    });
    return () => sub.remove();
  }, [leaveAsk, raceOver, searching, room?.started, tutorialMode]);

  function raceAgain() {
    socketRef.current?.emit('race-queue-leave');
    socketRef.current?.disconnect();
    socketRef.current = null;
    roomRef.current = null;
    if (botMoveFallbackRef.current) clearTimeout(botMoveFallbackRef.current);
    botMoveFallbackRef.current = null;
    botMovePendingRef.current = null;
    setBotReleaseId(null);
    setRoom(null);
    setMyId('');
    endedKeyRef.current = '';
    opponentMilestonesRef.current = new Set();
    setRivalFeed(null);
    setWatchingOpponent(false);
    setNow(Date.now());
    serverConnectedRef.current = false;
    setServerReachable(false);
    setInQueue(false);
    setSearching(true);
    setEntryConfirmed(false);
    setEntryPromptVisible(true);
    setSecondsLeft(RACE_QUEUE_SECONDS);
    setNote('');
    setAttempt((value) => value + 1);
  }

  async function confirmRaceEntry() {
    if (!canAffordMatch(coinBalance()) || entryConfirmationRef.current) return;
    entryConfirmationRef.current = true;
    try {
      await showMultiplayerInterstitialIfDue();
    } finally {
      entryConfirmationRef.current = false;
    }
    setEntryPromptVisible(false);
    setEntryConfirmed(true);
    setSearching(true);
    setSecondsLeft(RACE_QUEUE_SECONDS);
    setAttempt((value) => value + 1);
  }

  function watchRace() {
    setEntryPromptVisible(false);
    setSearching(false);
    onBack();
    router.push('/watch');
  }

  const raceHud = Boolean(room && level && !searching);
  const raceIntroKey = room && level ? `${room.code}-${room.seed}-${attempt}` : 'race';

  return (
    <View style={[styles.root, { backgroundColor: palette.paper }]}>
      {searching ? <MultiplayerWaitBanner ink={palette.mute} soft={palette.soft} /> : null}
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={requestBack} style={[styles.back, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 18 }}>←</Text>
        </Pressable>
        <Text style={[styles.title, { color: palette.ink }]} numberOfLines={1}>
          {resultPopup ? resultPopup.title : '⚡ 1v1'}
        </Text>
        {raceHud ? (
          <HeartMeter
            hearts={hearts}
            maxHearts={MULTIPLAYER_HEARTS}
            impact={heartImpact}
            filledColor={palette.acc}
            emptyColor={palette.mute}
            size={17}
          />
        ) : (
          <View style={styles.back} />
        )}
      </View>
      {searching ? (
        <MultiplayerWaitAds ink={palette.mute} soft={palette.soft} style={{ flex: 1 }}>
          <View style={styles.center}>
            <Text style={[styles.headline, { color: palette.ink }]}>
              {secondsLeft > 0 ? `Finding a real player… ${secondsLeft}s` : 'Finding a real player…'}
            </Text>
            <Text style={{ color: palette.mute, fontWeight: '700', textAlign: 'center' }}>
              {serverReachable
                ? inQueue
                  ? 'Waiting for an opponent…'
                  : 'Connecting…'
                : 'Connecting to game server…'}
            </Text>
            {note ? <Text style={{ color: palette.acc, fontWeight: '700', textAlign: 'center' }}>{note}</Text> : null}
            <Pressable accessibilityRole="button" onPress={requestBack} style={[styles.action, { backgroundColor: palette.soft }]}>
              <Text style={{ color: palette.ink, fontWeight: '800' }}>Cancel</Text>
            </Pressable>
          </View>
        </MultiplayerWaitAds>
      ) : room && level ? (
        <>
          <GameChromeIntro introKey={raceIntroKey}>
          <View style={styles.racers}>
            <RacerProfile
              emoji={myEmoji}
              name={myLabel}
              cleared={myRemoved.length}
              total={level.arrows.length}
              selected={!watchingOpponent}
              onPress={() => setWatchingOpponent(false)}
              palette={palette}
            />
            <Text style={{ color: palette.acc, fontWeight: '900', fontSize: 18 }}>VS</Text>
            <RacerProfile
              emoji={opponent?.emoji || '👤'}
              name={opponent?.name?.trim() || 'Racer'}
              cleared={opponentRemoved.length}
              total={level.arrows.length}
              selected={watchingOpponent}
              onPress={() => setWatchingOpponent(true)}
              palette={palette}
            />
          </View>
          <View style={[styles.progressTrack, { backgroundColor: palette.soft }]}>
            <View
              style={[
                styles.progressMine,
                {
                  width: `${100 * progressRemoved.length / level.arrows.length}%`,
                  backgroundColor: watchingOpponent ? palette.ink : palette.acc,
                },
              ]}
            />
          </View>
          <Text style={[styles.status, { color: raceSecondsLeft <= 10 && !raceOver ? palette.acc : palette.mute }]}>
            {raceOver
              ? resultPopup?.detail
              : startIn > 0
                ? `Get ready · ${startIn}${liveOpponent ? ' · live match' : ''}`
                : `${raceSecondsLeft}s left · clear all ${level.arrows.length} arrows${liveOpponent ? ' · live' : ''}`}
          </Text>
          {note ? <Text style={[styles.status, { color: palette.acc }]}>{note}</Text> : null}
          <Text style={[styles.boardLabel, { color: palette.mute }]}>
            {watchingOpponent
              ? `${opponent?.emoji || '👤'} ${opponent?.name || 'Racer'} — view only`
              : `${myEmoji} Your board — tap to play`}
          </Text>
          </GameChromeIntro>
          {liveOpponent && room && !room.code.startsWith('LOCAL-') ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void shareWatchLink()}
              style={[styles.shareWatch, { backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.ink, fontWeight: '800' }}>
                Share watch link · {room.watcherCount ?? 0} watching
              </Text>
            </Pressable>
          ) : null}
          <GameStageIntro introKey={raceIntroKey} style={styles.boardStage}>
            {heartImpact ? <HeartBreakImpact key={heartImpact.id} inline /> : null}
            <BoardZoom
              key={raceIntroKey}
              cellSize={cellSize}
              fitScreen
              autoZoomAfterReveal={level.arrows.length > 30}
            >
              <View style={{ width: level.cols * cellSize, height: level.rows * cellSize }}>
                <Board
                  level={level}
                  arrows={level.arrows.filter((arrow) => !boardRemoved.includes(arrow.id))}
                  cellSize={cellSize}
                  bare
                  lockMissesDuringFeedback
                  allowValidTapsDuringFeedback
                  disabled={Boolean(raceOver || startIn > 0 || watchingOpponent || raceSecondsLeft <= 0 || hearts <= 0)}
                  colorFor={() => palette.ink}
                  onClear={clearArrow}
                  onMiss={raceMiss}
                  clearOnTap="start"
                  departPace="fast"
                  deferQueuedTap
                  touchBoost={1.25}
                  tapSlop={36}
                  tapRipple={false}
                  releaseId={watchingOpponent ? botReleaseId : null}
                  onReleased={finishBotMove}
                />
              </View>
            </BoardZoom>
          </GameStageIntro>
          <Modal visible={Boolean(resultPopup)} transparent animationType="fade">
            <View style={styles.resultVeil}>
              <View style={[styles.resultCard, { backgroundColor: palette.card }]}>
                <ResultEmoji won={Boolean(resultPopup?.won)} active={Boolean(resultPopup)} />
                <Text style={[styles.resultTitle, { color: palette.ink }]}>{resultPopup?.title}</Text>
                <Text style={{ color: palette.mute, fontWeight: '700', textAlign: 'center', lineHeight: 20 }}>
                  {resultPopup?.detail}
                </Text>
                {note ? <Text style={{ color: palette.acc, fontWeight: '800', textAlign: 'center' }}>{note}</Text> : null}
                <View style={styles.resultActions}>
                  <Pressable accessibilityRole="button" onPress={raceAgain} style={[styles.action, { backgroundColor: palette.ink }]}>
                    <Text style={{ color: palette.paper, fontWeight: '800' }}>Race again</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={stopAndBack} style={[styles.action, { backgroundColor: palette.soft }]}>
                    <Text style={{ color: palette.ink, fontWeight: '800' }}>Done</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
        </>
      ) : (
        <View style={styles.center}>
          <Text style={[styles.headline, { color: palette.ink }]}>{note || 'Race could not start'}</Text>
          <Pressable accessibilityRole="button" onPress={raceAgain} style={[styles.action, { backgroundColor: palette.ink }]}>
            <Text style={{ color: palette.paper, fontWeight: '800' }}>Try again</Text>
          </Pressable>
        </View>
      )}
      {raceHud ? <GameBottomBanner ink={palette.mute} soft={palette.soft} /> : null}
      {raceHud && rivalFeed ? (
        <View style={[styles.rivalFeed, { backgroundColor: palette.ink }]} pointerEvents="none">
          <Text style={styles.rivalFeedEmoji}>{rivalFeed.emoji}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.rivalFeedTitle} numberOfLines={1}>{rivalFeed.name}</Text>
            <Text style={styles.rivalFeedSub}>Completed {rivalFeed.count} arrows!</Text>
          </View>
        </View>
      ) : null}
      <StreakEarnedModal
        info={streakEarned}
        cardColor={palette.card}
        inkColor={palette.ink}
        muteColor={palette.mute}
        onDismiss={() => setStreakEarned(null)}
      />
      <LeaveConfirm
        visible={leaveAsk}
        title={tutorialMode ? 'Do you want to skip?' : 'Do you want to leave?'}
        leaveLabel={tutorialMode ? 'Skip' : 'Leave'}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        detail={
          tutorialMode
            ? 'Skip the tutorial and go to Home.'
            : searching
              ? 'Stop searching for a 1v1 opponent.'
              : room?.started
                ? 'You will leave this race.'
                : undefined
        }
        onLeave={confirmLeave}
        onCancel={() => setLeaveAsk(false)}
      />
      <MatchEntryPrompt
        visible={entryPromptVisible}
        balance={progress.coins}
        onConfirm={confirmRaceEntry}
        onWatch={watchRace}
        onCancel={() => {
          setEntryPromptVisible(false);
          setSearching(false);
          onBack();
        }}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        accentColor={palette.acc}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12, position: 'relative' },
  header: { flexDirection: 'row', minHeight: 44, alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  title: { flex: 1, textAlign: 'center', fontWeight: '900', fontSize: 19 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  headline: { textAlign: 'center', fontWeight: '900', fontSize: 22 },
  action: { minHeight: 48, borderRadius: 18, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  shareWatch: { minHeight: 42, borderRadius: 16, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  racers: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  racerCard: {
    flex: 1,
    minHeight: 58,
    borderWidth: 2,
    borderRadius: 16,
    paddingHorizontal: 8,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  racerAvatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  racerEmoji: { fontSize: 22 },
  racerMeta: { flex: 1, minWidth: 0, gap: 2 },
  progressTrack: { height: 7, borderRadius: 99, overflow: 'hidden', marginTop: 8 },
  progressMine: { height: '100%', borderRadius: 99 },
  status: { textAlign: 'center', fontWeight: '800', minHeight: 20, marginTop: 5 },
  boardLabel: { textAlign: 'center', fontWeight: '800', marginTop: 4 },
  boardStage: { flex: 1, minHeight: 180, marginTop: 4 },
  rivalFeed: {
    position: 'absolute',
    top: 52,
    left: 14,
    right: 14,
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
      android: { elevation: 6 },
      default: {},
    }),
  },
  rivalFeedEmoji: { fontSize: 26 },
  rivalFeedTitle: { color: '#FFFDF8', fontWeight: '900', fontSize: 15 },
  rivalFeedSub: { color: 'rgba(255,253,248,0.92)', fontWeight: '800', fontSize: 13, marginTop: 1 },
  resultVeil: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  resultCard: { borderRadius: 24, padding: 24, width: '100%', maxWidth: 340, gap: 12, alignItems: 'center' },
  resultTitle: { fontSize: 26, fontWeight: '900', textAlign: 'center' },
  resultActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
