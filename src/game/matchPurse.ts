import { useEffect, useRef } from 'react';

import {
  MATCH_DRAW_COINS,
  MATCH_WIN_COINS,
  claimDailyLeaderboardPrompt,
  recordGameClear,
  settleMatchEntry,
  settleMatchPayout,
  type GameClearResult,
  type MatchResult,
} from '../progress';

type PurseRoom = {
  code: string;
  seed: number;
  started: boolean;
  winnerId: string | null;
  winReason: string | null;
  players?: { id: string; bot?: boolean }[];
};

/** Charges 50 coins when an online match starts, then pays the result once. */
export function useOnlineMatchPurse(
  room: PurseRoom | null,
  myId: string,
  onShort: () => void,
  onResult?: (result: MatchResult) => void,
  onStreakEarned?: (clear: GameClearResult) => void,
  onFirstDailyMatch?: () => void,
) {
  const onShortRef = useRef(onShort);
  const onResultRef = useRef(onResult);
  const onStreakRef = useRef(onStreakEarned);
  onShortRef.current = onShort;
  onResultRef.current = onResult;
  onStreakRef.current = onStreakEarned;

  useEffect(() => {
    if (!room?.started || !myId) return;
    const key = `${room.code}:${room.seed}`;
    const entry = settleMatchEntry(key);
    if (entry === 'short') {
      onShortRef.current();
      return;
    }
    const finished = room.winnerId != null || room.winReason === 'draw';
    if (!finished) return;
    const timedOut = room.winReason === 'draw' && room.winnerId == null;
    const result: MatchResult = timedOut
      ? 'lose'
      : room.winReason === 'draw'
        ? 'draw'
        : room.winnerId === myId
          ? 'win'
          : 'lose';
    if (!settleMatchPayout(key, result)) return;
    const humanPlayers = room.players?.filter((player) => !player.bot && !player.id.startsWith('bot:')) ?? [];
    const showLeaderboard = humanPlayers.length >= 2 && claimDailyLeaderboardPrompt();
    const clear = recordGameClear();
    if (clear.streakCredited) onStreakRef.current?.(clear);
    onResultRef.current?.(result);
    if (showLeaderboard) onFirstDailyMatch?.();
  }, [myId, onFirstDailyMatch, room]);
}

export function matchResultLabel(result: MatchResult) {
  if (result === 'win') return `+${MATCH_WIN_COINS} coins`;
  if (result === 'draw') return `+${MATCH_DRAW_COINS} coins`;
  return 'No coins';
}
