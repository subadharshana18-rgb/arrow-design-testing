import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import type { User } from '../auth/accounts';
import {
  applyReferral,
  claimReferralOnServer,
  ensureUserSyncedOnServer,
  fetchReferralSummary,
  socialErrorMessage,
  type ReferralSummary,
} from '../net/social';
import { shareReferralInvite } from '../net/roomInvite';
import { creditReferralCoins } from '../progress';
import { SfxPressable as Pressable } from './SfxPressable';

type Palette = {
  paper: string;
  ink: string;
  mute: string;
  soft: string;
  acc: string;
  card: string;
};

type Props = {
  visible: boolean;
  userId: string | null | undefined;
  user?: User | null;
  palette: Palette;
  onClose: () => void;
  onToast: (message: string) => void;
  /** Optional shortcut to jump straight to Friends. */
  onOpenFriends?: () => void;
};

function initialFor(name: string): string {
  return (name.trim().charAt(0) || 'P').toUpperCase();
}

function ReferIcon({
  name,
  color,
  size = 16,
}: {
  name: 'gift' | 'close' | 'copy' | 'share' | 'check' | 'coin' | 'userPlus' | 'arrowRight';
  color: string;
  size?: number;
}) {
  const stroke = {
    width: size,
    height: size,
    fill: 'none' as const,
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (name === 'gift') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Rect x="3" y="8" width="18" height="4" rx="1" />
        <Path d="M5 12h14v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7z" />
        <Line x1="12" y1="8" x2="12" y2="21" />
        <Path d="M12 8H9a2.5 2.5 0 110-5c2.2 0 3 5 3 5zm0 0h3a2.5 2.5 0 100-5c-2.2 0-3 5-3 5z" />
      </Svg>
    );
  }
  if (name === 'close') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Line x1="6" y1="6" x2="18" y2="18" />
        <Line x1="18" y1="6" x2="6" y2="18" />
      </Svg>
    );
  }
  if (name === 'copy') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Rect x="9" y="9" width="11" height="11" rx="2" />
        <Path d="M5 15H4a1 1 0 01-1-1V5a2 2 0 012-2h9a1 1 0 011 1v1" />
      </Svg>
    );
  }
  if (name === 'share') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="18" cy="5.5" r="2.5" />
        <Circle cx="6" cy="12" r="2.5" />
        <Circle cx="18" cy="18.5" r="2.5" />
        <Line x1="8.3" y1="10.8" x2="15.7" y2="6.7" />
        <Line x1="8.3" y1="13.2" x2="15.7" y2="17.3" />
      </Svg>
    );
  }
  if (name === 'coin') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="8.5" />
        <Path d="M12 7.5v9M9.5 10c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 1.8-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2" />
      </Svg>
    );
  }
  if (name === 'userPlus') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="9.5" cy="8" r="3.5" />
        <Path d="M3 19c0-3 2.9-5 6.5-5s6.5 2 6.5 5" />
        <Line x1="19" y1="8" x2="19" y2="14" />
        <Line x1="16" y1="11" x2="22" y2="11" />
      </Svg>
    );
  }
  if (name === 'arrowRight') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Line x1="5" y1="12" x2="19" y2="12" />
        <Path d="M13 6l6 6-6 6" />
      </Svg>
    );
  }
  return (
    <Svg {...stroke} strokeWidth={2.5} viewBox="0 0 24 24">
      <Path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function ReferModal({ visible, userId, user, palette, onClose, onToast, onOpenFriends }: Props) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 640;
  const isShort = height < 520;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [applying, setApplying] = useState(false);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    if (user) await ensureUserSyncedOnServer(user);
    const response = await fetchReferralSummary(userId);
    setLoading(false);
    if (response.error || !response.data) {
      setError(socialErrorMessage(response.error));
      return;
    }
    setSummary(response.data);
  }, [user, userId]);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void loadSummary();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSummary, visible]);

  async function handleCopy() {
    if (!summary?.code) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(summary.code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
        onToast(`Copied ${summary.code}`);
        return;
      } catch {
        // Fallback to Share dialog below.
      }
    }
    void shareReferralInvite(summary.code, referrerReward, refereeReward).catch(() => undefined);
  }

  async function handleShare() {
    if (!summary?.code) return;
    try {
      await shareReferralInvite(summary.code, referrerReward, refereeReward);
    } catch {
      setError('Could not open the share menu. Try Copy instead.');
    }
  }

  async function handleApply() {
    if (!userId) return;
    const trimmed = codeInput.trim().toUpperCase();
    if (!trimmed) {
      setError('Enter a referral code.');
      return;
    }
    setApplying(true);
    setError('');
    const response = await applyReferral(userId, trimmed);
    setApplying(false);
    if (response.error || !response.data) {
      setError(socialErrorMessage(response.error));
      return;
    }
    setCodeInput('');
    onToast(`Referral applied! Play 1 game to earn +${response.data.rewardCoins} coins`);
    void loadSummary();
  }

  async function handleClaim(referralId: number) {
    if (!userId) return;
    setClaimingId(referralId);
    setError('');
    const response = await claimReferralOnServer(userId, referralId);
    setClaimingId(null);
    if (response.error || !response.data) {
      setError(socialErrorMessage(response.error));
      return;
    }
    const credited = creditReferralCoins(response.data.claimKey, response.data.coins);
    onToast(credited ? `+${response.data.coins} coins earned!` : 'Already credited');
    void loadSummary();
  }

  const referrerReward = summary?.referrerRewardCoins ?? summary?.rewardCoins ?? 500;
  const refereeReward = summary?.refereeRewardCoins ?? 100;
  const readyToClaimCoins = summary
    ? summary.invited.filter((item) => item.canClaim).reduce((sum, item) => sum + item.rewardCoins, 0) +
      (summary.incomingReferral?.canClaim ? summary.incomingReferral.rewardCoins : 0)
    : 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, isShort && styles.backdropShort]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close refer backdrop"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.card,
            isShort && styles.cardShort,
            {
              backgroundColor: palette.card,
              borderColor: palette.soft,
              maxWidth: wide ? 520 : 430,
              maxHeight: isShort ? '94%' : '88%',
            },
          ]}
        >
          <View style={styles.header}>
            <View style={[styles.headerBadge, { backgroundColor: palette.acc }]}>
              <ReferIcon name="gift" color="#FFF7ED" size={21} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: palette.acc }]}>INVITE FRIENDS</Text>
              <Text style={[styles.title, { color: palette.ink }]}>Earn {referrerReward} Coins</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close refer and earn"
              hitSlop={10}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: palette.soft }]}
            >
              <ReferIcon name="close" color={palette.ink} size={17} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            {/* Connected 3-step visual flow */}
            <View style={[styles.stepsGrid, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
              {[
                { num: '1', label: 'Share ID & link' },
                { num: '2', label: 'Friend plays' },
                { num: '3', label: `+${referrerReward} / +${refereeReward}` },
              ].map((step, idx) => (
                <View key={step.num} style={styles.stepPill}>
                  <View style={[styles.stepBadge, { backgroundColor: idx === 2 ? '#10B981' : palette.acc }]}>
                    <Text style={styles.stepNum}>{step.num}</Text>
                  </View>
                  <Text style={[styles.stepPillText, { color: palette.ink }]} numberOfLines={1}>
                    {step.label}
                  </Text>
                </View>
              ))}
            </View>

            {error ? <Text style={[styles.error, { color: palette.acc }]}>{error}</Text> : null}

            {loading && !summary ? (
              <ActivityIndicator color={palette.ink} style={{ marginVertical: 20 }} />
            ) : summary ? (
              <>
                {/* Your referral code card */}
                <View style={[styles.codeCard, { backgroundColor: palette.ink }]}>
                  <Text style={[styles.codeLabel, { color: palette.paper }]}>YOUR INVITE CODE</Text>
                  <Text style={[styles.codeValue, { color: palette.paper }]}>{summary.code}</Text>
                  <View style={styles.codeActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleCopy()}
                      style={[
                        styles.codeBtn,
                        { backgroundColor: copied ? '#10B981' : 'rgba(255,255,255,0.16)' },
                      ]}
                    >
                      <ReferIcon name={copied ? 'check' : 'copy'} color={copied ? '#fff' : palette.paper} size={14} />
                      <Text style={{ color: copied ? '#fff' : palette.paper, fontWeight: '800', fontSize: 13 }}>
                        {copied ? 'Copied!' : 'Copy code'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleShare()}
                      style={[styles.codeBtn, { backgroundColor: palette.acc }]}
                    >
                      <ReferIcon name="share" color="#fff" size={14} />
                      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>Share</Text>
                    </Pressable>
                  </View>
                </View>

                {/* Rewards stats */}
                <View style={styles.statsRow}>
                  <View style={[styles.statBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <View style={[styles.statIconWrap, { backgroundColor: 'rgba(47,107,255,0.12)' }]}>
                      <ReferIcon name="userPlus" color="#2F6BFF" size={15} />
                    </View>
                    <Text style={[styles.statNum, { color: palette.ink }]}>{summary.stats.invitedCount}</Text>
                    <Text style={[styles.statLabel, { color: palette.mute }]}>Invited</Text>
                  </View>
                  <View style={[styles.statBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <View style={[styles.statIconWrap, { backgroundColor: 'rgba(245,158,11,0.15)' }]}>
                      <ReferIcon name="coin" color="#D97706" size={15} />
                    </View>
                    <Text style={[styles.statNum, { color: palette.ink }]}>{summary.stats.totalCoinsEarned}</Text>
                    <Text style={[styles.statLabel, { color: readyToClaimCoins > 0 ? '#059669' : palette.mute }]}>
                      {readyToClaimCoins > 0 ? `+${readyToClaimCoins} to claim` : 'Coins Earned'}
                    </Text>
                  </View>
                </View>

                {/* Redeem a friend's referral code (one-time) */}
                {summary.incomingReferral ? (
                  <View style={[styles.incomingBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <View style={[styles.avatar, { backgroundColor: palette.soft }]}>
                      <Text style={{ color: palette.ink, fontWeight: '900', fontSize: 14 }}>
                        {initialFor(summary.incomingReferral.referrerName)}
                      </Text>
                    </View>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={[styles.rowName, { color: palette.ink }]}>
                        Referred by {summary.incomingReferral.referrerName}
                      </Text>
                      <Text style={[styles.rowMeta, { color: palette.mute }]}>
                        {summary.incomingReferral.rewarded
                          ? `Earned +${summary.incomingReferral.rewardCoins} coins`
                          : summary.incomingReferral.canClaim
                            ? 'First game complete — claim your reward!'
                            : 'Finish 1 game to unlock your reward'}
                      </Text>
                    </View>
                    {summary.incomingReferral.canClaim ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={claimingId === summary.incomingReferral.id}
                        onPress={() => void handleClaim(summary.incomingReferral!.id)}
                        style={[styles.claimBtn, { backgroundColor: '#10B981' }]}
                      >
                        <Text style={styles.claimText}>Claim +{summary.incomingReferral.rewardCoins}</Text>
                      </Pressable>
                    ) : summary.incomingReferral.rewarded ? (
                      <View style={styles.earnedPill}>
                        <ReferIcon name="check" color="#059669" size={12} />
                        <Text style={{ color: '#059669', fontWeight: '800', fontSize: 12 }}>Earned</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={[styles.redeemBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <Text style={[styles.section, { color: palette.mute }]}>Have a friend’s code?</Text>
                    <View style={styles.applyRow}>
                      <TextInput
                        value={codeInput}
                        onChangeText={(value) => {
                          setCodeInput(value.toUpperCase());
                          setError('');
                        }}
                        placeholder="DD-XXXXXX"
                        placeholderTextColor={palette.mute}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        maxLength={9}
                        style={[
                          styles.input,
                          { color: palette.ink, backgroundColor: palette.card, borderColor: palette.soft },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        disabled={applying}
                        onPress={() => void handleApply()}
                        style={[styles.applyBtn, { backgroundColor: '#2F6BFF' }]}
                      >
                        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                          {applying ? '…' : 'Apply'}
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={{ color: palette.mute, fontSize: 11, fontWeight: '600' }}>
                      You get +{refereeReward} coins &amp; your friend gets +{referrerReward} coins after your 1st game.
                    </Text>
                  </View>
                )}

                {/* Invited friends tracker */}
                <Text style={[styles.section, { color: palette.mute, marginTop: 4 }]}>
                  Invited friends ({summary.invited.length})
                </Text>
                {summary.invited.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: palette.mute }]}>
                    Share your code above — invited friends appear here automatically.
                  </Text>
                ) : (
                  summary.invited.map((item) => (
                    <View
                      key={item.id}
                      style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                    >
                      <View style={[styles.avatar, { backgroundColor: palette.soft }]}>
                        <Text style={{ color: palette.ink, fontWeight: '900', fontSize: 14 }}>
                          {initialFor(item.friendName)}
                        </Text>
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                          {item.friendName}
                        </Text>
                        <Text style={[styles.rowMeta, { color: palette.mute }]}>
                          {item.rewarded
                            ? `Earned +${item.rewardCoins} coins`
                            : item.canClaim
                              ? '1st game done — ready to claim!'
                              : 'Joined · waiting for 1st game'}
                        </Text>
                      </View>
                      {item.canClaim ? (
                        <Pressable
                          accessibilityRole="button"
                          disabled={claimingId === item.id}
                          onPress={() => void handleClaim(item.id)}
                          style={[styles.claimBtn, { backgroundColor: '#10B981' }]}
                        >
                          <Text style={styles.claimText}>Claim +{item.rewardCoins}</Text>
                        </Pressable>
                      ) : item.rewarded ? (
                        <View style={styles.earnedPill}>
                          <ReferIcon name="check" color="#059669" size={12} />
                          <Text style={{ color: '#059669', fontWeight: '800', fontSize: 12 }}>Earned</Text>
                        </View>
                      ) : (
                        <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 12 }}>Pending</Text>
                      )}
                    </View>
                  ))
                )}
              </>
            ) : null}
          </ScrollView>
          {onOpenFriends ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch to Add Friend"
              sfx="option"
              onPress={onOpenFriends}
              style={[styles.switchBar, { backgroundColor: 'rgba(47,107,255,0.08)', borderColor: 'rgba(47,107,255,0.24)' }]}
            >
              <View style={[styles.switchBadge, { backgroundColor: '#2F6BFF' }]}>
                <ReferIcon name="userPlus" color="#fff" size={16} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 13 }}>
                  Already know a player?
                </Text>
                <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 11.5 }}>
                  Find &amp; invite them inside Friends
                </Text>
              </View>
              <ReferIcon name="arrowRight" color="#2F6BFF" size={16} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,12,22,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  backdropShort: {
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  card: {
    width: '100%',
    maxHeight: '88%',
    borderRadius: 28,
    borderWidth: 1,
    padding: 20,
    gap: 12,
    overflow: 'hidden',
  },
  cardShort: {
    padding: 14,
    gap: 8,
    borderRadius: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 1,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  content: {
    gap: 12,
    paddingBottom: 6,
  },
  stepsGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 16,
    padding: 10,
    gap: 6,
  },
  stepPill: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  stepPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    color: '#fff',
    fontSize: 11.5,
    fontWeight: '900',
  },
  error: {
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  codeCard: {
    borderRadius: 22,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  codeLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    opacity: 0.72,
  },
  codeValue: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 3,
  },
  codeActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
    alignSelf: 'stretch',
  },
  codeBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 3,
  },
  statIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  redeemBox: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 8,
  },
  statNum: {
    fontSize: 22,
    fontWeight: '900',
  },
  statLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  section: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  applyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  applyBtn: {
    borderRadius: 14,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  incomingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowName: {
    fontSize: 14,
    fontWeight: '800',
  },
  rowMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  claimBtn: {
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  claimText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '900',
  },
  earnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  switchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 2,
  },
  switchBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
