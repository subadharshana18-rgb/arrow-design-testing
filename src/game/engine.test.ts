import assert from 'node:assert/strict';
import { canExit, occupancy, solve, withoutArrow } from './engine';
import { generateLevel, makeDuelLevel, makeLevel, makeLevelFromSeed, SOLO_LEVEL_COUNT } from './generate';
import { withRockets } from './rocket';

function assertPlayable(label: string, level: ReturnType<typeof makeLevel>) {
  const filled = occupancy(level.arrows);
  assert.equal(filled.size, level.arrows.reduce((sum, arrow) => sum + arrow.cells.length, 0), `${label} overlaps`);
  assert.ok(level.arrows.length >= 4, `${label} has too few arrows (${level.arrows.length})`);
  const order = solve(level);
  assert.ok(order, `${label} is not solvable`);
  assert.equal(order?.length, level.arrows.length, `${label} solution length`);
}

for (let levelNumber = 1; levelNumber <= 24; levelNumber += 1) {
  const level = makeLevel(levelNumber);
  assertPlayable(`level ${levelNumber}`, level);
  const again = makeLevel(levelNumber);
  assert.deepEqual(again, level, `level ${levelNumber} is not stable`);
  if (levelNumber <= 5) {
    assert.ok(level.rows <= 6, `level ${levelNumber} should stay easy`);
    assert.equal(level.surface, undefined, `level ${levelNumber} keeps the paper grid`);
    assert.ok(
      level.arrows.every((arrow) => arrow.cells.length >= 2),
      `level ${levelNumber} has an arrow shorter than 2 boxes`,
    );
  }
}

let previousArrows = 0;
let previousRows = 0;
for (let levelNumber = 6; levelNumber <= 40; levelNumber += 1) {
  const level = makeLevel(levelNumber);
  assert.ok(level.rows <= 40, `level ${levelNumber} rows ${level.rows}`);
  assert.ok(level.rows >= previousRows, `level ${levelNumber} rows shrank`);
  assert.ok(level.arrows.length > previousArrows, `level ${levelNumber} arrow count ${level.arrows.length}`);
  assert.ok(level.surface, `level ${levelNumber} background`);
  assert.ok(
    level.arrows.some((arrow) => {
      for (let i = 2; i < arrow.cells.length; i += 1) {
        const prev = arrow.cells[i - 1];
        const before = arrow.cells[i - 2];
        const here = arrow.cells[i];
        if (here.r - prev.r !== prev.r - before.r || here.c - prev.c !== prev.c - before.c) return true;
      }
      return false;
    }),
    `level ${levelNumber} should bend like multiplayer`,
  );
  previousArrows = level.arrows.length;
  previousRows = level.rows;
}
assert.equal(makeLevel(40).rows, 40);
assertPlayable('level 40', makeLevel(40));
const last = makeLevel(SOLO_LEVEL_COUNT);
assert.equal(last.rows, 40);
assert.notDeepEqual(last, makeLevel(40));
assert.deepEqual(makeLevel(SOLO_LEVEL_COUNT), last);
assertPlayable('level 500', last);

for (const difficulty of ['easy', 'medium', 'hard'] as const) {
  const level = makeLevelFromSeed(20260925, difficulty);
  assertPlayable(difficulty, level);
  assert.deepEqual(makeLevelFromSeed(20260925, difficulty), level);
}

const custom = generateLevel(7, 6, 6, 0.6, 4);
assertPlayable('custom', custom);

for (const seed of [1, 25, 20260925]) {
  const duel = makeDuelLevel(seed);
  assert.equal(duel.arrows.length, 60, `duel ${seed} arrow count`);
  assert.equal(duel.arrows.filter((arrow) => arrow.owner === 1).length, 30, `duel ${seed} black`);
  assert.equal(duel.arrows.filter((arrow) => arrow.owner === 2).length, 30, `duel ${seed} red`);
  assert.ok(
    duel.arrows.every((arrow) => arrow.cells.length >= 4),
    `duel ${seed} arrow length`,
  );
  const bent = duel.arrows.filter((arrow) => {
    for (let i = 2; i < arrow.cells.length; i += 1) {
      const prev = arrow.cells[i - 1];
      const before = arrow.cells[i - 2];
      const here = arrow.cells[i];
      if (here.r - prev.r !== prev.r - before.r || here.c - prev.c !== prev.c - before.c) return true;
    }
    return false;
  });
  assert.ok(bent.length >= 30, `duel ${seed} should bend like a maze`);
  const area = duel.mask?.length ?? duel.rows * duel.cols;
  const filled = occupancy(duel.arrows).size / area;
  assert.ok(duel.shape, `duel ${seed} should have a shape`);
  assert.ok(
    duel.arrows.every((arrow) => arrow.cells.every((cell) => duel.mask?.includes(`${cell.r},${cell.c}`))),
    `duel ${seed} arrow left the shape`,
  );
  assert.ok(filled >= 0.55, `duel ${seed} should fill the shape (${filled})`);
  assert.deepEqual(makeDuelLevel(seed), duel, `duel ${seed} is not stable`);
  const order = solve(duel);
  assert.ok(order, `duel ${seed} unsolvable`);
  let arrows = duel.arrows;
  order?.forEach((id, index) => {
    const arrow = arrows.find((item) => item.id === id);
    assert.ok(arrow, `missing ${id}`);
    assert.equal(arrow?.owner, index % 2 === 0 ? 1 : 2, `duel ${seed} turn ${index}`);
    assert.equal(canExit(arrow!, occupancy(arrows), duel.rows, duel.cols), true, `duel ${seed} blocked at ${index}`);
    arrows = withoutArrow(arrows, id);
  });
  const one = withRockets(duel, 1);
  assert.equal(one.rocketIds.length, 1, `rocket ${seed}`);
  assert.equal(one.level.arrows.find((arrow) => arrow.id === one.rocketIds[0])?.owner, undefined);
  assert.equal(
    canExit(
      one.level.arrows.find((arrow) => arrow.id === one.rocketIds[0])!,
      occupancy(one.level.arrows),
      one.level.rows,
      one.level.cols,
    ),
    false,
    `rocket ${seed} should start blocked`,
  );
  assert.deepEqual(withRockets(duel, 1).rocketIds, one.rocketIds, `rocket ${seed} stable`);
  const three = withRockets(duel, 3);
  assert.equal(new Set(three.rocketIds).size, 3, `rockets ${seed}`);
  assert.ok(
    three.rocketIds.every((id) => {
      const arrow = three.level.arrows.find((item) => item.id === id);
      return arrow != null && !canExit(arrow, occupancy(three.level.arrows), three.level.rows, three.level.cols);
    }),
    `rockets ${seed} should start blocked`,
  );
  assert.ok(solve(three.level), `rockets ${seed} unsolvable`);
}

console.log('engine tests passed');
