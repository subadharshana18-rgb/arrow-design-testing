import { Platform } from 'react-native';

function publicAppUrl() {
  const raw = process.env.EXPO_PUBLIC_APP_URL || 'https://arrow.sharedboxchess.com';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://arrow.sharedboxchess.com';
  }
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
