import { createContext, use, useEffect, useMemo, type PropsWithChildren } from 'react';

import { createAccount, matchAccount, nameChangeRecord, playAsGuest, renameUser, signInWithGoogle, type AuthFailure, type User } from './accounts';
import { grantSignupCoins, markJoined } from '../progress';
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
  signOut: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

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
        grantSignupCoins(result.user.id);
        markJoined();
        setSession(JSON.stringify(result.user));
        return null;
      },
      rename: async (name: string) => {
        if (!user) return 'storage';
        const result = await renameUser(deviceStore, user, name);
        if ('error' in result) return result.error;
        await saveNameChange(result.user);
        setSession(JSON.stringify(result.user));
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
