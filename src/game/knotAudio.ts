import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';

import { readProgress } from '../progress';

export type KnotSfxKey = 'ambient' | 'lockedThud' | 'untie';

const KNOT_AUDIO_MODULES: Record<KnotSfxKey, number> = {
    ambient: require('../../assets/sfx/ambient.mp3'),
    lockedThud: require('../../assets/sfx/locked-thud.mp3'),
    untie: require('../../assets/sfx/untie.mp3'),
};

class KnotAudioController {
    private ambientPlayer: AudioPlayer | null = null;
    private ambientActive = false;
    private modeReady = false;
    private sfxPlayers = new Map<Exclude<KnotSfxKey, 'ambient'>, AudioPlayer>();
    private lastSfxAt: Partial<Record<Exclude<KnotSfxKey, 'ambient'>, number>> = {};

    private async ensureMode(): Promise<void> {
        if (this.modeReady || Platform.OS === 'web') return;
        this.modeReady = true;
        try {
            await setAudioModeAsync({
                playsInSilentMode: true,
                interruptionMode: 'mixWithOthers',
                shouldPlayInBackground: false,
            });
        } catch {
            this.modeReady = false;
        }
    }

    async startAmbient(volume = 0.28): Promise<void> {
        if (!readProgress().snd) {
            await this.stopAmbient();
            return;
        }
        this.ambientActive = true;
        await this.ensureMode();
        if (!this.ambientActive || !readProgress().snd) return;

        try {
            if (!this.ambientPlayer) {
                this.ambientPlayer = createAudioPlayer(KNOT_AUDIO_MODULES.ambient, { updateInterval: 500 });
            }
            this.ambientPlayer.loop = true;
            this.ambientPlayer.volume = volume;
            await this.ambientPlayer.seekTo(0);
            if (this.ambientActive && readProgress().snd) {
                this.ambientPlayer.play();
            }
        } catch {
            // Autoplay blocked until first user gesture on web
        }
    }

    async unlockAfterGesture(): Promise<void> {
        if (!this.ambientActive || !readProgress().snd) return;
        if (this.ambientPlayer?.playing) return;
        await this.startAmbient(0.28);
    }

    async stopAmbient(): Promise<void> {
        this.ambientActive = false;
        const current = this.ambientPlayer;
        if (!current) return;
        try {
            current.pause();
            await current.seekTo(0);
        } catch {
            // Ignore cleanup errors
        }
    }

    async releaseAmbient(): Promise<void> {
        this.ambientActive = false;
        const current = this.ambientPlayer;
        this.ambientPlayer = null;
        if (!current) return;
        try {
            current.pause();
            current.remove();
        } catch {
            // Ignore release errors
        }
    }

    async playSfx(key: Exclude<KnotSfxKey, 'ambient'>, volume = 0.85): Promise<void> {
        if (!readProgress().snd) return;
        const now = Date.now();
        const prev = this.lastSfxAt[key] ?? 0;
        if (now - prev < 90) return;
        this.lastSfxAt[key] = now;

        await this.ensureMode();
        try {
            let player = this.sfxPlayers.get(key);
            if (!player) {
                player = createAudioPlayer(KNOT_AUDIO_MODULES[key], { updateInterval: 100 });
                this.sfxPlayers.set(key, player);
            }
            player.volume = volume;
            await player.seekTo(0);
            player.play();
        } catch {
            // Ignore transient playback failures
        }
    }
}

export const knotAudio = new KnotAudioController();