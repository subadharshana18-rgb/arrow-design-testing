import { createContext, use, useEffect, useMemo, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';

import { createAccount, deleteAccount as removeStoredAccount, matchAccount, nameChangeRecord, playAsGuest, renameUser, setUsername, signInWithGoogle, type AuthFailure, type User } from './accounts';
import { grantSignupCoins, markJoined, resetProgress } from '../progress';
import { apiBase } from '../net/server';
import { deviceStore, SESSION_KEY, useStorageState } from './storage';

type SessionValue = {
  user: User | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<AuthFailure | null>;
  signUp: (name: string, email: string, password: string) => Promise<AuthFailure | null>;
  continueAsGuest: () => Promise<AuthFailure | null>;
  continueWithGoogle: (profile: { sub: string; email: string; name: string }) => Promise<AuthFailure | null>;
  rename: (name: string) => Promise<AuthFailure | null>;
  deleteAccount: () => Promise<AuthFailure | null>;
  signOut: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

function canReachAccountServer() {
  if (Platform.OS !== 'web') return true;
  return typeof window !== 'undefined' && Boolean(window.location?.hostname);
}

async function reserveUsername(id: string, name: string, release = ''): Promise<AuthFailure | null> {
  if (!canReachAccountServer()) return null;
  try {
    const response = await fetch(`${apiBase()}/auth/username`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, name, release }),
    });
    if (response.status === 409) return 'taken';
    if (response.status === 400) return 'name';
    if (!response.ok) return 'storage';
    return null;
  } catch {
    if (Platform.OS !== 'web') return 'storage';
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return null;
    return 'storage';
  }
}

async function releaseUsername(id: string) {
  if (!canReachAccountServer()) return;
  try {
    await fetch(`${apiBase()}/auth/username/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
  } catch {
    // The account is still removed on this device when the server cannot be reached.
  }
}

async function claimUsername(user: User, preferred: string): Promise<{ user: User } | { error: AuthFailure }> {
  let candidate = preferred;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const reserved = await reserveUsername(user.id, candidate);
    if (!reserved) return candidate === (user.nameChange || user.name) ? { user } : setUsername(deviceStore, user, candidate);
    if (reserved !== 'taken') return { error: reserved };
    const suffix = `_${attempt + 1}`;
    const stem = preferred.replace(/_\d+$/, '');
    candidate = `${stem.slice(0, 20 - suffix.length)}${suffix}`;
  }
  return { error: 'taken' };
}

async function saveNameChange(user: User) {
  const record = await nameChangeRecord(deviceStore, user);
  if (!record) return false;
  try {
    const response = await fetch(`${apiBase()}/profile/name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function parseUser(session: string | null): User | null {
  if (!session) return null;
  try {
    const value = JSON.parse(session) as Partial<User>;
    if (typeof value.id === 'string' && typeof value.name === 'string' && typeof value.email === 'string') {
      return {
        id: value.id,
        name: value.name,
        nameChange: typeof value.nameChange === 'string' && value.nameChange ? value.nameChange : null,
        email: value.email,
        guest: value.guest === true,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [[isLoading, session], setSession] = useStorageState(SESSION_KEY);
  const user = useMemo(() => parseUser(session), [session]);

  useEffect(() => {
    if (!user) return;
    grantSignupCoins(user.id);
    markJoined();
  }, [user]);

  const value = useMemo<SessionValue>(
    () => ({
      user,
      isLoading,
      signIn: async (email, password) => {
        const result = await matchAccount(deviceStore, { email, password });
        if ('error' in result) return result.error;
        setSession(JSON.stringify(result.user));
        return null;
      },
      signUp: async (name, email, password) => {
        const result = await createAccount(deviceStore, { name, email, password });
        if ('error' in result) return result.error;
        const reserved = await reserveUsername(result.user.id, result.user.name);
        if (reserved) {
          await removeStoredAccount(deviceStore, result.user);
          return reserved;
        }
        grantSignupCoins(result.user.id);
        markJoined();
        setSession(JSON.stringify(result.user));
        return null;
      },
      continueAsGuest: async () => {
        const result = await playAsGuest(deviceStore);
        if ('error' in result) return result.error;
        grantSignupCoins(result.user.id);
        markJoined();
        setSession(JSON.stringify(result.user));
        return null;
      },
      continueWithGoogle: async (profile) => {
        const result = await signInWithGoogle(deviceStore, profile);
        if ('error' in result) return result.error;
        let nextUser = result.user;
        if (result.created) {
          const claimed = await claimUsername(result.user, result.user.name);
          if ('error' in claimed) {
            await removeStoredAccount(deviceStore, result.user);
            return claimed.error;
          }
          nextUser = claimed.user;
        }
        grantSignupCoins(nextUser.id);
        markJoined();
        setSession(JSON.stringify(nextUser));
        return null;
      },
      rename: async (name: string) => {
        if (!user) return 'storage';
        const release = user.nameChange && user.nameChange.toLowerCase() !== user.name.toLowerCase() ? user.nameChange : '';
        const reserved = await reserveUsername(user.id, name.trim(), release);
        if (reserved) return reserved;
        const result = await renameUser(deviceStore, user, name);
        if ('error' in result) return result.error;
        await saveNameChange(result.user);
        setSession(JSON.stringify(result.user));
        return null;
      },
      deleteAccount: async () => {
        if (!user) return 'storage';
        const result = await removeStoredAccount(deviceStore, user);
        if ('error' in result) return result.error;
        await releaseUsername(user.id);
        resetProgress();
        setSession(null);
        return null;
      },
      signOut: () => setSession(null),
    }),
    [isLoading, setSession, user],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used within a SessionProvider');
  return value;
}
