const baseLevel = require('../src/game/duel-level.json');

const STEPS = {
  up: { r: -1, c: 0 },
  down: { r: 1, c: 0 },
  left: { r: 0, c: -1 },
  right: { r: 0, c: 1 },
};

function createRaceBoard(seed) {
  const normalized = seed >>> 0;
  const mirror = (normalized & 4) !== 0;
  const rotations = normalized & 3;
  const rows = rotations % 2 === 0 ? baseLevel.rows : baseLevel.cols;
  const cols = rotations % 2 === 0 ? baseLevel.cols : baseLevel.rows;

  function transformCell(cell) {
    let r = cell.r;
    let c = mirror ? baseLevel.cols - 1 - cell.c : cell.c;
    let currentRows = baseLevel.rows;
    let currentCols = baseLevel.cols;
    for (let index = 0; index < rotations; index += 1) {
      [r, c] = [c, currentRows - 1 - r];
      [currentRows, currentCols] = [currentCols, currentRows];
    }
    return { r, c };
  }

  function transformDirection(direction) {
    let value = direction;
    if (mirror) {
      if (value === 'left') value = 'right';
      else if (value === 'right') value = 'left';
    }
    for (let index = 0; index < rotations; index += 1) {
      value = value === 'up' ? 'right' : value === 'right' ? 'down' : value === 'down' ? 'left' : 'up';
    }
    return value;
  }

  return {
    rows,
    cols,
    arrows: baseLevel.arrows.map((arrow) => ({
      ...arrow,
      dir: transformDirection(arrow.dir),
      cells: arrow.cells.map(transformCell),
    })),
  };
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

module.exports = { createRaceBoard, raceMoveIsLegal };
