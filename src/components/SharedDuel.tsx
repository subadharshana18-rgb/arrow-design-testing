import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { canExit, occupancy, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors, REACTIONS, type Seat, type WinReason } from '../theme';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import { Button } from './ui';

type Props = {
  level: Level;
  rocketIds: string[];
  goal: number;
  names?: Record<Seat, string>;
  emoji?: Record<Seat, string>;
  moveSeconds?: number;
  disabled?: boolean;
  you?: Seat;
  sync?: {
    turn: Seat;
    hearts: Record<Seat, number>;
    blasts: Record<Seat, number>;
    removed: string[];
    deadline: number | null;
  };
  reaction?: { seat: Seat; emoji: string; nonce: number } | null;
  onLaunch?: (id: string, info: { rocket: boolean; ownedLeft: number }) => void;
  onMiss?: () => void;
  onStuck?: () => void;
  onReact?: (emoji: string) => void;
  onWin: (player: Seat, reason: WinReason) => void;
  onReset?: () => void;
  onNewPuzzle?: () => void;
  newPuzzleLabel?: string;
};

const START_HEARTS = 3;

function isRocket(arrow: Arrow, rocketIds: Set<string>): boolean {
  return rocketIds.has(arrow.id) || arrow.owner == null;
}

function canPlay(arrow: Arrow, arrows: Arrow[], rows: number, cols: number): boolean {
  return canExit(arrow, occupancy(arrows), rows, cols);
}

