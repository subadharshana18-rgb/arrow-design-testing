import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

const SPACE_AMBIENT_SOURCE = require('../../assets/sfx/space_ambient.mp3');

let spacePlayer: AudioPlayer | null = null;

function ensureSpacePlayer(): AudioPlayer {
    if (!spacePlayer) {
        spacePlayer = createAudioPlayer(SPACE_AMBIENT_SOURCE);
        spacePlayer.loop = true;
        spacePlayer.volume = 0.3;
    }
    return spacePlayer;
}

export function startSpaceAmbientAudio(enabled = true): void {
    if (!enabled) return;
    try {
        const player = ensureSpacePlayer();
        player.play();
    } catch {
        // Ignore playback errors on web/backgrounded states
    }
}

export function stopSpaceAmbientAudio(): void {
    if (!spacePlayer) return;
    try {
        spacePlayer.pause();
    } catch {
        // Ignore pause errors if player was already released
    }
}

export async function releaseSpaceAmbientAudio(): Promise<void> {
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