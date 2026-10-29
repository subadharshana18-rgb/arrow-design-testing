import assert from 'node:assert/strict';
import { test } from 'node:test';

import { arrowRevealDepth, buildCellDepthGrid, layerRevealDelays } from './arrowReveal';
import type { Arrow } from './types';

test('rect board: corners are depth 0, center is deeper', () => {
  const depths = buildCellDepthGrid({ rows: 5, cols: 5, mask: undefined });
  assert.equal(depths[0][0], 0);
  assert.equal(depths[0][4], 0);
  assert.ok(depths[2][2] > depths[0][2]);
});

test('layer delays increase for inner arrows', () => {
  const level = { rows: 5, cols: 5, mask: undefined as string[] | undefined };
  const outer: Arrow = {
    id: 'o',
    dir: 'right',
    cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }],
  };
  const inner: Arrow = {
    id: 'i',
    dir: 'right',
    cells: [{ r: 2, c: 2 }, { r: 2, c: 3 }],
  };
  const delays = layerRevealDelays([outer, inner], level);
  assert.ok((delays.get('o') ?? 0) < (delays.get('i') ?? 0));
  assert.ok(arrowRevealDepth(outer, buildCellDepthGrid(level)) < arrowRevealDepth(inner, buildCellDepthGrid(level)));
});
