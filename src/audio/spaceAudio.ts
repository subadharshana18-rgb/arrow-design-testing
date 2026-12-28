import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';

import { readProgress } from '../progress';

const SPACE_AMBIENT_SOURCE = require('../../assets/sfx/space_ambient.mp3');

let spacePlayer: AudioPlayer | null = null;
let spaceActive = false;
let modeReady = false;

async function ensureMode(): Promise<void> {
    if (modeReady || Platform.OS === 'web') return;
    modeReady = true;
    try {
        await setAudioModeAsync({
            playsInSilentMode: true,
            interruptionMode: 'mixWithOthers',
            shouldPlayInBackground: false,
        });
    } catch {
        modeReady = false;
    }
}

function ensureSpacePlayer(): AudioPlayer {
    if (!spacePlayer) {
        spacePlayer = createAudioPlayer(SPACE_AMBIENT_SOURCE, { updateInterval: 500 });
        spacePlayer.loop = true;
        spacePlayer.volume = 0.35;
    }
    return spacePlayer;
}

export async function startSpaceAmbientAudio(enabled = true): Promise<void> {
    if (!enabled || !readProgress().snd) {
        stopSpaceAmbientAudio();
        return;
    }
    spaceActive = true;
    await ensureMode();
    if (!spaceActive || !readProgress().snd) return;
    try {
        const player = ensureSpacePlayer();
        player.loop = true;
        player.volume = 0.35;
        await player.seekTo(0);
        if (spaceActive && readProgress().snd) {
            player.play();
        }
    } catch {
        // Ignore playback errors on web/backgrounded states
    }
}

export function stopSpaceAmbientAudio(): void {
    spaceActive = false;
    if (!spacePlayer) return;
    try {
        spacePlayer.pause();
        void spacePlayer.seekTo(0);
    } catch {
        // Ignore pause errors if player was already released
    }
}

export async function releaseSpaceAmbientAudio(): Promise<void> {
    spaceActive = false;
    if (!spacePlayer) return;
    const player = spacePlayer;
    spacePlayer = null;
    try {
        player.pause();
        player.remove();
    } catch {
        // Ignore release errors
    }
}