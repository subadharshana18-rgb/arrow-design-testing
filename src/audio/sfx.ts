import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { readProgress } from '../progress';

export type SfxName =
  | 'click'
  | 'option'
  | 'move'
  | 'bump'
  | 'heartBreak'
  | 'popup'
  | 'start'
  | 'cracker'
  | 'fireworks';

const SOURCES: Record<SfxName, number> = {
  click: require('../../assets/sfx/click.wav'),
  option: require('../../assets/sfx/option.wav'),
  move: require('../../assets/sfx/move.wav'),
  bump: require('../../assets/sfx/bump.wav'),
  heartBreak: require('../../assets/sfx/heart-break.wav'),
  popup: require('../../assets/sfx/popup.wav'),
  start: require('../../assets/sfx/start.wav'),
  cracker: require('../../assets/sfx/cracker.wav'),
  fireworks: require('../../assets/sfx/fireworks.wav'),
};

const players = new Map<SfxName, AudioPlayer>();
let ready: Promise<void> | null = null;
let modeReady = false;

async function ensureMode() {
  if (modeReady) return;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'mixWithOthers',
    });
    modeReady = true;
  } catch {
    // Web / restricted environments may reject mode changes.
  }
}

function playerFor(name: SfxName) {
  let player = players.get(name);
  if (!player) {
    player = createAudioPlayer(SOURCES[name], { downloadFirst: true });
    if (name === 'bump' || name === 'fireworks') player.volume = 1;
    else if (name === 'start') player.volume = 0.85;
    else player.volume = 0.9;
    players.set(name, player);
  }
  return player;
}

/** Preload short retro SFX so the first tap is not late. */
export function initSfx() {
  if (ready) return ready;
  ready = (async () => {
    await ensureMode();
    for (const name of Object.keys(SOURCES) as SfxName[]) {
      playerFor(name);
    }
  })();
  return ready;
}

/** Arrow slide — your move vs opponent/bot (distinct SFX). */
export function playArrowSlide(kind: 'self' | 'opponent') {
  if (!readProgress().snd) return;
  void (async () => {
    try {
      await initSfx();
      const self = kind === 'self';
      const player = playerFor(self ? 'move' : 'option');
      player.volume = self ? 1 : 0.92;
      await player.seekTo(0);
      player.play();
    } catch {
      /* ignore */
    }
  })();
}

/** Classic arcade UI blips. Honours Settings → Sound. */
export function playSfx(name: SfxName) {
  if (!readProgress().snd) return;
  void (async () => {
    try {
      await initSfx();
      const player = playerFor(name);
      await player.seekTo(0);
      player.play();
    } catch {
      // Ignore playback failures (autoplay policies, missing native module).
    }
  })();
}