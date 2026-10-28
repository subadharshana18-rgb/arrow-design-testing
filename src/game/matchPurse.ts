import { useEffect, useRef } from 'react';

import {
  MATCH_DRAW_COINS,
  MATCH_WIN_COINS,
  recordGameClear,
  settleMatchEntry,
  settleMatchPayout,
  type MatchResult,
} from '../progress';

type PurseRoom = {
  code: string;
  seed: number;
  started: boolean;
  winnerId: string | null;
  winReason: string | null;
};

/** Charges 50 coins when an online match starts, then pays the result once. */
export function useOnlineMatchPurse(
  room: PurseRoom | null,
  myId: string,
  onShort: () => void,
  onResult?: (result: MatchResult) => void,
) {
  const onShortRef = useRef(onShort);
  const onResultRef = useRef(onResult);
  onShortRef.current = onShort;
  onResultRef.current = onResult;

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
    recordGameClear();
    onResultRef.current?.(result);
  }, [myId, room]);
}

export function matchResultLabel(result: MatchResult) {
  if (result === 'win') return `+${MATCH_WIN_COINS} coins`;
  if (result === 'draw') return `+${MATCH_DRAW_COINS} coins`;
  return 'No coins';
}
