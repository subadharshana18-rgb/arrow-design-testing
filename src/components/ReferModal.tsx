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
};

export function ReferModal({ visible, userId, user, palette, onClose, onToast }: Props) {
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [applying, setApplying] = useState(false);
  const [claimingId, setClaimingId] = useState<number | null>(null);

  const loadSummary = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    let response = await fetchReferralSummary(userId);
    if (response.error === 'user_not_found' && user) {
      await ensureUserSyncedOnServer(user);
      response = await fetchReferralSummary(userId);
    }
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
        onToast(`Copied ${summary.code}`);
        return;
      } catch {
        // Fallback to Share dialog below.
      }
    }
    void shareReferralInvite(summary.code, summary.rewardCoins).catch(() => undefined);
  }

  async function handleShare() {
    if (!summary?.code) return;
    try {
      await shareReferralInvite(summary.code, summary.rewardCoins);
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
    onToast(credited ? `+${response.data.coins} coins earned! 🎉` : 'Already credited');
    void loadSummary();
  }

  const reward = summary?.rewardCoins ?? 100;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: palette.soft,
              maxWidth: wide ? 520 : 420,
            },
          ]}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: palette.acc }]}>INVITE &amp; EARN</Text>
              <Text style={[styles.title, { color: palette.ink }]}>Refer Friends, Earn {reward} 🪙</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close refer and earn"
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 16 }}>✕</Text>
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            {/* GPay-style 3-step guide */}
            <View style={[styles.stepsBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
              {[
                { num: '1', text: 'Share your unique code with a friend' },
                { num: '2', text: 'Your friend joins & finishes 1 game' },
                { num: '3', text: `Both of you earn +${reward} free coins!` },
              ].map((step) => (
                <View key={step.num} style={styles.stepRow}>
                  <View style={[styles.stepBadge, { backgroundColor: palette.acc }]}>
                    <Text style={styles.stepNum}>{step.num}</Text>
                  </View>
                  <Text style={[styles.stepText, { color: palette.ink }]}>{step.text}</Text>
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
                  <Text style={[styles.codeLabel, { color: palette.paper }]}>YOUR REFERRAL CODE</Text>
                  <Text style={[styles.codeValue, { color: palette.paper }]}>{summary.code}</Text>
                  <View style={styles.codeActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleCopy()}
                      style={[styles.codeBtn, { backgroundColor: 'rgba(255,255,255,0.16)' }]}
                    >
                      <Text style={{ color: palette.paper, fontWeight: '800', fontSize: 13 }}>Copy code</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleShare()}
                      style={[styles.codeBtn, { backgroundColor: palette.acc }]}
                    >
                      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>Share invite</Text>
                    </Pressable>
                  </View>
                </View>

                {/* GPay-style rewards stats */}
                <View style={styles.statsRow}>
                  <View style={[styles.statBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <Text style={[styles.statNum, { color: palette.ink }]}>{summary.stats.invitedCount}</Text>
                    <Text style={[styles.statLabel, { color: palette.mute }]}>Invited</Text>
                  </View>
                  <View style={[styles.statBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <Text style={[styles.statNum, { color: palette.ink }]}>{summary.stats.totalCoinsEarned} 🪙</Text>
                    <Text style={[styles.statLabel, { color: palette.mute }]}>Coins Earned</Text>
                  </View>
                </View>

                {/* Redeem a friend's referral code (one-time) */}
                {summary.incomingReferral ? (
                  <View style={[styles.incomingBox, { backgroundColor: palette.paper, borderColor: palette.soft }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, { color: palette.ink }]}>
                        Referred by {summary.incomingReferral.referrerName}
                      </Text>
                      <Text style={[styles.rowMeta, { color: palette.mute }]}>
                        {summary.incomingReferral.rewarded
                          ? `Earned +${summary.incomingReferral.rewardCoins} coins ✅`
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
                    ) : null}
                  </View>
                ) : (
                  <View style={{ gap: 6 }}>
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
                          { color: palette.ink, backgroundColor: palette.paper, borderColor: palette.soft },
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
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                          {item.friendName}
                        </Text>
                        <Text style={[styles.rowMeta, { color: palette.mute }]}>
                          {item.rewarded
                            ? `Earned +${item.rewardCoins} coins ✅`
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
                        <Text style={{ color: '#10B981', fontWeight: '900', fontSize: 12 }}>Earned ✓</Text>
                      ) : (
                        <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 12 }}>Pending</Text>
                      )}
                    </View>
                  ))
                )}
              </>
            ) : null}
          </ScrollView>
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
  card: {
    width: '100%',
    maxHeight: '88%',
    borderRadius: 28,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    marginTop: 2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    maxHeight: 460,
  },
  content: {
    gap: 12,
    paddingBottom: 6,
  },
  stepsBox: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 8,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  stepText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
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
    gap: 2,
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
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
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
});
