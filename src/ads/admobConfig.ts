/**
 * Paste your AdMob IDs here after creating units in https://admob.google.com
 *
 * App IDs → also set in app.json under the react-native-google-mobile-ads plugin.
 * Ad unit IDs → banners and multiplayer entry ads.
 *
 * Test IDs (Android): https://developers.google.com/admob/android/test-ads
 */

/** AdMob **app** ID (Android), format ca-app-pub-XXXX~YYYY */
export const ADMOB_APP_ID_ANDROID = 'ca-app-pub-4476483851535700~7579396017';

/** AdMob **app** ID (iOS), format ca-app-pub-XXXX~YYYY */
export const ADMOB_APP_ID_IOS = 'ca-app-pub-4476483851535700~6630210131';

/** Horizontal leg — create a **Banner** unit in AdMob (multiplayer wait). */
export const ADMOB_WAIT_BANNER_UNIT = 'ca-app-pub-4476483851535700/2292704884';

/** Set these after creating platform-specific rewarded units in AdMob. */
export const ADMOB_MATCH_REWARDED_ANDROID = 'ca-app-pub-4476483851535700/6908341979';
export const ADMOB_MATCH_REWARDED_IOS = 'ca-app-pub-4476483851535700/6908341979';

/** Set these after creating platform-specific interstitial units in AdMob. */
export const ADMOB_MULTIPLAYER_INTERSTITIAL_ANDROID = '';
export const ADMOB_MULTIPLAYER_INTERSTITIAL_IOS = '';

const PLACEHOLDER = /XXXXXXXX|YOUR_|PASTE_/i;

export function isAdUnitConfigured(unitId: string): boolean {
  const trimmed = unitId.trim();
  if (!trimmed.includes('/')) return false;
  if (PLACEHOLDER.test(trimmed)) return false;
  return trimmed.startsWith('ca-app-pub-');
}

export const WAIT_ADS_ENABLED =
  isAdUnitConfigured(ADMOB_WAIT_BANNER_UNIT);

  