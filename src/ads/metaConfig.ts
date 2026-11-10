/**
 * Meta (Facebook) app settings for install ads and App Events.
 *
 * Create the app at https://developers.facebook.com/apps/
 * Campaigns: https://business.facebook.com/ → Ads Manager
 *
 * - EXPO_PUBLIC_FACEBOOK_APP_ID → client + EAS production builds (safe to expose).
 * - EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN → native SDK (Settings → Advanced → Client token). Not the App Secret.
 * - FACEBOOK_APP_SECRET → server `.env` only (Marketing API / Conversions API). Never EXPO_PUBLIC_*.
 */

export const FACEBOOK_APP_ID = (process.env.EXPO_PUBLIC_FACEBOOK_APP_ID ?? '').trim();

export const FACEBOOK_CLIENT_TOKEN = (process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN ?? '').trim();

const NUMERIC_ID = /^\d+$/;

export function isMetaAppConfigured(): boolean {
  return NUMERIC_ID.test(FACEBOOK_APP_ID);
}

/** True when `expo prebuild` can embed the Meta SDK (App ID + client token in env at build time). */
export function isMetaNativeSdkConfigured(): boolean {
  return isMetaAppConfigured() && FACEBOOK_CLIENT_TOKEN.length > 0;
}

/** Deep link / SDK scheme: fb{appId} */
export function facebookUrlScheme(): string {
  return isMetaAppConfigured() ? `fb${FACEBOOK_APP_ID}` : '';
}
