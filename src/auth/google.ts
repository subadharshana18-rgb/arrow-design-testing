import * as AuthSession from 'expo-auth-session';

/** Web client ID from Google Cloud. Set this before exporting the website. */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

export const GOOGLE_SITE = 'https://arrow.sharedboxchess.com';

/** Exact redirect URI to register on the Google web client. */
export function googleRedirectUri() {
  if (typeof window !== 'undefined' && window.location.hostname === 'arrow.sharedboxchess.com') {
    return `${GOOGLE_SITE}/api/google/callback`;
  }
  return AuthSession.makeRedirectUri({ path: 'login' });
}

export const googleDiscovery = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};
