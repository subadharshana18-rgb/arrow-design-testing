import { sha256 } from './hash';
import type { Kv } from './storage';

export type Role = 'user' | 'admin' | 'super';

export type User = {
  id: string;
  /** Name entered the first time. Later edits do not replace this. */
  name: string;
  /** Name chosen after the first one. Empty until they edit it. */
  nameChange: string | null;
  email: string;
  guest: boolean;
  role?: Role;
  token?: string;
};

export type AuthFailure =
  | 'name'
  | 'taken'
  | 'email'
  | 'password'
  | 'exists'
  | 'credentials'
  | 'unknown'
  | 'unknownName'
  | 'wrong'
  | 'storage'
  | 'google'
  | 'blocked'
  | 'code'
  | 'expired'
  | 'mail'
  | 'unverified';

type Account = User & {
  salt: string;
  hash: string;
  googleSub?: string;
};

const ACCOUNTS_KEY = 'arrow_accounts';
const GUEST_KEY = 'arrow_guest';
const GUEST_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const AUTH_MESSAGES: Record<AuthFailure, string> = {
  name: 'Use 6 to 20 characters. Letters, numbers, and _ only.',
  taken: 'Username already exists.',
  email: 'Enter a valid email address.',
  password: 'Use at least 8 characters, including a letter and a number.',
  exists: 'Your account is already registered. Please sign in to continue.',
  credentials: 'Email or password is incorrect.',
  unknown: 'This email is not registered.',
  unknownName: 'This username is not registered.',
  wrong: 'Password is wrong.',
  storage: 'Could not save your account on this device.',
  google: 'Google sign-in did not finish. Try again.',
  blocked: 'This account is blocked.',
  code: 'That verification code is incorrect.',
  expired: 'This code expired. Request a new one.',
  mail: 'Could not send the verification email. Check the server is running and SMTP is set.',
  unverified: 'Registered but not verified. Please verify your email.',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME = /^[A-Za-z0-9_]{6,20}$/;

export function normalizeName(name: string) {
  return name.trim();
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validateName(name: string): AuthFailure | null {
  if (!USERNAME.test(normalizeName(name))) return 'name';
  return null;
}

function usernameKey(name: string) {
  return normalizeName(name).toLowerCase();
}

function claimedUsernames(accounts: Account[], guest: User | null, exceptId?: string) {
  const claimed = new Set<string>();
  for (const account of accounts) {
    if (account.id === exceptId) continue;
    claimed.add(usernameKey(account.name));
    if (account.nameChange) claimed.add(usernameKey(account.nameChange));
  }
  if (guest && guest.id !== exceptId && guest.nameChange) claimed.add(usernameKey(guest.nameChange));
  return claimed;
}

function usernameBase(name: string, email: string) {
  const fromName = name.replace(/[^A-Za-z0-9_]/g, '');
  const fromEmail = email.split('@')[0]?.replace(/[^A-Za-z0-9_]/g, '') ?? '';
  let stem = fromName.slice(0, 20);
  if (stem.length < 6) stem = `${stem}${fromEmail}`.slice(0, 20);
  if (stem.length < 6) stem = `${stem}player`.slice(0, 20);
  if (stem.length < 6) stem = 'player';
  return stem;
}

function availableUsername(base: string, claimed: Set<string>) {
  for (let attempt = 0; attempt < 10000; attempt += 1) {
    const suffix = attempt === 0 ? '' : `_${attempt}`;
    const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
    if (USERNAME.test(candidate) && !claimed.has(candidate.toLowerCase())) return candidate;
  }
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

export async function playAsGuest(store: Kv): Promise<{ user: User; created: boolean } | { error: 'storage' }> {
  let raw: string | null;
  try {
    raw = await store.getItem(GUEST_KEY);
  } catch {
    return { error: 'storage' };
  }
  const existing = parseGuest(raw);
  if (existing) return { user: existing, created: false };

  const user: User = { id: createGuestId(), name: 'Guest', nameChange: null, email: '', guest: true };
  try {
    await store.setItem(GUEST_KEY, JSON.stringify(user));
    return { user, created: true };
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
  const username = normalizeName(input.name);
  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const accounts = loaded.accounts;
  if (accounts.some((account) => account.email === email)) return { error: 'exists' };
  const guest = await readGuest(store);
  if (guest === 'storage') return { error: 'storage' };
  if (claimedUsernames(accounts, guest).has(usernameKey(username))) return { error: 'taken' };

  const salt = randomHex(16);
  const account: Account = {
    id: sha256(`${email}:${salt}`).slice(0, 24),
    name: username,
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

function accountForLogin(accounts: Account[], login: string) {
  const value = login.trim();
  if (value.includes('@')) {
    const emailError = validateEmail(value);
    if (emailError) return { error: emailError };
    const email = normalizeEmail(value);
    return { missing: 'unknown' as const, account: accounts.find((item) => item.email === email) };
  }
  const nameError = validateName(value);
  if (nameError) return { error: nameError };
  const key = usernameKey(value);
  return {
    missing: 'unknownName' as const,
    account: accounts.find((item) => usernameKey(item.name) === key || (item.nameChange ? usernameKey(item.nameChange) === key : false)),
  };
}

export async function matchAccount(
  store: Kv,
  input: { email: string; password: string },
): Promise<{ user: User } | { error: AuthFailure }> {
  if (!input.email.trim()) return { error: 'credentials' };
  if (!input.password) return { error: 'credentials' };

  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const found = accountForLogin(loaded.accounts, input.email);
  if ('error' in found) return found;
  if (!found.account) return { error: found.missing };
  if (!sameHash(found.account.hash, sha256(`${found.account.salt}:${input.password}`))) return { error: 'wrong' };
  return { user: publicUser(found.account) };
}

async function readGuest(store: Kv): Promise<User | null | 'storage'> {
  try {
    return parseGuest(await store.getItem(GUEST_KEY));
  } catch {
    return 'storage';
  }
}

/** Opens the account for this Google user, or creates it on the device. */
export async function signInWithGoogle(
  store: Kv,
  input: { sub: string; email: string; name: string },
): Promise<{ user: User; created: boolean } | { error: AuthFailure }> {
  const emailError = validateEmail(input.email);
  if (emailError) return { error: emailError };
  const sub = input.sub.trim();
  if (sub.length < 4 || sub.length > 255) return { error: 'google' };

  const email = normalizeEmail(input.email);
  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const accounts = loaded.accounts;
  const guest = await readGuest(store);
  if (guest === 'storage') return { error: 'storage' };
  const existing = accounts.find((account) => account.googleSub === sub || account.email === email);
  if (existing) {
    existing.googleSub = sub;
    if (!(await writeAccounts(store, accounts))) return { error: 'storage' };
    return { user: publicUser(existing), created: false };
  }

  const username = availableUsername(usernameBase(input.name, email), claimedUsernames(accounts, guest));
  if (!username) return { error: 'taken' };

  const salt = randomHex(16);
  const account: Account = {
    id: sha256(`google:${sub}`).slice(0, 24),
    name: username,
    nameChange: null,
    email,
    guest: false,
    salt,
    hash: sha256(`${salt}:${randomHex(32)}`),
    googleSub: sub,
  };
  accounts.push(account);
  if (!(await writeAccounts(store, accounts))) return { error: 'storage' };
  return { user: publicUser(account), created: true };
}

/** Replaces the username chosen when the account was created. */
export async function setUsername(
  store: Kv,
  user: User,
  nextName: string,
): Promise<{ user: User } | { error: AuthFailure }> {
  const nameError = validateName(nextName);
  if (nameError) return { error: nameError };
  const username = normalizeName(nextName);
  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const guest = await readGuest(store);
  if (guest === 'storage') return { error: 'storage' };
  if (claimedUsernames(loaded.accounts, guest, user.id).has(usernameKey(username))) return { error: 'taken' };
  const account = loaded.accounts.find((item) => item.id === user.id);
  if (!account) return { error: 'storage' };
  account.name = username;
  account.nameChange = null;
  if (!(await writeAccounts(store, loaded.accounts))) return { error: 'storage' };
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

  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const guest = await readGuest(store);
  if (guest === 'storage') return { error: 'storage' };
  const claimed = claimedUsernames(loaded.accounts, guest, user.id);
  if (claimed.has(usernameKey(nameChange))) return { error: 'taken' };

  if (user.guest) {
    const saved: User = { ...user, name: 'Guest', nameChange };
    try {
      await store.setItem(GUEST_KEY, JSON.stringify(saved));
      return { user: saved };
    } catch {
      return { error: 'storage' };
    }
  }

  const account = loaded.accounts.find((item) => item.id === user.id);
  if (!account) return { error: 'storage' };
  account.nameChange = nameChange;
  if (!(await writeAccounts(store, loaded.accounts))) return { error: 'storage' };
  return { user: publicUser(account) };
}

/** Removes this account or guest from the device. Play data is cleared separately. */
export async function deleteAccount(store: Kv, user: User): Promise<{ ok: true } | { error: 'storage' }> {
  if (user.guest) {
    try {
      await store.deleteItem(GUEST_KEY);
      return { ok: true };
    } catch {
      return { error: 'storage' };
    }
  }

  const loaded = await readAccounts(store);
  if ('error' in loaded) return loaded;
  const remaining = loaded.accounts.filter((account) => account.id !== user.id);
  if (!(await writeAccounts(store, remaining))) return { error: 'storage' };
  return { ok: true };
}

export async function credentialRecord(store: Kv, userId: string) {
  const loaded = await readAccounts(store);
  if ('error' in loaded) return null;
  const account = loaded.accounts.find((item) => item.id === userId);
  if (!account?.salt || !account.hash) return null;
  return { salt: account.salt, hash: account.hash };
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
