import { solve } from './engine';
import { DAILY_BLITZ_BOARD_COUNT, DAILY_BLITZ_REWARDS, dailyBlitzGrade } from './dailyBlitz';
import { makeDailyBlitzLevel } from './generate';

function equal(actual: unknown, expected: unknown, message = '') {
  if (actual !== expected) throw new Error(`${message}Expected ${String(expected)}, received ${String(actual)}`);
}

function deepEqual(actual: unknown, expected: unknown, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}Values are not equal`);
  }
}

const date = new Date(2026, 9, 1, 12);
const boards = Array.from({ length: DAILY_BLITZ_BOARD_COUNT }, (_, index) =>
  makeDailyBlitzLevel(date, index),
);

for (const [index, board] of boards.entries()) {
  equal(board.rows, 6);
  equal(board.cols, 6);
  equal(solve(board)?.length, board.arrows.length, `board ${index + 1} must be solvable. `);
  deepEqual(board.arrows, makeDailyBlitzLevel(date, index).arrows);
}
if (JSON.stringify(boards[0].arrows) === JSON.stringify(boards[1].arrows)) {
  throw new Error('Each Daily Blitz board should have a distinct layout');
}

equal(dailyBlitzGrade(90_000), 'S');
equal(dailyBlitzGrade(90_001), 'A');
equal(dailyBlitzGrade(120_000), 'A');
equal(dailyBlitzGrade(120_001), 'B');
equal(dailyBlitzGrade(180_000), 'B');
equal(dailyBlitzGrade(180_001), 'C');
deepEqual(DAILY_BLITZ_REWARDS, { S: 100, A: 70, B: 40, C: 20 });

console.log('daily blitz ok');
