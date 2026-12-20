import assert from 'node:assert/strict';
import { arrowsAfterErase, canExit, firstExitBlocker, freeArrows, occupancy, solve, withoutArrow } from './engine';
import {
  DETAILED_SHAPE_INDICES,
  DUEL_SHAPE_COUNT,
  DUEL_SHAPE_NAMES,
  MULTIPLAYER_SHAPE_COUNT,
  MULTIPLAYER_SHAPE_INDICES,
  multiplayerDuelShapeFromIndex,
} from './duelShapes';
import {
  generateLevel,
  makeDailyLevel,
  makeDuelLevel,
  makeLevel,
  makeLevelFromSeed,
  MULTIPLAYER_MAX_ARROWS,
  MULTIPLAYER_MIN_ARROWS,
  multiplayerArrowCount,
  SOLO_BOSS_ARROW_COUNT,
  soloArrowCount,
  soloBeatClockSeconds,
  soloIsBossLevel,
  soloSurface,
  soloThemeForLevel,
  SOLO_LEVEL_COUNT,
} from './generate';
import { withRockets } from './rocket';

assert.equal(soloThemeForLevel(1), null, 'solo levels 1–29 should have no world theme');
assert.equal(soloThemeForLevel(29), null, 'level 29 should have no world theme');
assert.equal(soloThemeForLevel(30)?.id, 'meadow', 'Meadow should start at level 30');
assert.equal(soloThemeForLevel(59)?.id, 'meadow', 'Meadow should continue through level 59');
assert.equal(soloThemeForLevel(60)?.id, 'forest', 'Forest should start at level 60');
assert.equal(soloThemeForLevel(90)?.id, 'winter', 'Winter should start at level 90');
assert.equal(soloThemeForLevel(120)?.id, 'desert', 'Desert should start at level 120');
assert.equal(soloThemeForLevel(150)?.id, 'ocean', 'Ocean should start at level 150');
assert.equal(soloSurface(28), '#FFFDF8', 'unthemed solo levels should use the neutral surface');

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
      level.arrows.every((arrow) => arrow.cells.length >= 3),
      `level ${levelNumber} has an arrow shorter than 3 boxes`,
    );
    assert.ok(
      level.arrows.every((arrow) =>
        arrow.cells.some((cell, index) => {
          if (index < 2) return false;
          const previous = arrow.cells[index - 1];
          const before = arrow.cells[index - 2];
          return cell.r - previous.r !== previous.r - before.r || cell.c - previous.c !== previous.c - before.c;
        }),
      ),
      `level ${levelNumber} should use winding arrow paths`,
    );
  }
}

let previousArrows = 0;
let previousRows = 0;
let shapedSoloLevels = 0;
for (let levelNumber = 6; levelNumber <= 40; levelNumber += 1) {
  const level = makeLevel(levelNumber);
  assert.ok(level.rows <= 56, `level ${levelNumber} rows ${level.rows}`);
  assert.ok(level.arrows.length >= previousArrows, `level ${levelNumber} arrow count ${level.arrows.length}`);
  if (soloIsBossLevel(levelNumber)) {
    assert.equal(level.rows, 56, `level ${levelNumber} boss rows`);
    assert.equal(level.arrows.length, soloArrowCount(levelNumber), `level ${levelNumber} boss arrow count`);
  }
  if (!soloIsBossLevel(levelNumber)) assert.ok(level.rows >= previousRows, `level ${levelNumber} rows shrank`);
  if (levelNumber >= 11) {
    const minLength = levelNumber >= 30 ? 6 : levelNumber >= 15 ? 3 : 4;
    assert.ok(
      level.arrows.every((arrow) => arrow.cells.length >= minLength),
      `level ${levelNumber} should increase arrow length`,
    );
  }
  assert.ok(level.surface, `level ${levelNumber} background`);
  if (level.mask?.length) {
    shapedSoloLevels += 1;
    assert.ok(level.shape, `level ${levelNumber} should have a silhouette`);
    const mask = new Set(level.mask);
    assert.ok(
      level.arrows.every((arrow) => arrow.cells.every((cell) => mask.has(`${cell.r},${cell.c}`))),
      `level ${levelNumber} arrows should stay inside its silhouette`,
    );
  }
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
  assert.equal(
    level.arrows.some((arrow) => arrow.hammer || arrow.frozen),
    levelNumber >= 10 && levelNumber % 5 === 0,
    `level ${levelNumber} power-up placement`,
  );
  if (levelNumber === 11) assert.ok(level.arrows.length >= 45, 'level 11 should exceed the old 40-arrow start');
  if (levelNumber === 15) assert.ok(level.arrows.length >= 55, 'level 15 should deliver a 55-arrow challenge');
  previousArrows = level.arrows.length;
  previousRows = level.rows;
}
assert.ok(shapedSoloLevels >= 3, 'solo milestone levels should use distinctive silhouettes');
assert.equal(soloArrowCount(11), 48, 'level 11 should start the harder 48-arrow range');
assert.ok(soloArrowCount(14) < soloArrowCount(15), 'arrow count should jump at level 15');
assert.equal(soloArrowCount(15), 60, 'level 15 should start the 60-arrow range');
assert.equal(soloArrowCount(29), 80, 'level 29 should lead into the full-size board range');
assert.equal(soloArrowCount(30), 80, 'level 30 should start the full-size board range');
assert.ok(soloArrowCount(31) > soloArrowCount(30), 'arrow count should keep rising after level 30');
assert.ok(soloArrowCount(110) >= 160, 'later solo levels should reach the 160-arrow cap');
assert.equal(makeLevel(40).rows, 56);
assertPlayable('level 40', makeLevel(40));

