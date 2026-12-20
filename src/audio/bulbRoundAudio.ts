import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';

import { readProgress } from '../progress';
import { playSfx } from './sfx';

// --- Section 1: Sources & Audio Mode ---
const AMBIENT_TRACK_SOURCE = require('../../assets/sfx/eerie.mp3');
const GLASS_SHATTER_SOURCE = require('../../assets/sfx/glass_break.mp3');

let modeReady = false;
let ambientPlayer: AudioPlayer | null = null;
let ambientActive = false;
let shatterPlayer: AudioPlayer | null = null;

async function ensureAudioMode() {
    if (modeReady || Platform.OS === 'web') return;
    modeReady = true;
    try {
        await setAudioModeAsync({
            playsInSilentMode: true,
            interruptionMode: 'mixWithOthers',
            shouldPlayInBackground: false,
        });
    } catch {
        // Web / restricted environments may reject mode changes.
    }
}

// --- Section 2: Round Background Track ---
export async function startRoundAmbientAudio(): Promise<void> {
    if (!readProgress().snd) {
        await stopRoundAmbientAudio();
        return;
    }

    ambientActive = true;
    await ensureAudioMode();

    try {
        if (!ambientPlayer) {
            ambientPlayer = createAudioPlayer(AMBIENT_TRACK_SOURCE, { updateInterval: 500 });
            ambientPlayer.loop = true;
            ambientPlayer.volume = 0.35;
        } else {
            ambientPlayer.loop = true;
            ambientPlayer.volume = 0.35;
            await ambientPlayer.seekTo(0);
        }

        if (ambientActive && readProgress().snd) {
            ambientPlayer.play();
        }
    } catch {
        // Ignore playback errors on unsupported environments.
    }
}

export async function stopRoundAmbientAudio(): Promise<void> {
    ambientActive = false;
    if (!ambientPlayer) return;
    try {
        ambientPlayer.pause();
        await ambientPlayer.seekTo(0);
    } catch {
        // Ignore pause/seek errors during teardown.
    }
}

export async function releaseRoundAmbientAudio(): Promise<void> {
    ambientActive = false;
    const current = ambientPlayer;
    ambientPlayer = null;
    if (!current) return;
    try {
        current.pause();
        current.remove();
    } catch {
        // Ignore cleanup errors.
    }
}

// --- Section 3: Bulb Shatter Cue ---
export async function playBulbShatterAudio(withElectricSpark = true): Promise<void> {
    if (!readProgress().snd) return;

    if (withElectricSpark) {
        playSfx('bump');
    }

    await ensureAudioMode();

    try {
        if (!shatterPlayer) {
            shatterPlayer = createAudioPlayer(GLASS_SHATTER_SOURCE, { updateInterval: 100 });
            shatterPlayer.volume = 0.85;
        } else {
            shatterPlayer.volume = 0.85;
            await shatterPlayer.seekTo(0);
        }
        shatterPlayer.play();
    } catch {
        playSfx('cracker');
    }
}

export async function releaseBulbShatterAudio(): Promise<void> {
    const current = shatterPlayer;
    shatterPlayer = null;
    if (!current) return;
    try {
        current.pause();
        current.remove();
    } catch {
        // Ignore cleanup errors.
    }
}