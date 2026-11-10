/**
 * Meta (Facebook) app settings for install ads and App Events.
 *
 * Create the app at https://developers.facebook.com/apps/
 * Campaigns: https://business.facebook.com/ → Ads Manager
 *
 * - EXPO_PUBLIC_FACEBOOK_APP_ID → baked into EAS production builds (safe to expose).
 * - FACEBOOK_APP_SECRET → server `.env` only (Marketing API / Conversions API). Never EXPO_PUBLIC_*.
 */

export const FACEBOOK_APP_ID = (process.env.EXPO_PUBLIC_FACEBOOK_APP_ID ?? '').trim();

const NUMERIC_ID = /^\d+$/;

export function isMetaAppConfigured(): boolean {
  return NUMERIC_ID.test(FACEBOOK_APP_ID);
}

/** Deep link / SDK scheme: fb{appId} */
export function facebookUrlScheme(): string {
  return isMetaAppConfigured() ? `fb${FACEBOOK_APP_ID}` : '';
}
