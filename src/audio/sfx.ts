// 2. sfx.ts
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
  | 'fireworks'
  | 'glitch'
  | 'spacePulse'
  | 'spaceLock'
  | 'spaceReveal'
  | 'dreamAmbient'
  | 'dreamFairy';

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
  glitch: require('../../assets/sfx/glitch.wav'),
  spacePulse: require('../../assets/sfx/space_pulse.mp3'),
  spaceLock: require('../../assets/sfx/space_lock.mp3'),
  spaceReveal: require('../../assets/sfx/space_reveal.mp3'),
  dreamAmbient: require('../../assets/sfx/Dream_ambient.mp3'),
  dreamFairy: require('../../assets/sfx/Dream_fairy.wav'),
};

const players = new Map<SfxName, AudioPlayer>();
let ready: Promise<void> | null = null;
let modeReady = false;
let dreamAmbientPlaying = false;
let suppressDefaultSfx = false;

const DEFAULT_APP_SFX: ReadonlySet<SfxName> = new Set([
  'click',
  'option',
  'move',
  'bump',
  'heartBreak',
  'popup',
  'start',
]);

/** When a Daily Blitz theme is open, mute default app SFX so only the theme's own audio plays. */
export function setSuppressDefaultSfx(next: boolean) {
  suppressDefaultSfx = next;
}

async function ensureMode() {
  if (modeReady) return;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'mixWithOthers',
    });
    modeReady = true;
  } catch { }
}

function playerFor(name: SfxName) {
  let player = players.get(name);
  if (!player) {
    player = createAudioPlayer(SOURCES[name], { downloadFirst: true });
    if (name === 'bump' || name === 'fireworks') player.volume = 1;
    else if (name === 'start') player.volume = 0.85;
    else if (name === 'dreamAmbient') {
      player.volume = 0.35;
      player.loop = true;
    } else if (name === 'dreamFairy') player.volume = 0.95;
    else if (name === 'glitch') player.volume = 0.9;
    else player.volume = 0.9;
    players.set(name, player);
  }
  return player;
}

export function initSfx() {
  if (ready) return ready;
  ready = (async () => {
    await ensureMode();
    for (const name of Object.keys(SOURCES) as SfxName[]) {
      if (name === 'dreamAmbient') continue;
      playerFor(name);
    }
  })();
  return ready;
}

export function playArrowSlide(kind: 'self' | 'opponent') {
  if (!readProgress().snd || suppressDefaultSfx) return;
  void (async () => {
    try {
      await initSfx();
      const self = kind === 'self';
      const player = playerFor(self ? 'move' : 'option');
      player.volume = self ? 1 : 0.92;
      await player.seekTo(0);
      player.play();
    } catch { }
  })();
}

export function playSfx(name: SfxName) {
  if (!readProgress().snd) return;
  if (suppressDefaultSfx && DEFAULT_APP_SFX.has(name)) return;
  void (async () => {
    try {
      await initSfx();
      const player = playerFor(name);
      await player.seekTo(0);
      player.play();
    } catch { }
  })();
}

export function startDreamAmbient() {
  if (!readProgress().snd || dreamAmbientPlaying) return;
  dreamAmbientPlaying = true;
  void (async () => {
    try {
      await ensureMode();
      const player = playerFor('dreamAmbient');
      player.loop = true;
      player.volume = 0.35;
      await player.seekTo(0);
      player.play();
    } catch {
      dreamAmbientPlaying = false;
    }
  })();
}

export function stopDreamAmbient() {
  dreamAmbientPlaying = false;
  const player = players.get('dreamAmbient');
  if (!player) return;
  try {
    player.pause();
    void player.seekTo(0);
  } catch { }
}