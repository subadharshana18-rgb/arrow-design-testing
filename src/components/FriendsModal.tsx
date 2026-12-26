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
  dismissMatchInvite,
  fetchFriends,
  ensureUserSyncedOnServer,
  inviteFriendToMatch,
  requestFriend,
  respondFriend,
  searchFriends,
  socialErrorMessage,
  type FriendEntry,
  type FriendSearchResult,
  type MatchInviteEntry,
} from '../net/social';
import { shareRoomInvite } from '../net/roomInvite';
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
  /** Optional handler to create a real multiplayer room and invite this friend directly. */
  onChallengeFriend?: (friend: FriendEntry) => void;
  /** Optional handler to accept a pending match invite from Requests. */
  onAcceptMatchInvite?: (invite: MatchInviteEntry) => void;
};

type TabKey = 'friends' | 'requests' | 'add';

export function FriendsModal({
  visible,
  userId,
  user,
  palette,
  onClose,
  onToast,
  onChallengeFriend,
  onAcceptMatchInvite,
}: Props) {
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const [tab, setTab] = useState<TabKey>('friends');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendEntry[]>([]);
  const [outgoing, setOutgoing] = useState<FriendEntry[]>([]);
  const [matchInvites, setMatchInvites] = useState<MatchInviteEntry[]>([]);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<FriendSearchResult[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    if (user) await ensureUserSyncedOnServer(user);
    const response = await fetchFriends(userId);
    setLoading(false);
    if (response.error || !response.data) {
      setError(socialErrorMessage(response.error));
      return;
    }
    setFriends(response.data.friends);
    setIncoming(response.data.incoming);
    setOutgoing(response.data.outgoing);
    setMatchInvites(response.data.matchInvites ?? []);
  }, [user, userId]);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void loadFriends();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadFriends, visible]);

  async function runSearch() {
    if (!userId) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError('Enter at least 2 letters or a Guest ID.');
      return;
    }
    setSearching(true);
    setError('');
    const response = await searchFriends(userId, trimmed);
    setSearching(false);
    if (response.error || !response.data) {
      setError(socialErrorMessage(response.error));
      return;
    }
    setResults(response.data.users);
    if (response.data.users.length === 0) setError('No players found.');
  }

  async function handleSendRequest(toUserId: string) {
    if (!userId) return;
    setBusyId(toUserId);
    const response = await requestFriend(userId, toUserId);
    setBusyId(null);
    if (response.error) {
      setError(socialErrorMessage(response.error));
      return;
    }
    onToast(response.data?.relation === 'accepted' ? 'Friend added!' : 'Request sent!');
    setResults((prev) =>
      prev.map((item) =>
        item.id === toUserId
          ? { ...item, relation: response.data?.relation === 'accepted' ? 'accepted' : 'outgoing' }
          : item,
      ),
    );
    void loadFriends();
  }

  async function handleRespond(otherUserId: string, action: 'accept' | 'decline' | 'cancel' | 'remove') {
    if (!userId) return;
    setBusyId(otherUserId);
    const response = await respondFriend(userId, otherUserId, action);
    setBusyId(null);
    if (response.error) {
      setError(socialErrorMessage(response.error));
      return;
    }
    if (action === 'accept') {
      onToast('Friend added!');
      setTab('friends');
    } else if (action === 'remove') onToast('Friend removed');
    else onToast('Request updated');
    void loadFriends();
  }

  async function handleChallenge(friend: FriendEntry) {
    if (onChallengeFriend) {
      onChallengeFriend(friend);
      return;
    }
    if (!userId) return;
    setBusyId(friend.id);
    const response = await inviteFriendToMatch(userId, friend.id);
    setBusyId(null);
    if (response.error || !response.data) {
      setError(socialErrorMessage(response.error));
      return;
    }
    if (response.data.delivered) {
      onToast(`Invite sent to ${friend.name} · Code ${response.data.code}`);
      return;
    }
    onToast(`${friend.name} is offline — sharing invite link`);
    void shareRoomInvite(response.data.code).catch(() => undefined);
  }

  async function handleAcceptInvite(invite: MatchInviteEntry) {
    if (userId) void dismissMatchInvite(userId, invite.id);
    setMatchInvites((prev) => prev.filter((item) => item.id !== invite.id));
    onAcceptMatchInvite?.(invite);
  }

  async function handleDismissInvite(invite: MatchInviteEntry) {
    if (!userId) return;
    setMatchInvites((prev) => prev.filter((item) => item.id !== invite.id));
    await dismissMatchInvite(userId, invite.id);
  }

  const requestCount = incoming.length + matchInvites.length;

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
              <Text style={[styles.title, { color: palette.ink }]}>Friends</Text>
              <Text style={[styles.subtitle, { color: palette.mute }]}>
                Add players and challenge them to a match
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh friends"
              sfx="option"
              onPress={() => void loadFriends()}
              style={[styles.closeBtn, { backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 16 }}>↻</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close friends"
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 16 }}>✕</Text>
            </Pressable>
          </View>

          <View style={[styles.tabs, { backgroundColor: palette.soft }]}>
            {(
              [
                { key: 'friends', label: `Friends (${friends.length})` },
                { key: 'requests', label: requestCount > 0 ? `Requests (${requestCount})` : 'Requests' },
                { key: 'add', label: '+ Add' },
              ] as const
            ).map((item) => {
              const active = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  sfx="option"
                  onPress={() => {
                    setTab(item.key);
                    setError('');
                  }}
                  style={[styles.tabBtn, active && { backgroundColor: palette.ink }]}
                >
                  <Text
                    style={{
                      color: active ? palette.paper : palette.ink,
                      fontWeight: '800',
                      fontSize: 12.5,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {error ? <Text style={[styles.error, { color: palette.acc }]}>{error}</Text> : null}

          <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
            {tab === 'friends' ? (
              loading ? (
                <ActivityIndicator color={palette.ink} style={{ marginVertical: 24 }} />
              ) : friends.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyEmoji}>👥</Text>
                  <Text style={[styles.emptyTitle, { color: palette.ink }]}>No friends yet</Text>
                  <Text style={[styles.emptyBody, { color: palette.mute }]}>
                    Tap + Add to search by username or Guest ID, or share your Refer & Earn code!
                  </Text>
                </View>
              ) : (
                friends.map((friend) => (
                  <View
                    key={friend.id}
                    style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: friend.online ? '#10B981' : palette.mute },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                        {friend.name}
                      </Text>
                      <Text style={[styles.rowMeta, { color: palette.mute }]}>
                        {friend.online ? 'Online' : 'Offline'}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busyId === friend.id}
                      onPress={() => void handleChallenge(friend)}
                      style={[styles.actionBtn, { backgroundColor: palette.acc }]}
                    >
                      <Text style={styles.actionText}>Invite</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${friend.name}`}
                      disabled={busyId === friend.id}
                      onPress={() => void handleRespond(friend.id, 'remove')}
                      style={[styles.iconBtn, { backgroundColor: palette.soft }]}
                    >
                      <Text style={{ color: palette.mute, fontWeight: '800' }}>✕</Text>
                    </Pressable>
                  </View>
                ))
              )
            ) : null}

            {tab === 'requests' ? (
              <View style={{ gap: 10 }}>
                {matchInvites.length > 0 ? (
                  <>
                    <Text style={[styles.section, { color: palette.acc }]}>Match Invites</Text>
                    {matchInvites.map((inv) => (
                      <View
                        key={`inv-${inv.id}`}
                        style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.acc }]}
                      >
                        <Text style={{ fontSize: 18 }}>⚔️</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                            {inv.fromName}
                          </Text>
                          <Text style={[styles.rowMeta, { color: palette.mute }]}>
                            Room {inv.code} · Match invite
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void handleAcceptInvite(inv)}
                          style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                        >
                          <Text style={styles.actionText}>Join</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Dismiss invite"
                          onPress={() => void handleDismissInvite(inv)}
                          style={[styles.iconBtn, { backgroundColor: palette.soft }]}
                        >
                          <Text style={{ color: palette.ink, fontWeight: '800' }}>✕</Text>
                        </Pressable>
                      </View>
                    ))}
                  </>
                ) : null}
                <Text style={[styles.section, { color: palette.mute, marginTop: matchInvites.length > 0 ? 6 : 0 }]}>Incoming</Text>
                {incoming.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: palette.mute }]}>No incoming requests.</Text>
                ) : (
                  incoming.map((req) => (
                    <View
                      key={req.id}
                      style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                          {req.name}
                        </Text>
                        <Text style={[styles.rowMeta, { color: palette.mute }]}>Wants to be friends</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === req.id}
                        onPress={() => void handleRespond(req.id, 'accept')}
                        style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                      >
                        <Text style={styles.actionText}>Accept</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === req.id}
                        onPress={() => void handleRespond(req.id, 'decline')}
                        style={[styles.iconBtn, { backgroundColor: palette.soft }]}
                      >
                        <Text style={{ color: palette.ink, fontWeight: '800' }}>✕</Text>
                      </Pressable>
                    </View>
                  ))
                )}

                <Text style={[styles.section, { color: palette.mute, marginTop: 8 }]}>Sent</Text>
                {outgoing.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: palette.mute }]}>No pending sent requests.</Text>
                ) : (
                  outgoing.map((req) => (
                    <View
                      key={req.id}
                      style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                          {req.name}
                        </Text>
                        <Text style={[styles.rowMeta, { color: palette.mute }]}>Pending</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === req.id}
                        onPress={() => void handleRespond(req.id, 'cancel')}
                        style={[styles.actionBtn, { backgroundColor: palette.soft }]}
                      >
                        <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 12 }}>Cancel</Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>
            ) : null}

            {tab === 'add' ? (
              <View style={{ gap: 10 }}>
                <View style={styles.searchRow}>
                  <TextInput
                    value={query}
                    onChangeText={(value) => {
                      setQuery(value);
                      setError('');
                    }}
                    onSubmitEditing={() => void runSearch()}
                    placeholder="Username or G-XXXXXX"
                    placeholderTextColor={palette.mute}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="search"
                    style={[
                      styles.input,
                      { color: palette.ink, backgroundColor: palette.paper, borderColor: palette.soft },
                    ]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={searching}
                    onPress={() => void runSearch()}
                    style={[styles.searchBtn, { backgroundColor: palette.ink }]}
                  >
                    <Text style={{ color: palette.paper, fontWeight: '800', fontSize: 13 }}>
                      {searching ? '…' : 'Search'}
                    </Text>
                  </Pressable>
                </View>

                {results.map((item) => (
                  <View
                    key={item.id}
                    style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: item.online ? '#10B981' : palette.mute },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.rowMeta, { color: palette.mute }]}>
                        {item.online ? 'Online' : 'Offline'}
                      </Text>
                    </View>
                    {item.relation === 'accepted' ? (
                      <Text style={{ color: '#10B981', fontWeight: '800', fontSize: 12 }}>Friends ✓</Text>
                    ) : item.relation === 'outgoing' ? (
                      <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 12 }}>Sent</Text>
                    ) : item.relation === 'incoming' ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === item.id}
                        onPress={() => void handleRespond(item.id, 'accept')}
                        style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                      >
                        <Text style={styles.actionText}>Accept</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === item.id}
                        onPress={() => void handleSendRequest(item.id)}
                        style={[styles.actionBtn, { backgroundColor: '#2F6BFF' }]}
                      >
                        <Text style={styles.actionText}>Add</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
                {Platform.OS === 'web' ? (
                  <Text style={[styles.rowMeta, { color: palette.mute, textAlign: 'center', marginTop: 4 }]}>
                    Tip: Friends work when the game server (`npm run server`) is running.
                  </Text>
                ) : null}
              </View>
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
    maxHeight: '86%',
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
  title: {
    fontSize: 22,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
  },
  error: {
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  scroll: {
    maxHeight: 380,
  },
  list: {
    gap: 8,
    paddingBottom: 6,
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
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 99,
  },
  rowName: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  rowMeta: {
    fontSize: 12,
    fontWeight: '700',
  },
  section: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  actionBtn: {
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    fontSize: 14.5,
    fontWeight: '700',
  },
  searchBtn: {
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 26,
    gap: 6,
  },
  emptyEmoji: {
    fontSize: 38,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptyBody: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 18,
  },
});
