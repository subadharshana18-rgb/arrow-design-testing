/**
 * Paste your AdMob IDs here after creating units in https://admob.google.com
 *
 * App IDs → also set in app.json under the react-native-google-mobile-ads plugin.
 * Ad unit IDs → bottom banner + side rail for multiplayer and an optional rewarded match-entry ad.
 *
 * Test IDs (Android): https://developers.google.com/admob/android/test-ads
 */

/** AdMob **app** ID (Android), format ca-app-pub-XXXX~YYYY */
export const ADMOB_APP_ID_ANDROID = 'ca-app-pub-4476483851535700~7579396017';

/** AdMob **app** ID (iOS), format ca-app-pub-XXXX~YYYY */
export const ADMOB_APP_ID_IOS = 'ca-app-pub-4476483851535700~6630210131';

/** Horizontal leg — create a **Banner** unit in AdMob (multiplayer wait). */
export const ADMOB_WAIT_BANNER_UNIT = 'ca-app-pub-4476483851535700/2292704884';

/** Vertical leg — create a **Medium rectangle** (300×250) unit in AdMob. */
export const ADMOB_WAIT_RAIL_UNIT = 'ca-app-pub-4476483851535700/1521539535';

/** Set these after creating platform-specific rewarded units in AdMob. */
export const ADMOB_MATCH_REWARDED_ANDROID = 'ca-app-pub-4476483851535700/4189677275';
export const ADMOB_MATCH_REWARDED_IOS = '';

const PLACEHOLDER = /XXXXXXXX|YOUR_|PASTE_/i;

export function isAdUnitConfigured(unitId: string): boolean {
  const trimmed = unitId.trim();
  if (!trimmed.includes('/')) return false;
  if (PLACEHOLDER.test(trimmed)) return false;
  return trimmed.startsWith('ca-app-pub-');
}

export const WAIT_ADS_ENABLED =
  isAdUnitConfigured(ADMOB_WAIT_BANNER_UNIT) || isAdUnitConfigured(ADMOB_WAIT_RAIL_UNIT);

  