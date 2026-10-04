import assert from 'node:assert/strict';

import { createAccount, matchAccount, playAsGuest, renameUser, signInWithGoogle, type Kv } from './accounts';
import { sha256 } from './hash';

function memoryStore(): Kv {
  const values = new Map<string, string>();
  return {
    async getItem(key) {
      return values.get(key) ?? null;
    },
    async setItem(key, value) {
      values.set(key, value);
    },
    async deleteItem(key) {
      values.delete(key);
    },
  };
}

assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

async function main() {
  const store = memoryStore();
  const created = await createAccount(store, { name: '  Ada  Lovelace ', email: 'Ada@Example.com', password: 'arrows12' });
  assert.ok('user' in created);
  if ('user' in created) {
    assert.equal(created.user.name, 'Ada Lovelace');
    assert.equal(created.user.email, 'ada@example.com');
  }

  assert.deepEqual(await createAccount(store, { name: 'Ada', email: 'ada@example.com', password: 'arrows12' }), {
    error: 'exists',
  });
  assert.deepEqual(await createAccount(store, { name: 'A', email: 'new@example.com', password: 'arrows12' }), {
    error: 'name',
  });
  assert.deepEqual(await createAccount(store, { name: 'Bea', email: 'not-an-email', password: 'arrows12' }), {
    error: 'email',
  });
  assert.deepEqual(await createAccount(store, { name: 'Bea', email: 'bea@example.com', password: 'longpassword' }), {
    error: 'password',
  });

  const signedIn = await matchAccount(store, { email: 'ADA@example.com', password: 'arrows12' });
  assert.ok('user' in signedIn);
  assert.deepEqual(await matchAccount(store, { email: 'ada@example.com', password: 'arrows13' }), {
    error: 'credentials',
  });
  assert.deepEqual(await matchAccount(store, { email: 'missing@example.com', password: 'arrows12' }), {
    error: 'credentials',
  });

  const guestStore = memoryStore();
  const guest = await playAsGuest(guestStore);
  assert.ok('user' in guest);
  if ('user' in guest) {
    assert.equal(guest.user.guest, true);
    assert.equal(guest.user.name, 'Guest');
    assert.match(guest.user.id, /^G-[A-Z2-9]{6}$/);
    const again = await playAsGuest(guestStore);
    assert.ok('user' in again);
    if ('user' in again) assert.equal(again.user.id, guest.user.id);
    const renamedGuest = await renameUser(guestStore, guest.user, 'River');
    assert.ok('user' in renamedGuest);
    if ('user' in renamedGuest) {
      assert.equal(renamedGuest.user.name, 'Guest');
      assert.equal(renamedGuest.user.nameChange, 'River');
    }
  }

  if ('user' in created) {
    const renamed = await renameUser(store, created.user, 'Ada Rush');
    assert.ok('user' in renamed);
    if ('user' in renamed) {
      assert.equal(renamed.user.name, 'Ada Lovelace');
      assert.equal(renamed.user.nameChange, 'Ada Rush');
    }
    const again = await matchAccount(store, { email: 'ada@example.com', password: 'arrows12' });
    assert.ok('user' in again);
    if ('user' in again) {
      assert.equal(again.user.name, 'Ada Lovelace');
      assert.equal(again.user.nameChange, 'Ada Rush');
    }
  }
  const googleStore = memoryStore();
  const google = await signInWithGoogle(googleStore, {
    sub: 'google-user-1',
    email: 'Ada@Example.com',
    name: 'Ada Google',
  });
  assert.ok('user' in google);
  if ('user' in google) {
    assert.equal(google.user.email, 'ada@example.com');
    assert.equal(google.user.name, 'Ada Google');
    assert.equal(google.user.guest, false);
    const again = await signInWithGoogle(googleStore, { sub: 'google-user-1', email: 'ada@example.com', name: 'Other' });
    assert.ok('user' in again);
    if ('user' in again) assert.equal(again.user.id, google.user.id);
  }
  assert.deepEqual(await matchAccount(googleStore, { email: 'ada@example.com', password: 'arrows12' }), {
    error: 'credentials',
  });

  console.log('auth ok');
}

void main();
