import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { readProgress } from '../progress';

export type SfxName = 'click' | 'option' | 'move' | 'bump' | 'popup' | 'start' | 'splash';

const SOURCES: Record<SfxName, number> = {
  click: require('../../assets/sfx/click.wav'),
  option: require('../../assets/sfx/option.wav'),
  move: require('../../assets/sfx/move.wav'),
  bump: require('../../assets/sfx/bump.wav'),
  popup: require('../../assets/sfx/popup.wav'),
  start: require('../../assets/sfx/start.wav'),
  splash: require('../../assets/sfx/splash.wav'),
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
    if (name === 'bump') player.volume = 1;
    else if (name === 'start') player.volume = 0.85;
    else if (name === 'splash') player.volume = 0.75;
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
