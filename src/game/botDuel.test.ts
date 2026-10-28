import assert from 'node:assert/strict';

import { applyDuelLaunch, duelLevel, makeBotDuelRoom, otherDuelSeat, resolveBotTurnState } from './botDuel';
import { chooseBotMove } from './bot';

const HUMAN: 1 = 1;
const BOT_SEAT: 2 = 2;
const deadline = (seconds: number) => 1_000_000 + seconds;

function botSeat(room: ReturnType<typeof makeBotDuelRoom>) {
  return room.players.find((player) => player.bot)?.seat ?? BOT_SEAT;
}

function humanSeat(room: ReturnType<typeof makeBotDuelRoom>) {
  return room.players.find((player) => !player.bot)?.seat ?? HUMAN;
}

/** Play out human vs bot: human uses chooseBotMove; bot uses resolveBotTurnState (like the app). */
function playHumanVsBot(seed: number, maxPlies = 60) {
  let room = makeBotDuelRoom(seed);
  const level = duelLevel(room.seed);
  assert.ok(level, `seed ${seed} level`);
  const human = humanSeat(room);
  const bot = botSeat(room);
  let botTurns = 0;

  for (let ply = 0; ply < maxPlies; ply += 1) {
    if (room.winnerId) break;

    if (room.turn === human) {
      const move = chooseBotMove(level, room.removed, human);
      if (!move) break;
      const before = room.removed.length;
      room = applyDuelLaunch(room, move.id, move.ownedLeft, human, deadline);
      if (room.removed.length === before && !room.winnerId) {
        assert.fail(`human launch made no progress seed ${seed} ply ${ply}`);
      }
      assert.equal(room.removed.length, before + 1, `human launch seed ${seed} ply ${ply}`);
      if (room.winnerId) break;
      assert.equal(room.turn, bot, `turn should pass to bot seed ${seed} ply ${ply}`);
      continue;
    }

    if (room.turn === bot) {
      const before = room.removed.length;
      const turnBefore = room.turn;
      room = resolveBotTurnState(room, undefined, deadline);
      botTurns += 1;

      if (room.winnerId) {
        if (room.winReason === 'stuck') {
          assert.equal(room.removed.length, before, `stuck ends without extra removal seed ${seed}`);
        } else {
          assert.ok(room.removed.length > before, `bot finish must remove an arrow seed ${seed}`);
        }
        break;
      }

      assert.equal(turnBefore, bot, `expected bot turn seed ${seed} ply ${ply}`);
      assert.equal(room.removed.length, before + 1, `bot must add exactly one removed id seed ${seed} ply ${ply}`);
      assert.equal(room.turn, human, `bot must return turn to human seed ${seed} ply ${ply}`);
      assert.ok(room.turnDeadline != null, `human should get a fresh clock seed ${seed}`);
      continue;
    }

    assert.fail(`unexpected turn ${room.turn} seed ${seed} ply ${ply}`);
  }

  assert.ok(botTurns > 0, `seed ${seed} should include at least one bot turn`);
  assert.ok(room.removed.length > 0, `seed ${seed} should clear some arrows`);
}

// AppShell chains bot move in the same update as human launch — must still remove a bot arrow.
{
  let room = makeBotDuelRoom(99);
  const level = duelLevel(room.seed)!;
  const human = humanSeat(room);
  const humanMove = chooseBotMove(level, [], human)!;
  const before = room.removed.length;
  room = applyDuelLaunch(room, humanMove.id, humanMove.ownedLeft, human, deadline);
  assert.equal(room.turn, botSeat(room));
  room = resolveBotTurnState(room, undefined, deadline);
  assert.equal(room.removed.length, before + 2, 'human launch + chained bot must remove two arrows');
  assert.equal(room.turn, human);
}

// Several seeds — catches “first moves ok, then bot stops” regressions in room logic.
for (const seed of [3, 42, 2024]) {
  playHumanVsBot(seed);
}

// Stale preferred id (already in removed): bot must still make a real new move or end the game.
{
  let room = makeBotDuelRoom(17);
  const level = duelLevel(room.seed)!;
  const human = humanSeat(room);
  const humanMove = chooseBotMove(level, [], human)!;
  room = applyDuelLaunch(room, humanMove.id, humanMove.ownedLeft, human, deadline);
  assert.equal(room.turn, botSeat(room));

  const staleId = humanMove.id;
  const before = room.removed.length;
  room = resolveBotTurnState(room, staleId, deadline);
  if (!room.winnerId) {
    assert.equal(room.removed.length, before + 1, 'stale preferred id must not skip bot arrow');
    assert.equal(room.turn, human);
    assert.ok(!room.removed.slice(0, -1).includes(room.removed[room.removed.length - 1]!) || room.removed.length === before + 1);
  }
}

// Double-resolve on same bot turn: second call should not pass turn without a new arrow.
{
  let room = makeBotDuelRoom(55);
  const level = duelLevel(room.seed)!;
  const human = humanSeat(room);
  const m1 = chooseBotMove(level, [], human)!;
  room = applyDuelLaunch(room, m1.id, m1.ownedLeft, human, deadline);
  const afterHuman = room.removed.length;
  room = resolveBotTurnState(room, undefined, deadline);
  const afterBot1 = room.removed.length;
  assert.equal(afterBot1, afterHuman + 1);
  const len = room.removed.length;
  const turn = room.turn;
  room = resolveBotTurnState(room, undefined, deadline);
  assert.equal(room.removed.length, len, 'second resolve on human turn should not add ghost removal');
  assert.equal(room.turn, turn);
}

// Bot clock expiry path: resolve without preferred id always advances or wins.
{
  let room = makeBotDuelRoom(88);
  const level = duelLevel(room.seed)!;
  const human = humanSeat(room);
  for (let i = 0; i < 6; i += 1) {
    if (room.winnerId) break;
    if (room.turn === human) {
      const move = chooseBotMove(level, room.removed, human);
      if (!move) break;
      room = applyDuelLaunch(room, move.id, move.ownedLeft, human, deadline);
    } else {
      const before = room.removed.length;
      room = resolveBotTurnState(room, undefined, deadline);
      assert.ok(room.winnerId || room.removed.length === before + 1);
    }
  }
}

assert.equal(otherDuelSeat(1), 2);
assert.equal(otherDuelSeat(2), 1);

console.log('botDuel tests passed');
