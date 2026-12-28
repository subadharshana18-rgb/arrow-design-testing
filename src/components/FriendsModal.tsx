import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
  dismissMatchInvite,
  ensureUserSyncedOnServer,
  fetchFriends,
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
  /** Optional live snapshot callback so Home and Multiplayer badges stay in sync. */
  onSummaryChange?: (snapshot: {
    friends: FriendEntry[];
    incomingCount: number;
    matchInvites: MatchInviteEntry[];
  }) => void;
  /** Optional shortcut to jump straight to Refer & Earn. */
  onOpenRefer?: () => void;
};

type TabKey = 'friends' | 'requests' | 'add';

function initialFor(name: string): string {
  return (name.trim().charAt(0) || 'P').toUpperCase();
}

function shortTag(id: string, isGuest: boolean): string {
  if (isGuest || id.startsWith('G-')) return id;
  return '';
}

function FriendsIcon({
  name,
  color,
  size = 16,
}: {
  name: 'refresh' | 'close' | 'users' | 'userPlus' | 'swords' | 'check' | 'search' | 'share' | 'trash' | 'gift' | 'arrowRight';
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
  if (name === 'refresh') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Path d="M20 11a8 8 0 10-2.3 5.7" />
        <Path d="M20 5v6h-6" />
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
  if (name === 'users') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="9" cy="8" r="3.5" />
        <Path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" />
        <Path d="M16 5a3 3 0 010 6M19.5 19c0-2.2-1.4-3.9-3.5-4.6" />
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
  if (name === 'swords') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" />
        <Path d="M14.5 6.5L18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2" />
      </Svg>
    );
  }
  if (name === 'check') {
    return (
      <Svg {...stroke} strokeWidth={2.5} viewBox="0 0 24 24">
        <Path d="M5 12.5l4.5 4.5L19 7.5" />
      </Svg>
    );
  }
  if (name === 'search') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="11" cy="11" r="6.5" />
        <Line x1="16" y1="16" x2="20" y2="20" />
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
  if (name === 'arrowRight') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Line x1="5" y1="12" x2="19" y2="12" />
        <Path d="M13 6l6 6-6 6" />
      </Svg>
    );
  }
  return (
    <Svg {...stroke} viewBox="0 0 24 24">
      <Path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
    </Svg>
  );
}