for (let levelNumber = 10; levelNumber <= 40; levelNumber += 5) {
  const level = makeLevel(levelNumber);
  const hammer = level.arrows.find((arrow) => arrow.hammer);
  const ice = level.arrows.find((arrow) => arrow.frozen);
  assert.ok(hammer, `level ${levelNumber} should have a hammer arrow`);
  assert.ok(ice, `level ${levelNumber} should have an ice arrow`);
  assert.equal(hammer!.hammerTargetId, ice!.id, `level ${levelNumber} hammer should target its ice arrow`);
  const hammerBlocker = firstExitBlocker(hammer!, level.arrows, level.rows, level.cols);
  assert.ok(hammerBlocker, `level ${levelNumber} hammer should require a clear lane`);
  assert.notEqual(hammerBlocker!.id, ice!.id, `level ${levelNumber} ice must not block its hammer`);
  assert.ok(!hammerBlocker!.frozen, `level ${levelNumber} hammer lane blocker should be a normal arrow`);
  const free = freeArrows(level);
  assert.ok(!free.some((arrow) => arrow.id === hammer!.id), `level ${levelNumber} hammer should not start free`);
  assert.ok(!free.some((arrow) => arrow.id === ice!.id), `level ${levelNumber} ice should remain frozen`);
  const order = solve(level);
  assert.ok(order, `level ${levelNumber} with power-ups should be solvable`);
  assert.ok(
    order!.indexOf(hammerBlocker!.id) < order!.indexOf(hammer!.id),
    `level ${levelNumber} normal blocker should clear before the hammer`,
  );
  assert.ok(order!.indexOf(hammer!.id) < order!.indexOf(ice!.id), `level ${levelNumber} hammer should thaw ice first`);
}

const hammerLane = {
  seed: 0,
  rows: 2,
  cols: 4,
  arrows: [
    { id: 'hammer', dir: 'right' as const, cells: [{ r: 0, c: 0 }], hammer: true, hammerTargetId: 'ice' },
    { id: 'normal', dir: 'down' as const, cells: [{ r: 0, c: 1 }] },
    { id: 'ice', dir: 'left' as const, cells: [{ r: 1, c: 3 }], frozen: true },
  ],
};
assert.equal(firstExitBlocker(hammerLane.arrows[0], hammerLane.arrows, 2, 4)?.id, 'normal');
assert.ok(!freeArrows(hammerLane).some((arrow) => arrow.id === 'hammer'), 'normal arrows must block the hammer');
const clearHammerLane = { ...hammerLane, arrows: [hammerLane.arrows[0], hammerLane.arrows[2]] };
assert.ok(freeArrows(clearHammerLane).some((arrow) => arrow.id === 'hammer'), 'hammer can exit when its lane is clear');
assert.ok(solve(clearHammerLane)?.includes('ice'), 'hammer exit must unlock its separate ice target');

const afterEraseHammer = arrowsAfterErase(hammerLane.arrows, 'hammer');
assert.equal(afterEraseHammer.length, 2);
const thawedIce = afterEraseHammer.find((arrow) => arrow.id === 'ice');
assert.ok(thawedIce && !thawedIce.frozen, 'erasing hammer should thaw its ice arrow');
const afterEraseIce = arrowsAfterErase(hammerLane.arrows, 'ice');
const plainHammer = afterEraseIce.find((arrow) => arrow.id === 'hammer');
assert.ok(plainHammer && !plainHammer.hammer && !plainHammer.hammerTargetId, 'erasing ice should turn hammer into a normal arrow');

const last = makeLevel(SOLO_LEVEL_COUNT);
assert.equal(last.rows, 56);
assert.notDeepEqual(last, makeLevel(40));
assert.deepEqual(makeLevel(SOLO_LEVEL_COUNT), last);
assertPlayable(`level ${SOLO_LEVEL_COUNT}`, last);

for (const difficulty of ['easy', 'medium', 'hard'] as const) {
  const level = makeLevelFromSeed(20260925, difficulty);
  assertPlayable(difficulty, level);
  assert.deepEqual(makeLevelFromSeed(20260925, difficulty), level);
}

