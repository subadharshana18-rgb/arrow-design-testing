import { canExit, occupancy } from './engine';
import { makeQuickDuelLevel } from './quickDuel';
import { chooseSpeedRaceBotMove, hasClearedSpeedRaceBoard, hasDeclaredSpeedRaceWinner, makeSpeedRaceBotPlan, speedRaceBotThinkMs, speedRaceLimitSeconds } from './speedRace';
import type { Level } from './types';

declare function require(id: string): unknown;

const { createRaceBoard } = require('../../server/raceBoard.js') as {
  createRaceBoard: (seed: number) => Pick<Level, 'rows' | 'cols' | 'arrows'>;
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

check(speedRaceLimitSeconds(50) === 30, '50 arrows → 30s');
check(speedRaceLimitSeconds(70) === 50, '70 arrows → 50s');
check(speedRaceLimitSeconds(100) === 80, '100 arrows → 80s');
check(speedRaceLimitSeconds(120) === 105, '120 arrows → 105s');
check(speedRaceLimitSeconds(140) === 125, '140 arrows → 125s');
check(
  hasDeclaredSpeedRaceWinner('player-1', [{ id: 'player-1' }, { id: 'player-2' }]),
  'an authoritative server clear result remains valid while the client move snapshot is behind',
);
check(
  !hasDeclaredSpeedRaceWinner('unknown-player', [{ id: 'player-1' }, { id: 'player-2' }]),
  'a server clear result must name a participant',
);
check(makeSpeedRaceBotPlan(() => 0.69).favorHuman, '70% bot-only races favor the player');
check(!makeSpeedRaceBotPlan(() => 0.7).favorHuman, '30% bot-only races keep normal bot difficulty');

for (let index = 0; index < 1000; index += 1) {
  const thinkMs = speedRaceBotThinkMs({ choices: 8, finishing: true });
  check(thinkMs >= 490 && thinkMs <= 1000, `bot think time ${thinkMs}ms stays competitive`);
  const easierThinkMs = speedRaceBotThinkMs({ choices: 8, finishing: true, favorHuman: true });
  check(easierThinkMs >= 784 && easierThinkMs <= 1600, `easier bot think time ${easierThinkMs}ms is slower`);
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
