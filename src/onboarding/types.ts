export const ONBOARDING_STEP_COUNT = 7;

export type OnboardingStepIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type OnboardingStatus = 'not_eligible' | 'pending' | 'paused' | 'completed' | 'skipped';

export type PersistedOnboardingStatus = Exclude<OnboardingStatus, 'not_eligible'>;

export type OnboardingRecord = {
  status: PersistedOnboardingStatus;
  step: OnboardingStepIndex;
  updatedAt: string;
};

export type OnboardingTargetId =
  | 'home-play'
  | 'daily-tab'
  | 'settings-tab'
  | 'multiplayer-button'
  | 'multiplayer-1v1'
  | 'multiplayer-add-friend'
  | 'settings-panel'
  | 'settings-theme';

export type MultiplayerTopic = 'find' | 'invite' | 'join';

export type TutorialCompletionState = {
  enteredRegularGame: boolean;
  strangerInteracted: boolean;
  festivalInteracted: boolean;
  enteredSettings: boolean;
  settingsThemeViewed?: boolean;
  enteredMultiplayer: boolean;
  multiplayerAddClicked?: boolean;
  exploredMultiplayerTopics: MultiplayerTopic[];
};

export type OnboardingRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export const EMPTY_COMPLETION_STATE: TutorialCompletionState = {
  enteredRegularGame: false,
  strangerInteracted: false,
  festivalInteracted: false,
  enteredSettings: false,
  settingsThemeViewed: false,
  enteredMultiplayer: false,
  multiplayerAddClicked: false,
  exploredMultiplayerTopics: [],
};
