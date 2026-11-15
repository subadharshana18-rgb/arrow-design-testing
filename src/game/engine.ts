import { Arrow, Cell, DELTA, Dir, Level } from './types';

export function cellKey(cell: Cell): string {
  return `${cell.r},${cell.c}`;
}

export function occupancy(arrows: Arrow[]): Set<string> {
  const filled = new Set<string>();
  for (const arrow of arrows) {
    for (const cell of arrow.cells) filled.add(cellKey(cell));
  }
  return filled;
}

export function inBounds(cell: Cell, rows: number, cols: number): boolean {
  return cell.r >= 0 && cell.c >= 0 && cell.r < rows && cell.c < cols;
}

/** An arrow can leave only when every cell in front of its head is empty. */
export function canExit(arrow: Arrow, occupied: Set<string>, rows: number, cols: number): boolean {
  const head = arrow.cells[arrow.cells.length - 1];
  const step = DELTA[arrow.dir];
  let r = head.r + step.r;
  let c = head.c + step.c;
  while (r >= 0 && c >= 0 && r < rows && c < cols) {
    if (occupied.has(`${r},${c}`)) return false;
    r += step.r;
    c += step.c;
  }
  return true;
}

function indexArrows(arrows: Arrow[]): Map<string, Arrow> {
  const index = new Map<string, Arrow>();
  for (const arrow of arrows) {
    for (const cell of arrow.cells) index.set(`${cell.r},${cell.c}`, arrow);
  }
  return index;
}

function firstExitBlockerFromIndex(
  arrow: Arrow,
  arrowIndex: Map<string, Arrow>,
  rows: number,
  cols: number,
): Arrow | null {
  const head = arrow.cells[arrow.cells.length - 1];
  const step = DELTA[arrow.dir];
  let r = head.r + step.r;
  let c = head.c + step.c;
  while (r >= 0 && c >= 0 && r < rows && c < cols) {
    const blocker = arrowIndex.get(`${r},${c}`);
    if (blocker && blocker.id !== arrow.id) return blocker;
    r += step.r;
    c += step.c;
  }
  return null;
}

/** The closest arrow in front of this arrow's head, if any. */
export function firstExitBlocker(arrow: Arrow, arrows: Arrow[], rows: number, cols: number): Arrow | null {
  return firstExitBlockerFromIndex(arrow, indexArrows(arrows), rows, cols);
}

export function freeArrows(level: Pick<Level, 'rows' | 'cols' | 'arrows'>): Arrow[] {
  const occupied = occupancy(level.arrows);
  return level.arrows.filter(
    (arrow) => !arrow.frozen && canExit(arrow, occupied, level.rows, level.cols),
  );
}

export function withoutArrow(arrows: Arrow[], id: string): Arrow[] {
  return arrows.filter((arrow) => arrow.id !== id);
}

/** Erasing a hammer thaws its ice partner; erasing ice turns its hammer into a normal arrow. */
export function arrowsAfterErase(arrows: Arrow[], erasedId: string): Arrow[] {
  const erased = arrows.find((arrow) => arrow.id === erasedId);
  if (!erased) return arrows;
  const rest = withoutArrow(arrows, erasedId);
  if (erased.hammer && erased.hammerTargetId) {
    return rest.map((arrow) =>
      arrow.id === erased.hammerTargetId ? { ...arrow, frozen: false } : arrow,
    );
  }
  if (erased.frozen) {
    return rest.map((arrow) => {
      if (arrow.hammer && arrow.hammerTargetId === erasedId) {
        const next = { ...arrow };
        delete next.hammer;
        delete next.hammerTargetId;
        return next;
      }
      return arrow;
    });
  }
  return rest;
}

/**
 * Removing arrows opens paths; hammer hits also thaw their first frozen blocker.
 * Returns the removal order, or null if a generated board is somehow blocked.
 */
export function solve(level: Level): string[] | null {
  let arrows = level.arrows.slice();
  const order: string[] = [];
  while (arrows.length > 0) {
    const occupied = occupancy(arrows);
    const next = arrows.find(
      (arrow) => !arrow.frozen && canExit(arrow, occupied, level.rows, level.cols),
    );
    if (!next) return null;
    order.push(next.id);
    const targetId = next.hammerTargetId;
    arrows = withoutArrow(arrows, next.id).map((arrow) =>
      targetId === arrow.id ? { ...arrow, frozen: false } : arrow,
    );
  }
  return order;
}

export function cellsForArrow(
  head: Cell,
  dir: Dir,
  length: number,
  rows: number,
  cols: number,
): Cell[] | null {
  const step = DELTA[dir];
  const cells: Cell[] = [];
  for (let i = length - 1; i >= 0; i -= 1) {
    const cell = { r: head.r - step.r * i, c: head.c - step.c * i };
    if (!inBounds(cell, rows, cols)) return null;
    cells.push(cell);
  }
  return cells;
}
