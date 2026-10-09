import { Platform } from 'react-native';
import * as AuthSession from 'expo-auth-session';

/** Web client ID from Google Cloud. Set this before exporting the website. */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

function siteOrigin() {
  const raw = process.env.EXPO_PUBLIC_APP_URL || 'https://arrow.sharedboxchess.com';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://arrow.sharedboxchess.com';
  }
}

export const GOOGLE_SITE = siteOrigin();

/** Where the installed app receives the sign-in result after the website callback. */
export const GOOGLE_APP_RETURN = 'arrowrush://login';

/** Exact redirect URI to register on the Google web client. */
export function googleRedirectUri() {
  if (Platform.OS !== 'web') return `${GOOGLE_SITE}/api/google/callback`;
  const host = typeof window !== 'undefined' ? window.location?.hostname : undefined;
  if (host && host === new URL(GOOGLE_SITE).hostname) {
    return `${GOOGLE_SITE}/api/google/callback`;
  }
  return AuthSession.makeRedirectUri({ path: 'login' });
}

export const googleDiscovery = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};
