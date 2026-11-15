import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TurboModuleRegistry,
  View,
} from 'react-native';

import {
  ADMOB_MATCH_REWARDED_ANDROID,
  ADMOB_MATCH_REWARDED_IOS,
  isAdUnitConfigured,
} from '../ads/admobConfig';
import {
  canAffordMatch,
  grantMatchAdCoins,
  MATCH_AD_REWARD_COINS,
  MATCH_ENTRY_COINS,
} from '../progress';

type Props = {
  visible: boolean;
  balance: number;
  onConfirm: () => void;
  onCancel: () => void;
  cardColor: string;
  inkColor: string;
  softColor: string;
  accentColor: string;
};

export function MatchEntryPrompt({
  visible,
  balance,
  onConfirm,
  onCancel,
  cardColor,
  inkColor,
  softColor,
  accentColor,
}: Props) {
  const [adMessage, setAdMessage] = useState('');
  const adCleanupRef = useRef<(() => void) | null>(null);
  const adCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cleanupAd() {
    if (adCloseTimerRef.current) {
      clearTimeout(adCloseTimerRef.current);
      adCloseTimerRef.current = null;
    }
    adCleanupRef.current?.();
    adCleanupRef.current = null;
  }

  useEffect(() => () => cleanupAd(), []);

  function cancel() {
    cleanupAd();
    setAdMessage('');
    onCancel();
  }

  function confirm() {
    if (!canAffordMatch(balance)) return;
    cleanupAd();
    setAdMessage('');
    onConfirm();
  }

  function watchAd() {
    if (adCleanupRef.current) return;
    if (Platform.OS === 'web' || TurboModuleRegistry.get('RNGoogleMobileAdsModule') == null) {
      setAdMessage('Ads need an installed Android or iOS build with AdMob enabled.');
      return;
    }

    const configuredUnit =
      Platform.OS === 'android' ? ADMOB_MATCH_REWARDED_ANDROID : ADMOB_MATCH_REWARDED_IOS;
    if (!isAdUnitConfigured(configuredUnit) && !__DEV__) {
      setAdMessage('The rewarded ad unit ID has not been configured yet.');
      return;
    }

    const ads = require('react-native-google-mobile-ads') as typeof import('react-native-google-mobile-ads');
    const unitId = isAdUnitConfigured(configuredUnit) ? configuredUnit : ads.TestIds.REWARDED;
    const ad = ads.RewardedAd.createForAdRequest(unitId);
    let rewarded = false;
    let closed = false;
    const unsubscribe = [
      ad.addAdEventListener(ads.RewardedAdEventType.LOADED, () => {
        setAdMessage('Ad loaded. Showing now…');
        void ad.show().catch((error: unknown) => {
          if (__DEV__) console.warn('Match rewarded ad failed to show', error);
          setAdMessage('The ad could not be shown. Please try again.');
          cleanupAd();
        });
      }),
      ad.addAdEventListener(ads.RewardedAdEventType.EARNED_REWARD, () => {
        if (!rewarded) {
          rewarded = true;
          grantMatchAdCoins();
          setAdMessage(`${MATCH_AD_REWARD_COINS} coins added. You can now join a match.`);
        }
        if (closed) cleanupAd();
      }),
      ad.addAdEventListener(ads.AdEventType.CLOSED, () => {
        closed = true;
        adCloseTimerRef.current = setTimeout(() => {
          adCloseTimerRef.current = null;
          if (!rewarded) {
            setAdMessage('Ad closed without reward confirmation. No coins were added.');
          }
          cleanupAd();
        }, 1000);
      }),
      ad.addAdEventListener(ads.AdEventType.ERROR, (error) => {
        if (__DEV__) console.warn('Match rewarded ad failed to load', error);
        setAdMessage('No ad is available right now. Please try again later.');
        cleanupAd();
      }),
    ];
    adCleanupRef.current = () => {
      unsubscribe.forEach((removeListener) => removeListener());
      ad.destroy();
    };
    setAdMessage('Loading ad…');
    try {
      ad.load();
    } catch (error) {
      if (__DEV__) console.warn('Match rewarded ad could not load', error);
      setAdMessage('The ad could not be loaded. Please try again.');
      cleanupAd();
    }
  }

  const hasEntryCoins = canAffordMatch(balance);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cancel}>
      <View style={styles.veil}>
        <View style={[styles.card, { backgroundColor: cardColor }]}>
          <Text style={[styles.title, { color: inkColor }]}>
            {hasEntryCoins ? 'Join this match?' : 'Not enough coins'}
          </Text>
          {hasEntryCoins ? (
            <Pressable
              accessibilityRole="button"
              onPress={confirm}
              style={[styles.button, { backgroundColor: accentColor }]}
            >
              <Text style={styles.primaryText}>Continue · spend {MATCH_ENTRY_COINS}</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={watchAd}
              style={[styles.button, { backgroundColor: accentColor }]}
            >
              <Text style={styles.primaryText}>Watch ad · get {MATCH_AD_REWARD_COINS} coins</Text>
            </Pressable>
          )}
          {adMessage ? <Text style={[styles.status, { color: inkColor }]}>{adMessage}</Text> : null}
          <Pressable
            accessibilityRole="button"
            onPress={cancel}
            style={[styles.button, { backgroundColor: softColor }]}
          >
            <Text style={[styles.secondaryText, { color: inkColor }]}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  veil: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 22,
    gap: 12,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
  },
  detail: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 21,
    textAlign: 'center',
    opacity: 0.8,
  },
  button: {
    minHeight: 50,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  secondaryText: {
    fontSize: 15,
    fontWeight: '800',
  },
  status: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});
