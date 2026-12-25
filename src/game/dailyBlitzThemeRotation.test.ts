import { dailyBlitzThemeIndex } from './dailyBlitz';

function equal(actual: number, expected: number) {
  if (actual !== expected) {
    throw new Error(`Expected theme index ${expected}, received ${actual}`);
  }
}

for (let index = 0; index < 7; index += 1) {
  equal(dailyBlitzThemeIndex(new Date(2026, 11, 16 + index, 12), 7), index);
}
equal(dailyBlitzThemeIndex(new Date(2026, 11, 23, 12), 7), 0);
equal(dailyBlitzThemeIndex(new Date(2026, 11, 15, 12), 7), 6);

console.log('daily blitz theme rotation ok');
