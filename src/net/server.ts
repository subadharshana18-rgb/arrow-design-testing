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

/** Phone builds use the public site. The website uses its own address, and local web development uses port 3011. */
export function apiBase() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return `http://${host}:3011`;
    return window.location.origin;
  }
  return publicAppUrl();
}

/** Shared Socket.IO options that work on Android APKs behind HTTPS proxies. */
export const SOCKET_OPTIONS = {
  path: '/socket.io',
  transports: ['polling', 'websocket'] as const,
  upgrade: true,
  forceNew: true,
  timeout: 12_000,
  reconnection: true,
  reconnectionAttempts: 6,
  reconnectionDelay: 700,
  autoConnect: true,
};
