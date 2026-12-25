import type { Kv } from '../auth/storage';
import {
  ONBOARDING_STEP_COUNT,
  type OnboardingRecord,
  type OnboardingStepIndex,
  type PersistedOnboardingStatus,
  type TutorialCompletionState,
} from './types';

const ONBOARDING_KEY_PREFIX = 'arrows_onboarding_';
const VALID_STATUSES: ReadonlySet<string> = new Set<PersistedOnboardingStatus>([
  'pending',
  'paused',
  'completed',
  'skipped',
]);

/** Produces a SecureStore-compatible per-user key (alphanumeric, `.`, `-`, `_` only). */
export function onboardingStorageKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${ONBOARDING_KEY_PREFIX}${safeId}`;
}

export function clampOnboardingStep(step: number): OnboardingStepIndex {
  if (!Number.isFinite(step)) return 0;
  const rounded = Math.floor(step);
  if (rounded <= 0) return 0;
  if (rounded >= ONBOARDING_STEP_COUNT - 1) return (ONBOARDING_STEP_COUNT - 1) as OnboardingStepIndex;
  return rounded as OnboardingStepIndex;
}

export function parseOnboardingRecord(raw: string | null): OnboardingRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OnboardingRecord> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.status !== 'string' || !VALID_STATUSES.has(parsed.status)) return null;
    return {
      status: parsed.status as PersistedOnboardingStatus,
      step: clampOnboardingStep(typeof parsed.step === 'number' ? parsed.step : 0),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

/**
 * Existing users have no record (`null`) and must never be shown the tutorial automatically.
 * Only newly eligible (`pending`) or paused (`paused`) records auto-open/resume.
 */
export function shouldAutoShowOnboarding(record: OnboardingRecord | null): boolean {
  return record?.status === 'pending' || record?.status === 'paused';
}

export function isStepActionCompleted(
  step: OnboardingStepIndex,
  completion: TutorialCompletionState,
): boolean {
  switch (step) {
    case 0:
      return true;
    case 1:
      return completion.enteredRegularGame;
    case 2:
      return completion.strangerInteracted;
    case 3:
      return completion.festivalInteracted;
    case 4:
      return completion.enteredSettings;
    case 5:
      return (
        completion.enteredMultiplayer &&
        completion.exploredMultiplayerTopics.includes('find') &&
        completion.exploredMultiplayerTopics.includes('invite') &&
        completion.exploredMultiplayerTopics.includes('join')
      );
    case 6:
      return true;
  }
}

export async function readOnboardingRecord(
  store: Kv,
  userId: string | null | undefined,
): Promise<OnboardingRecord | null> {
  if (!userId) return null;
  try {
    const raw = await store.getItem(onboardingStorageKey(userId));
    return parseOnboardingRecord(raw);
  } catch {
    return null;
  }
}

async function writeOnboardingRecord(
  store: Kv,
  userId: string,
  record: OnboardingRecord,
): Promise<OnboardingRecord> {
  try {
    await store.setItem(onboardingStorageKey(userId), JSON.stringify(record));
  } catch {
    // Keep UI responsive even if device storage is unavailable.
  }
  return record;
}

/**
 * Marks a brand-new signup eligible without ever overwriting an existing record.
 */
export async function markOnboardingEligible(
  store: Kv,
  userId: string,
  now = new Date(),
): Promise<OnboardingRecord | null> {
  if (!userId) return null;
  const existing = await readOnboardingRecord(store, userId);
  if (existing) return existing;
  return writeOnboardingRecord(store, userId, {
    status: 'pending',
    step: 0,
    updatedAt: now.toISOString(),
  });
}

export async function saveOnboardingPaused(
  store: Kv,
  userId: string,
  step: number,
  now = new Date(),
): Promise<OnboardingRecord> {
  return writeOnboardingRecord(store, userId, {
    status: 'paused',
    step: clampOnboardingStep(step),
    updatedAt: now.toISOString(),
  });
}

export async function saveOnboardingSkipped(
  store: Kv,
  userId: string,
  step: number,
  now = new Date(),
): Promise<OnboardingRecord> {
  return writeOnboardingRecord(store, userId, {
    status: 'skipped',
    step: clampOnboardingStep(step),
    updatedAt: now.toISOString(),
  });
}

export async function saveOnboardingCompleted(
  store: Kv,
  userId: string,
  now = new Date(),
): Promise<OnboardingRecord> {
  return writeOnboardingRecord(store, userId, {
    status: 'completed',
    step: (ONBOARDING_STEP_COUNT - 1) as OnboardingStepIndex,
    updatedAt: now.toISOString(),
  });
}

export async function clearOnboardingRecord(store: Kv, userId: string): Promise<void> {
  if (!userId) return;
  try {
    await store.deleteItem(onboardingStorageKey(userId));
  } catch {
    // Ignore missing/unremovable key during account deletion.
  }
}
