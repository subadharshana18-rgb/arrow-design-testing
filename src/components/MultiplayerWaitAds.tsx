import { type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TurboModuleRegistry,
  View,
  type ViewStyle,
} from 'react-native';

import {
  ADMOB_WAIT_BANNER_UNIT,
  isAdUnitConfigured,
} from '../ads/admobConfig';

const BANNER_MIN_HEIGHT = 50;

type Props = {
  children: ReactNode;
  ink?: string;
  soft?: string;
  style?: ViewStyle;
};

function PlaceholderSlot({
  label,
  hint = 'Ads unavailable',
  soft = '#E9E5DA',
  ink = '#8D8A82',
  style,
}: {
  label: string;
  hint?: string;
  soft?: string;
  ink?: string;
  style?: ViewStyle;
}) {
  return (
    <View
      style={[
        styles.bannerSlot,
        style,
        { backgroundColor: soft, borderColor: ink },
      ]}
    >
      <Text style={[styles.slotLabel, { color: ink }]}>{label}</Text>
      <Text style={[styles.slotHint, { color: ink }]} numberOfLines={2}>
        {hint}
      </Text>
    </View>
  );
}

type NativeAdsModule = typeof import('react-native-google-mobile-ads');
let nativeAdsModule: NativeAdsModule | null = null;

function getNativeAdsModule(): NativeAdsModule {
  if (!nativeAdsModule) {
    // Load lazily so web and binaries without the native module can use the fallback UI.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    nativeAdsModule = require('react-native-google-mobile-ads') as NativeAdsModule;
  }
  return nativeAdsModule;
}

function LiveBannerAdSlot({
  unitId,
  size,
}: {
  unitId: string;
  size: 'adaptive' | 'standard';
}) {
  const { BannerAd, BannerAdSize } = getNativeAdsModule();
  return (
    <View style={[styles.bannerLive, size === 'standard' ? styles.standardBanner : null]}>
      <BannerAd
        unitId={unitId}
        size={size === 'standard' ? BannerAdSize.BANNER : BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
      />
    </View>
  );
}

function AdLeg({
  unitId,
  label,
  size = 'adaptive',
  ink,
  soft,
}: {
  unitId: string;
  label: string;
  size?: 'adaptive' | 'standard';
  ink?: string;
  soft?: string;
}) {
  const configured = isAdUnitConfigured(unitId);
  const nativeAdsAvailable =
    Platform.OS !== 'web' && TurboModuleRegistry.get('RNGoogleMobileAdsModule') != null;

  if (!configured || !nativeAdsAvailable) {
    return (
      <PlaceholderSlot
        label={label}
        ink={ink}
        soft={soft}
        style={size === 'standard' ? styles.standardBanner : undefined}
      />
    );
  }
  return <LiveBannerAdSlot unitId={unitId} size={size} />;
}

/** Matchmaking status area; its ad is placed above the screen header. */
export function MultiplayerWaitAds({ children, ink, soft, style }: Props) {
  return (
    <View style={[styles.frame, style]}>
      <View style={styles.content}>{children}</View>
      <AdLeg
        unitId={ADMOB_WAIT_BANNER_UNIT}
        label="Banner ad"
        size="standard"
        ink={ink}
        soft={soft}
      />
    </View>
  );
}

export function MultiplayerWaitBanner({ ink, soft }: Pick<Props, 'ink' | 'soft'>) {
  return (
    <AdLeg
      unitId={ADMOB_WAIT_BANNER_UNIT}
      label="Banner ad"
      size="standard"
      ink={ink}
      soft={soft}
    />
  );
}

export function GameBottomBanner({ ink, soft }: Pick<Props, 'ink' | 'soft'>) {
  return (
    <AdLeg
      unitId={ADMOB_WAIT_BANNER_UNIT}
      label="Banner ad"
      size="standard"
      ink={ink}
      soft={soft}
    />
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    width: '100%',
    minHeight: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  bannerSlot: {
    minHeight: BANNER_MIN_HEIGHT,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  bannerLive: {
    minHeight: BANNER_MIN_HEIGHT,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  standardBanner: {
    height: 50,
    minHeight: 50,
  },
  slotLabel: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  slotHint: {
    fontSize: 9,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
    opacity: 0.85,
  },
});
