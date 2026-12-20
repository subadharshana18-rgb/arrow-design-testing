import { Platform } from 'react-native';

export type KnotSfxKey = 'ambient' | 'lockedThud' | 'untie';

interface WebAudioPlayer {
    loop: boolean;
    volume: number;
    currentTime: number;
    play: () => Promise<void> | void;
    pause: () => void;
}

type WebAudioConstructor = new (src?: string) => WebAudioPlayer;

interface GlobalWithAudio {
    Audio?: WebAudioConstructor;
    Expo?: {
        Asset?: {
            fromModule?: (id: number) => { uri?: string };
        };
    };
}

const KNOT_AUDIO_MODULES: Record<KnotSfxKey, number> = {
    ambient: require('../../assets/sfx/ambient.mp3'),
    lockedThud: require('../../assets/sfx/locked-thud.mp3'),
    untie: require('../../assets/sfx/untie.mp3'),
};

function getWebAudioConstructor(): WebAudioConstructor | undefined {
    const g = globalThis as unknown as GlobalWithAudio;
    return g.Audio;
}

function resolveWebAssetUri(assetModule: number | string): string {
    if (typeof assetModule === 'string') return assetModule;
    const g = globalThis as unknown as GlobalWithAudio;
    return g.Expo?.Asset?.fromModule?.(assetModule)?.uri ?? '';
}

class KnotAudioController {
    private webAmbient: WebAudioPlayer | null = null;
    private isStartingAmbient = false;
    private desiredAmbientVolume: number | null = null;
    private lastSfxAt: Partial<Record<Exclude<KnotSfxKey, 'ambient'>, number>> = {};

    async startAmbient(volume = 0.25): Promise<void> {
        this.desiredAmbientVolume = volume;
        if (this.webAmbient || this.isStartingAmbient) return;
        if (Platform.OS !== 'web') return;

        this.isStartingAmbient = true;
        try {
            const AudioCtor = getWebAudioConstructor();
            if (!AudioCtor) return;

            const uri = resolveWebAssetUri(KNOT_AUDIO_MODULES.ambient);
            if (!uri) return;

            const audio = new AudioCtor(uri);
            audio.loop = true;
            audio.volume = volume;
            await audio.play();
            this.webAmbient = audio;
        } catch {
            // Autoplay blocked until first user gesture on web
        } finally {
            this.isStartingAmbient = false;
        }
    }

    async unlockAfterGesture(): Promise<void> {
        if (this.desiredAmbientVolume == null || this.webAmbient) return;
        await this.startAmbient(this.desiredAmbientVolume);
    }

    async stopAmbient(): Promise<void> {
        this.desiredAmbientVolume = null;
        const current = this.webAmbient;
        this.webAmbient = null;
        if (!current) return;
        try {
            current.pause();
            current.currentTime = 0;
        } catch {
            // Ignore cleanup errors
        }
    }

    async playSfx(key: Exclude<KnotSfxKey, 'ambient'>, volume = 0.85): Promise<void> {
        const now = Date.now();
        const prev = this.lastSfxAt[key] ?? 0;
        if (now - prev < 90) return;
        this.lastSfxAt[key] = now;

        if (Platform.OS !== 'web') return;

        try {
            const AudioCtor = getWebAudioConstructor();
            if (!AudioCtor) return;

            const uri = resolveWebAssetUri(KNOT_AUDIO_MODULES[key]);
            if (!uri) return;

            const sfx = new AudioCtor(uri);
            sfx.volume = volume;
            await sfx.play();
        } catch {
            // Ignore transient playback failures
        }
    }
}

export const knotAudio = new KnotAudioController();