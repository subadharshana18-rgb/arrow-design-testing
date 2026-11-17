type GoogleMobileAdsModule = typeof import('react-native-google-mobile-ads');

/** Loads AdMob only in native builds that use ads. */
export function getMobileAdsModule(): GoogleMobileAdsModule | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('react-native-google-mobile-ads') as GoogleMobileAdsModule;
}
