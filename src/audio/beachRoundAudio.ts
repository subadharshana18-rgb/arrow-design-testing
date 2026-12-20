import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';

import { readProgress } from '../progress';
import { playSfx } from './sfx';

const BEACH_AMBIENCE_SOURCE = require('../../assets/sfx/beach_ambience.wav');
const BEACH_UNLOCK_SOURCE = require('../../assets/sfx/beach_unlock.wav');
const BEACH_FINALE_SOURCE = require('../../assets/sfx/beach_finale.wav');

let audioModeConfigured = false;
let audioModePromise: Promise<void> | null = null;

let ambiencePlayer: AudioPlayer | null = null;
let ambienceActive = false;

let unlockPlayer: AudioPlayer | null = null;
let finalePlayer: AudioPlayer | null = null;
let activeCuePlayer: AudioPlayer | null = null;

function isSoundEnabled(): boolean {
    try {
        return Boolean(readProgress()?.snd);
    } catch {
        return true;
    }
}

async function ensureAudioMode(): Promise<void> {
    if (audioModeConfigured || Platform.OS === 'web') return;
    if (audioModePromise) {
        await audioModePromise;
        return;
    }

    audioModePromise = (async () => {
        try {
            await setAudioModeAsync({
                playsInSilentMode: true,
                interruptionMode: 'mixWithOthers',
                shouldPlayInBackground: false,
            });
            audioModeConfigured = true;
        } catch {
            // Allow retry on next audio action if native session configuration fails
        } finally {
            audioModePromise = null;
        }
    })();

    await audioModePromise;
}

function safePause(player: AudioPlayer | null): void {
    if (!player) return;
    try {
        player.pause();
    } catch {
        // Ignore pause errors on disposed or uninitialized players
    }
}

async function safeSeekStart(player: AudioPlayer | null): Promise<void> {
    if (!player) return;
    try {
        await player.seekTo(0);
    } catch {
        // Ignore seek errors if source is still buffering
    }
}

function safeDispose(player: AudioPlayer | null): void {
    if (!player) return;
    safePause(player);
    const candidate = player as AudioPlayer & { release?: () => void };
    try {
        if (typeof candidate.release === 'function') {
            candidate.release();
        }
    } catch {
        // Ignore release errors
    }
    try {
        if (typeof player.remove === 'function') {
            player.remove();
        }
    } catch {
        // Ignore remove errors
    }
}

function getOrCreateAmbiencePlayer(): AudioPlayer | null {
    if (ambiencePlayer) return ambiencePlayer;
    try {
        const created = createAudioPlayer(BEACH_AMBIENCE_SOURCE, { updateInterval: 500 });
        created.loop = true;
        created.volume = 0.35;
        ambiencePlayer = created;
        return ambiencePlayer;
    } catch {
        return null;
    }
}

function getOrCreateCuePlayer(isFinale: boolean): AudioPlayer | null {
    const existing = isFinale ? finalePlayer : unlockPlayer;
    if (existing) return existing;

    try {
        const source = isFinale ? BEACH_FINALE_SOURCE : BEACH_UNLOCK_SOURCE;
        const created = createAudioPlayer(source, { updateInterval: 100 });
        created.loop = false;
        created.volume = 0.9;
        if (isFinale) {
            finalePlayer = created;
        } else {
            unlockPlayer = created;
        }
        return created;
    } catch {
        return null;
    }
}

export async function startBeachAmbientAudio(): Promise<void> {
    if (!isSoundEnabled()) {
        await stopBeachAmbientAudio();
        return;
    }

    ambienceActive = true;
    await ensureAudioMode();
    if (!ambienceActive || !isSoundEnabled()) return;

    const player = getOrCreateAmbiencePlayer();
    if (!player) return;

    try {
        player.loop = true;
        player.volume = 0.35;
        await safeSeekStart(player);
        if (ambienceActive && isSoundEnabled()) {
            player.play();
        }
    } catch {
        // Ignore playback errors on unsupported devices
    }
}

export async function stopBeachAmbientAudio(): Promise<void> {
    ambienceActive = false;
    const player = ambiencePlayer;
    if (!player) return;
    safePause(player);
    await safeSeekStart(player);
}

export async function releaseBeachAmbientAudio(): Promise<void> {
    ambienceActive = false;
    const current = ambiencePlayer;
    ambiencePlayer = null;
    safeDispose(current);
}

export async function playBeachUnlockAudio(isFinale = false): Promise<void> {
    if (!isSoundEnabled()) return;

    await ensureAudioMode();
    if (!isSoundEnabled()) return;

    const targetPlayer = getOrCreateCuePlayer(isFinale);
    if (!targetPlayer) {
        playSfx(isFinale ? 'fireworks' : 'cracker');
        return;
    }

    try {
        if (activeCuePlayer && activeCuePlayer !== targetPlayer) {
            safePause(activeCuePlayer);
            await safeSeekStart(activeCuePlayer);
        }
        targetPlayer.loop = false;
        targetPlayer.volume = 0.9;
        await safeSeekStart(targetPlayer);
        activeCuePlayer = targetPlayer;
        targetPlayer.play();
    } catch {
        playSfx(isFinale ? 'fireworks' : 'cracker');
    }
}

export async function releaseBeachCueAudio(): Promise<void> {
    const currentUnlock = unlockPlayer;
    const currentFinale = finalePlayer;
    unlockPlayer = null;
    finalePlayer = null;
    activeCuePlayer = null;
    safeDispose(currentUnlock);
    safeDispose(currentFinale);
}