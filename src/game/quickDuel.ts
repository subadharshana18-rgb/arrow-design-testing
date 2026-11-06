import { makeMultiplayerLevel } from './generate';

/** Shared online board (1v1 + Speed Race). Same seed → same layout on every client. */
export function makeQuickDuelLevel(seed: number) {
  return makeMultiplayerLevel(seed >>> 0);
}
