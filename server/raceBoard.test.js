const assert = require('node:assert/strict');
const { createRaceBoard, raceMoveIsLegal, applyRaceMove } = require('./raceBoard');

for (const seed of [0, 1, 3, 4, 5, 7, 17, 99]) {
  const board = createRaceBoard(seed);
  const removed = [];

  while (removed.length < board.arrows.length) {
    const move = board.arrows.find((arrow) => raceMoveIsLegal(board, removed, arrow.id));
    assert.ok(move, `seed ${seed} should always have a legal move`);
    const result = applyRaceMove(board, removed, move.id);
    assert.ok(result, `seed ${seed} should accept a legal move`);
    assert.equal(result.cleared, removed.length === board.arrows.length - 1, 'only the final legal arrow ends a race');
    removed.push(move.id);
    assert.equal(raceMoveIsLegal(board, removed, move.id), false, 'a cleared arrow cannot be played again');
  }

  assert.equal(new Set(removed).size, board.arrows.length);
}

{
  const board = createRaceBoard(1);
  const blocked = board.arrows.find((arrow) => !raceMoveIsLegal(board, [], arrow.id));
  assert.ok(blocked, 'starting board has arrows that must remain blocked');
  assert.equal(applyRaceMove(board, [], blocked.id), null, 'the server rejects illegal moves before they can finish a race');
}

console.log('server raceBoard tests passed');