export function SharedDuel({
  level,
  rocketIds,
  goal,
  names = { 1: 'Player 1', 2: 'Player 2' },
  emoji = { 1: '🚀', 2: '🐯' },
  moveSeconds = 0,
  disabled,
  you,
  sync,
  reaction,
  onLaunch,
  onMiss,
  onStuck,
  onReact,
  onWin,
  onReset,
  onNewPuzzle,
  newPuzzleLabel = 'New puzzle',
}: Props) {
  const { width, height } = useWindowDimensions();
  const rocketSet = useMemo(() => new Set(rocketIds), [rocketIds]);
  const [arrows, setArrows] = useState<Arrow[]>(level.arrows);
  const [turn, setTurn] = useState<Seat>(1);
  const [hearts, setHearts] = useState<Record<Seat, number>>({ 1: START_HEARTS, 2: START_HEARTS });
  const [blasts, setBlasts] = useState<Record<Seat, number>>({ 1: 0, 2: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [clock, setClock] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [flash, setFlash] = useState<string | null>(null);
  const [shownReaction, setShownReaction] = useState<Props['reaction']>(null);
  const [releaseId, setReleaseId] = useState<string | null>(null);
  const arrowsRef = useRef(arrows);
  const turnRef = useRef(turn);
  const heartsRef = useRef(hearts);
  const blastsRef = useRef(blasts);
  const wonRef = useRef(false);
  const seenRockets = useRef(0);
  const launchedRef = useRef(false);
  const seenTurn = useRef<Seat>(1);
  const onWinRef = useRef(onWin);
  const onLaunchRef = useRef(onLaunch);
  const onMissRef = useRef(onMiss);
  const onStuckRef = useRef(onStuck);
  arrowsRef.current = arrows;
  onWinRef.current = onWin;
  onLaunchRef.current = onLaunch;
  onMissRef.current = onMiss;
  onStuckRef.current = onStuck;

  const activeTurn = sync?.turn ?? turn;
  const activeHearts = sync?.hearts ?? hearts;
  const activeBlasts = sync?.blasts ?? blasts;
  turnRef.current = activeTurn;
  heartsRef.current = activeHearts;
  blastsRef.current = activeBlasts;
  if (seenTurn.current !== activeTurn) {
    seenTurn.current = activeTurn;
    launchedRef.current = false;
  }

  const removedKey = sync?.removed.join(',') ?? '';
  const online = sync != null;
  const removedRef = useRef<string[]>([]);
  const shownLeave = useRef(new Set<string>());
  removedRef.current = sync?.removed ?? [];

  useEffect(() => {
    if (!online) return;
    const removed = removedRef.current;
    const waiting = removed.filter(
      (id) => !shownLeave.current.has(id) && arrowsRef.current.some((arrow) => arrow.id === id),
    );
    const hide = new Set(removed.filter((id) => !waiting.includes(id)));
    const next = level.arrows.filter((arrow) => !hide.has(arrow.id));
    arrowsRef.current = next;
    setArrows(next);
    setReleaseId((current) => current ?? waiting[0] ?? null);
    const released = removed.filter((id) => rocketSet.has(id)).length;
    if (released > seenRockets.current) {
      setFlash('Rocket blast');
      const timer = setTimeout(() => setFlash(null), 900);
      seenRockets.current = released;
      return () => clearTimeout(timer);
    }
    seenRockets.current = released;
  }, [removedKey, online, level, rocketSet]);

  const cellSize = useMemo(() => {
    const availW = box.w > 0 ? box.w : Math.max(280, width - 16);
    const availH = box.h > 0 ? box.h : Math.max(160, height - 210);
    return Math.max(6, Math.floor(Math.min(availW / level.cols, availH / level.rows)));
  }, [box.w, box.h, width, height, level.cols, level.rows]);

  useEffect(() => {
    if (disabled || wonRef.current || launchedRef.current) return;
    const gone = new Set(removedRef.current);
    const board = arrows.filter((arrow) => !gone.has(arrow.id));
    const legal = board.filter((arrow) => isRocket(arrow, rocketSet) || arrow.owner === activeTurn);
    if (legal.length === 0) return;
    if (legal.some((arrow) => canPlay(arrow, board, level.rows, level.cols))) return;
    wonRef.current = true;
    if (online) onStuckRef.current?.();
    else onWinRef.current(activeTurn === 1 ? 2 : 1, 'stuck');
  }, [arrows, activeTurn, disabled, level.rows, level.cols, rocketSet, online]);

  useEffect(() => {
    if (online || disabled || moveSeconds <= 0 || wonRef.current) {
      setDeadline(null);
      return;
    }
    const next = Date.now() + moveSeconds * 1000;
    setDeadline(next);
    const timer = setTimeout(() => {
      if (wonRef.current) return;
      const player = turnRef.current;
      const left = heartsRef.current[player] - 1;
      const updated = { ...heartsRef.current, [player]: Math.max(0, left) };
      heartsRef.current = updated;
      setHearts(updated);
      if (left <= 0) {
        wonRef.current = true;
        onWinRef.current(player === 1 ? 2 : 1, 'hearts');
        return;
      }
      const nextTurn: Seat = player === 1 ? 2 : 1;
      turnRef.current = nextTurn;
      setTurn(nextTurn);
      setClock((value) => value + 1);
    }, moveSeconds * 1000);
    return () => clearTimeout(timer);
  }, [clock, online, disabled, moveSeconds]);

  const liveDeadline = sync ? sync.deadline : deadline;
  useEffect(() => {
    if (liveDeadline == null) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [liveDeadline]);

  useEffect(() => {
    if (!reaction) return;
    setShownReaction(reaction);
    const timer = setTimeout(() => setShownReaction(null), 2000);
    return () => clearTimeout(timer);
  }, [reaction]);

  function arrowReleased(id: string) {
    shownLeave.current.add(id);
    const removed = removedRef.current;
    const waiting = removed.filter(
      (item) => !shownLeave.current.has(item) && arrowsRef.current.some((arrow) => arrow.id === item && arrow.id !== id),
    );
    const next = level.arrows.filter((arrow) => !removed.includes(arrow.id) || waiting.includes(arrow.id));
    arrowsRef.current = next;
    setArrows(next);
    setReleaseId(waiting[0] ?? null);
  }

  function clearArrow(id: string) {
    const current = arrowsRef.current;
    const arrow = current.find((item) => item.id === id);
    if (!arrow) return;
    const rocket = isRocket(arrow, rocketSet);
    if (!rocket && arrow.owner !== turnRef.current) return;
    if (!canPlay(arrow, current, level.rows, level.cols)) return;
    const next = withoutArrow(current, id);
    arrowsRef.current = next;
    setArrows(next);
    const owner: Seat = rocket ? turnRef.current : arrow.owner === 2 ? 2 : 1;
    const ownedLeft = next.filter((item) => item.owner === owner).length;
    if (sync) {
      launchedRef.current = true;
      onLaunchRef.current?.(id, { rocket, ownedLeft });
      return;
    }
    if (rocket) {
      const scored = { ...blastsRef.current, [owner]: blastsRef.current[owner] + 1 };
      blastsRef.current = scored;
      setBlasts(scored);
      setFlash(scored[owner] >= goal ? 'Rocket blast' : `Blast ${scored[owner]}/${goal}`);
      setTimeout(() => setFlash(null), 900);
      if (scored[owner] >= goal && !wonRef.current) {
        wonRef.current = true;
        onWinRef.current(owner, 'rocket');
        return;
      }
    }
    if (ownedLeft === 0 && !wonRef.current) {
      wonRef.current = true;
      onWinRef.current(owner, 'clear');
      return;
    }
    const nextTurn: Seat = owner === 1 ? 2 : 1;
    turnRef.current = nextTurn;
    setTurn(nextTurn);
    setClock((value) => value + 1);
  }

  function miss() {
    if (disabled || wonRef.current) return;
    if (sync) {
      onMissRef.current?.();
      return;
    }
    const player = turnRef.current;
    const next = heartsRef.current[player] - 1;
    const updated = { ...heartsRef.current, [player]: Math.max(0, next) };
    heartsRef.current = updated;
    setHearts(updated);
    setClock((value) => value + 1);
    if (next <= 0) {
      wonRef.current = true;
      onWinRef.current(player === 1 ? 2 : 1, 'hearts');
    }
  }

  function restart() {
    wonRef.current = false;
    seenRockets.current = 0;
    arrowsRef.current = level.arrows;
    turnRef.current = 1;
    const freshHearts = { 1: START_HEARTS, 2: START_HEARTS };
    const freshBlasts = { 1: 0, 2: 0 };
    heartsRef.current = freshHearts;
    blastsRef.current = freshBlasts;
    setArrows(level.arrows);
    setTurn(1);
    setHearts(freshHearts);
    setBlasts(freshBlasts);
    setFlash(null);
    setClock((value) => value + 1);
    onReset?.();
  }

  const secondsLeft =
    liveDeadline == null ? null : Math.max(0, Math.ceil((liveDeadline - now) / 1000));
  const timerRatio =
    secondsLeft == null || moveSeconds <= 0 ? 0 : Math.max(0, Math.min(1, secondsLeft / moveSeconds));
  const rocketsLeft = arrows.filter((arrow) => isRocket(arrow, rocketSet)).length;

  return (
    <View style={styles.wrap}>
      <View style={styles.scores}>
        <PlayerCard
          emoji={emoji[1]}
          name={names[1]}
          you={you === 1}
          active={activeTurn === 1}
          tone="dark"
          hearts={activeHearts[1]}
          blasts={goal > 1 ? `${activeBlasts[1]}/${goal}` : undefined}
          reaction={shownReaction?.seat === 1 ? shownReaction.emoji : null}
          clock={activeTurn === 1 && secondsLeft != null ? { seconds: secondsLeft, ratio: timerRatio } : null}
        />
        <View style={styles.center}>
          {rocketsLeft > 0 ? (
            <Text style={styles.rocketCount}>{rocketsLeft === 1 ? '1 blue' : `${rocketsLeft} blue`}</Text>
          ) : null}
          <Text style={styles.turn}>{emoji[activeTurn]}</Text>
        </View>
        <PlayerCard
          emoji={emoji[2]}
          name={names[2]}
          you={you === 2}
          active={activeTurn === 2}
          tone="red"
          hearts={activeHearts[2]}
          blasts={goal > 1 ? `${activeBlasts[2]}/${goal}` : undefined}
          reaction={shownReaction?.seat === 2 ? shownReaction.emoji : null}
          clock={activeTurn === 2 && secondsLeft != null ? { seconds: secondsLeft, ratio: timerRatio } : null}
        />
      </View>
      {moveSeconds > 0 ? (
        <View style={styles.timerTrack}>
          <View style={[styles.timerFill, { width: `${timerRatio * 100}%` }]} />
        </View>
      ) : null}
      {flash ? (
        <View style={styles.flash}>
          <Text style={styles.flashText}>{flash}</Text>
        </View>
      ) : level.shape ? (
        <Text style={styles.hint}>{level.shape}</Text>
      ) : null}
      <View
        style={styles.boardWrap}
        onLayout={(event) => {
          const next = { w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height };
          setBox((current) => (current.w === next.w && current.h === next.h ? current : next));
        }}
      >
        <BoardZoom>
          <Board
            level={level}
            arrows={arrows}
            cellSize={cellSize}
            disabled={disabled}
            activeOwner={activeTurn}
            colorFor={(arrow) => (isRocket(arrow, rocketSet) ? colors.rocket : arrow.owner === 2 ? colors.red : colors.ink)}
            onClear={clearArrow}
            onMiss={miss}
            releaseId={releaseId}
            onReleased={arrowReleased}
          />
        </BoardZoom>
      </View>
      {onReact ? (
        <View style={styles.reactions}>
          {REACTIONS.map((item) => (
            <Pressable key={item} accessibilityRole="button" onPress={() => onReact(item)} style={styles.reaction}>
              <Text style={styles.reactionText}>{item}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {onReset || onNewPuzzle ? (
        <View style={styles.actions}>
          {onReset ? (
            <View style={styles.action}>
              <Button label="↺" tone="ghost" onPress={restart} />
            </View>
          ) : null}
          {onNewPuzzle ? (
            <View style={styles.action}>
              <Button label={newPuzzleLabel} tone="primary" onPress={onNewPuzzle} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function TurnRing({ seconds, ratio, color, emoji }: { seconds: number; ratio: number; color: string; emoji: string }) {
  const size = 46;
  const stroke = 3.5;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const remain = Math.max(0, Math.min(1, ratio));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={colors.line} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={seconds <= 5 ? colors.accent : color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${length} ${length}`}
          strokeDashoffset={length * (1 - remain)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={styles.emoji}>{emoji}</Text>
    </View>
  );
}

function PlayerCard({
  emoji,
  you,
  active,
  tone,
  hearts,
  blasts,
  reaction,
  clock,
}: {
  emoji: string;
  name: string;
  you?: boolean;
  active: boolean;
  tone: 'dark' | 'red';
  hearts: number;
  blasts?: string;
  reaction: string | null;
  clock?: { seconds: number; ratio: number } | null;
}) {
  return (
    <View style={[styles.score, active && (tone === 'red' ? styles.scoreOnRed : styles.scoreOn)]}>
      {reaction ? <Text style={styles.bubble}>{reaction}</Text> : null}
      <View style={styles.profileRow}>
        {clock ? (
          <TurnRing seconds={clock.seconds} ratio={clock.ratio} color={tone === 'red' ? colors.red : colors.text} emoji={emoji} />
        ) : (
          <Text style={styles.emoji}>{emoji}</Text>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[styles.player, tone === 'red' && styles.playerRed]} numberOfLines={1}>
            {you ? 'You' : 'Opponent'}
          </Text>
          <Text style={styles.hearts}>
            <Text style={{ color: hearts > 0 ? colors.accent : colors.line }}>{'♥'.repeat(Math.max(hearts, 0))}</Text>
            <Text style={styles.heartsEmpty}>{'♡'.repeat(Math.max(0, START_HEARTS - hearts))}</Text>
          </Text>
        </View>
      </View>
      {blasts ? <Text style={styles.blasts}>{blasts} blasts</Text> : null}
      {active ? <Text style={styles.yourTurn}>{clock ? `${clock.seconds}s` : 'Turn'}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minHeight: 0,
    gap: 8,
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'center',
  },
  scores: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  score: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 1,
    minHeight: 92,
  },
  scoreOn: {
    borderColor: colors.text,
  },
  scoreOnRed: {
    borderColor: colors.red,
  },
  emoji: {
    fontSize: 22,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  player: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 14,
  },
  playerRed: {
    color: colors.red,
  },
  hearts: {
    fontSize: 15,
    letterSpacing: 1,
    fontWeight: '800',
  },
  heartsEmpty: {
    color: colors.line,
  },
  blasts: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '800',
  },
  yourTurn: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  bubble: {
    position: 'absolute',
    right: 8,
    top: 6,
    fontSize: 22,
  },
  center: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rocketCount: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  turn: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  timerTrack: {
    height: 6,
    borderRadius: 99,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  timerFill: {
    height: '100%',
    backgroundColor: colors.rocket,
  },
  hint: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  flash: {
    backgroundColor: colors.rocket,
    borderRadius: 10,
    paddingVertical: 6,
  },
  flashText: {
    color: '#F7FBFF',
    textAlign: 'center',
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  boardWrap: {
    flex: 1,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  reactions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  reaction: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionText: {
    fontSize: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  action: {
    flex: 1,
  },
});