const custom = generateLevel(7, 6, 6, 0.6, 4);
assertPlayable('custom', custom);

const daily = makeDailyLevel(new Date(2026, 9, 25));
assertPlayable('daily', daily);
assert.equal(daily.rows, 56, 'daily should use the new max board height');
assert.equal(daily.arrows.length, 100, 'daily should use 100 arrows');
assert.ok(daily.shape?.startsWith('Daily'), 'daily should be labeled as a challenge');
if (daily.mask) {
  assert.ok(daily.shape?.startsWith('Daily · '), 'shaped daily should name its silhouette');
  const mask = new Set(daily.mask);
  assert.ok(
    daily.arrows.every((arrow) => arrow.cells.every((cell) => mask.has(`${cell.r},${cell.c}`))),
    'daily arrows should stay inside their silhouette',
  );
}
assert.deepEqual(makeDailyLevel(new Date(2026, 9, 25)), daily, 'daily is stable per date');
assert.strictEqual(makeDailyLevel(new Date(2026, 9, 25)), daily, 'daily reuses the generated board');

for (const seed of [1, 7, 99]) {
  const duel = makeDuelLevel(seed);
  const count = multiplayerArrowCount(seed);
  assert.ok(count >= MULTIPLAYER_MIN_ARROWS && count <= MULTIPLAYER_MAX_ARROWS, `duel ${seed} arrow band`);
  assert.ok(
    duel.arrows.length >= MULTIPLAYER_MIN_ARROWS && duel.arrows.length <= count,
    `duel ${seed} placed arrows`,
  );
  assert.equal(duel.arrows.length % 2, 0, `duel ${seed} even arrow count`);
  const half = duel.arrows.length / 2;
  assert.equal(duel.arrows.filter((arrow) => arrow.owner === 1).length, half, `duel ${seed} black`);
  assert.equal(duel.arrows.filter((arrow) => arrow.owner === 2).length, half, `duel ${seed} red`);
  assert.ok(
    duel.arrows.every((arrow) => arrow.cells.length >= 5),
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
  assert.ok(bent.length >= half, `duel ${seed} should use winding solo-style arrows`);
  const area = duel.mask?.length ?? duel.rows * duel.cols;
  const filled = occupancy(duel.arrows).size / area;
  assert.ok(duel.shape, `duel ${seed} should have a shape`);
  const maskSet = duel.mask ? new Set(duel.mask) : null;
  assert.ok(
    duel.arrows.every((arrow) =>
      arrow.cells.every((cell) => {
        if (cell.r < 0 || cell.c < 0 || cell.r >= duel.rows || cell.c >= duel.cols) return false;
        if (maskSet) return maskSet.has(`${cell.r},${cell.c}`);
        return true;
      }),
    ),
    `duel ${seed} arrow left the board`,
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

assert.equal(DUEL_SHAPE_COUNT, 120);
assert.equal(DUEL_SHAPE_NAMES.length, DUEL_SHAPE_COUNT);
assert.equal(MULTIPLAYER_SHAPE_COUNT, DUEL_SHAPE_COUNT);
assert.equal(MULTIPLAYER_SHAPE_INDICES.length, MULTIPLAYER_SHAPE_COUNT);
for (const index of DETAILED_SHAPE_INDICES) {
  const shape = multiplayerDuelShapeFromIndex(index);
  assert.ok(shape.name, `multiplayer shape ${index} should be named`);
  assert.ok(shape.mask.size >= 840, `multiplayer shape ${index} should have playable area`);
  assert.ok(
    [...shape.mask].every((cell) => {
      const [row, col] = cell.split(',').map(Number);
      return row >= 0 && col >= 0 && row < shape.rows && col < shape.cols;
    }),
    `multiplayer shape ${index} should stay in bounds`,
  );
}
const multiplayerOutlines = new Set(
  [0, 12, 24, 36, 48, 60, 72, 84, 96, 108, 119].map((seed) => makeDuelLevel(seed).shape),
);
assert.ok(multiplayerOutlines.size >= 8, 'multiplayer should use at least 8 distinct outlines');
const fallbackBoard = makeDuelLevel(996119194);
assert.ok(solve(fallbackBoard), 'known failing multiplayer seed should still produce a solvable board');

assert.equal(soloBeatClockSeconds(10), 20);
assert.equal(soloBeatClockSeconds(29), 39);
assert.equal(soloBeatClockSeconds(30), 40);
assert.equal(soloBeatClockSeconds(50), 67);
assert.equal(soloBeatClockSeconds(51), 68);
assert.equal(soloBeatClockSeconds(60), 80);
assert.equal(soloBeatClockSeconds(SOLO_BOSS_ARROW_COUNT), soloBeatClockSeconds(80));

console.log('engine tests passed');
