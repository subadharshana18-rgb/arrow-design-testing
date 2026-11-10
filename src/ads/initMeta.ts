import { Platform } from 'react-native';

import { isMetaAppConfigured } from './metaConfig';

/**
 * Meta App Events — install attribution and campaign optimization (native builds only).
 */
export async function initMetaAppEvents(): Promise<void> {
  if (Platform.OS === 'web' || !isMetaAppConfigured()) {
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional native module (same pattern as AdMob).
    const { Settings, AppEventsLogger } =
      require('react-native-fbsdk-next') as typeof import('react-native-fbsdk-next');

    if (Platform.OS === 'ios') {
      const { requestTrackingPermissionsAsync } = await import('expo-tracking-transparency');
      const { status } = await requestTrackingPermissionsAsync();
      Settings.initializeSDK();
      await Settings.setAdvertiserTrackingEnabled(status === 'granted');
    }

    AppEventsLogger.logEvent(
      AppEventsLogger.AppEvents?.ActivatedApp ?? 'fb_mobile_activate_app',
    );
  } catch {
    // Native module missing (Expo Go or web export) — skip.
  }
}
