import assert from 'node:assert/strict';

import { chooseBotMove } from './bot';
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
console.log('bot ok');
