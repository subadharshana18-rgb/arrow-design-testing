import assert from 'node:assert/strict';

import { createAccount, deleteAccount, matchAccount, playAsGuest, renameUser, signInWithGoogle, type Kv } from './accounts';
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
  const created = await createAccount(store, { name: 'Ada_Lovelace', email: 'Ada@Example.com', password: 'arrows12' });
  assert.ok('user' in created);
  if ('user' in created) {
    assert.equal(created.user.name, 'Ada_Lovelace');
    assert.equal(created.user.email, 'ada@example.com');
  }

  assert.deepEqual(await createAccount(store, { name: 'Ada_Lovelace', email: 'ada@example.com', password: 'arrows12' }), {
    error: 'exists',
  });
  assert.deepEqual(await createAccount(store, { name: 'ada_lovelace', email: 'other@example.com', password: 'arrows12' }), {
    error: 'taken',
  });
  assert.deepEqual(await createAccount(store, { name: 'A', email: 'new@example.com', password: 'arrows12' }), {
    error: 'name',
  });
  assert.deepEqual(await createAccount(store, { name: 'player!', email: 'new@example.com', password: 'arrows12' }), {
    error: 'name',
  });
  assert.deepEqual(await createAccount(store, { name: 'Bea_Player', email: 'not-an-email', password: 'arrows12' }), {
    error: 'email',
  });
  assert.deepEqual(await createAccount(store, { name: 'Bea_Player', email: 'bea@example.com', password: 'longpassword' }), {
    error: 'password',
  });

  const signedIn = await matchAccount(store, { email: 'ADA@example.com', password: 'arrows12' });
  assert.ok('user' in signedIn);
  const byName = await matchAccount(store, { email: 'ada_lovelace', password: 'arrows12' });
  assert.ok('user' in byName);
  assert.deepEqual(await matchAccount(store, { email: 'Ada_Lovelace', password: 'arrows13' }), {
    error: 'wrong',
  });
  assert.deepEqual(await matchAccount(store, { email: 'missing_user', password: 'arrows12' }), {
    error: 'unknownName',
  });
  assert.deepEqual(await matchAccount(store, { email: 'ada@example.com', password: 'arrows13' }), {
    error: 'wrong',
  });
  assert.deepEqual(await matchAccount(store, { email: 'missing@example.com', password: 'arrows12' }), {
    error: 'unknown',
  });

  const guestStore = memoryStore();
  const guest = await playAsGuest(guestStore);
  assert.ok('user' in guest);
  if ('user' in guest) {
    assert.equal(guest.created, true);
    assert.equal(guest.user.guest, true);
    assert.equal(guest.user.name, 'Guest');
    assert.match(guest.user.id, /^G-[A-Z2-9]{6}$/);
    const again = await playAsGuest(guestStore);
    assert.ok('user' in again);
    if ('user' in again) {
      assert.equal(again.created, false);
      assert.equal(again.user.id, guest.user.id);
    }
    const renamedGuest = await renameUser(guestStore, guest.user, 'River_1');
    assert.ok('user' in renamedGuest);
    if ('user' in renamedGuest) {
      assert.equal(renamedGuest.user.name, 'Guest');
      assert.equal(renamedGuest.user.nameChange, 'River_1');
    }
    assert.deepEqual(await deleteAccount(guestStore, guest.user), { ok: true });
    const freshGuest = await playAsGuest(guestStore);
    assert.ok('user' in freshGuest);
    if ('user' in freshGuest) {
      assert.equal(freshGuest.created, true);
      assert.notEqual(freshGuest.user.id, guest.user.id);
    }
  }

  if ('user' in created) {
    const renamed = await renameUser(store, created.user, 'Ada_Rush');
    assert.ok('user' in renamed);
    if ('user' in renamed) {
      assert.equal(renamed.user.name, 'Ada_Lovelace');
      assert.equal(renamed.user.nameChange, 'Ada_Rush');
    }
    const again = await matchAccount(store, { email: 'ada@example.com', password: 'arrows12' });
    assert.ok('user' in again);
    const renamedLogin = await matchAccount(store, { email: 'ada_rush', password: 'arrows12' });
    assert.ok('user' in renamedLogin);
    const originalLogin = await matchAccount(store, { email: 'Ada_Lovelace', password: 'arrows12' });
    assert.ok('user' in originalLogin);
    if ('user' in again) {
      assert.equal(again.user.name, 'Ada_Lovelace');
      assert.equal(again.user.nameChange, 'Ada_Rush');
    }
    assert.deepEqual(await deleteAccount(store, created.user), { ok: true });
    assert.deepEqual(await matchAccount(store, { email: 'ada@example.com', password: 'arrows12' }), {
      error: 'unknown',
    });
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
    assert.equal(google.user.name, 'AdaGoogle');
    assert.equal(google.user.guest, false);
    const again = await signInWithGoogle(googleStore, { sub: 'google-user-1', email: 'ada@example.com', name: 'Other' });
    assert.ok('user' in again);
    if ('user' in again) assert.equal(again.user.id, google.user.id);
  }
  assert.deepEqual(await matchAccount(googleStore, { email: 'ada@example.com', password: 'arrows12' }), {
    error: 'wrong',
  });

  console.log('auth ok');
}

void main();
