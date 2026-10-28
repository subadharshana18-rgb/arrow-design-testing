import Constants from 'expo-constants';
import { Platform } from 'react-native';

const FALLBACK_ORIGIN = 'https://arrow.sharedboxchess.com';

function originOf(raw: unknown) {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function publicAppUrl() {
  const fromExtra = originOf(Constants.expoConfig?.extra?.apiUrl);
  if (fromExtra) return fromExtra;
  const fromEnv = originOf(process.env.EXPO_PUBLIC_APP_URL);
  if (fromEnv) return fromEnv;
  return FALLBACK_ORIGIN;
}

/** Only explicit API override — not EXPO_PUBLIC_APP_URL (site URL ≠ game socket on localhost). */
function webApiOverride() {
  return originOf(process.env.EXPO_PUBLIC_API_URL);
}

/**
 * Socket/API origin.
 * - Native builds: `app.json` extra `apiUrl` (or fallback production host).
 * - Web on the same host as the API: current page origin.
 * - Web on a static host (CDN) while API lives on the game server: `apiUrl` from config.
 * - Local web dev: port 3011 unless `EXPO_PUBLIC_API_URL` points elsewhere.
 */
export function apiBase() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname;
    const configured = publicAppUrl();
    if (host === 'localhost' || host === '127.0.0.1') {
      const override = webApiOverride();
      return override || `http://${host}:3011`;
    }
    const pageOrigin = window.location.origin;
    if (configured && configured !== pageOrigin) return configured;
    return pageOrigin;
  }
  return publicAppUrl();
}

/** Shared Socket.IO options that work on Android APKs behind HTTPS proxies. */
export const SOCKET_OPTIONS = {
  path: '/socket.io',
  transports: ['polling', 'websocket'] as ('polling' | 'websocket')[],
  upgrade: true,
  forceNew: true,
  timeout: 12_000,
  reconnection: true,
  reconnectionAttempts: 6,
  reconnectionDelay: 700,
  autoConnect: true,
};
