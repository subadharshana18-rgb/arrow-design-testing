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
import { getMobileAdsModule } from '../ads/mobileAds';
import { apiBase } from '../net/server';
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
  onWatch?: () => void;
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
  onWatch,
  onCancel,
  cardColor,
  inkColor,
  softColor,
  accentColor,
}: Props) {
  const [adMessage, setAdMessage] = useState('');
  const adCleanupRef = useRef<(() => void) | null>(null);
  const adsInitializationRef = useRef<Promise<unknown> | null>(null);
  const useTestRewardedAd = __DEV__ || process.env.EXPO_PUBLIC_ADMOB_TEST_MODE === 'true';

  function cleanupAd() {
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

  async function watchAd() {
    if (adCleanupRef.current) return;
    if (Platform.OS === 'web' || TurboModuleRegistry.get('RNGoogleMobileAdsModule') == null) {
      setAdMessage('Ads need an installed Android or iOS build with AdMob enabled.');
      return;
    }

    const configuredUnit =
      Platform.OS === 'android' ? ADMOB_MATCH_REWARDED_ANDROID : ADMOB_MATCH_REWARDED_IOS;
    if (!isAdUnitConfigured(configuredUnit) && !useTestRewardedAd) {
      setAdMessage('The rewarded ad unit ID has not been configured yet.');
      return;
    }

    const ads = getMobileAdsModule();
    if (!ads) {
      setAdMessage('Ads need an installed Android or iOS build with AdMob enabled.');
      return;
    }

    let cancelled = false;
    const cancelInitialization = () => {
      cancelled = true;
      if (adCleanupRef.current === cancelInitialization) {
        adCleanupRef.current = null;
      }
    };
    adCleanupRef.current = cancelInitialization;
    setAdMessage('Initializing ads…');
    try {
      if (!adsInitializationRef.current) {
        adsInitializationRef.current = ads.default().initialize();
      }
      await adsInitializationRef.current;
    } catch (error) {
      adsInitializationRef.current = null;
      if (!cancelled) {
        if (__DEV__) console.warn('Match rewarded ad SDK failed to initialize', error);
        setAdMessage('Ads could not be initialized. Please try again.');
        cancelInitialization();
      }
      return;
    }
    if (cancelled) return;

    const unitId =
      useTestRewardedAd || !isAdUnitConfigured(configuredUnit)
        ? ads.TestIds.REWARDED
        : configuredUnit;
    let rewardNonce: string | null = null;
    if (!useTestRewardedAd) {
      try {
        setAdMessage('Preparing secure reward verification…');
        const response = await fetch(`${apiBase()}/api/admob/rewards/start`, {
          method: 'POST',
        });
        if (!response.ok) {
          throw new Error(`Reward verification setup failed (${response.status}).`);
        }
        const body = (await response.json()) as { nonce?: string };
        if (!body.nonce) throw new Error('Reward verification setup returned no session.');
        rewardNonce = body.nonce;
      } catch (error) {
        if (__DEV__) console.warn('Match reward verification could not start', error);
        setAdMessage('Secure reward verification is unavailable. Please try again later.');
        cleanupAd();
        return;
      }
    }
    if (cancelled) return;

    const ad = ads.RewardedAd.createForAdRequest(
      unitId,
      rewardNonce
        ? { serverSideVerificationOptions: { customData: rewardNonce } }
        : undefined,
    );
    let rewarded = false;
    let closed = false;
    let closeTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe: (() => void)[] = [];
    async function waitForServerReward() {
      if (!rewardNonce) return;
      const deadline = Date.now() + 60_000;
      while (!rewarded && !cancelled && Date.now() < deadline) {
        try {
          const statusResponse = await fetch(
            `${apiBase()}/api/admob/rewards/${encodeURIComponent(rewardNonce)}`,
          );
          if (statusResponse.status === 404 || statusResponse.status === 410) {
            setAdMessage('Reward verification expired. Please try again.');
            cleanupAd();
            return;
          }
          if (!statusResponse.ok) {
            throw new Error(`Reward status check failed (${statusResponse.status}).`);
          }
          const status = (await statusResponse.json()) as { status?: string };
          if (status.status === 'earned' || status.status === 'claimed') {
            const claimResponse = await fetch(
              `${apiBase()}/api/admob/rewards/${encodeURIComponent(rewardNonce)}/claim`,
              { method: 'POST' },
            );
            if (!claimResponse.ok && claimResponse.status !== 202) {
              throw new Error(`Reward claim failed (${claimResponse.status}).`);
            }
            const claim = (await claimResponse.json()) as {
              status?: string;
              coins?: number;
            };
            if (claim.status === 'claimed' && !rewarded) {
              rewarded = true;
              grantMatchAdCoins();
              setAdMessage(
                `${claim.coins ?? MATCH_AD_REWARD_COINS} coins added. You can now join a match.`,
              );
              cleanupAd();
              return;
            }
          }
        } catch (error) {
          if (__DEV__) console.warn('Match server-side reward check failed', error);
          setAdMessage('Waiting for Google’s verified reward…');
        }

        if (rewarded || cancelled) return;
        await new Promise<void>((resolve) => {
          closeTimer = setTimeout(() => {
            closeTimer = null;
            resolve();
          }, 2000);
        });
      }
      if (!rewarded && !cancelled) {
        setAdMessage('Google has not verified the reward yet. Please try again later.');
        cleanupAd();
      }
    }
    const cleanup = () => {
      cancelled = true;
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      unsubscribe.forEach((removeListener) => removeListener());
      ad.destroy();
      if (adCleanupRef.current === cleanup) {
        adCleanupRef.current = null;
      }
    };
    unsubscribe.push(
      ad.addAdEventListener(ads.RewardedAdEventType.LOADED, (reward) => {
        const adLabel = useTestRewardedAd ? 'Test ad' : 'Ad';
        const rewardLabel = reward ? ` (${reward.amount} ${reward.type})` : '';
        setAdMessage(`${adLabel} loaded${rewardLabel}. Showing now…`);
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
        if (rewarded) {
          cleanupAd();
          return;
        }
        if (rewardNonce) {
          setAdMessage('Waiting for Google’s verified reward…');
          void waitForServerReward();
          return;
        }
        setAdMessage('Checking reward confirmation…');
        closeTimer = setTimeout(() => {
          closeTimer = null;
          if (!rewarded) {
            setAdMessage(
              'The ad closed without an earned-reward callback. No coins were added; please try again.',
            );
            if (__DEV__) console.warn('Match rewarded ad closed without an earned-reward event.');
          }
          cleanupAd();
        }, 10_000);
      }),
      ad.addAdEventListener(ads.AdEventType.ERROR, (error) => {
        if (__DEV__) console.warn('Match rewarded ad failed to load', error);
        setAdMessage('No ad is available right now. Please try again later.');
        cleanupAd();
      }),
    );
    adCleanupRef.current = () => {
      cleanup();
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
              <Text style={styles.primaryText}>
                {useTestRewardedAd ? 'Watch TEST ad' : 'Watch ad'} · get {MATCH_AD_REWARD_COINS} coins
              </Text>
            </Pressable>
          )}
          {adMessage ? <Text style={[styles.status, { color: inkColor }]}>{adMessage}</Text> : null}
          {onWatch ? (
            <Pressable
              accessibilityRole="button"
              onPress={onWatch}
              style={[styles.button, { backgroundColor: softColor }]}
            >
              <Text style={[styles.secondaryText, { color: inkColor }]}>Watch a live 1v1</Text>
            </Pressable>
          ) : null}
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
