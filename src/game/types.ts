export type Dir = 'up' | 'down' | 'left' | 'right';

export type Cell = {
  r: number;
  c: number;
};

/** Cells run from the tail to the head. The head is the tip that leaves the board first. */
export type Arrow = {
  id: string;
  dir: Dir;
  cells: Cell[];
  /** Set on a shared two-player board. 1 is black, 2 is red. */
  owner?: 1 | 2;
};

export type Level = {
  rows: number;
  cols: number;
  arrows: Arrow[];
  seed: number;
  /** Puzzle outline, such as Heart or Tree. */
  shape?: string;
  /** Playable cells as "r,c". Empty cells outside this stay off the picture. */
  mask?: string[];
  /** Board color behind the arrows. Easy levels keep the default paper grid. */
  surface?: string;
};

export type Difficulty = 'easy' | 'medium' | 'hard';

export const DELTA: Record<Dir, Cell> = {
  up: { r: -1, c: 0 },
  down: { r: 1, c: 0 },
  left: { r: 0, c: -1 },
  right: { r: 0, c: 1 },
};
