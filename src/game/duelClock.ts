import { Platform } from 'react-native';

export const DUEL_HUMAN_MOVE_SECONDS = 10;

type DuelRoomSlice = {
  started?: boolean;
  mode?: string;
  moveSeconds?: number;
  turnDeadline?: number | null;
  players?: { bot?: boolean }[];
};

export function isHumanOnlineDuel(room: DuelRoomSlice | null | undefined) {
  if (!room?.started) return false;
  if (room.mode != null && room.mode !== 'duel') return false;
  return !room.players?.some((player) => player.bot);
}

/** Web PvP: always 10s per move (mobile keeps server `moveSeconds`). */
export function duelMoveSecondsForUi(room: DuelRoomSlice | null | undefined) {
  if (Platform.OS === 'web' && isHumanOnlineDuel(room)) return DUEL_HUMAN_MOVE_SECONDS;
  return room?.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
}

/** Web PvP: cap a long server deadline without moving it on each render. */
export function duelTurnDeadlineForUi(room: DuelRoomSlice | null | undefined): number | null {
  const raw = room?.turnDeadline ?? null;
  if (raw == null) return null;
  if (Platform.OS !== 'web' || !isHumanOnlineDuel(room)) return raw;
  const capMs = DUEL_HUMAN_MOVE_SECONDS * 1000;
  const serverDurationMs = (room?.moveSeconds || DUEL_HUMAN_MOVE_SECONDS * 2) * 1000;
  return raw - Math.max(0, serverDurationMs - capMs);
}

export function normalizeWebHumanDuelRoom<T extends DuelRoomSlice>(room: T): T {
  if (Platform.OS !== 'web' || !isHumanOnlineDuel(room)) return room;
  return {
    ...room,
    moveSeconds: DUEL_HUMAN_MOVE_SECONDS,
    turnDeadline: duelTurnDeadlineForUi(room),
  };
}
