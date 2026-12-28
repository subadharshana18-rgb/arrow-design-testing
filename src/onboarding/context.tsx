import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { deviceStore } from '../auth/storage';
import {
  clampOnboardingStep,
  isStepActionCompleted,
  readOnboardingRecord,
  saveOnboardingCompleted,
  saveOnboardingPaused,
  saveOnboardingSkipped,
  shouldAutoShowOnboarding,
} from './storage';
import {
  EMPTY_COMPLETION_STATE,
  ONBOARDING_STEP_COUNT,
  type MultiplayerTopic,
  type OnboardingRect,
  type OnboardingStatus,
  type OnboardingStepIndex,
  type OnboardingTargetId,
  type TutorialCompletionState,
} from './types';

type TargetRef = {
  measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};

type OnboardingContextValue = {
  hydrated: boolean;
  status: OnboardingStatus;
  active: boolean;
  paused: boolean;
  step: OnboardingStepIndex;
  canGoNext: boolean;
  completion: TutorialCompletionState;
  activeMultiplayerTopic: MultiplayerTopic | null;
  targetRects: Partial<Record<OnboardingTargetId, OnboardingRect>>;
  registerTarget: (id: OnboardingTargetId, node: TargetRef | null) => void;
  measureTarget: (id: OnboardingTargetId) => void;
  measureAllTargets: () => void;
  markRegularGameEntered: () => void;
  markStrangerInteracted: () => void;
  markFestivalInteracted: () => void;
  markSettingsEntered: () => void;
  markSettingsThemeViewed: () => void;
  markMultiplayerEntered: () => void;
  markMultiplayerAddClicked: () => void;
  selectMultiplayerTopic: (topic: MultiplayerTopic) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (step: OnboardingStepIndex) => void;
  exitAndPause: () => void;
  resume: () => void;
  skipTutorial: () => void;
  finishTutorial: () => void;
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({
  userId,
  children,
}: PropsWithChildren<{ userId: string | null | undefined }>) {
  const [loadedUserId, setLoadedUserId] = useState<string | null | undefined>(undefined);
  const [status, setStatus] = useState<OnboardingStatus>('not_eligible');
  const [active, setActive] = useState(false);
  const [step, setStep] = useState<OnboardingStepIndex>(0);
  const [completion, setCompletion] = useState<TutorialCompletionState>(EMPTY_COMPLETION_STATE);
  const [activeMultiplayerTopic, setActiveMultiplayerTopic] = useState<MultiplayerTopic | null>(null);
  const [targetRects, setTargetRects] = useState<Partial<Record<OnboardingTargetId, OnboardingRect>>>({});
  const targetRefs = useRef<Partial<Record<OnboardingTargetId, TargetRef | null>>>({});
  const hydrated = loadedUserId === (userId ?? null);

  useEffect(() => {
    let alive = true;
    const normalizedUserId = userId ?? null;

    if (!normalizedUserId) {
      Promise.resolve().then(() => {
        if (!alive) return;
        setStatus('not_eligible');
        setActive(false);
        setStep(0);
        setCompletion(EMPTY_COMPLETION_STATE);
        setActiveMultiplayerTopic(null);
        setTargetRects({});
        setLoadedUserId(null);
      });
      return () => {
        alive = false;
      };
    }

    void readOnboardingRecord(deviceStore, normalizedUserId).then((record) => {
      if (!alive) return;
      setCompletion(EMPTY_COMPLETION_STATE);
      setActiveMultiplayerTopic(null);
      setTargetRects({});
      if (!record) {
        // Existing users without an onboarding record are safely left untouched.
        setStatus('not_eligible');
        setActive(false);
        setStep(0);
      } else {
        setStatus(record.status);
        setStep(record.step);
        setActive(shouldAutoShowOnboarding(record));
      }
      setLoadedUserId(normalizedUserId);
    });

    return () => {
      alive = false;
    };
  }, [userId]);

  const measureTarget = useCallback((id: OnboardingTargetId) => {
    const node = targetRefs.current[id];
    if (!node?.measureInWindow) return;
    try {
      node.measureInWindow((x, y, width, height) => {
        if (!Number.isFinite(x) || !Number.isFinite(y) || width <= 0 || height <= 0) return;
        setTargetRects((prev) => {
          const current = prev[id];
          if (
            current &&
            Math.abs(current.x - x) < 1 &&
            Math.abs(current.y - y) < 1 &&
            Math.abs(current.width - width) < 1 &&
            Math.abs(current.height - height) < 1
          ) {
            return prev;
          }
          return { ...prev, [id]: { x, y, width, height } };
        });
      });
    } catch {
      // Ignore transient layout measurements during unmount.
    }
  }, []);

  const measureAllTargets = useCallback(() => {
    (Object.keys(targetRefs.current) as OnboardingTargetId[]).forEach((id) => {
      measureTarget(id);
    });
  }, [measureTarget]);

  const registerTarget = useCallback((id: OnboardingTargetId, node: TargetRef | null) => {
    targetRefs.current[id] = node;
    if (!node) {
      setTargetRects((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    requestAnimationFrame(() => measureTarget(id));
  }, [measureTarget]);

  const markRegularGameEntered = useCallback(() => {
    setCompletion((prev) => (prev.enteredRegularGame ? prev : { ...prev, enteredRegularGame: true }));
  }, []);

  const markStrangerInteracted = useCallback(() => {
    setCompletion((prev) => (prev.strangerInteracted ? prev : { ...prev, strangerInteracted: true }));
  }, []);

  const markFestivalInteracted = useCallback(() => {
    setCompletion((prev) => (prev.festivalInteracted ? prev : { ...prev, festivalInteracted: true }));
  }, []);

  const markSettingsEntered = useCallback(() => {
    setCompletion((prev) => (prev.enteredSettings ? prev : { ...prev, enteredSettings: true }));
  }, []);

  const markSettingsThemeViewed = useCallback(() => {
    setCompletion((prev) => (prev.settingsThemeViewed ? prev : { ...prev, settingsThemeViewed: true }));
  }, []);

  const markMultiplayerEntered = useCallback(() => {
    setCompletion((prev) => (prev.enteredMultiplayer ? prev : { ...prev, enteredMultiplayer: true }));
  }, []);

  const markMultiplayerAddClicked = useCallback(() => {
    setCompletion((prev) => (prev.multiplayerAddClicked ? prev : { ...prev, multiplayerAddClicked: true }));
  }, []);

  const selectMultiplayerTopic = useCallback((topic: MultiplayerTopic) => {
    setActiveMultiplayerTopic(topic);
    setCompletion((prev) =>
      prev.exploredMultiplayerTopics.includes(topic)
        ? prev
        : { ...prev, exploredMultiplayerTopics: [...prev.exploredMultiplayerTopics, topic] },
    );
  }, []);

  const canGoNext = useMemo(
    () => isStepActionCompleted(step, completion),
    [completion, step],
  );

  const goToStep = useCallback((target: OnboardingStepIndex) => {
    setStep(clampOnboardingStep(target));
  }, []);

  const nextStep = useCallback(() => {
    if (!canGoNext) return;
    setStep((current) => clampOnboardingStep(Math.min(ONBOARDING_STEP_COUNT - 1, current + 1)));
  }, [canGoNext]);

  const prevStep = useCallback(() => {
    setStep((current) => clampOnboardingStep(Math.max(0, current - 1)));
  }, []);

  const exitAndPause = useCallback(() => {
    setActive(false);
    setStatus('paused');
    if (userId) void saveOnboardingPaused(deviceStore, userId, step);
  }, [step, userId]);

  const resume = useCallback(() => {
    setActive(true);
    setStatus('paused');
  }, []);

  const skipTutorial = useCallback(() => {
    setActive(false);
    setStatus('skipped');
    if (userId) void saveOnboardingSkipped(deviceStore, userId, step);
  }, [step, userId]);

  const finishTutorial = useCallback(() => {
    setActive(false);
    setStatus('completed');
    setStep((ONBOARDING_STEP_COUNT - 1) as OnboardingStepIndex);
    if (userId) void saveOnboardingCompleted(deviceStore, userId);
  }, [userId]);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      hydrated,
      status,
      active,
      paused: !active && status === 'paused',
      step,
      canGoNext,
      completion,
      activeMultiplayerTopic,
      targetRects,
      registerTarget,
      measureTarget,
      measureAllTargets,
      markRegularGameEntered,
      markStrangerInteracted,
      markFestivalInteracted,
      markSettingsEntered,
      markSettingsThemeViewed,
      markMultiplayerEntered,
      markMultiplayerAddClicked,
      selectMultiplayerTopic,
      nextStep,
      prevStep,
      goToStep,
      exitAndPause,
      resume,
      skipTutorial,
      finishTutorial,
    }),
    [
      active,
      activeMultiplayerTopic,
      canGoNext,
      completion,
      exitAndPause,
      finishTutorial,
      goToStep,
      hydrated,
      markFestivalInteracted,
      markMultiplayerAddClicked,
      markMultiplayerEntered,
      markRegularGameEntered,
      markSettingsEntered,
      markSettingsThemeViewed,
      markStrangerInteracted,
      measureAllTargets,
      measureTarget,
      nextStep,
      prevStep,
      registerTarget,
      resume,
      selectMultiplayerTopic,
      skipTutorial,
      status,
      step,
      targetRects,
    ],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding() {
  const value = use(OnboardingContext);
  if (!value) throw new Error('useOnboarding must be used within an OnboardingProvider');
  return value;
}

/**
 * Wraps an existing interactive control so the onboarding spotlight can measure its real bounds.
 */
export function TutorialTarget({
  id,
  style,
  children,
}: {
  id: OnboardingTargetId;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { active, registerTarget, measureTarget } = useOnboarding();
  const ref = useRef<View | null>(null);

  useEffect(() => {
    registerTarget(id, ref.current);
    return () => registerTarget(id, null);
  }, [id, registerTarget]);

  useEffect(() => {
    if (!active) return;
    const t1 = setTimeout(() => measureTarget(id), 80);
    const t2 = setTimeout(() => measureTarget(id), 380);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [active, id, measureTarget]);

  return (
    <View
      ref={ref}
      collapsable={false}
      style={style}
      onLayout={() => {
        if (active) measureTarget(id);
      }}
    >
      {children}
    </View>
  );
}
