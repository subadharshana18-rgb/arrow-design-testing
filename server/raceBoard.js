require('tsx/cjs/api').register();

const { makeMultiplayerLevel } = require('../src/game/generate.ts');
const { speedRaceLimitMs } = require('../src/game/speedRace.ts');

const STEPS = {
  up: { r: -1, c: 0 },
  down: { r: 1, c: 0 },
  left: { r: 0, c: -1 },
  right: { r: 0, c: 1 },
};

function createRaceBoard(seed) {
  const level = makeMultiplayerLevel(seed >>> 0);
  return {
    rows: level.rows,
    cols: level.cols,
    arrows: level.arrows,
  };
}

function raceLimitMsForSeed(seed) {
  const board = createRaceBoard(seed);
  return speedRaceLimitMs(board.arrows.length);
}

function raceMoveIsLegal(board, removed, id) {
  const gone = new Set(removed);
  const arrow = board.arrows.find((item) => item.id === id);
  if (!arrow || gone.has(id)) return false;
  const occupied = new Set();
  for (const remaining of board.arrows) {
    if (gone.has(remaining.id)) continue;
    for (const cell of remaining.cells) occupied.add(`${cell.r},${cell.c}`);
  }
  const head = arrow.cells[arrow.cells.length - 1];
  const step = STEPS[arrow.dir];
  let r = head.r + step.r;
  let c = head.c + step.c;
  while (r >= 0 && c >= 0 && r < board.rows && c < board.cols) {
    if (occupied.has(`${r},${c}`)) return false;
    r += step.r;
    c += step.c;
  }
  return true;
}

module.exports = { createRaceBoard, raceMoveIsLegal, raceLimitMsForSeed };
