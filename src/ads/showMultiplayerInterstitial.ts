import { Platform, TurboModuleRegistry } from 'react-native';

import {
  ADMOB_MULTIPLAYER_INTERSTITIAL_ANDROID,
  ADMOB_MULTIPLAYER_INTERSTITIAL_IOS,
  isAdUnitConfigured,
} from './admobConfig';
import { getMobileAdsModule } from './mobileAds';
import { claimMultiplayerInterstitialOpportunity } from '../progress';

export async function showMultiplayerInterstitialIfDue(): Promise<void> {
  if (Platform.OS === 'web' || TurboModuleRegistry.get('RNGoogleMobileAdsModule') == null) return;

  const configuredUnit =
    Platform.OS === 'android'
      ? ADMOB_MULTIPLAYER_INTERSTITIAL_ANDROID
      : ADMOB_MULTIPLAYER_INTERSTITIAL_IOS;
  if (!__DEV__ && !isAdUnitConfigured(configuredUnit)) return;

  const ads = getMobileAdsModule();
  if (!ads) return;

  let ad: ReturnType<typeof ads.InterstitialAd.createForAdRequest>;
  try {
    const unitId = isAdUnitConfigured(configuredUnit) ? configuredUnit : ads.TestIds.INTERSTITIAL;
    ad = ads.InterstitialAd.createForAdRequest(unitId);
  } catch (error) {
    console.warn('Multiplayer interstitial could not be created.', error);
    return;
  }

  if (!claimMultiplayerInterstitialOpportunity()) {
    try {
      ad.destroy();
    } catch (error) {
      console.warn('Multiplayer interstitial cleanup failed.', error);
    }
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    let showRequested = false;
    const unsubscribers: (() => void)[] = [];
    const timeout = setTimeout(() => {
      finish(new Error('Interstitial ad timed out.'));
    }, 15_000);

    function finish(error?: unknown) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      for (const unsubscribe of unsubscribers) {
        try {
          unsubscribe();
        } catch (cleanupError) {
          console.warn('Multiplayer interstitial listener cleanup failed.', cleanupError);
        }
      }
      try {
        ad.destroy();
      } catch (cleanupError) {
        console.warn('Multiplayer interstitial cleanup failed.', cleanupError);
      }
      if (error) console.warn('Multiplayer interstitial failed.', error);
      resolve();
    }

    try {
      unsubscribers.push(
        ad.addAdEventListener(ads.AdEventType.LOADED, () => {
          if (showRequested) return;
          showRequested = true;
          void ad.show().catch(finish);
        }),
      );
      unsubscribers.push(ad.addAdEventListener(ads.AdEventType.CLOSED, () => finish()));
      unsubscribers.push(ad.addAdEventListener(ads.AdEventType.ERROR, (error) => finish(error)));
      ad.load();
    } catch (error) {
      finish(error);
    }
  });
}
