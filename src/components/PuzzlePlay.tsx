import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { playableCellSize } from '../game/boardLayout';
import { freeArrows, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors } from '../theme';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import { GameStageIntro, useStageIntroArrows } from './GameStageIntro';
import { Button, ProgressBar } from './ui';

type Props = {
  level: Level;
  label?: string;
  accent?: string;
  disabled?: boolean;
  allowUndo?: boolean;
  allowHint?: boolean;
  maxBoardWidth?: number;
  maxBoardHeight?: number;
  onProgress?: (cleared: number, total: number) => void;
  onWin?: () => void;
};

export function PuzzlePlay({
  level,
  label,
  accent = colors.accent,
  disabled,
  allowUndo,
  allowHint,
  maxBoardWidth,
  maxBoardHeight,
  onProgress,
  onWin,
}: Props) {
  const { width, height } = useWindowDimensions();
  const [arrows, setArrows] = useState<Arrow[]>(level.arrows);
  const [history, setHistory] = useState<Arrow[][]>([]);
  const [moves, setMoves] = useState(0);
  const [hintId, setHintId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wonRef = useRef(false);
  const arrowsRef = useRef(arrows);
  const onProgressRef = useRef(onProgress);
  const onWinRef = useRef(onWin);
  onProgressRef.current = onProgress;
  onWinRef.current = onWin;

  const levelKey = `${level.seed}:${level.rows}:${level.cols}:${level.arrows.map((arrow) => arrow.id).join(',')}`;
  const introArrowsReady = useStageIntroArrows(levelKey);
  const [trackedKey, setTrackedKey] = useState(levelKey);
  if (trackedKey !== levelKey) {
    setTrackedKey(levelKey);
    setArrows(level.arrows);
    setHistory([]);
    setMoves(0);
    setHintId(null);
    wonRef.current = false;
  }
  arrowsRef.current = trackedKey === levelKey ? arrows : level.arrows;

  const total = level.arrows.length;
  const cleared = total - arrows.length;
  const won = total > 0 && arrows.length === 0;

  useEffect(() => {
    onProgressRef.current?.(cleared, total);
    if (won && !wonRef.current) {
      wonRef.current = true;
      onWinRef.current?.();
    }
  }, [cleared, total, won]);

  const stageW = maxBoardWidth ?? Math.min(width - 40, 520);
  const stageH = maxBoardHeight ?? Math.min(Math.max(280, height * 0.58), 640);
  const cellSize = useMemo(
    () => playableCellSize(stageW, stageH, level.cols, level.rows, 64),
    [stageW, stageH, level.cols, level.rows],
  );

  function clearArrow(id: string) {
    const current = arrowsRef.current;
    if (!current.some((arrow) => arrow.id === id)) return;
    const next = withoutArrow(current, id);
    arrowsRef.current = next;
    setHistory((past) => [...past, current]);
    setArrows(next);
    setMoves((count) => count + 1);
    setHintId(null);
  }

  function breakIce(id: string) {
    const next = arrowsRef.current.map((arrow) =>
      arrow.id === id ? { ...arrow, frozen: false } : arrow,
    );
    arrowsRef.current = next;
    setArrows(next);
  }

  function undo() {
    if (!allowUndo || busy || history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((current) => current.slice(0, -1));
    setArrows(previous);
    setMoves((count) => Math.max(0, count - 1));
    setHintId(null);
    wonRef.current = false;
  }

  function restart() {
    setArrows(level.arrows);
    setHistory([]);
    setMoves(0);
    setHintId(null);
    wonRef.current = false;
  }

  function hint() {
    const free = freeArrows({ rows: level.rows, cols: level.cols, arrows });
    setHintId(free[0]?.id ?? null);
  }

  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: accent }]}>{label}</Text> : null}
      <ProgressBar value={total === 0 ? 0 : cleared / total} color={accent} />
      <Text style={styles.meta}>
        {cleared}/{total} cleared · {moves} {moves === 1 ? 'move' : 'moves'}
      </Text>
      {level.shape ? (
        <View style={styles.shapeChip}>
          <Text style={styles.shapeChipText}>{level.shape}</Text>
        </View>
      ) : null}
      <View style={[styles.boardOuter, { width: stageW + 20, height: stageH + 20 }]}>
        <View style={[styles.boardPedestal, { width: stageW + 20, height: stageH + 20 }]}>
          <View style={[styles.boardWrap, { width: stageW, height: stageH }]}>
            <GameStageIntro introKey={levelKey} style={{ flex: 1, width: '100%', height: '100%' }}>
              <BoardZoom cellSize={cellSize} showZoomHint>
                <Board
                  level={level}
                  arrows={arrows}
                  cellSize={cellSize}
                  arena={!level.mask}
                  hintId={hintId}
                  disabled={disabled || won}
                  animateArrowsOnLoad={introArrowsReady}
                  onClear={clearArrow}
                  onHammerImpact={breakIce}
                  onBusyChange={setBusy}
                />
              </BoardZoom>
            </GameStageIntro>
          </View>
        </View>
      </View>
      <View style={styles.actions}>
        {allowHint ? (
          <View style={styles.action}>
            <Button label="Hint" tone="ghost" onPress={hint} disabled={disabled || won || busy || arrows.length === 0} />
          </View>
        ) : null}
        {allowUndo ? (
          <View style={styles.action}>
            <Button label="Undo" tone="ghost" onPress={undo} disabled={disabled || busy || history.length === 0} />
          </View>
        ) : null}
        <View style={styles.action}>
            <Button label="Restart" tone="ghost" onPress={restart} disabled={disabled || busy} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  label: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  meta: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  boardOuter: {
    alignSelf: 'center',
  },
  boardPedestal: {
    padding: 10,
    borderRadius: 24,
    backgroundColor: '#1C1C24',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowRadius: 16,
        shadowOpacity: 0.22,
      },
      android: { elevation: 6 },
      default: {},
    }),
  },
  boardWrap: {
    overflow: 'hidden',
    borderRadius: 12,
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
    fontSize: 13,
    letterSpacing: 0.3,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  action: {
    flex: 1,
  },
});
