import { createContext, use, useEffect, useLayoutEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { io } from 'socket.io-client';

import { createAccount, credentialRecord, deleteAccount as removeStoredAccount, matchAccount, nameChangeRecord, playAsGuest, renameUser, setUsername, signInWithGoogle, type AuthFailure, type Role, type User } from './accounts';
import { clearOnboardingRecord, markOnboardingEligible } from '../onboarding/storage';
import { activateProgress, clearUserProgress, grantSignupCoins, markJoined } from '../progress';
import { apiBase, SOCKET_OPTIONS } from '../net/server';
import { deviceStore, SESSION_KEY, useStorageState } from './storage';

type SessionValue = {
  user: User | null;
  isLoading: boolean;
  signIn: (
    email: string,
    password: string,
  ) => Promise<AuthFailure | 'admin' | 'super' | { unverified: true; email: string; name: string } | null>;
  invite: { code: string; from: string } | null;
  clearInvite: () => void;
  /** Step 1: send a 6-digit code to the email (does not create the account yet). */
  beginSignUp: (name: string, email: string) => Promise<AuthFailure | null>;
  /** Step 2: verify the code, then create the account. */
  completeSignUp: (name: string, email: string, password: string, code: string) => Promise<AuthFailure | null>;
  continueAsGuest: () => Promise<AuthFailure | null>;
  continueWithGoogle: (profile: { sub: string; email: string; name: string }) => Promise<AuthFailure | 'admin' | 'super' | null>;
  rename: (name: string) => Promise<AuthFailure | null>;
  deleteAccount: () => Promise<AuthFailure | null>;
  signOut: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

const AUTH_FETCH_TIMEOUT_MS = 5000;

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = AUTH_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function canReachAccountServer() {
  if (Platform.OS !== 'web') return true;
  return typeof window !== 'undefined' && Boolean(window.location?.hostname);
}

async function reserveUsername(id: string, name: string, release = ''): Promise<AuthFailure | null> {
  if (!canReachAccountServer()) return null;
  try {
    const response = await fetchWithTimeout(`${apiBase()}/auth/username`, {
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
        role: value.role === 'admin' || value.role === 'super' ? value.role : 'user',
        token: typeof value.token === 'string' ? value.token : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function serverLogin(
  email: string,
  password: string,
): Promise<{ role: Role; user: User } | 'blocked' | 'unknown' | 'wrong' | 'unverified' | { unverified: true; email: string; name: string } | null> {
  if (!canReachAccountServer() && Platform.OS === 'web') return null;
  try {
    const response = await fetchWithTimeout(`${apiBase()}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 403) {
      const body = (await response.json().catch(() => ({}))) as { error?: string; email?: string; name?: string };
      if (body.error === 'unverified' && body.email && body.name) {
        return { unverified: true, email: body.email, name: body.name };
      }
      return 'blocked';
    }
    if (response.status === 404) return 'unknown';
    if (response.status === 401) return 'wrong';
    if (!response.ok) return null;
    const body = (await response.json()) as { token?: string; role?: Role; user?: { id?: string; username?: string; name?: string; email?: string } };
    const role = body.role === 'super' || body.role === 'admin' ? body.role : 'user';
    if (!body.token || !body.user?.id || !body.user.email) return null;
    return {
      role,
      user: {
        id: body.user.id,
        name: body.user.username || body.user.name || 'Admin',
        nameChange: null,
        email: body.user.email,
        guest: false,
        role,
        token: body.token,
      },
    };
  } catch {
    return null;
  }
}

export async function fetchPendingVerification(login: string): Promise<{ email: string; name: string } | null> {
  if (!canReachAccountServer() && Platform.OS === 'web') return null;
  try {
    const response = await fetchWithTimeout(`${apiBase()}/auth/register/pending`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: login.trim() }),
    }, 4000);
    if (!response.ok) return null;
    const body = (await response.json()) as { pending?: boolean; email?: string; name?: string };
    if (!body.pending || !body.email || !body.name) return null;
    return { email: body.email, name: body.name };
  } catch {
    return null;
  }
}

async function syncPlayer(
  user: User,
  provider: 'password' | 'guest' | 'google',
): Promise<{ role: Role; user: User } | 'blocked' | null> {
  if (!canReachAccountServer() && Platform.OS === 'web') return null;
  const creds = user.guest ? null : await credentialRecord(deviceStore, user.id);
  try {
    const response = await fetchWithTimeout(`${apiBase()}/auth/sync`, {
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
        provider,
      }),
    });
    if (response.status === 403) return 'blocked';
    if (!response.ok) return null;
    const body = (await response.json()) as {
      token?: string;
      role?: Role;
      user?: { id?: string; username?: string; name?: string; email?: string; role?: Role };
    };
    const role = body.role === 'super' || body.role === 'admin' ? body.role : null;
    if (!role || !body.token || !body.user?.id) return null;
    return {
      role,
      user: {
        id: body.user.id,
        name: body.user.username || body.user.name || user.name,
        nameChange: null,
        email: body.user.email || user.email,
        guest: false,
        role,
        token: body.token,
      },
    };
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [[isLoading, session], setSession] = useStorageState(SESSION_KEY);
  const user = useMemo(() => parseUser(session), [session]);
  const [invite, setInvite] = useState<{ code: string; from: string } | null>(null);
  const bootUserId = useRef<string | null | undefined>(undefined);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);

  useLayoutEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
    if (isLoading) return;
    if (bootUserId.current === undefined) bootUserId.current = user?.id ?? null;
    if (!user) {
      activateProgress(null);
      return;
    }
    activateProgress(user.id, { adoptLegacy: bootUserId.current === user.id });
    grantSignupCoins(user.id);
    markJoined();
  }, [isLoading, user]);

  useEffect(() => {
    if (!user) return;
    const socket = io(apiBase(), SOCKET_OPTIONS);
    const announce = () => socket.emit('here', { userId: user.id, name: user.nameChange || user.name });
    socket.on('connect', announce);
    socket.on('invite', (body: { code?: string; from?: string }) => {
      if (body?.code) setInvite({ code: String(body.code), from: String(body.from || 'Admin') });
    });
    const beat = setInterval(announce, 30000);
    return () => {
      clearInterval(beat);
      socket.disconnect();
    };
  }, [user]);

  const value = useMemo<SessionValue>(
    () => ({
      user,
      isLoading,
      invite,
      clearInvite: () => setInvite(null),
      signIn: async (email, password) => {
        const result = await matchAccount(deviceStore, { email, password });
        if ('user' in result) {
          activeUserIdRef.current = result.user.id;
          setSession(JSON.stringify(result.user));
          void syncPlayer(result.user, 'password').then((access) => {
            if (access === 'blocked' && activeUserIdRef.current === result.user.id) {
              setSession(null);
            }
          });
          return null;
        }
        const remote = await serverLogin(email, password);
        if (remote === 'blocked') return 'blocked';
        if (remote && typeof remote === 'object' && 'unverified' in remote) return remote;
        if (remote && typeof remote === 'object' && 'user' in remote) {
          activeUserIdRef.current = remote.user.id;
          setSession(JSON.stringify(remote.user));
          return remote.role === 'user' ? null : remote.role;
        }
        if (result.error !== 'unknown' && result.error !== 'unknownName' && result.error !== 'wrong') return result.error;
        if (result.error === 'wrong' || remote === 'wrong') return 'wrong';
        if (result.error === 'unknown' || result.error === 'unknownName' || remote === 'unknown') {
          return result.error === 'unknownName' ? 'unknownName' : 'unknown';
        }
        return result.error;
      },
      beginSignUp: async (name, email) => {
        const url = `${apiBase()}/auth/register/send-code`;
        try {
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), email: email.trim() }),
          });
          if (response.ok) return null;
          const body = (await response.json().catch(() => ({}))) as { error?: string };
          const error = body.error;
          if (
            error === 'name' ||
            error === 'taken' ||
            error === 'email' ||
            error === 'exists' ||
            error === 'mail' ||
            error === 'storage'
          ) {
            return error;
          }
          // Unknown / 404 — API host missing the verify route (not deployed) or SMTP failure.
          return 'mail';
        } catch {
          return 'mail';
        }
      },
      completeSignUp: async (name, email, password, code) => {
        try {
          const verify = await fetch(`${apiBase()}/auth/register/verify-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email.trim(), code: code.trim() }),
          });
          if (!verify.ok) {
            const body = (await verify.json().catch(() => ({}))) as { error?: string };
            if (body.error === 'code' || body.error === 'expired' || body.error === 'storage') return body.error;
            return 'code';
          }
        } catch {
          return 'storage';
        }
        const result = await createAccount(deviceStore, { name, email, password });
        if ('error' in result) return result.error;
        const reserved = await reserveUsername(result.user.id, result.user.name);
        if (reserved) {
          await removeStoredAccount(deviceStore, result.user);
          return reserved;
        }
        const access = await syncPlayer(result.user, 'password');
        if (access === 'blocked') {
          await removeStoredAccount(deviceStore, result.user);
          return 'blocked';
        }
        await markOnboardingEligible(deviceStore, result.user.id);
        setSession(JSON.stringify(result.user));
        return null;
      },
      continueAsGuest: async () => {
        const result = await playAsGuest(deviceStore);
        if ('error' in result) return result.error;
        if (result.created) await markOnboardingEligible(deviceStore, result.user.id);
        activeUserIdRef.current = result.user.id;
        setSession(JSON.stringify(result.user));
        void syncPlayer(result.user, 'guest').then((access) => {
          if (access === 'blocked' && activeUserIdRef.current === result.user.id) {
            setSession(null);
          }
        });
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
        const access = await syncPlayer(nextUser, 'google');
        if (access === 'blocked') return 'blocked';
        if (result.created) await markOnboardingEligible(deviceStore, nextUser.id);
        // Bootstrap admin / super emails open the admin desk with Google (no password).
        if (access && typeof access === 'object') {
          setSession(JSON.stringify(access.user));
          return access.role === 'user' ? null : access.role;
        }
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
        await clearOnboardingRecord(deviceStore, user.id);
        clearUserProgress(user.id);
        setSession(null);
        return null;
      },
      signOut: () => {
        activeUserIdRef.current = null;
        setSession(null);
      },
    }),
    [invite, isLoading, setSession, user],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used within a SessionProvider');
  return value;
}
