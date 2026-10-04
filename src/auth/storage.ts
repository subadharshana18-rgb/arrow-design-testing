import { useCallback, useEffect, useReducer } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type Kv = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
};

const SESSION_KEY = 'arrow_session';

export async function setStorageItemAsync(key: string, value: string | null) {
  if (Platform.OS === 'web') {
    if (typeof localStorage === 'undefined') return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}

async function getStorageItemAsync(key: string) {
  if (Platform.OS === 'web') {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

export const deviceStore: Kv = {
  getItem: (key) => getStorageItemAsync(key),
  setItem: async (key, value) => {
    await setStorageItemAsync(key, value);
  },
  deleteItem: async (key) => {
    await setStorageItemAsync(key, null);
  },
};

export function useStorageState(key: string): [[boolean, string | null], (value: string | null) => void] {
  const [state, setState] = useReducer(
    (_state: [boolean, string | null], action: string | null): [boolean, string | null] => [false, action],
    undefined,
    (): [boolean, string | null] => {
      if (Platform.OS === 'web') {
        try {
          return [false, globalThis.localStorage?.getItem(key) ?? null];
        } catch {
          return [false, null];
        }
      }
      return [true, null];
    },
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    SecureStore.getItemAsync(key)
      .then((value) => {
        if (active) setState(value);
      })
      .catch(() => {
        if (active) setState(null);
      });
    return () => {
      active = false;
    };
  }, [key]);

  const setValue = useCallback(
    (value: string | null) => {
      setState(value);
      void setStorageItemAsync(key, value).catch(() => undefined);
    },
    [key],
  );

  return [state, setValue];
}

export { SESSION_KEY };
