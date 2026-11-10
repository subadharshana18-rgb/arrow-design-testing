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
  ADMOB_WAIT_RAIL_UNIT,
  isAdUnitConfigured,
} from '../ads/admobConfig';

const RAIL_WIDTH = 112;
const BANNER_HEIGHT = 52;

type Props = {
  children: ReactNode;
  ink?: string;
  soft?: string;
  style?: ViewStyle;
};

function PlaceholderSlot({
  label,
  horizontal,
  soft = '#E9E5DA',
  ink = '#8D8A82',
}: {
  label: string;
  horizontal: boolean;
  soft?: string;
  ink?: string;
}) {
  return (
    <View
      style={[
        horizontal ? styles.bannerSlot : styles.railSlot,
        { backgroundColor: soft, borderColor: ink },
      ]}
    >
      <Text style={[styles.slotLabel, { color: ink }]}>{label}</Text>
      <Text style={[styles.slotHint, { color: ink }]} numberOfLines={2}>
        Ads unavailable
      </Text>
    </View>
  );
}

function LiveAdSlot({
  unitId,
  horizontal,
}: {
  unitId: string;
  horizontal: boolean;
}) {
  const { BannerAd, BannerAdSize } =
    require('react-native-google-mobile-ads') as typeof import('react-native-google-mobile-ads');
  const size = horizontal
    ? BannerAdSize.ANCHORED_ADAPTIVE_BANNER
    : BannerAdSize.MEDIUM_RECTANGLE;
  return (
    <View style={horizontal ? styles.bannerLive : styles.railLive}>
      <BannerAd unitId={unitId} size={size} />
    </View>
  );
}

function AdLeg({
  unitId,
  horizontal,
  label,
  ink,
  soft,
}: {
  unitId: string;
  horizontal: boolean;
  label: string;
  ink?: string;
  soft?: string;
}) {
  const configured = isAdUnitConfigured(unitId);
  const nativeAdsAvailable =
    Platform.OS !== 'web' && TurboModuleRegistry.get('RNGoogleMobileAdsModule') != null;

  if (!configured || !nativeAdsAvailable) {
    return <PlaceholderSlot label={label} horizontal={horizontal} ink={ink} soft={soft} />;
  }
  return <LiveAdSlot unitId={unitId} horizontal={horizontal} />;
}

/** L-shaped ad frame: vertical rail left, content center-right, horizontal banner bottom. */
export function MultiplayerWaitAds({ children, ink, soft, style }: Props) {
  return (
    <View style={[styles.frame, style]}>
      <View style={styles.row}>
        <AdLeg
          unitId={ADMOB_WAIT_RAIL_UNIT}
          horizontal={false}
          label="Rail ad"
          ink={ink}
          soft={soft}
        />
        <View style={styles.content}>{children}</View>
      </View>
      <AdLeg unitId={ADMOB_WAIT_BANNER_UNIT} horizontal label="Banner ad" ink={ink} soft={soft} />
    </View>
  );
}

export function GameBottomBanner({ ink, soft }: Pick<Props, 'ink' | 'soft'>) {
  return (
    <AdLeg
      unitId={ADMOB_WAIT_BANNER_UNIT}
      horizontal
      label="Banner ad"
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
  row: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  railSlot: {
    width: RAIL_WIDTH,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 6,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  railLive: {
    width: RAIL_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bannerSlot: {
    height: BANNER_HEIGHT,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  bannerLive: {
    height: BANNER_HEIGHT,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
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
