import assert from 'node:assert/strict';

import { chooseBotAction, chooseBotMove, makeBotPlan } from './bot';
import { freeArrows } from './engine';
import { makeDuelLevel } from './generate';
import type { Seat } from '../theme';

const level = makeDuelLevel(7);
let removed: string[] = [];
let seat: Seat = 1;

for (let ply = 0; ply < level.arrows.length + 2; ply += 1) {
  const arrows = level.arrows.filter((arrow) => !removed.includes(arrow.id));
  const move = chooseBotMove(level, removed, seat);
  const open = freeArrows({ rows: level.rows, cols: level.cols, arrows }).filter((arrow) => arrow.owner === seat);
  if (open.length === 0) {
    assert.equal(move, null);
    break;
  }
  assert.ok(move);
  if (!move) break;
  assert.ok(open.some((arrow) => arrow.id === move.id));
  assert.equal(move.ownedLeft, arrows.filter((arrow) => arrow.owner === seat).length - 1);
  removed = [...removed, move.id];
  if (move.ownedLeft === 0) break;
  seat = seat === 1 ? 2 : 1;
}

assert.ok(removed.length > 0);

const plan = makeBotPlan();
assert.equal(typeof plan.favorHuman, 'boolean');

removed = [];
seat = 1;
const action = chooseBotAction(level, removed, seat, { favorHuman: false });
assert.ok(action);
if (action?.type === 'launch') {
  assert.ok(typeof action.id === 'string');
  assert.ok(action.delayMs > 0);
}

let softOk = false;
for (let i = 0; i < 20; i += 1) {
  const soft = chooseBotAction(level, [], 1, { favorHuman: true });
  if (soft?.type === 'launch') {
    softOk = true;
    break;
  }
}
assert.ok(softOk);

console.log('bot ok');
