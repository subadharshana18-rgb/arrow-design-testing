import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { playSfx } from '../audio/sfx';
import { duelCellSize } from '../game/boardLayout';
import { canExit, occupancy, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors, REACTIONS, type Seat, type WinReason, MULTIPLAYER_HEARTS } from '../theme';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import { GameStageIntro } from './GameStageIntro';
import { HeartBreakImpact } from './HeartMeter';
import { SfxPressable as Pressable } from './SfxPressable';
import { Button } from './ui';

type Props = {
  level: Level;
  rocketIds: string[];
  goal: number;
  names?: Record<Seat, string>;
  emoji?: Record<Seat, string>;
  moveSeconds?: number;
  opponentThinkDeadline?: number | null;
  opponentThinkDurationMs?: number;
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
  /** Player 1 / neutral arrow stroke (defaults to theme ink). */
  arrowInk?: string;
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
  /** Bot/local sync: flip turn only after your slide finishes so the bot move can animate. */
  commitLaunchAfterSlide?: boolean;
  /** After slide animations end on your turn, restart the move clock (full moveSeconds). */
  onResetMoveClock?: () => void;
  /** Re-run the Amaze-style board open animation when this key changes. */
  introKey?: string | number;
};

const START_HEARTS = MULTIPLAYER_HEARTS;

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
  opponentThinkDeadline = null,
  opponentThinkDurationMs = 0,
  disabled,
  finished = false,
  you,
  sync,
  reaction,
  arrowInk = colors.ink,
  onLaunch,
  onMiss,
  onTurnTimeout,
  onStuck,
  onReact,
  onWin,
  onReset,
  onNewPuzzle,
  newPuzzleLabel = 'New puzzle',
  commitLaunchAfterSlide = false,
  onResetMoveClock,
  introKey,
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
  const [heartImpactId, setHeartImpactId] = useState(0);
  const [releaseId, setReleaseId] = useState<string | null>(null);
  /** UI only — whose arrow is sliding (room turn may already be back on you after instant bot). */
  const [localSlideId, setLocalSlideId] = useState<string | null>(null);
  const [nameTip, setNameTip] = useState<Seat | null>(null);
  const arrowsRef = useRef(arrows);
  const turnRef = useRef(turn);
  const heartsRef = useRef(hearts);
  const blastsRef = useRef(blasts);
  const wonRef = useRef(false);
  const seenRockets = useRef(0);
  const launchedRef = useRef(false);
  const pendingLaunchRef = useRef<string | null>(null);
  const pendingLaunchInfoRef = useRef<{ rocket: boolean; ownedLeft: number } | null>(null);
  const commitLaunchAfterSlideRef = useRef(commitLaunchAfterSlide);
  commitLaunchAfterSlideRef.current = commitLaunchAfterSlide;
  const [inputLocked, setInputLocked] = useState(false);
  const seenTurn = useRef<Seat>(1);
  const onWinRef = useRef(onWin);
  const onLaunchRef = useRef(onLaunch);
  const onMissRef = useRef(onMiss);
  const onTurnTimeoutRef = useRef(onTurnTimeout);
  const onStuckRef = useRef(onStuck);
  const onResetMoveClockRef = useRef(onResetMoveClock);
  const wasAnimatingRef = useRef(false);
  arrowsRef.current = arrows;
  onWinRef.current = onWin;
  onLaunchRef.current = onLaunch;
  onMissRef.current = onMiss;
  onTurnTimeoutRef.current = onTurnTimeout;
  onStuckRef.current = onStuck;
  onResetMoveClockRef.current = onResetMoveClock;

  const activeTurn = sync?.turn ?? turn;
  const activeHearts = {
    1: sync?.hearts?.[1] ?? hearts[1],
    2: sync?.hearts?.[2] ?? hearts[2],
  };
  const previousHeartsRef = useRef(activeHearts);
  useEffect(() => {
    const previous = previousHeartsRef.current;
    if (activeHearts[1] < previous[1] || activeHearts[2] < previous[2]) {
      playSfx('heartBreak');
      setHeartImpactId((current) => current + 1);
    }
    previousHeartsRef.current = activeHearts;
  }, [activeHearts[1], activeHearts[2]]);
  const activeBlasts = {
    1: sync?.blasts?.[1] ?? blasts[1],
    2: sync?.blasts?.[2] ?? blasts[2],
  };
  turnRef.current = activeTurn;
  heartsRef.current = activeHearts;
  blastsRef.current = activeBlasts;
  if (seenTurn.current !== activeTurn) {
    seenTurn.current = activeTurn;
    launchedRef.current = false;
    if (!pendingLaunchInfoRef.current) {
      pendingLaunchRef.current = null;
    }
    if (inputLocked) setInputLocked(false);
  }

  const removedKey = sync?.removed.join(',') ?? '';
  const online = sync != null;
  const removedRef = useRef<string[]>([]);
  /** Slide finished — arrow can leave the board list. */
  const shownLeave = useRef(new Set<string>());
  /** Local tap owns the slide (Board.depart) — do not strip or remote-animate. */
  const localDepartIds = useRef(new Set<string>());
  removedRef.current = sync?.removed ?? [];

  // Your turn again — never keep the board locked from a prior launch / slide.
  // `removedKey` too: bot reply can flip turn 1→2→1 in one parent update so `activeTurn` never changes.
  useEffect(() => {
    if (finished || disabled) return;
    if (pendingLaunchInfoRef.current) return;
    if (localDepartIds.current.size > 0) return;
    launchedRef.current = false;
    pendingLaunchRef.current = null;
    setInputLocked(false);
  }, [activeTurn, disabled, finished, removedKey]);

  // Unlock if a launch never lands in room.removed (failed / ignored apply).
  useEffect(() => {
    if (!online || finished || !inputLocked) return;
    const pending = pendingLaunchRef.current;
    if (!pending) return;
    if (removedRef.current.includes(pending)) {
      pendingLaunchRef.current = null;
      pendingLaunchInfoRef.current = null;
      if (!localDepartIds.current.has(pending)) {
        launchedRef.current = false;
        setInputLocked(false);
      }
      return;
    }
    const grace = commitLaunchAfterSlideRef.current ? 4500 : 500;
    const timer = setTimeout(() => {
      if (pendingLaunchRef.current !== pending) return;
      if (removedRef.current.includes(pending)) {
        pendingLaunchRef.current = null;
        pendingLaunchInfoRef.current = null;
        return;
      }
      localDepartIds.current.delete(pending);
      launchedRef.current = false;
      pendingLaunchRef.current = null;
      pendingLaunchInfoRef.current = null;
      setInputLocked(false);
    }, grace);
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
      if (waiting.length === 0) return null;
      if (current && waiting.includes(current)) return current;
      return waiting[0];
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

  const compactDuel = online && width < 768;

  const cellSize = useMemo(() => {
    const availW = box.w > 0 ? box.w : Math.max(280, width - (compactDuel ? 4 : 16));
    const availH =
      box.h > 0 ? box.h : Math.max(220, Math.floor(height * (compactDuel ? 0.82 : 0.5)));
    return duelCellSize(availW, availH, level.cols, level.rows);
  }, [box.w, box.h, width, height, level.cols, level.rows, compactDuel]);

  useEffect(() => {
    // On your turn only: if none of your arrows can leave, you lose (real stuck — not mid-animation).
    if (disabled || finished || wonRef.current || launchedRef.current || inputLocked) return;
    if (localSlideId || releaseId) return;
    if (online && you != null && activeTurn !== you) return;

    const gone = new Set(removedRef.current);
    const animating = removedRef.current.some((id) => !shownLeave.current.has(id));
    if (animating) return;

    const board = level.arrows.filter((arrow) => !gone.has(arrow.id));
    const mine = board.filter((arrow) => isRocket(arrow, rocketSet) || arrow.owner === activeTurn);
    if (mine.length === 0) return;
    if (mine.some((arrow) => canPlay(arrow, board, level.rows, level.cols))) return;

    wonRef.current = true;
    if (online) onStuckRef.current?.();
    else onWinRef.current(activeTurn === 1 ? 2 : 1, 'stuck');
  }, [
    removedKey,
    activeTurn,
    disabled,
    finished,
    level,
    rocketSet,
    online,
    you,
    inputLocked,
    localSlideId,
    releaseId,
  ]);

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
      setDeadline(null);
      return;
    }
    wonRef.current = false;
  }, [finished]);

  const liveDeadline = finished ? null : online ? (sync?.deadline ?? null) : deadline;
  const clockRunning = you == null || activeTurn === you;
  const opponentThinkRunning = !finished && opponentThinkDeadline != null && !clockRunning;

  useEffect(() => {
    if (
      finished ||
      ((!clockRunning || moveSeconds <= 0 || liveDeadline == null) && !opponentThinkRunning)
    ) {
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [finished, moveSeconds, clockRunning, liveDeadline, opponentThinkRunning, opponentThinkDeadline]);

  const foeSeat: Seat = you === 2 ? 1 : 2;

  function ownerForArrowId(id: string): Seat | null {
    const arrow = level.arrows.find((item) => item.id === id);
    return arrow?.owner ?? null;
  }

  useEffect(() => {
    if (!reaction) return;
    setShownReaction(reaction);
    const timer = setTimeout(() => setShownReaction(null), 2000);
    return () => clearTimeout(timer);
  }, [reaction]);

  // Room clock starts when the move is applied; slides eat time unless we refresh when you can tap again.
  useEffect(() => {
    if (finished || !onResetMoveClockRef.current) return;
    if (you == null || activeTurn !== you) {
      wasAnimatingRef.current = false;
      return;
    }
    const slideBusy = Boolean(localSlideId || releaseId);
    const departBusy =
      localDepartIds.current.size > 0 ||
      removedRef.current.some((id) => !shownLeave.current.has(id) && !localDepartIds.current.has(id));
    const animating = slideBusy || departBusy;
    if (animating) {
      wasAnimatingRef.current = true;
      return;
    }
    if (!wasAnimatingRef.current) return;
    wasAnimatingRef.current = false;
    onResetMoveClockRef.current?.();
  }, [releaseId, localSlideId, removedKey, activeTurn, finished, you]);

  function arrowReleased(id: string) {
    const wasLocalTap = localDepartIds.current.has(id);
    let removed = removedRef.current;
    const pending = pendingLaunchRef.current;
    const info = pendingLaunchInfoRef.current;
    if (pending === id && info) {
      onLaunchRef.current?.(id, { rocket: info.rocket, ownedLeft: info.ownedLeft });
      pendingLaunchRef.current = null;
      pendingLaunchInfoRef.current = null;
      if (!removed.includes(id)) removed = [...removed, id];
    }
    localDepartIds.current.delete(id);
    shownLeave.current.add(id);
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
    if (wasLocalTap) {
      setLocalSlideId(null);
      if (you != null && turnRef.current === you) {
        launchedRef.current = false;
        setInputLocked(false);
      }
    }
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
      setLocalSlideId(id);
      launchedRef.current = true;
      pendingLaunchRef.current = id;
      pendingLaunchInfoRef.current = { rocket, ownedLeft };
      setInputLocked(true);
      onLaunchRef.current?.(id, { rocket, ownedLeft });
      pendingLaunchInfoRef.current = null;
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
    pendingLaunchInfoRef.current = null;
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
    setLocalSlideId(null);
    setClock((value) => value + 1);
    onReset?.();
  }

  const secondsLeft =
    !clockRunning || liveDeadline == null ? null : Math.max(0, Math.ceil((liveDeadline - now) / 1000));
  const timerRatio =
    secondsLeft == null || moveSeconds <= 0 ? 0 : Math.max(0, Math.min(1, secondsLeft / moveSeconds));
  const opponentThinkRemainingMs =
    opponentThinkRunning && opponentThinkDeadline != null ? opponentThinkDeadline - now : null;
  const opponentThinkSecondsLeft =
    opponentThinkRemainingMs == null ? null : Math.max(0, Math.ceil(opponentThinkRemainingMs / 1000));
  const opponentThinkRatio =
    opponentThinkRemainingMs == null || opponentThinkDurationMs <= 0
      ? 0
      : Math.max(0, Math.min(1, opponentThinkRemainingMs / opponentThinkDurationMs));

  const releasingOwner = releaseId ? ownerForArrowId(releaseId) : null;
  const slidingOwner = localSlideId ? ownerForArrowId(localSlideId) : null;
  let displayTurn = activeTurn;
  if (releasingOwner === foeSeat) {
    displayTurn = foeSeat;
  } else if (slidingOwner) {
    displayTurn = slidingOwner;
  } else if (releasingOwner) {
    displayTurn = releasingOwner;
  }

  const clockOn = !finished && moveSeconds > 0 && clockRunning && secondsLeft != null;
  const visibleTimerOn = clockOn || opponentThinkSecondsLeft != null;
  const visibleTimerSeconds = opponentThinkSecondsLeft ?? secondsLeft;
  const visibleTimerRatio = opponentThinkSecondsLeft != null ? opponentThinkRatio : timerRatio;
  const clockFor = (seat: Seat) => {
    if (!visibleTimerOn || displayTurn !== seat || visibleTimerSeconds == null) return null;
    return { seconds: visibleTimerSeconds, ratio: visibleTimerRatio };
  };

  const handleBoardBusy = useCallback(
    (busy: boolean) => {
      if (!online) return;
      if (busy) {
        setInputLocked(true);
        return;
      }
      if (!finished && !disabled) setInputLocked(false);
    },
    [online, finished, disabled],
  );

  const rocketsLeft = arrows.filter((arrow) => isRocket(arrow, rocketSet)).length;

  const turnLabel =
    finished || you == null
      ? null
      : displayTurn === you
        ? 'YOUR TURN'
        : `${names[displayTurn]}'s turn`;

  const boardIntroKey = introKey ?? level.seed;

  const boardStage = (
    <View
      style={[styles.boardWrap, compactDuel && styles.boardWrapDuel]}
      onLayout={(event) => {
        const next = { w: Math.round(event.nativeEvent.layout.width), h: Math.round(event.nativeEvent.layout.height) };
        setBox((current) => (current.w === next.w && current.h === next.h ? current : next));
      }}
    >
      {compactDuel && flash ? (
        <View style={styles.flashBanner} pointerEvents="none">
          <Text style={styles.flashText}>{flash}</Text>
        </View>
      ) : null}
      <GameStageIntro introKey={boardIntroKey} style={styles.boardIntro}>
        <BoardZoom
          key={boardIntroKey}
          cellSize={cellSize}
          fill
          fitScreen
          autoZoomAfterReveal={level.arrows.length > 30}
        >
          <Board
            level={level}
            arrows={arrows}
            cellSize={cellSize}
            viewerSeat={you}
          disabled={Boolean(disabled || inputLocked || finished)}
          lockMissesDuringFeedback
          activeOwner={activeTurn}
          departPace="normal"
          arena={!level.mask}
          bare={online}
          touchBoost={1.25}
          tapSlop={36}
          tapRipple={false}
          colorFor={(arrow) => (isRocket(arrow, rocketSet) ? colors.rocket : arrow.owner === 2 ? colors.red : arrowInk)}
          onClear={(id) => clearArrow(id)}
          clearOnTap="start"
          onMiss={miss}
          releaseId={releaseId}
          onReleased={arrowReleased}
          onBusyChange={handleBoardBusy}
        />
        </BoardZoom>
      </GameStageIntro>
    </View>
  );

  const reactionsRow = onReact ? (
    <View style={[styles.reactionsWrap, compactDuel && styles.reactionsWrapCompact]}>
      {!compactDuel ? <Text style={styles.reactionsLabel}>React</Text> : null}
      <View style={styles.reactions}>
        {REACTIONS.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            sfx="option"
            onPress={() => onReact(item)}
            style={[styles.reaction, compactDuel && styles.reactionCompact]}
          >
            <Text style={styles.reactionText}>{item}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  ) : null;

  const actionsRow = (
    <View style={[styles.actions, compactDuel && styles.actionsCompact]}>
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
        <View style={compactDuel ? undefined : styles.actionSpacer} />
      )}
    </View>
  );

  if (compactDuel) {
    return (
      <View style={[styles.arena, styles.arenaDuel]}>
        <View style={styles.compactHud}>
          <CompactDuelSeat
            seat={1}
            emoji={emoji[1]}
            name={names[1]}
            you={you === 1}
            active={displayTurn === 1}
            tone="dark"
            hearts={activeHearts[1]}
            reaction={shownReaction?.seat === 1 ? shownReaction.emoji : null}
            clock={clockFor(1)}
            showName={nameTip === 1}
            onPressAvatar={() => setNameTip((current) => (current === 1 ? null : 1))}
          />
          <View style={styles.compactCenter}>
            <Text style={styles.compactVs}>VS</Text>
            {visibleTimerOn && visibleTimerSeconds != null ? (
              <Text style={styles.compactClock}>{visibleTimerSeconds}s</Text>
            ) : (
              <Text style={styles.compactClockMuted}> </Text>
            )}
            {moveSeconds > 0 ? (
              <View style={[styles.timerTrackCompact, (finished || !visibleTimerOn) && styles.timerTrackIdle]}>
                <View
                  style={[
                    styles.timerFill,
                    {
                      width: `${finished || !visibleTimerOn ? 0 : visibleTimerRatio * 100}%`,
                      backgroundColor:
                        visibleTimerSeconds != null && visibleTimerSeconds <= 5 ? colors.accent : colors.rocket,
                    },
                  ]}
                />
              </View>
            ) : null}
          </View>
          <CompactDuelSeat
            seat={2}
            emoji={emoji[2]}
            name={names[2]}
            you={you === 2}
            active={displayTurn === 2}
            tone="red"
            hearts={activeHearts[2]}
            reaction={shownReaction?.seat === 2 ? shownReaction.emoji : null}
            clock={clockFor(2)}
            showName={nameTip === 2}
            onPressAvatar={() => setNameTip((current) => (current === 2 ? null : 2))}
          />
        </View>
        {boardStage}
        {reactionsRow}
        {actionsRow}
        {heartImpactId > 0 ? <HeartBreakImpact key={heartImpactId} /> : null}
      </View>
    );
  }

  return (
    <View style={styles.arena}>
      {turnLabel ? (
        <View style={[styles.turnRibbon, displayTurn === you ? styles.turnRibbonYou : styles.turnRibbonFoe]}>
          <Text style={[styles.turnRibbonText, displayTurn === you ? styles.turnRibbonTextYou : styles.turnRibbonTextFoe]}>
            {displayTurn === you ? '▶ ' : '◆ '}
            {turnLabel}
          </Text>
          {visibleTimerOn ? (
            <View style={styles.turnRibbonClock}>
              <Text style={styles.turnRibbonClockText}>
                {visibleTimerSeconds}s
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.hudCard}>
        <View style={styles.scores}>
          <PlayerCard
            emoji={emoji[1]}
            name={names[1]}
            you={you === 1}
            active={displayTurn === 1}
            tone="dark"
            hearts={activeHearts[1]}
            blasts={goal > 1 ? `${activeBlasts[1]}/${goal}` : undefined}
            reaction={shownReaction?.seat === 1 ? shownReaction.emoji : null}
            clock={clockFor(1)}
          />
          <View style={styles.center}>
            <View style={styles.vsPill}>
              <Text style={styles.vsText}>VS</Text>
            </View>
            <Text style={[styles.rocketCount, rocketsLeft <= 0 && styles.lineHidden]}>
              {rocketsLeft > 0 ? (rocketsLeft === 1 ? '1 rocket' : `${rocketsLeft} rockets`) : ' '}
            </Text>
            <View style={[styles.turnBadge, displayTurn === 2 && styles.turnBadgeRed]}>
              <Text style={styles.turnEmoji}>{emoji[displayTurn]}</Text>
            </View>
            {you != null && !finished ? (
              <Text style={[styles.turnHint, displayTurn === you ? styles.turnHintYou : styles.turnHintWait]}>
                {displayTurn === you ? 'Your move' : 'Waiting…'}
              </Text>
            ) : (
              <Text style={styles.turnHint}> </Text>
            )}
          </View>
          <PlayerCard
            emoji={emoji[2]}
            name={names[2]}
            you={you === 2}
            active={displayTurn === 2}
            tone="red"
            hearts={activeHearts[2]}
            blasts={goal > 1 ? `${activeBlasts[2]}/${goal}` : undefined}
            reaction={shownReaction?.seat === 2 ? shownReaction.emoji : null}
            clock={clockFor(2)}
          />
        </View>
        {moveSeconds > 0 ? (
          <View style={[styles.timerTrack, (finished || !visibleTimerOn) && styles.timerTrackIdle]}>
            <View
              style={[
                styles.timerFill,
                {
                  width: `${finished || !visibleTimerOn ? 0 : visibleTimerRatio * 100}%`,
                  backgroundColor:
                    visibleTimerSeconds != null && visibleTimerSeconds <= 5 ? colors.accent : colors.rocket,
                },
              ]}
            />
          </View>
        ) : (
          <View style={styles.timerTrackIdle} />
        )}
      </View>
      <View style={styles.statusLine}>
        {flash ? (
          <View style={styles.flash}>
            <Text style={styles.flashText}>{flash}</Text>
          </View>
        ) : level.shape ? (
          <View style={styles.shapeChip}>
            <Text style={styles.shapeChipText}>Puzzle · {level.shape}</Text>
          </View>
        ) : (
          <Text style={styles.hint}> </Text>
        )}
      </View>
      {boardStage}
      {reactionsRow}
      {actionsRow}
      {heartImpactId > 0 ? <HeartBreakImpact key={heartImpactId} /> : null}
    </View>
  );
}

function CompactDuelSeat({
  seat,
  emoji,
  name,
  you,
  active,
  tone,
  hearts,
  reaction,
  clock,
  showName,
  onPressAvatar,
}: {
  seat: Seat;
  emoji: string;
  name: string;
  you?: boolean;
  active: boolean;
  tone: 'dark' | 'red';
  hearts: number;
  reaction: string | null;
  clock?: { seconds: number; ratio: number } | null;
  showName: boolean;
  onPressAvatar: () => void;
}) {
  const ringColor = tone === 'red' ? colors.red : colors.text;
  return (
    <View style={styles.compactSeat}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        onPress={onPressAvatar}
        style={[
          styles.compactAvatarBtn,
          active && (tone === 'red' ? styles.compactAvatarOnRed : styles.compactAvatarOn),
        ]}
      >
        {clock ? (
          <TurnRing seconds={clock.seconds} ratio={clock.ratio} color={ringColor} emoji={emoji} size={44} />
        ) : (
          <View style={[styles.compactAvatar, tone === 'red' && styles.compactAvatarRed]}>
            <Text style={styles.compactEmoji}>{emoji}</Text>
          </View>
        )}
        {you ? <View style={styles.compactYouDot} /> : null}
        {reaction ? <Text style={styles.compactBubble}>{reaction}</Text> : null}
      </Pressable>
      <View style={styles.compactHearts}>
        {Array.from({ length: START_HEARTS }, (_, index) => (
          <Text
            key={index}
            style={[styles.compactHeart, { color: index < hearts ? colors.accent : colors.line }]}
          >
            {index < hearts ? '♥' : '♡'}
          </Text>
        ))}
      </View>
      {showName ? (
        <View style={[styles.nameTip, seat === 2 && styles.nameTipRed]}>
          <Text style={styles.nameTipText} numberOfLines={1}>
            {you ? `You · ${name}` : name}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function TurnRing({
  seconds,
  ratio,
  color,
  emoji,
  size = 46,
}: {
  seconds: number;
  ratio: number;
  color: string;
  emoji: string;
  size?: number;
}) {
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
  const stripe = tone === 'red' ? styles.seatStripeRed : styles.seatStripeDark;
  return (
    <View
      style={[
        styles.score,
        active && (tone === 'red' ? styles.scoreOnRed : styles.scoreOn),
        active && styles.scoreActive,
      ]}
    >
      <View style={[styles.seatStripe, stripe]} />
      {you ? (
        <View style={styles.youBadge}>
          <Text style={styles.youBadgeText}>YOU</Text>
        </View>
      ) : null}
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
  arena: {
    flex: 1,
    minHeight: 0,
    gap: 10,
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'center',
    paddingHorizontal: 2,
  },
  turnRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 2,
  },
  turnRibbonYou: {
    backgroundColor: '#FFF0EB',
    borderColor: colors.accent,
  },
  turnRibbonFoe: {
    backgroundColor: '#EEF3FF',
    borderColor: colors.rocket,
  },
  turnRibbonText: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  turnRibbonTextYou: {
    color: colors.accent,
  },
  turnRibbonTextFoe: {
    color: '#1E4FD6',
  },
  turnRibbonClock: {
    backgroundColor: '#16161A',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  turnRibbonClockText: {
    color: '#FFFDF8',
    fontWeight: '900',
    fontSize: 13,
  },
  hudCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 10,
    gap: 8,
    ...Platform.select({
      ios: { shadowColor: '#16161A', shadowOffset: { width: 0, height: 4 }, shadowRadius: 12, shadowOpacity: 0.08 },
      android: { elevation: 3 },
      default: {},
    }),
  },
  scores: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  score: {
    flex: 1,
    backgroundColor: '#FAFAF7',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: 11,
    paddingLeft: 14,
    gap: 2,
    minHeight: 118,
    overflow: 'hidden',
    position: 'relative',
    ...Platform.select({
      ios: { shadowColor: '#16161A', shadowOffset: { width: 0, height: 3 }, shadowRadius: 8, shadowOpacity: 0.06 },
      android: { elevation: 2 },
      default: {},
    }),
  },
  seatStripe: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 6,
    borderTopLeftRadius: 14,
    borderBottomLeftRadius: 14,
  },
  seatStripeDark: {
    backgroundColor: colors.ink,
  },
  seatStripeRed: {
    backgroundColor: colors.red,
  },
  youBadge: {
    position: 'absolute',
    top: 6,
    right: 8,
    backgroundColor: colors.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    zIndex: 3,
  },
  youBadgeText: {
    color: '#FFFDF8',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  scoreOn: {
    borderColor: colors.text,
    backgroundColor: '#F0F4FF',
  },
  scoreOnRed: {
    borderColor: colors.red,
    backgroundColor: '#FFF0F2',
  },
  scoreActive: {
    borderWidth: 3,
    ...Platform.select({
      ios: { shadowOpacity: 0.14, shadowRadius: 12 },
      android: { elevation: 5 },
      default: {},
    }),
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
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  vsPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: '#2F6BFF',
  },
  vsText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: '#FFFFFF',
  },
  rocketCount: {
    color: colors.blue,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  turnBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.text,
  },
  turnBadgeRed: {
    borderColor: colors.red,
  },
  turnEmoji: {
    fontSize: 20,
    lineHeight: 24,
  },
  turnHint: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    minHeight: 12,
    textAlign: 'center',
  },
  turnHintYou: {
    color: colors.accent,
  },
  turnHintWait: {
    color: colors.muted,
  },
  timerTrack: {
    height: 10,
    borderRadius: 99,
    backgroundColor: '#D8D2C8',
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
  shapeChip: {
    alignSelf: 'center',
    backgroundColor: '#E8F0FF',
    borderWidth: 1,
    borderColor: '#B8D4FF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
  },
  shapeChipText: {
    color: '#1E4FD6',
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.3,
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
    alignItems: 'stretch',
    justifyContent: 'center',
  },
  boardIntro: {
    flex: 1,
    width: '100%',
    minHeight: 0,
  },
  arenaDuel: {
    gap: 4,
    paddingHorizontal: 0,
  },
  boardWrapDuel: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    width: '100%',
    alignSelf: 'center',
  },
  compactHud: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 2,
    paddingBottom: 4,
    flexShrink: 0,
  },
  compactSeat: {
    width: 72,
    alignItems: 'center',
    position: 'relative',
  },
  compactAvatarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F4F4F0',
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactAvatarRed: {
    borderColor: colors.red,
    backgroundColor: '#FFF5F6',
  },
  compactAvatarOn: {
    borderWidth: 3,
    borderColor: colors.ink,
    ...Platform.select({
      ios: { shadowColor: colors.ink, shadowOffset: { width: 0, height: 2 }, shadowRadius: 6, shadowOpacity: 0.2 },
      android: { elevation: 4 },
      default: {},
    }),
  },
  compactAvatarOnRed: {
    borderWidth: 3,
    borderColor: colors.red,
    ...Platform.select({
      ios: { shadowColor: colors.red, shadowOffset: { width: 0, height: 2 }, shadowRadius: 6, shadowOpacity: 0.25 },
      android: { elevation: 4 },
      default: {},
    }),
  },
  compactEmoji: {
    fontSize: 22,
    lineHeight: 28,
  },
  compactYouDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: '#FFFDF8',
  },
  compactBubble: {
    position: 'absolute',
    top: -6,
    right: -8,
    fontSize: 16,
  },
  compactHearts: {
    flexDirection: 'row',
    gap: 1,
    marginTop: 3,
  },
  compactHeart: {
    fontSize: 11,
    lineHeight: 13,
  },
  nameTip: {
    position: 'absolute',
    top: 54,
    left: -8,
    right: -8,
    zIndex: 20,
    backgroundColor: colors.ink,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowRadius: 6, shadowOpacity: 0.2 },
      android: { elevation: 6 },
      default: {},
    }),
  },
  nameTipRed: {
    backgroundColor: colors.red,
  },
  nameTipText: {
    color: '#FFFDF8',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  compactCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    minHeight: 52,
    gap: 2,
  },
  compactVs: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    letterSpacing: 1,
  },
  compactClock: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  compactClockMuted: {
    fontSize: 15,
    minHeight: 18,
  },
  timerTrackCompact: {
    height: 5,
    width: '100%',
    maxWidth: 120,
    borderRadius: 99,
    backgroundColor: '#D8D2C8',
    overflow: 'hidden',
    marginTop: 2,
  },
  flashBanner: {
    position: 'absolute',
    top: 8,
    left: 12,
    right: 12,
    zIndex: 10,
    backgroundColor: colors.rocket,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  reactionsWrapCompact: {
    paddingHorizontal: 6,
    flexShrink: 0,
  },
  reactionCompact: {
    minHeight: 38,
    borderRadius: 12,
  },
  actionsCompact: {
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingBottom: 2,
  },
  boardPedestal: {
    flex: 1,
    minHeight: 0,
    padding: 10,
    borderRadius: 28,
    backgroundColor: '#1C1C24',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowRadius: 20,
        shadowOpacity: 0.25,
      },
      android: { elevation: 8 },
      default: {},
    }),
  },
  boardStageOuter: {
    flex: 1,
    minHeight: 0,
  },
  boardStage: {
    flex: 1,
    minHeight: 0,
    overflow: 'visible',
    ...Platform.select({
      ios: {
        shadowColor: colors.rocket,
        shadowOffset: { width: 0, height: 6 },
        shadowRadius: 16,
        shadowOpacity: 0.14,
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  reactionsWrap: {
    gap: 6,
  },
  reactionsLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  reactions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  reaction: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: '#D8D2C8',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#16161A', shadowOffset: { width: 0, height: 2 }, shadowRadius: 4, shadowOpacity: 0.06 },
      android: { elevation: 1 },
      default: {},
    }),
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
