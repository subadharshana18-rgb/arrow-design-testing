import { credentialRecord, type User } from '../auth/accounts';
import { deviceStore } from '../auth/storage';
import { apiBase } from './server';

/** Ensures an existing local account/guest is registered in the server SQLite DB. */
export async function ensureUserSyncedOnServer(user: User | null | undefined): Promise<void> {
  if (!user?.id) return;
  try {
    const creds = user.guest ? null : await credentialRecord(deviceStore, user.id);
    await fetch(`${apiBase()}/auth/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: user.id,
        name: user.name,
        nameChange: user.nameChange,
        email: user.email || null,
        guest: user.guest,
        salt: creds?.salt ?? null,
        hash: creds?.hash ?? null,
        provider: user.guest ? 'guest' : 'password',
      }),
    });
  } catch {
    // Ignore when server is unreachable; the subsequent API call surfaces offline state cleanly.
  }
}

export type FriendEntry = {
  id: string;
  name: string;
  isGuest: boolean;
  online: boolean;
  since: string;
};

export type FriendSearchResult = {
  id: string;
  name: string;
  isGuest: boolean;
  online: boolean;
  relation: 'none' | 'outgoing' | 'incoming' | 'accepted';
};

export type MatchInviteEntry = {
  id: number;
  fromName: string;
  code: string;
  createdAt: string;
};

export type FriendsPayload = {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
  matchInvites?: MatchInviteEntry[];
};

export type ReferralInvitedItem = {
  id: number;
  friendId: string;
  friendName: string;
  status: 'pending' | 'qualified' | 'rewarded' | string;
  rewardCoins: number;
  rewarded: boolean;
  canClaim: boolean;
  createdAt: string;
  qualifiedAt: string | null;
};

export type IncomingReferralItem = {
  id: number;
  referrerId: string;
  referrerName: string;
  code: string;
  status: 'pending' | 'qualified' | 'rewarded' | string;
  rewardCoins: number;
  rewarded: boolean;
  canClaim: boolean;
  createdAt: string;
};

export type ReferralSummary = {
  code: string;
  shareUrl: string;
  rewardCoins: number;
  referrerRewardCoins?: number;
  refereeRewardCoins?: number;
  stats: {
    invitedCount: number;
    qualifiedCount: number;
    totalCoinsEarned: number;
  };
  invited: ReferralInvitedItem[];
  incomingReferral: IncomingReferralItem | null;
};

async function readJson<T>(response: Response): Promise<{ data?: T; error?: string }> {
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    if (body?.error) return { error: body.error };
    if (response.status === 404) return { error: 'not_deployed' };
    return { error: 'request_failed' };
  }
  return { data: body };
}

export async function fetchFriends(userId: string): Promise<{ data?: FriendsPayload; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/friends?userId=${encodeURIComponent(userId)}`);
    return await readJson<FriendsPayload>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function searchFriends(
  userId: string,
  query: string,
): Promise<{ data?: { users: FriendSearchResult[] }; error?: string }> {
  try {
    const response = await fetch(
      `${apiBase()}/api/friends/search?userId=${encodeURIComponent(userId)}&q=${encodeURIComponent(query)}`,
    );
    return await readJson<{ users: FriendSearchResult[] }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function requestFriend(
  fromUserId: string,
  toUserId: string,
): Promise<{ data?: { ok: boolean; relation: string }; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromUserId, toUserId }),
    });
    return await readJson<{ ok: boolean; relation: string }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function respondFriend(
  userId: string,
  otherUserId: string,
  action: 'accept' | 'decline' | 'cancel' | 'remove',
): Promise<{ data?: { ok: boolean; status: string }; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/friends/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, otherUserId, action }),
    });
    return await readJson<{ ok: boolean; status: string }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function dismissMatchInvite(
  userId: string,
  inviteId: number,
): Promise<{ data?: { ok: boolean }; error?: string }> {
  try {
    const response = await fetch(
      `${apiBase()}/api/friends/invites/${encodeURIComponent(String(inviteId))}?userId=${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
    return await readJson<{ ok: boolean }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function inviteFriendToMatch(
  fromUserId: string,
  toUserId: string,
  code?: string,
): Promise<{ data?: { ok: boolean; code: string; delivered: boolean }; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/friends/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromUserId, toUserId, code }),
    });
    return await readJson<{ ok: boolean; code: string; delivered: boolean }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function fetchReferralSummary(
  userId: string,
): Promise<{ data?: ReferralSummary; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/referrals/me?userId=${encodeURIComponent(userId)}`);
    return await readJson<ReferralSummary>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function applyReferral(
  userId: string,
  code: string,
): Promise<{ data?: { ok: boolean; rewardCoins: number; code: string }; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/referrals/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, code }),
    });
    return await readJson<{ ok: boolean; rewardCoins: number; code: string }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export async function qualifyReferralOnServer(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await fetch(`${apiBase()}/api/referrals/qualify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
  } catch {
    // Non-blocking: the server updates qualification next time the user is online.
  }
}

export async function claimReferralOnServer(
  userId: string,
  referralId: number,
): Promise<{ data?: { ok: boolean; claimKey: string; coins: number }; error?: string }> {
  try {
    const response = await fetch(`${apiBase()}/api/referrals/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, referralId }),
    });
    return await readJson<{ ok: boolean; claimKey: string; coins: number }>(response);
  } catch {
    return { error: 'offline' };
  }
}

export function socialErrorMessage(code?: string): string {
  switch (code) {
    case 'offline':
      return 'Could not reach the game server. Start npm run server and try again.';
    case 'self':
      return 'You cannot add yourself.';
    case 'already_friends':
      return 'You are already friends.';
    case 'already_requested':
      return 'Friend request already sent.';
    case 'invalid_code':
      return 'Enter a valid code (example: DD-A7K2M9).';
    case 'code_not_found':
      return 'Referral code not found.';
    case 'self_referral':
      return 'You cannot use your own referral code.';
    case 'already_referred':
      return 'You already used a referral code.';
    case 'already_claimed':
      return 'Reward already claimed.';
    case 'not_qualified':
      return 'Finish your first game to unlock this reward.';
    case 'user_not_found':
      return 'Sync with the game server first (npm run server) to load your referral code.';
    case 'not_friends':
      return 'Add this player as a friend first.';
    case 'not_deployed':
      return 'Friends & Refer is not live on this server yet. Please try again after the server updates.';
    case 'request_failed':
      return 'Could not load this right now. Please try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
