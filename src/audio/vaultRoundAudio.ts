import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';

import { readProgress } from '../progress';
import { playSfx } from './sfx';

// --- Section 1: Sources & Audio Mode ---
const VAULT_AMBIENCE_SOURCE = require('../../assets/sfx/egypt_ambience.mp3');
const VAULT_UNLOCK_SOURCE = require('../../assets/sfx/egypt_unlock.mp3');
const VAULT_FINALE_SOURCE = require('../../assets/sfx/egypt_finale.mp3');

let modeReady = false;
let ambiencePlayer: AudioPlayer | null = null;
let ambienceActive = false;
let cuePlayer: AudioPlayer | null = null;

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
        // Ignore audio mode errors on unsupported environments
    }
}

// --- Section 2: Round Background Track ---
export async function startVaultAmbientAudio(): Promise<void> {
    if (!readProgress().snd) {
        await stopVaultAmbientAudio();
        return;
    }

    ambienceActive = true;
    await ensureAudioMode();

    try {
        if (!ambiencePlayer) {
            ambiencePlayer = createAudioPlayer(VAULT_AMBIENCE_SOURCE, { updateInterval: 500 });
            ambiencePlayer.loop = true;
            ambiencePlayer.volume = 0.35;
        } else {
            ambiencePlayer.loop = true;
            ambiencePlayer.volume = 0.35;
            await ambiencePlayer.seekTo(0);
        }

        if (ambienceActive && readProgress().snd) {
            ambiencePlayer.play();
        }
    } catch {
        // Ignore playback errors on unsupported environments
    }
}

export async function stopVaultAmbientAudio(): Promise<void> {
    ambienceActive = false;
    if (!ambiencePlayer) return;
    try {
        ambiencePlayer.pause();
        await ambiencePlayer.seekTo(0);
    } catch {
        // Ignore pause/seek errors during teardown
    }
}

export async function releaseVaultAmbientAudio(): Promise<void> {
    ambienceActive = false;
    const current = ambiencePlayer;
    ambiencePlayer = null;
    if (!current) return;
    try {
        current.pause();
        current.remove();
    } catch {
        // Ignore cleanup errors
    }
}

// --- Section 3: Amulet Unlock & Finale Cues ---
export async function playVaultUnlockAudio(isFinale = false): Promise<void> {
    if (!readProgress().snd) return;

    await ensureAudioMode();
    const source = isFinale ? VAULT_FINALE_SOURCE : VAULT_UNLOCK_SOURCE;

    try {
        if (cuePlayer) {
            cuePlayer.pause();
            cuePlayer.remove();
            cuePlayer = null;
        }
        cuePlayer = createAudioPlayer(source, { updateInterval: 100 });
        cuePlayer.volume = 0.9;
        cuePlayer.play();
    } catch {
        playSfx(isFinale ? 'fireworks' : 'cracker');
    }
}

export async function releaseVaultCueAudio(): Promise<void> {
    const current = cuePlayer;
    cuePlayer = null;
    if (!current) return;
    try {
        current.pause();
        current.remove();
    } catch {
        // Ignore cleanup errors
    }
}