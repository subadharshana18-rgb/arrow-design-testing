import { sha256 } from './hash';
import type { Kv } from './storage';

export type User = {
  id: string;
  /** Name entered the first time. Later edits do not replace this. */
  name: string;
  /** Name chosen after the first one. Empty until they edit it. */
  nameChange: string | null;
  email: string;
  guest: boolean;
};

export type AuthFailure = 'name' | 'email' | 'password' | 'exists' | 'credentials' | 'storage' | 'google';

type Account = User & {
  salt: string;
  hash: string;
  googleSub?: string;
};

const ACCOUNTS_KEY = 'arrow_accounts';
const GUEST_KEY = 'arrow_guest';
const GUEST_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const AUTH_MESSAGES: Record<AuthFailure, string> = {
  name: 'Enter a name between 2 and 40 characters.',
  email: 'Enter a valid email address.',
  password: 'Use at least 8 characters, including a letter and a number.',
  exists: 'An account with this email already exists.',
  credentials: 'Email or password is incorrect.',
  storage: 'Could not save your account on this device.',
  google: 'Google sign-in did not finish. Try again.',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeName(name: string) {
  return name.trim().replace(/\s+/g, ' ');
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validateName(name: string): AuthFailure | null {
  const value = normalizeName(name);
  if (value.length < 2 || value.length > 40) return 'name';
  return null;
}

export function validateEmail(email: string): AuthFailure | null {
  const value = normalizeEmail(email);
  if (value.length > 80 || !EMAIL.test(value)) return 'email';
  return null;
}

export function validatePassword(password: string): AuthFailure | null {
  if (password.length < 8 || password.length > 128) return 'password';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'password';
  return null;
}

function randomHex(size: number) {
  const bytes = new Uint8Array(size);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sameHash(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return diff === 0;
}

function publicUser(account: Account): User {
  return {
    id: account.id,
    name: account.name,
    nameChange: account.nameChange ?? null,
    email: account.email,
    guest: false,
  };
}

export function createGuestId() {
  const bytes = new Uint8Array(6);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  let id = 'G-';
  for (const byte of bytes) id += GUEST_ALPHABET[byte % GUEST_ALPHABET.length];
  return id;
}

function parseGuest(raw: string | null): User | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<User>;
    if (value.guest === true && typeof value.id === 'string' && /^G-[A-Z2-9]{6}$/.test(value.id)) {
      return {
        id: value.id,
        name: 'Guest',
        nameChange: typeof value.nameChange === 'string' && value.nameChange ? value.nameChange : null,
        email: '',
        guest: true,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function playAsGuest(store: Kv): Promise<{ user: User } | { error: 'storage' }> {
  let raw: string | null;
  try {
    raw = await store.getItem(GUEST_KEY);
  } catch {
    return { error: 'storage' };
  }
  const existing = parseGuest(raw);
  if (existing) return { user: existing };

  const user: User = { id: createGuestId(), name: 'Guest', nameChange: null, email: '', guest: true };
  try {
    await store.setItem(GUEST_KEY, JSON.stringify(user));
    return { user };
  } catch {
    return { error: 'storage' };
  }
}

async function readAccounts(store: Kv): Promise<{ accounts: Account[] } | { error: 'storage' }> {
  let raw: string | null;
  try {
    raw = await store.getItem(ACCOUNTS_KEY);
  } catch {
    return { error: 'storage' };
  }
  if (!raw) return { accounts: [] };
  try {
    const parsed = JSON.parse(raw) as Account[];
    return { accounts: Array.isArray(parsed) ? parsed : [] };
  } catch {
    return { accounts: [] };
  }
}

async function writeAccounts(store: Kv, accounts: Account[]) {
  try {
    await store.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    return true;
  } catch {
    return false;
  }
}

export async function createAccount(
  store: Kv,
  input: { name: string; email: string; password: string },
): Promise<{ user: User } | { error: AuthFailure }> {
  const nameError = validateName(input.name);
  if (nameError) return { error: nameError };
  const emailError = validateEmail(input.email);
  if (emailError) return { error: emailError };
  const passwordError = validatePassword(input.password);
  if (passwordError) return { error: passwordError };

  const email = normalizeEmail(input.email);
  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const accounts = loaded.accounts;
  if (accounts.some((account) => account.email === email)) return { error: 'exists' };

  const salt = randomHex(16);
  const account: Account = {
    id: sha256(`${email}:${salt}`).slice(0, 24),
    name: normalizeName(input.name),
    nameChange: null,
    email,
    guest: false,
    salt,
    hash: sha256(`${salt}:${input.password}`),
  };
  accounts.push(account);
  if (!(await writeAccounts(store, accounts))) return { error: 'storage' };
  return { user: publicUser(account) };
}

export async function matchAccount(
  store: Kv,
  input: { email: string; password: string },
): Promise<{ user: User } | { error: AuthFailure }> {
  const emailError = validateEmail(input.email);
  if (emailError) return { error: emailError };
  if (!input.password) return { error: 'credentials' };

  const email = normalizeEmail(input.email);
  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const account = loaded.accounts.find((item) => item.email === email);
  if (!account || !sameHash(account.hash, sha256(`${account.salt}:${input.password}`))) {
    return { error: 'credentials' };
  }
  return { user: publicUser(account) };
}

function displayName(name: string, email: string) {
  const cleaned = normalizeName(name);
  if (cleaned.length >= 2 && cleaned.length <= 40) return cleaned;
  const local = normalizeName(email.split('@')[0]?.replace(/[._-]+/g, ' ') ?? '');
  if (local.length >= 2 && local.length <= 40) return local;
  return 'Player';
}

/** Opens the account for this Google user, or creates it on the device. */
export async function signInWithGoogle(
  store: Kv,
  input: { sub: string; email: string; name: string },
): Promise<{ user: User } | { error: AuthFailure }> {
  const emailError = validateEmail(input.email);
  if (emailError) return { error: emailError };
  const sub = input.sub.trim();
  if (sub.length < 4 || sub.length > 255) return { error: 'google' };

  const email = normalizeEmail(input.email);
  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const accounts = loaded.accounts;
  const existing = accounts.find((account) => account.googleSub === sub || account.email === email);
  if (existing) {
    existing.googleSub = sub;
    if (!(await writeAccounts(store, accounts))) return { error: 'storage' };
    return { user: publicUser(existing) };
  }

  const salt = randomHex(16);
  const account: Account = {
    id: sha256(`google:${sub}`).slice(0, 24),
    name: displayName(input.name, email),
    nameChange: null,
    email,
    guest: false,
    salt,
    hash: sha256(`${salt}:${randomHex(32)}`),
    googleSub: sub,
  };
  accounts.push(account);
  if (!(await writeAccounts(store, accounts))) return { error: 'storage' };
  return { user: publicUser(account) };
}

/** Keeps the first name and stores the edited name separately. */
export async function renameUser(
  store: Kv,
  user: User,
  nextName: string,
): Promise<{ user: User } | { error: AuthFailure }> {
  const nameError = validateName(nextName);
  if (nameError) return { error: nameError };
  const nameChange = normalizeName(nextName);

  if (user.guest) {
    const saved: User = { ...user, name: 'Guest', nameChange };
    try {
      await store.setItem(GUEST_KEY, JSON.stringify(saved));
      return { user: saved };
    } catch {
      return { error: 'storage' };
    }
  }

  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const account = loaded.accounts.find((item) => item.id === user.id);
  if (!account) return { error: 'storage' };
  account.nameChange = nameChange;
  if (!(await writeAccounts(store, loaded.accounts))) return { error: 'storage' };
  return { user: publicUser(account) };
}

export async function nameChangeRecord(store: Kv, user: User) {
  if (!user.nameChange) return null;
  if (user.guest) {
    return { id: user.id, name: 'Guest', nameChange: user.nameChange, guest: true, email: null, salt: null, hash: null };
  }
  const loaded = await readAccounts(store);
  if ('error' in loaded) return null;
  const account = loaded.accounts.find((item) => item.id === user.id);
  if (!account?.nameChange) return null;
  return {
    id: account.id,
    name: account.name,
    nameChange: account.nameChange,
    guest: false,
    email: account.email,
    salt: account.salt,
    hash: account.hash,
  };
}
