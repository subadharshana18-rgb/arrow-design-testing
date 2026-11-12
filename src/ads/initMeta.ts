import { Platform } from 'react-native';

import { isMetaNativeSdkConfigured } from './metaConfig';

/**
 * Meta App Events — only when native SDK was configured at build time (App ID + client token + prebuild).
 * Avoids loading react-native-fbsdk-next when the Android SDK was never initialized (Play crash on 1.1.12).
 */
export async function initMetaAppEvents(): Promise<void> {
  if (Platform.OS === 'web' || !isMetaNativeSdkConfigured()) {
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
    } else {
      Settings.initializeSDK();
    }

    AppEventsLogger.logEvent(
      AppEventsLogger.AppEvents?.ActivatedApp ?? 'fb_mobile_activate_app',
    );
  } catch {
    // Native module missing or SDK not linked — skip.
  }
}