export function FriendsModal({
  visible,
  userId,
  user,
  palette,
  onClose,
  onToast,
  onChallengeFriend,
  onAcceptMatchInvite,
  onSummaryChange,
  onOpenRefer,
}: Props) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 640;
  const isShort = height < 520;
  const [tab, setTab] = useState<TabKey>('friends');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendEntry[]>([]);
  const [outgoing, setOutgoing] = useState<FriendEntry[]>([]);
  const [matchInvites, setMatchInvites] = useState<MatchInviteEntry[]>([]);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [results, setResults] = useState<FriendSearchResult[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const summaryCallbackRef = useRef(onSummaryChange);
  useEffect(() => {
    summaryCallbackRef.current = onSummaryChange;
  }, [onSummaryChange]);

  const sortedFriends = useMemo(() => {
    return [...friends].sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [friends]);

  const onlineCount = useMemo(
    () => friends.filter((friend) => friend.online).length,
    [friends],
  );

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
    const nextFriends = response.data.friends;
    const nextIncoming = response.data.incoming;
    const nextOutgoing = response.data.outgoing;
    const nextInvites = response.data.matchInvites ?? [];
    setFriends(nextFriends);
    setIncoming(nextIncoming);
    setOutgoing(nextOutgoing);
    setMatchInvites(nextInvites);
    summaryCallbackRef.current?.({
      friends: nextFriends,
      incomingCount: nextIncoming.length,
      matchInvites: nextInvites,
    });
  }, [user, userId]);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void loadFriends();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadFriends, visible]);

  const executeSearch = useCallback(
    async (rawQuery: string, showShortError: boolean) => {
      if (!userId) return;
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2) {
        setResults([]);
        setSearchedOnce(false);
        if (showShortError) setError('Enter at least 2 letters or a Guest ID.');
        return;
      }
      setSearching(true);
      setError('');
      const response = await searchFriends(userId, trimmed);
      setSearching(false);
      setSearchedOnce(true);
      if (response.error || !response.data) {
        setError(socialErrorMessage(response.error));
        return;
      }
      setResults(response.data.users);
    },
    [userId],
  );

  useEffect(() => {
    if (!visible || tab !== 'add') return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      const clearTimer = setTimeout(() => {
        setResults([]);
        setSearchedOnce(false);
      }, 0);
      return () => clearTimeout(clearTimer);
    }
    const debounce = setTimeout(() => {
      void executeSearch(trimmed, false);
    }, 300);
    return () => clearTimeout(debounce);
  }, [executeSearch, query, tab, visible]);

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

  async function handleRespond(
    otherUserId: string,
    action: 'accept' | 'decline' | 'cancel' | 'remove',
  ) {
    if (!userId) return;
    setBusyId(otherUserId);
    const response = await respondFriend(userId, otherUserId, action);
    setBusyId(null);
    setConfirmRemoveId(null);
    if (response.error) {
      setError(socialErrorMessage(response.error));
      return;
    }
    if (action === 'accept') {
      onToast('Friend added!');
      setTab('friends');
      setResults((prev) =>
        prev.map((item) => (item.id === otherUserId ? { ...item, relation: 'accepted' } : item)),
      );
    } else if (action === 'cancel') {
      onToast('Request cancelled');
      setResults((prev) =>
        prev.map((item) => (item.id === otherUserId ? { ...item, relation: 'none' } : item)),
      );
    } else if (action === 'remove') {
      onToast('Friend removed');
    } else {
      onToast('Request declined');
    }
    void loadFriends();
  }

  async function handleChallenge(friend: FriendEntry) {
    if (friend.online && onChallengeFriend) {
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
    onToast(`Sharing invite link for ${friend.name}`);
    void shareRoomInvite(response.data.code).catch(() => undefined);
  }

  async function handleAcceptInvite(invite: MatchInviteEntry) {
    if (userId) void dismissMatchInvite(userId, invite.id);
    setMatchInvites((prev) => prev.filter((item) => item.id !== invite.id));
    onAcceptMatchInvite?.(invite);
  }

  async function handleDismissInvite(invite: MatchInviteEntry) {
    if (!userId) return;
    const nextInvites = matchInvites.filter((item) => item.id !== invite.id);
    setMatchInvites(nextInvites);
    summaryCallbackRef.current?.({
      friends,
      incomingCount: incoming.length,
      matchInvites: nextInvites,
    });
    await dismissMatchInvite(userId, invite.id);
  }

  const requestCount = incoming.length + matchInvites.length;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, isShort && styles.backdropShort]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close friends backdrop"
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
              maxHeight: isShort ? '94%' : '86%',
            },
          ]}
        >
          <View style={styles.header}>
            <View style={[styles.headerBadge, { backgroundColor: 'rgba(47,107,255,0.13)' }]}>
              <FriendsIcon name="users" color="#2F6BFF" size={21} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: palette.ink }]}>Friends</Text>
              <Text style={[styles.subtitle, { color: palette.mute }]}>
                {friends.length > 0
                  ? `${onlineCount} online · ${friends.length} friend${friends.length === 1 ? '' : 's'}`
                  : 'Play live duels with friends'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh friends"
              sfx="option"
              onPress={() => void loadFriends()}
              style={[styles.closeBtn, { backgroundColor: palette.soft }]}
            >
              <FriendsIcon name="refresh" color={palette.ink} size={16} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close friends"
              hitSlop={10}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: palette.soft }]}
            >
              <FriendsIcon name="close" color={palette.ink} size={17} />
            </Pressable>
          </View>

          <View style={[styles.tabs, { backgroundColor: palette.soft }]}>
            {(
              [
                { key: 'friends', label: `Friends (${friends.length})`, badge: 0 },
                { key: 'requests', label: 'Requests', badge: requestCount },
                { key: 'add', label: 'Add', badge: 0 },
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
                    setConfirmRemoveId(null);
                    setError('');
                  }}
                  style={[styles.tabBtn, active && { backgroundColor: palette.ink }]}
                >
                  {item.key === 'add' ? (
                    <FriendsIcon name="userPlus" color={active ? palette.paper : palette.ink} size={13.5} />
                  ) : null}
                  <Text
                    style={{
                      color: active ? palette.paper : palette.ink,
                      fontWeight: '800',
                      fontSize: 12.5,
                    }}
                  >
                    {item.label}
                  </Text>
                  {item.badge > 0 ? (
                    <View
                      style={[
                        styles.tabBadge,
                        { backgroundColor: active ? palette.acc : '#EF4444' },
                      ]}
                    >
                      <Text style={styles.tabBadgeText}>{item.badge > 9 ? '9+' : item.badge}</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {error ? <Text style={[styles.error, { color: palette.acc }]}>{error}</Text> : null}

          <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
            {tab === 'friends' ? (
              loading && friends.length === 0 ? (
                <ActivityIndicator color={palette.ink} style={{ marginVertical: 24 }} />
              ) : sortedFriends.length === 0 ? (
                <View style={styles.empty}>
                  <View style={[styles.emptyCircle, { backgroundColor: 'rgba(47,107,255,0.12)' }]}>
                    <FriendsIcon name="userPlus" color="#2F6BFF" size={28} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: palette.ink }]}>Play better with friends</Text>
                  <Text style={[styles.emptyBody, { color: palette.mute }]}>
                    Search by name or Guest ID to add players and invite them to a live match.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    sfx="option"
                    onPress={() => setTab('add')}
                    style={[styles.emptyBtn, { backgroundColor: '#2F6BFF' }]}
                  >
                    <FriendsIcon name="search" color="#fff" size={14} />
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Search players</Text>
                  </Pressable>
                </View>
              ) : (
                sortedFriends.map((friend) => {
                  const tag = shortTag(friend.id, friend.isGuest);
                  const confirming = confirmRemoveId === friend.id;
                  return (
                    <View
                      key={friend.id}
                      style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                    >
                      <View style={[styles.avatar, { backgroundColor: friend.online ? palette.ink : palette.soft }]}>
                        <Text
                          style={{
                            color: friend.online ? palette.paper : palette.ink,
                            fontWeight: '900',
                            fontSize: 14,
                          }}
                        >
                          {initialFor(friend.name)}
                        </Text>
                        <View
                          style={[
                            styles.avatarDot,
                            {
                              backgroundColor: friend.online ? '#10B981' : palette.mute,
                              borderColor: palette.paper,
                            },
                          ]}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                          {friend.name}
                        </Text>
                        <Text style={[styles.rowMeta, { color: friend.online ? '#059669' : palette.mute }]} numberOfLines={1}>
                          {friend.online ? 'Online' : 'Offline'}
                          {tag ? ` · ${tag}` : ''}
                        </Text>
                      </View>
                      {confirming ? (
                        <View style={styles.confirmGroup}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setConfirmRemoveId(null)}
                            style={[styles.actionBtn, { backgroundColor: palette.soft }]}
                          >
                            <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 11.5 }}>Keep</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            disabled={busyId === friend.id}
                            onPress={() => void handleRespond(friend.id, 'remove')}
                            style={[styles.actionBtn, { backgroundColor: '#EF4444' }]}
                          >
                            <Text style={styles.actionText}>Remove</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <>
                          <Pressable
                            accessibilityRole="button"
                            disabled={busyId === friend.id}
                            onPress={() => void handleChallenge(friend)}
                            style={[
                              styles.actionBtn,
                              friend.online
                                ? { backgroundColor: palette.acc }
                                : { backgroundColor: palette.soft },
                            ]}
                          >
                            <FriendsIcon
                              name={friend.online ? 'swords' : 'share'}
                              color={friend.online ? '#fff' : palette.ink}
                              size={12.5}
                            />
                            <Text
                              style={[
                                styles.actionText,
                                !friend.online && { color: palette.ink },
                              ]}
                            >
                              {friend.online ? 'Invite' : 'Share link'}
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${friend.name}`}
                            disabled={busyId === friend.id}
                            onPress={() => setConfirmRemoveId(friend.id)}
                            style={[styles.iconBtn, { backgroundColor: palette.soft }]}
                          >
                            <FriendsIcon name="trash" color={palette.mute} size={13.5} />
                          </Pressable>
                        </>
                      )}
                    </View>
                  );
                })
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
                        <View style={[styles.avatar, { backgroundColor: palette.acc }]}>
                          <FriendsIcon name="swords" color="#fff" size={16} />
                        </View>
                        <View style={{ flex: 1, gap: 1 }}>
                          <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                            {inv.fromName}
                          </Text>
                          <Text style={[styles.rowMeta, { color: palette.mute }]}>
                            Room {inv.code} · Live duel invite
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
                          <FriendsIcon name="close" color={palette.ink} size={13} />
                        </Pressable>
                      </View>
                    ))}
                  </>
                ) : null}

                <Text style={[styles.section, { color: palette.mute, marginTop: matchInvites.length > 0 ? 6 : 0 }]}>
                  Incoming ({incoming.length})
                </Text>
                {incoming.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: palette.mute }]}>No incoming requests.</Text>
                ) : (
                  incoming.map((req) => {
                    const tag = shortTag(req.id, req.isGuest);
                    return (
                      <View
                        key={req.id}
                        style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                      >
                        <View style={[styles.avatar, { backgroundColor: palette.soft }]}>
                          <Text style={{ color: palette.ink, fontWeight: '900', fontSize: 14 }}>
                            {initialFor(req.name)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, gap: 1 }}>
                          <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                            {req.name}
                          </Text>
                          <Text style={[styles.rowMeta, { color: palette.mute }]} numberOfLines={1}>
                            Wants to be friends{tag ? ` · ${tag}` : ''}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyId === req.id}
                          onPress={() => void handleRespond(req.id, 'accept')}
                          style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                        >
                          <FriendsIcon name="check" color="#fff" size={12.5} />
                          <Text style={styles.actionText}>Accept</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Decline ${req.name}`}
                          disabled={busyId === req.id}
                          onPress={() => void handleRespond(req.id, 'decline')}
                          style={[styles.iconBtn, { backgroundColor: palette.soft }]}
                        >
                          <FriendsIcon name="close" color={palette.ink} size={13} />
                        </Pressable>
                      </View>
                    );
                  })
                )}

                <Text style={[styles.section, { color: palette.mute, marginTop: 8 }]}>
                  Sent ({outgoing.length})
                </Text>
                {outgoing.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: palette.mute }]}>No pending sent requests.</Text>
                ) : (
                  outgoing.map((req) => {
                    const tag = shortTag(req.id, req.isGuest);
                    return (
                      <View
                        key={req.id}
                        style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                      >
                        <View style={[styles.avatar, { backgroundColor: palette.soft }]}>
                          <Text style={{ color: palette.ink, fontWeight: '900', fontSize: 14 }}>
                            {initialFor(req.name)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, gap: 1 }}>
                          <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                            {req.name}
                          </Text>
                          <Text style={[styles.rowMeta, { color: palette.mute }]} numberOfLines={1}>
                            Pending{tag ? ` · ${tag}` : ''}
                          </Text>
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
                    );
                  })
                )}
              </View>
            ) : null}

            {tab === 'add' ? (
              <View style={{ gap: 10 }}>
                <Text style={[styles.addHint, { color: palette.mute }]}>
                  Type your friend’s name or Guest ID (like G-XXXXXX).
                </Text>
                <View style={styles.searchRow}>
                  <View
                    style={[
                      styles.searchInputWrap,
                      { backgroundColor: palette.paper, borderColor: palette.soft },
                    ]}
                  >
                    <FriendsIcon name="search" color={palette.mute} size={16} />
                    <TextInput
                      value={query}
                      onChangeText={(value) => {
                        setQuery(value);
                        setError('');
                      }}
                      onSubmitEditing={() => void executeSearch(query, true)}
                      placeholder="Search username or G-XXXXXX"
                      placeholderTextColor={palette.mute}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="search"
                      style={[styles.input, { color: palette.ink }]}
                    />
                    {query.length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Clear search"
                        hitSlop={6}
                        onPress={() => {
                          setQuery('');
                          setResults([]);
                          setSearchedOnce(false);
                          setError('');
                        }}
                        style={styles.clearSearchBtn}
                      >
                        <FriendsIcon name="close" color={palette.mute} size={13.5} />
                      </Pressable>
                    ) : null}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={searching}
                    onPress={() => void executeSearch(query, true)}
                    style={[styles.searchBtn, { backgroundColor: '#2F6BFF' }]}
                  >
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                      {searching ? '…' : 'Find'}
                    </Text>
                  </Pressable>
                </View>

                {searching && results.length === 0 ? (
                  <ActivityIndicator color={palette.ink} style={{ marginVertical: 14 }} />
                ) : searchedOnce && results.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: palette.mute, textAlign: 'center', marginVertical: 12 }]}>
                    No players matched “{query.trim()}”. Try their exact Guest ID.
                  </Text>
                ) : !searching && query.trim().length < 2 ? (
                  <View style={styles.searchIdle}>
                    <View style={[styles.searchIdleCircle, { backgroundColor: 'rgba(47,107,255,0.1)' }]}>
                      <FriendsIcon name="search" color="#2F6BFF" size={20} />
                    </View>
                    <Text style={[styles.rowMeta, { color: palette.mute, textAlign: 'center' }]}>
                      Results appear automatically as you type
                    </Text>
                  </View>
                ) : null}

                {results.map((item) => {
                  const tag = shortTag(item.id, item.isGuest);
                  return (
                    <View
                      key={item.id}
                      style={[styles.row, { backgroundColor: palette.paper, borderColor: palette.soft }]}
                    >
                      <View style={[styles.avatar, { backgroundColor: item.online ? palette.ink : palette.soft }]}>
                        <Text
                          style={{
                            color: item.online ? palette.paper : palette.ink,
                            fontWeight: '900',
                            fontSize: 14,
                          }}
                        >
                          {initialFor(item.name)}
                        </Text>
                        <View
                          style={[
                            styles.avatarDot,
                            {
                              backgroundColor: item.online ? '#10B981' : palette.mute,
                              borderColor: palette.paper,
                            },
                          ]}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={[styles.rowName, { color: palette.ink }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={[styles.rowMeta, { color: item.online ? '#059669' : palette.mute }]} numberOfLines={1}>
                          {item.online ? 'Online' : 'Offline'}
                          {tag ? ` · ${tag}` : ''}
                        </Text>
                      </View>
                      {item.relation === 'accepted' ? (
                        <View style={styles.friendsPill}>
                          <FriendsIcon name="check" color="#059669" size={12.5} />
                          <Text style={{ color: '#059669', fontWeight: '800', fontSize: 12 }}>Friends</Text>
                        </View>
                      ) : item.relation === 'outgoing' ? (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyId === item.id}
                          onPress={() => void handleRespond(item.id, 'cancel')}
                          style={[styles.actionBtn, { backgroundColor: palette.soft }]}
                        >
                          <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 12 }}>Cancel</Text>
                        </Pressable>
                      ) : item.relation === 'incoming' ? (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyId === item.id}
                          onPress={() => void handleRespond(item.id, 'accept')}
                          style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                        >
                          <FriendsIcon name="check" color="#fff" size={12.5} />
                          <Text style={styles.actionText}>Accept</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyId === item.id}
                          onPress={() => void handleSendRequest(item.id)}
                          style={[styles.actionBtn, { backgroundColor: '#2F6BFF' }]}
                        >
                          <FriendsIcon name="userPlus" color="#fff" size={12.5} />
                          <Text style={styles.actionText}>Add</Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
          {onOpenRefer ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch to Refer and Earn"
              sfx="option"
              onPress={onOpenRefer}
              style={[styles.switchBar, { backgroundColor: 'rgba(255,90,60,0.08)', borderColor: 'rgba(255,90,60,0.28)' }]}
            >
              <View style={[styles.switchBadge, { backgroundColor: palette.acc }]}>
                <FriendsIcon name="gift" color="#fff" size={16} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 13 }}>
                  Refer &amp; Earn 100 coins
                </Text>
                <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 11.5 }}>
                  Invite a friend — both earn free coins
                </Text>
              </View>
              <FriendsIcon name="arrowRight" color={palette.acc} size={16} />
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
    maxHeight: '86%',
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
  title: {
    fontSize: 21,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 1,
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
    flexDirection: 'row',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 99,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    color: '#fff',
    fontSize: 10.5,
    fontWeight: '900',
  },
  error: {
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  scroll: {
    flexShrink: 1,
    minHeight: 0,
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
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 99,
    borderWidth: 2,
  },
  rowName: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  rowMeta: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  section: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  confirmGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  actionText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  friendsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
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
  searchInputWrap: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    paddingVertical: 8,
  },
  clearSearchBtn: {
    width: 24,
    height: 24,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtn: {
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  emptyCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptyBody: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 270,
    lineHeight: 18,
  },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 99,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginTop: 6,
    shadowColor: '#2F6BFF',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  addHint: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  searchIdle: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 8,
  },
  searchIdleCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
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
