/** Board cells stay large enough to tap; BoardZoom fits/pans when the grid is bigger than the stage. */
export const MIN_PLAY_CELL = 32;
/** Prefer ~this many screen pixels per cell when choosing the opening zoom. */
export const TARGET_SCREEN_CELL = 42;
/** Auto / gentle opening zoom: fit scale × this (e.g. 1.3 = 30% closer than full-board fit). */
export const OPENING_ZOOM_ABOVE_FIT = 1.3;

export function playableCellSize(viewW: number, viewH: number, cols: number, rows: number, maxCell = 64) {
  const w = Math.max(1, viewW);
  const h = Math.max(1, viewH);
  const fitted = Math.floor(Math.min(w / Math.max(1, cols), h / Math.max(1, rows)));
  return Math.min(maxCell, Math.max(MIN_PLAY_CELL, fitted || MIN_PLAY_CELL));
}

/**
 * Shrink cells so the whole board fits the view (no CSS scale).
 * Multiplayer needs this — BoardZoom transform breaks web/mouse hit-testing.
 */
export function fittingCellSize(viewW: number, viewH: number, cols: number, rows: number, maxCell = 64, minCell = 10) {
  const w = Math.max(1, viewW);
  const h = Math.max(1, viewH);
  const fitted = Math.floor(Math.min(w / Math.max(1, cols), h / Math.max(1, rows)));
  return Math.min(maxCell, Math.max(minCell, fitted || minCell));
}

/** Multiplayer: size cells so the full board fits the stage; pinch in BoardZoom to zoom closer. */
export function duelCellSize(viewW: number, viewH: number, cols: number, rows: number) {
  return fittingCellSize(viewW, viewH, cols, rows, 48, 12);
}
