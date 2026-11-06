import { chooseBotMove } from './bot';
import { freeArrows } from './engine';
import { DUEL_HUMAN_MOVE_SECONDS } from '../game/duelClock';
import { makeQuickDuelLevel } from './quickDuel';
import type { Seat, WinReason } from '../theme';
import { MULTIPLAYER_HEARTS } from '../theme';

export type BotDuelPlayer = {
  id: string;
  name: string;
  emoji: string;
  seat: Seat;
  bot?: boolean;
};

/** Client-owned bot match room (local multiplayer vs bot). */
export type BotDuelRoom = {
  code: string;
  seed: number;
  started: boolean;
  winnerId: string | null;
  winReason: WinReason | null;
  hostId: string;
  turn: Seat;
  turnDeadline: number | null;
  moveSeconds?: number;
  hearts: Record<Seat, number>;
  blasts: Record<Seat, number>;
  removed: string[];
  players: BotDuelPlayer[];
};

export function otherDuelSeat(seat: Seat): Seat {
  return seat === 1 ? 2 : 1;
}

export function duelLevel(seed: number) {
  try {
    return makeQuickDuelLevel(seed >>> 0);
  } catch {
    return null;
  }
}

export function makeBotDuelRoom(seed: number, humanId = 'local:human', botId = 'bot:1'): BotDuelRoom {
  const moveSeconds = DUEL_HUMAN_MOVE_SECONDS;
  return {
    code: 'TEST',
    seed: seed >>> 0,
    started: true,
    winnerId: null,
    winReason: null,
    hostId: humanId,
    turn: 1,
    turnDeadline: 60_000,
    moveSeconds,
    hearts: { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS },
    blasts: { 1: 0, 2: 0 },
    removed: [],
    players: [
      { id: humanId, name: 'You', emoji: '🚀', seat: 1, bot: false },
      { id: botId, name: 'Saravanan', emoji: '🐯', seat: 2, bot: true },
    ],
  };
}

/** Human (or bot) launch — flips turn to the opponent without auto-playing the bot. */
export function applyDuelLaunch(
  room: BotDuelRoom,
  id: string,
  ownedLeft: number,
  seat: Seat,
  deadlineAt: (moveSeconds: number) => number = (s) => Date.now() + s * 1000,
): BotDuelRoom {
  if (!room.started || room.winnerId) return room;
  if (room.turn !== seat || room.removed.includes(id)) return room;
  const removed = [...room.removed, id];
  const moveSeconds = room.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
  if (Number(ownedLeft) === 0) {
    const winner = room.players.find((player) => player.seat === seat);
    return { ...room, removed, winnerId: winner?.id ?? null, winReason: 'clear', turnDeadline: null };
  }
  return {
    ...room,
    removed,
    turn: otherDuelSeat(seat),
    turnDeadline: deadlineAt(moveSeconds),
  };
}

/**
 * Bot must launch or lose by stuck — never hand the turn to the human with no new arrow in `removed`.
 */
export function resolveBotTurnState(
  room: BotDuelRoom,
  preferredId?: string,
  deadlineAt: (moveSeconds: number) => number = (s) => Date.now() + s * 1000,
): BotDuelRoom {
  if (!room.started || room.winnerId) return room;
  const botPlayer = room.players.find((player) => player.bot);
  if (!botPlayer || room.turn !== botPlayer.seat) return room;
  const board = duelLevel(room.seed);
  if (!board) {
    const winner = room.players.find((player) => !player.bot);
    return { ...room, winnerId: winner?.id ?? null, winReason: 'stuck', turnDeadline: null };
  }
  const gone = new Set(room.removed);
  const alive = board.arrows.filter((arrow) => !gone.has(arrow.id));
  let moveId = preferredId && !gone.has(preferredId) ? preferredId : null;
  if (moveId) {
    const arrow = alive.find((item) => item.id === moveId);
    if (!arrow || arrow.owner !== botPlayer.seat) moveId = null;
    else if (!freeArrows({ rows: board.rows, cols: board.cols, arrows: alive }).some((item) => item.id === moveId)) {
      moveId = null;
    }
  }
  let move = moveId
    ? { id: moveId, ownedLeft: alive.filter((item) => item.owner === botPlayer.seat && item.id !== moveId).length }
    : chooseBotMove(board, room.removed, botPlayer.seat);
  if (!move) {
    const winner = room.players.find((player) => player.seat === otherDuelSeat(botPlayer.seat));
    return { ...room, winnerId: winner?.id ?? null, winReason: 'stuck', turnDeadline: null };
  }
  if (room.removed.includes(move.id)) {
    const retry = chooseBotMove(board, room.removed, botPlayer.seat);
    if (!retry || room.removed.includes(retry.id)) {
      const winner = room.players.find((player) => player.seat === otherDuelSeat(botPlayer.seat));
      return { ...room, winnerId: winner?.id ?? null, winReason: 'stuck', turnDeadline: null };
    }
    move = retry;
  }
  const removed = [...room.removed, move.id];
  const moveSeconds = room.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
  if (Number(move.ownedLeft) === 0) {
    return { ...room, removed, winnerId: botPlayer.id, winReason: 'clear', turnDeadline: null };
  }
  return {
    ...room,
    removed,
    turn: otherDuelSeat(botPlayer.seat),
    turnDeadline: deadlineAt(moveSeconds),
  };
}
