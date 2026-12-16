import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { playableCellSize } from '../game/boardLayout';
import { DAILY_BLITZ_BOARD_COUNT, DAILY_BLITZ_REWARDS, dailyBlitzGrade, type DailyBlitzGrade } from '../game/dailyBlitz';
import { makeDailyBlitzLevel } from '../game/generate';
import { withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { playSfx } from '../audio/sfx';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import { HeartBreakImpact, HeartMeter } from './HeartMeter';
import { LeaveConfirm } from './LeaveConfirm';
import { SfxPressable as Pressable } from './SfxPressable';

const STARTING_HEARTS = 3;
const PENALTY_MS = 3_000;
const nativeDriver = Platform.OS !== 'web';

export type DailyBlitzResult = {
  completed: boolean;
  boardsCompleted: number;
  elapsedMs: number;
  penalties: number;
  grade: DailyBlitzGrade | null;
  coinsEarned: number;
};

type Props = {
  palette: { paper: string; ink: string; mute: string; soft: string; acc: string; card: string };
  wide: boolean;
  onBack: () => void;
  onComplete: (result: DailyBlitzResult) => number;
  onContinue: () => void;
};

function formatTime(milliseconds: number) {
  const tenths = Math.floor(Math.max(0, milliseconds) / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor(tenths / 10) % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}

export function DailyBlitz({
  palette,
  wide,
  onBack,
  onComplete,
  onContinue,
}: Props) {
  const { width, height } = useWindowDimensions();
  const [date] = useState(() => new Date());
  const levels = useMemo(
    () => Array.from({ length: DAILY_BLITZ_BOARD_COUNT }, (_, index) => makeDailyBlitzLevel(date, index)),
    [date],
  );
  const [runKey, setRunKey] = useState(0);
  const [boardIndex, setBoardIndex] = useState(0);
  const [arrows, setArrows] = useState<Arrow[]>(levels[0].arrows);
  const [hearts, setHearts] = useState(STARTING_HEARTS);
  const [heartImpact, setHeartImpact] = useState<{ id: number; index: number } | null>(null);
  const [penalties, setPenalties] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [runActive, setRunActive] = useState(true);
  const [transitioning, setTransitioning] = useState(false);
  const [result, setResult] = useState<DailyBlitzResult | null>(null);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [boardBox, setBoardBox] = useState({ w: 0, h: 0 });
  const [celebration] = useState(() => new Animated.Value(0));
  const arrowsRef = useRef(levels[0].arrows);
  const heartsRef = useRef(STARTING_HEARTS);
  const penaltiesRef = useRef(0);
  const activeRef = useRef(false);
  const transitioningRef = useRef(false);
  const startedAtRef = useRef(0);
  const heartImpactIdRef = useRef(0);
  const heartImpactTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentLevel: Level = levels[boardIndex];
  const cellSize = playableCellSize(
    boardBox.w || Math.min(width - 28, 640),
    boardBox.h || Math.min(height * 0.58, 520),
    currentLevel.cols,
    currentLevel.rows,
    wide ? 76 : 56,
  );
  useEffect(() => {
    activeRef.current = true;
    startedAtRef.current = Date.now();
    playSfx('start');
    const timer = setInterval(() => {
      if (activeRef.current) setElapsedMs(Date.now() - startedAtRef.current);
    }, 100);
    return () => {
      activeRef.current = false;
      clearInterval(timer);
    };
  }, [runKey]);

  useEffect(
    () => () => {
      if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!result) {
      celebration.setValue(0);
      return;
    }
    if (result.completed) playSfx('start');
    const animation = Animated.spring(celebration, {
      toValue: 1,
      useNativeDriver: nativeDriver,
      speed: 13,
      bounciness: 12,
    });
    animation.start();
    return () => animation.stop();
  }, [celebration, result]);

  function finishRun(completed: boolean) {
    if (!activeRef.current) return;
    activeRef.current = false;
    setRunActive(false);
    transitioningRef.current = false;
    setTransitioning(false);
    const elapsed = Date.now() - startedAtRef.current + penaltiesRef.current * PENALTY_MS;
    const grade = completed ? dailyBlitzGrade(elapsed) : null;
    const potentialCoins = grade ? DAILY_BLITZ_REWARDS[grade] : 0;
    const summary: DailyBlitzResult = {
      completed,
      boardsCompleted: completed ? DAILY_BLITZ_BOARD_COUNT : boardIndex,
      elapsedMs: elapsed,
      penalties: penaltiesRef.current,
      grade,
      coinsEarned: potentialCoins,
    };
    const coinsEarned = completed ? onComplete(summary) : 0;
    setResult({ ...summary, coinsEarned });
  }

  function clearArrow(id: string) {
    if (!activeRef.current || transitioningRef.current) return false;
    const next = withoutArrow(arrowsRef.current, id);
    if (next.length === arrowsRef.current.length) return false;
    arrowsRef.current = next;
    setArrows(next);

    if (next.length === 0) {
      transitioningRef.current = true;
      setTransitioning(true);
      transitionTimeoutRef.current = setTimeout(() => {
        transitionTimeoutRef.current = null;
        if (boardIndex + 1 >= DAILY_BLITZ_BOARD_COUNT) {
          finishRun(true);
          return;
        }
        const nextIndex = boardIndex + 1;
        arrowsRef.current = levels[nextIndex].arrows;
        setArrows(levels[nextIndex].arrows);
        setBoardIndex(nextIndex);
        transitioningRef.current = false;
        setTransitioning(false);
      }, 420);
    }
    return true;
  }

  function handleMiss() {
    if (!activeRef.current || transitioningRef.current) return;
    const nextPenalties = penaltiesRef.current + 1;
    penaltiesRef.current = nextPenalties;
    setPenalties(nextPenalties);

    const nextHearts = Math.max(0, heartsRef.current - 1);
    heartsRef.current = nextHearts;
    setHearts(nextHearts);
    const id = ++heartImpactIdRef.current;
    setHeartImpact({ id, index: STARTING_HEARTS - nextHearts });
    if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
    heartImpactTimeoutRef.current = setTimeout(() => {
      setHeartImpact((current) => (current?.id === id ? null : current));
      heartImpactTimeoutRef.current = null;
    }, 650);

    if (nextHearts === 0) {
      transitionTimeoutRef.current = setTimeout(() => finishRun(false), 420);
    }
  }

  function requestBack() {
    if (result) {
      onContinue();
      return;
    }
    setLeaveAsk(true);
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaveAsk) {
        setLeaveAsk(false);
        return true;
      }
      if (result) onContinue();
      else setLeaveAsk(true);
      return true;
    });
    return () => sub.remove();
  }, [leaveAsk, onContinue, result]);

  function replay() {
    if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
    transitionTimeoutRef.current = null;
    activeRef.current = false;
    setRunActive(true);
    transitioningRef.current = false;
    setBoardIndex(0);
    arrowsRef.current = levels[0].arrows;
    setArrows(levels[0].arrows);
    heartsRef.current = STARTING_HEARTS;
    setHearts(STARTING_HEARTS);
    penaltiesRef.current = 0;
    setPenalties(0);
    setElapsedMs(0);
    setHeartImpact(null);
    setTransitioning(false);
    setLeaveAsk(false);
    setResult(null);
    setRunKey((current) => current + 1);
  }

  const time = result?.elapsedMs ?? elapsedMs + penalties * PENALTY_MS;

  if (result) {
    const scale = celebration.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] });
    const opacity = celebration.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
    return (
      <ScrollView
        contentContainerStyle={[styles.resultPage, { backgroundColor: palette.paper }]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable accessibilityRole="button" onPress={onContinue} style={[styles.backButton, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontWeight: '800' }}>← Daily</Text>
        </Pressable>
        <Animated.View
          style={[
            styles.resultCard,
            { backgroundColor: palette.card, opacity, transform: [{ scale }] },
          ]}
        >
          <Text style={styles.celebrationEmoji}>{result.completed ? '🎉' : '💪'}</Text>
          <Text style={[styles.eyebrow, { color: palette.acc }]}>DAILY BLITZ</Text>
          <Text style={[styles.resultTitle, { color: palette.ink }]}>
            {result.completed ? 'All 10 boards cleared!' : 'Run over'}
          </Text>
          {result.completed ? (
            <>
              <Text style={[styles.grade, { color: palette.acc }]}>{result.grade}</Text>
              <Text style={[styles.resultSub, { color: palette.ink }]}>Grade</Text>
            </>
          ) : (
            <Text style={[styles.grade, { color: palette.ink, fontSize: 28, lineHeight: 34 }]}>
              {result.boardsCompleted} / {DAILY_BLITZ_BOARD_COUNT} boards
            </Text>
          )}
          <View style={[styles.stats, { borderColor: palette.soft }]}>
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: palette.ink }]}>{formatTime(result.elapsedMs)}</Text>
              <Text style={[styles.statLabel, { color: palette.mute }]}>TOTAL TIME</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: palette.soft }]} />
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: palette.ink }]}>
                +{result.penalties * 3}s
              </Text>
              <Text style={[styles.statLabel, { color: palette.mute }]}>PENALTIES</Text>
            </View>
          </View>
          <View style={[styles.rewardBox, { backgroundColor: palette.soft }]}>
            <Text style={[styles.rewardAmount, { color: palette.ink }]}>+{result.coinsEarned} 🪙</Text>
            <Text style={[styles.rewardCaption, { color: palette.mute }]}>
              {result.completed
                ? result.coinsEarned > 0
                  ? 'Daily reward earned'
                  : 'Today’s daily reward was already claimed'
                : 'Clear all 10 boards to earn a grade reward'}
            </Text>
          </View>
          <View style={styles.tiers}>
            {(['S', 'A', 'B', 'C'] as const).map((grade) => (
              <View
                key={grade}
                style={[
                  styles.tier,
                  { backgroundColor: palette.paper },
                  result.grade === grade && result.completed
                    ? { borderColor: palette.acc, backgroundColor: palette.card }
                    : { borderColor: palette.soft },
                ]}
              >
                <Text style={[styles.tierGrade, { color: palette.ink }]}>{grade}</Text>
                <Text style={[styles.tierReward, { color: palette.mute }]}>{DAILY_BLITZ_REWARDS[grade]} 🪙</Text>
              </View>
            ))}
          </View>
          <Pressable accessibilityRole="button" onPress={replay} style={[styles.primaryButton, { backgroundColor: palette.ink }]}>
            <Text style={[styles.primaryText, { color: palette.paper }]}>Play again</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onContinue} style={styles.secondaryButton}>
            <Text style={[styles.secondaryText, { color: palette.mute }]}>Back to daily</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    );
  }

  return (
    <View style={[styles.page, { backgroundColor: palette.paper }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={requestBack} style={[styles.backButton, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 18 }}>←</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.title, { color: palette.ink }]}>Daily Blitz</Text>
          <Text style={[styles.subtitle, { color: palette.mute }]}>Clear 10 arrow boards</Text>
        </View>
        <View style={styles.noHints}>
          <Text style={styles.noHintsText}>NO HINTS</Text>
        </View>
      </View>

      <View style={styles.progressRow}>
        <Text style={[styles.boardLabel, { color: palette.ink }]}>
          BOARD {String(boardIndex + 1).padStart(2, '0')} / {DAILY_BLITZ_BOARD_COUNT}
        </Text>
        <Text style={[styles.timer, { color: palette.ink }]}>{formatTime(time)}</Text>
      </View>
      <View style={styles.progressTrack}>
        {Array.from({ length: DAILY_BLITZ_BOARD_COUNT }, (_, index) => (
          <View
            key={index}
            style={[
              styles.progressSegment,
              { backgroundColor: index < boardIndex ? palette.acc : palette.soft },
            ]}
          />
        ))}
      </View>

      <View style={styles.statsRow}>
        <HeartMeter
          hearts={hearts}
          maxHearts={STARTING_HEARTS}
          impact={heartImpact}
          filledColor={palette.acc}
          emptyColor={palette.mute}
          size={22}
        />
        <View style={[styles.penaltyPill, { backgroundColor: palette.soft }]}>
          <Text style={{ color: palette.ink, fontWeight: '800' }}>+{penalties * 3}s penalty</Text>
        </View>
        <Text style={[styles.arrowCount, { color: palette.mute }]}>{arrows.length} arrows</Text>
      </View>

      <View
        style={styles.boardStage}
        onLayout={(event) => setBoardBox({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })}
      >
        <BoardZoom cellSize={cellSize} fitScreen>
          <View style={{ width: currentLevel.cols * cellSize, height: currentLevel.rows * cellSize, position: 'relative' }}>
            <Board
              key={`${boardIndex}-${runKey}`}
              level={currentLevel}
              arrows={arrows}
              cellSize={cellSize}
              bare
              monochrome
              animateArrowsOnLoad
              disabled={!runActive || transitioning}
              onClear={clearArrow}
              onMiss={handleMiss}
              lockMissesDuringFeedback
              animateBlockedImpact
              strictArrowTouch
              tapRipple={false}
              clearOnTap="end"
              departPace="fast"
            />
          </View>
        </BoardZoom>
      </View>
      {heartImpact ? <HeartBreakImpact key={heartImpact.id} /> : null}
      <Text style={[styles.instructions, { color: palette.mute }]}>
        Clear paths only. A blocked tap costs a heart and adds 3 seconds.{"\n"}
        S: 1:30 max · A: 2:00 max · B: 3:00 max · C: after 3:00
      </Text>

      <LeaveConfirm
        visible={leaveAsk}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        detail="Your current Daily Blitz run will not be saved."
        onLeave={onBack}
        onCancel={() => setLeaveAsk(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 21, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  noHints: { minWidth: 68, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12, backgroundColor: '#FFE7C2' },
  noHintsText: { color: '#814400', fontSize: 10, fontWeight: '900', textAlign: 'center', letterSpacing: 0.4 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  boardLabel: { fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  timer: { fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'] },
  progressTrack: { flexDirection: 'row', gap: 4, marginTop: 8 },
  progressSegment: { flex: 1, height: 6, borderRadius: 3 },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  penaltyPill: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12 },
  arrowCount: { marginLeft: 'auto', fontSize: 12, fontWeight: '800' },
  boardStage: { flex: 1, minHeight: 180, marginTop: 6, alignItems: 'center', justifyContent: 'center' },
  instructions: { textAlign: 'center', fontSize: 12, fontWeight: '700', lineHeight: 17, paddingHorizontal: 14, paddingBottom: 2 },
  resultPage: { flexGrow: 1, minHeight: '100%', padding: 18, alignItems: 'center', justifyContent: 'center' },
  resultCard: { width: '100%', maxWidth: 440, alignItems: 'center', borderRadius: 28, padding: 24 },
  celebrationEmoji: { fontSize: 46, lineHeight: 54, marginBottom: 2 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 2, marginBottom: 6 },
  resultTitle: { fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'center' },
  grade: { fontSize: 74, lineHeight: 82, fontWeight: '900', marginTop: 4 },
  resultSub: { fontSize: 13, fontWeight: '800', marginTop: -4 },
  stats: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, marginTop: 18, paddingVertical: 14, width: '100%' },
  stat: { flex: 1, alignItems: 'center', gap: 3 },
  statDivider: { width: 1, height: 34 },
  statValue: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  rewardBox: { width: '100%', alignItems: 'center', borderRadius: 16, padding: 12, marginTop: 14 },
  rewardAmount: { fontSize: 23, fontWeight: '900' },
  rewardCaption: { fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 3 },
  tiers: { flexDirection: 'row', gap: 6, width: '100%', marginTop: 12 },
  tier: { flex: 1, alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingVertical: 8 },
  tierGrade: { fontSize: 16, fontWeight: '900' },
  tierReward: { fontSize: 9, fontWeight: '800', marginTop: 2 },
  primaryButton: { width: '100%', minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  primaryText: { fontSize: 16, fontWeight: '900' },
  secondaryButton: { paddingHorizontal: 16, paddingVertical: 12, marginTop: 2 },
  secondaryText: { fontSize: 14, fontWeight: '800' },
});
