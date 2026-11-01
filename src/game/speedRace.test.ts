import { canExit, occupancy } from './engine';
import { makeQuickDuelLevel } from './quickDuel';
import { chooseSpeedRaceBotMove, hasClearedSpeedRaceBoard, speedRaceBotThinkMs } from './speedRace';
import type { Level } from './types';

declare function require(id: string): unknown;

const { createRaceBoard } = require('../../server/raceBoard.js') as {
  createRaceBoard: (seed: number) => Pick<Level, 'rows' | 'cols' | 'arrows'>;
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

for (let index = 0; index < 1000; index += 1) {
  const thinkMs = speedRaceBotThinkMs({ choices: 8, finishing: true });
  check(thinkMs >= 260 && thinkMs <= 850, `bot think time ${thinkMs}ms stays competitive`);
}

for (const seed of [0, 1, 2, 3, 4, 5, 6, 7]) {
  const level = makeQuickDuelLevel(seed);
  const serverLevel = createRaceBoard(seed);
  check(
    JSON.stringify(serverLevel) === JSON.stringify({ rows: level.rows, cols: level.cols, arrows: level.arrows }),
    `seed ${seed} client and server boards match`,
  );
  const removed: string[] = [];
  check(!hasClearedSpeedRaceBoard(level.arrows, removed), `seed ${seed} cannot win on an empty move list`);

  while (removed.length < level.arrows.length) {
    const turn = chooseSpeedRaceBotMove(level, removed);
    check(turn, `seed ${seed} should have a legal move`);
    const remaining = level.arrows.filter((arrow) => !removed.includes(arrow.id));
    const arrow = remaining.find((item) => item.id === turn.id);
    check(arrow && canExit(arrow, occupancy(remaining), level.rows, level.cols), `seed ${seed} move ${turn.id} is legal`);
    removed.push(turn.id);
    check(
      hasClearedSpeedRaceBoard(level.arrows, removed) === (removed.length === level.arrows.length),
      `seed ${seed} only wins after every arrow is cleared`,
    );
  }

  check(new Set(removed).size === level.arrows.length, `seed ${seed} clears every arrow exactly once`);
  check(!hasClearedSpeedRaceBoard(level.arrows, removed.slice(1)), `seed ${seed} cannot win with an incomplete board`);
  check(!hasClearedSpeedRaceBoard(level.arrows, [...removed.slice(1), 'invalid-arrow']), `seed ${seed} cannot win with invalid arrows`);
}

console.log('speedRace tests passed');
