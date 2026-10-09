import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { freeArrows, withoutArrow } from '../game/engine';
import type { Arrow, Level } from '../game/types';
import { colors } from '../theme';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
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

  const cellSize = useMemo(() => {
    const maxW = maxBoardWidth ?? Math.min(width - 40, 520);
    const maxH = maxBoardHeight ?? Math.min(Math.max(240, height * 0.62), 640);
    const fit = Math.floor(Math.min(maxW / level.cols, maxH / level.rows));
    const floor = level.rows > 9 ? 6 : 18;
    return Math.max(floor, Math.min(fit, 64));
  }, [maxBoardWidth, maxBoardHeight, width, height, level.cols, level.rows]);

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
      <View style={styles.boardWrap}>
        <BoardZoom fill={false}>
          <Board
            level={level}
            arrows={arrows}
            cellSize={cellSize}
            hintId={hintId}
            disabled={disabled || won}
            onClear={clearArrow}
            onBusyChange={setBusy}
          />
        </BoardZoom>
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
  boardWrap: {
    alignItems: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  action: {
    flex: 1,
  },
});
