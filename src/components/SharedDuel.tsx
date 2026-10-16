import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { fittingCellSize } from '../game/boardLayout';
import { canExit, occupancy, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors, REACTIONS, type Seat, type WinReason } from '../theme';
import { Board } from './Board';
import { SfxPressable as Pressable } from './SfxPressable';
import { Button } from './ui';

type Props = {
  level: Level;
  rocketIds: string[];
  goal: number;
  names?: Record<Seat, string>;
  emoji?: Record<Seat, string>;
  moveSeconds?: number;
  disabled?: boolean;
  /** Match has a winner — not the same as waiting for opponent's turn. */
  finished?: boolean;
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
  /** Fired when the move clock hits zero (heart loss; turn stays until a launch). */
  onTurnTimeout?: () => void;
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
  finished = false,
  you,
  sync,
  reaction,
  onLaunch,
  onMiss,
  onTurnTimeout,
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
  const [fallbackDeadline, setFallbackDeadline] = useState<number | null>(null);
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
  const pendingLaunchRef = useRef<string | null>(null);
  const [inputLocked, setInputLocked] = useState(false);
  const seenTurn = useRef<Seat>(1);
  const onWinRef = useRef(onWin);
  const onLaunchRef = useRef(onLaunch);
  const onMissRef = useRef(onMiss);
  const onTurnTimeoutRef = useRef(onTurnTimeout);
  const onStuckRef = useRef(onStuck);
  arrowsRef.current = arrows;
  onWinRef.current = onWin;
  onLaunchRef.current = onLaunch;
  onMissRef.current = onMiss;
  onTurnTimeoutRef.current = onTurnTimeout;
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
    pendingLaunchRef.current = null;
    if (inputLocked) setInputLocked(false);
  }

  // Your turn again — never keep the board locked from a prior launch / slide.
  useEffect(() => {
    if (finished || disabled) return;
    launchedRef.current = false;
    pendingLaunchRef.current = null;
    setInputLocked(false);
  }, [activeTurn, disabled, finished]);

  const removedKey = sync?.removed.join(',') ?? '';
  const online = sync != null;
  const removedRef = useRef<string[]>([]);
  /** Slide finished — arrow can leave the board list. */
  const shownLeave = useRef(new Set<string>());
  /** Local tap owns the slide (Board.depart) — do not strip or remote-animate. */
  const localDepartIds = useRef(new Set<string>());
  removedRef.current = sync?.removed ?? [];

  // Unlock if a launch never lands in room.removed (failed / ignored apply).
  useEffect(() => {
    if (!online || finished || !inputLocked) return;
    const pending = pendingLaunchRef.current;
    if (!pending) return;
    if (removedRef.current.includes(pending)) {
      pendingLaunchRef.current = null;
      return;
    }
    const timer = setTimeout(() => {
      if (pendingLaunchRef.current !== pending) return;
      if (removedRef.current.includes(pending)) {
        pendingLaunchRef.current = null;
        return;
      }
      localDepartIds.current.delete(pending);
      launchedRef.current = false;
      pendingLaunchRef.current = null;
      setInputLocked(false);
    }, 500);
    return () => clearTimeout(timer);
  }, [online, finished, inputLocked, removedKey, activeTurn]);

  useEffect(() => {
    if (!online) return;
    const removed = removedRef.current;
    // Remote clears still on the board (not yet slid out). Local taps stay until Board finishes.
    const waiting = removed.filter(
      (id) => !shownLeave.current.has(id) && !localDepartIds.current.has(id),
    );
    const next = level.arrows.filter(
      (arrow) =>
        !removed.includes(arrow.id) ||
        waiting.includes(arrow.id) ||
        localDepartIds.current.has(arrow.id),
    );
    arrowsRef.current = next;
    setArrows(next);
    setReleaseId((current) => {
      if (current && waiting.includes(current)) return current;
      return waiting[0] ?? null;
    });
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
    const availH = box.h > 0 ? box.h : Math.max(200, height - 240);
    // Fit the full duel board in-layout (no BoardZoom scale — that breaks clicks on web).
    return fittingCellSize(availW, availH, level.cols, level.rows, 56, 12);
  }, [box.w, box.h, width, height, level.cols, level.rows]);

  useEffect(() => {
    // Avoid deadlock: on your turn, if none of your arrows can leave, you lose.
    if (disabled || finished || wonRef.current || launchedRef.current) return;
    const gone = new Set(removedRef.current);
    const board = arrows.filter((arrow) => !gone.has(arrow.id));
    const mine = board.filter((arrow) => isRocket(arrow, rocketSet) || arrow.owner === activeTurn);
    if (mine.length === 0) return;
    if (mine.some((arrow) => canPlay(arrow, board, level.rows, level.cols))) return;
    wonRef.current = true;
    if (online) onStuckRef.current?.();
    else onWinRef.current(activeTurn === 1 ? 2 : 1, 'stuck');
  }, [arrows, activeTurn, disabled, finished, level.rows, level.cols, rocketSet, online]);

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

  // Match over — stop every local clock. Do NOT treat "opponent's turn" as finished.
  useEffect(() => {
    if (finished) {
      wonRef.current = true;
      setFallbackDeadline(null);
      setDeadline(null);
      return;
    }
    wonRef.current = false;
  }, [finished]);

  // Display the room clock only — parent/server owns expiry so we don't double-fire timeouts.
  useEffect(() => {
    if (!online || moveSeconds <= 0 || wonRef.current || finished) {
      setFallbackDeadline(null);
      return;
    }
    setFallbackDeadline(sync?.deadline ?? null);
  }, [online, moveSeconds, activeTurn, sync?.deadline, finished]);

  const liveDeadline = finished ? null : online ? (fallbackDeadline ?? sync?.deadline ?? null) : deadline;

  // Always tick while a match clock is active so the bot/opponent ring keeps moving.
  useEffect(() => {
    if (finished || moveSeconds <= 0) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [finished, moveSeconds, activeTurn, liveDeadline]);

  useEffect(() => {
    if (!reaction) return;
    setShownReaction(reaction);
    const timer = setTimeout(() => setShownReaction(null), 2000);
    return () => clearTimeout(timer);
  }, [reaction]);

  function arrowReleased(id: string) {
    localDepartIds.current.delete(id);
    shownLeave.current.add(id);
    const removed = removedRef.current;
    const waiting = removed.filter(
      (item) => item !== id && !shownLeave.current.has(item) && !localDepartIds.current.has(item),
    );
    const next = level.arrows.filter(
      (arrow) =>
        !removed.includes(arrow.id) ||
        waiting.includes(arrow.id) ||
        localDepartIds.current.has(arrow.id),
    );
    arrowsRef.current = next;
    setArrows(next);
    setReleaseId(waiting[0] ?? null);
    if (pendingLaunchRef.current === id) pendingLaunchRef.current = null;
  }

  function clearArrow(id: string): boolean {
    if (disabled || finished || wonRef.current) return false;
    if (sync && launchedRef.current) return false;
    const current = arrowsRef.current;
    const arrow = current.find((item) => item.id === id);
    if (!arrow) return false;
    const rocket = isRocket(arrow, rocketSet);
    if (!rocket && arrow.owner !== turnRef.current) return false;
    if (!canPlay(arrow, current, level.rows, level.cols)) return false;
    const next = withoutArrow(current, id);
    const owner: Seat = rocket ? turnRef.current : arrow.owner === 2 ? 2 : 1;
    const ownedLeft = next.filter((item) => item.owner === owner).length;
    if (sync) {
      // Board.tap already started the slide — keep the arrow until onReleased.
      localDepartIds.current.add(id);
      launchedRef.current = true;
      pendingLaunchRef.current = id;
      setInputLocked(true);
      onLaunchRef.current?.(id, { rocket, ownedLeft });
      return true;
    }
    // Offline / local duel without sync: drop from state; Board.tap runs the slide-out.
    arrowsRef.current = next;
    setArrows(next);
    if (rocket) {
      const scored = { ...blastsRef.current, [owner]: blastsRef.current[owner] + 1 };
      blastsRef.current = scored;
      setBlasts(scored);
      setFlash(scored[owner] >= goal ? 'Rocket blast' : `Blast ${scored[owner]}/${goal}`);
      setTimeout(() => setFlash(null), 900);
      if (scored[owner] >= goal && !wonRef.current) {
        wonRef.current = true;
        onWinRef.current(owner, 'rocket');
        return true;
      }
    }
    if (ownedLeft === 0 && !wonRef.current) {
      wonRef.current = true;
      onWinRef.current(owner, 'clear');
      return true;
    }
    const nextTurn: Seat = owner === 1 ? 2 : 1;
    turnRef.current = nextTurn;
    setTurn(nextTurn);
    setClock((value) => value + 1);
    return true;
  }

  function miss() {
    // finished = match over. Do not use `disabled` here — that is also true on the opponent's turn.
    if (finished || wonRef.current) return;
    if (sync) {
      onMissRef.current?.();
      return;
    }
    const player = turnRef.current;
    const next = heartsRef.current[player] - 1;
    const updated = { ...heartsRef.current, [player]: Math.max(0, next) };
    heartsRef.current = updated;
    setHearts(updated);
    // Do not bump `clock` — wrong tap must not reset the move timer.
    if (next <= 0) {
      wonRef.current = true;
      onWinRef.current(player === 1 ? 2 : 1, 'hearts');
    }
  }

  function restart() {
    wonRef.current = false;
    seenRockets.current = 0;
    shownLeave.current = new Set();
    localDepartIds.current = new Set();
    pendingLaunchRef.current = null;
    launchedRef.current = false;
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
    setInputLocked(false);
    setReleaseId(null);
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
          clock={!finished && activeTurn === 1 && secondsLeft != null ? { seconds: secondsLeft, ratio: timerRatio } : null}
        />
        <View style={styles.center}>
          <Text style={[styles.rocketCount, rocketsLeft <= 0 && styles.lineHidden]}>
            {rocketsLeft > 0 ? (rocketsLeft === 1 ? '1 blue' : `${rocketsLeft} blue`) : ' '}
          </Text>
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
          clock={!finished && activeTurn === 2 && secondsLeft != null ? { seconds: secondsLeft, ratio: timerRatio } : null}
        />
      </View>
      {moveSeconds > 0 ? (
        <View style={[styles.timerTrack, (finished || secondsLeft == null) && styles.timerTrackIdle]}>
          <View style={[styles.timerFill, { width: `${finished || secondsLeft == null ? 0 : timerRatio * 100}%` }]} />
        </View>
      ) : (
        <View style={styles.timerTrackIdle} />
      )}
      <View style={styles.statusLine}>
        {flash ? (
          <View style={styles.flash}>
            <Text style={styles.flashText}>{flash}</Text>
          </View>
        ) : (
          <Text style={styles.hint}>{level.shape || ' '}</Text>
        )}
      </View>
      <View
        style={styles.boardWrap}
        onLayout={(event) => {
          const next = { w: Math.round(event.nativeEvent.layout.width), h: Math.round(event.nativeEvent.layout.height) };
          setBox((current) => (current.w === next.w && current.h === next.h ? current : next));
        }}
      >
        <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
          <Board
            level={level}
            arrows={arrows}
            cellSize={cellSize}
            disabled={Boolean(disabled || inputLocked || finished)}
            activeOwner={activeTurn}
            departPace="slow"
            colorFor={(arrow) => (isRocket(arrow, rocketSet) ? colors.rocket : arrow.owner === 2 ? colors.red : colors.ink)}
            onClear={(id) => {
              if (__DEV__) {
                console.log('[duel] onClear', {
                  id,
                  disabled,
                  inputLocked,
                  finished,
                  turn: activeTurn,
                  you,
                });
              }
              return clearArrow(id);
            }}
            onMiss={miss}
            releaseId={releaseId}
            onReleased={arrowReleased}
            onBusyChange={(busy) => {
              if (!online) return;
              if (busy) setInputLocked(true);
              else if (!launchedRef.current) setInputLocked(false);
            }}
          />
        </View>
      </View>
      {onReact ? (
        <View style={styles.reactions}>
          {REACTIONS.map((item) => (
            <Pressable key={item} accessibilityRole="button" sfx="option" onPress={() => onReact(item)} style={styles.reaction}>
              <Text style={styles.reactionText}>{item}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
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
        ) : (
          <View style={styles.actionSpacer} />
        )}
      </View>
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
  name,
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
        <View style={styles.avatarSlot}>
          {clock ? (
            <TurnRing seconds={clock.seconds} ratio={clock.ratio} color={tone === 'red' ? colors.red : colors.text} emoji={emoji} />
          ) : (
            <Text style={styles.emoji}>{emoji}</Text>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.player, tone === 'red' && styles.playerRed]} numberOfLines={1}>
            {you ? `You · ${name}` : name}
          </Text>
          <View style={styles.heartsRow}>
            {Array.from({ length: START_HEARTS }, (_, index) => (
              <Text
                key={index}
                style={[styles.heartGlyph, { color: index < hearts ? colors.accent : colors.line }]}
              >
                {index < hearts ? '♥' : '♡'}
              </Text>
            ))}
          </View>
          {hearts <= 0 ? <Text style={styles.outTag}>OUT</Text> : null}
        </View>
      </View>
      <Text style={[styles.blasts, !blasts && styles.lineHidden]}>{blasts || ' '}</Text>
      <Text style={[styles.yourTurn, !active && styles.lineHidden]}>
        {hearts <= 0 ? 'Out' : active ? (clock ? `${clock.seconds}s` : 'Turn') : ' '}
      </Text>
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
    minHeight: 108,
  },
  scoreOn: {
    borderColor: colors.text,
  },
  scoreOnRed: {
    borderColor: colors.red,
  },
  avatarSlot: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
  },
  player: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 14,
  },
  playerRed: {
    color: colors.red,
  },
  heartsRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 2,
    minHeight: 20,
  },
  heartGlyph: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  outTag: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 2,
  },
  blasts: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '800',
    minHeight: 16,
  },
  yourTurn: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    minHeight: 14,
  },
  lineHidden: {
    opacity: 0,
  },
  bubble: {
    position: 'absolute',
    right: 8,
    top: 6,
    fontSize: 22,
    zIndex: 2,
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
  timerTrackIdle: {
    height: 6,
    opacity: 0,
  },
  timerFill: {
    height: '100%',
    backgroundColor: colors.rocket,
  },
  statusLine: {
    minHeight: 28,
    justifyContent: 'center',
  },
  hint: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    minHeight: 18,
  },
  flash: {
    backgroundColor: colors.rocket,
    borderRadius: 10,
    paddingVertical: 6,
    minHeight: 28,
    justifyContent: 'center',
  },
  flashText: {
    color: '#F7FBFF',
    textAlign: 'center',
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  actionSpacer: {
    minHeight: 48,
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
