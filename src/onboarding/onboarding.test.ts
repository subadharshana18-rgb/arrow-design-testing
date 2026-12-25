import assert from 'node:assert/strict';

import type { Kv } from '../auth/storage';
import {
  MULTIPLAYER_TOPICS,
  ONBOARDING_STEPS,
  TUTORIAL_THEME_1,
  TUTORIAL_THEME_2,
} from './steps';
import {
  clampOnboardingStep,
  clearOnboardingRecord,
  isStepActionCompleted,
  markOnboardingEligible,
  onboardingStorageKey,
  parseOnboardingRecord,
  readOnboardingRecord,
  saveOnboardingCompleted,
  saveOnboardingPaused,
  saveOnboardingSkipped,
  shouldAutoShowOnboarding,
} from './storage';
import { EMPTY_COMPLETION_STATE, ONBOARDING_STEP_COUNT } from './types';

function memoryStore(): Kv {
  const data = new Map<string, string>();
  return {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
    deleteItem: async (key) => {
      data.delete(key);
    },
  };
}

async function main() {
  // 1. Exact flow: Welcome + 1. Regular -> 2. Stranger Things -> 3. Festival -> 4. Settings -> 5. Multiplayer + Done.
  assert.equal(ONBOARDING_STEP_COUNT, 7);
  assert.equal(ONBOARDING_STEPS.length, 7);
  assert.equal(TUTORIAL_THEME_1.id, 'stranger-things');
  assert.equal(TUTORIAL_THEME_2.id, 'festival');
  assert.deepEqual(
    ONBOARDING_STEPS.map((s) => s.shortLabel),
    ['Welcome', 'Regular', 'Stranger Things', 'Festival', 'Settings', 'Multiplayer', 'Done'],
  );
  assert.deepEqual(
    MULTIPLAYER_TOPICS.map((t) => t.id),
    ['find', 'invite', 'join'],
  );

  // 2. SecureStore-safe key sanitization.
  assert.match(onboardingStorageKey('G-ABC123'), /^[A-Za-z0-9._-]+$/);
  assert.match(onboardingStorageKey('user:with/bad@chars'), /^[A-Za-z0-9._-]+$/);

  // 3. Existing users without onboarding status are safely treated as ineligible.
  const store = memoryStore();
  const existingRecord = await readOnboardingRecord(store, 'existing-user-1');
  assert.equal(existingRecord, null);
  assert.equal(shouldAutoShowOnboarding(existingRecord), false);

  // Corrupt or invalid JSON safely falls back to null.
  assert.equal(parseOnboardingRecord('{broken json'), null);
  assert.equal(parseOnboardingRecord(JSON.stringify({ status: 'unknown', step: 2 })), null);
  assert.equal(shouldAutoShowOnboarding(parseOnboardingRecord('{broken')), false);

  // 4. New signups become eligible at step 0, and existing records are never overwritten.
  const newUserRecord = await markOnboardingEligible(store, 'new-user-1');
  assert.equal(newUserRecord?.status, 'pending');
  assert.equal(newUserRecord?.step, 0);
  assert.equal(shouldAutoShowOnboarding(newUserRecord), true);

  // 5. Exit pauses and saves current step; resumes from the saved step.
  const paused = await saveOnboardingPaused(store, 'new-user-1', 4);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.step, 4);
  assert.equal(shouldAutoShowOnboarding(paused), true);
  assert.equal((await readOnboardingRecord(store, 'new-user-1'))?.step, 4);

  const preserved = await markOnboardingEligible(store, 'new-user-1');
  assert.equal(preserved?.status, 'paused');
  assert.equal(preserved?.step, 4);

  // 6. Skip permanently marks tutorial skipped and stops auto-show.
  const skipped = await saveOnboardingSkipped(store, 'new-user-1', 4);
  assert.equal(skipped.status, 'skipped');
  assert.equal(shouldAutoShowOnboarding(skipped), false);
  const preservedAfterSkip = await markOnboardingEligible(store, 'new-user-1');
  assert.equal(preservedAfterSkip?.status, 'skipped');

  // 7. Completion permanently marks tutorial completed at final step (6) and stops auto-show.
  await markOnboardingEligible(store, 'new-user-2');
  const completed = await saveOnboardingCompleted(store, 'new-user-2');
  assert.equal(completed.status, 'completed');
  assert.equal(completed.step, 6);
  assert.equal(shouldAutoShowOnboarding(completed), false);

  // Per-user isolation and account deletion cleanup.
  assert.equal((await readOnboardingRecord(store, 'new-user-1'))?.status, 'skipped');
  await clearOnboardingRecord(store, 'new-user-2');
  assert.equal(await readOnboardingRecord(store, 'new-user-2'), null);
  assert.equal((await readOnboardingRecord(store, 'new-user-1'))?.status, 'skipped');

  // Step clamping safety.
  assert.equal(clampOnboardingStep(-3), 0);
  assert.equal(clampOnboardingStep(99), 6);
  assert.equal(clampOnboardingStep(Number.NaN), 0);

  // 8. Interactive Next-gating logic across all steps.
  assert.equal(isStepActionCompleted(0, EMPTY_COMPLETION_STATE), true);
  assert.equal(isStepActionCompleted(1, EMPTY_COMPLETION_STATE), false);
  assert.equal(
    isStepActionCompleted(1, { ...EMPTY_COMPLETION_STATE, enteredRegularGame: true }),
    true,
  );
  assert.equal(isStepActionCompleted(2, EMPTY_COMPLETION_STATE), false);
  assert.equal(
    isStepActionCompleted(2, { ...EMPTY_COMPLETION_STATE, strangerInteracted: true }),
    true,
  );
  assert.equal(isStepActionCompleted(3, EMPTY_COMPLETION_STATE), false);
  assert.equal(
    isStepActionCompleted(3, { ...EMPTY_COMPLETION_STATE, festivalInteracted: true }),
    true,
  );
  assert.equal(isStepActionCompleted(4, EMPTY_COMPLETION_STATE), false);
  assert.equal(
    isStepActionCompleted(4, { ...EMPTY_COMPLETION_STATE, enteredSettings: true }),
    true,
  );
  assert.equal(
    isStepActionCompleted(5, {
      ...EMPTY_COMPLETION_STATE,
      enteredMultiplayer: true,
      exploredMultiplayerTopics: ['find', 'invite'],
    }),
    false,
  );
  assert.equal(
    isStepActionCompleted(5, {
      ...EMPTY_COMPLETION_STATE,
      enteredMultiplayer: true,
      exploredMultiplayerTopics: ['find', 'invite', 'join'],
    }),
    true,
  );
  assert.equal(isStepActionCompleted(6, EMPTY_COMPLETION_STATE), true);

  console.log('onboarding tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
