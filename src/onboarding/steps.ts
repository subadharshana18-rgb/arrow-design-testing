import { DAILY_BLITZ_THEME_LIST, type DailyBlitzThemeId } from '../game/dailyBlitz';
import type { MultiplayerTopic, OnboardingStepIndex } from './types';

export const TUTORIAL_THEME_1 = DAILY_BLITZ_THEME_LIST[1]; // Stranger Things
export const TUTORIAL_THEME_2 = DAILY_BLITZ_THEME_LIST[0]; // Festival

export type OnboardingStepMeta = {
  index: OnboardingStepIndex;
  shortLabel: string;
  title: string;
  description: string;
  actionHint?: string;
  themeId?: DailyBlitzThemeId;
};

export const ONBOARDING_STEPS: readonly OnboardingStepMeta[] = [
  {
    index: 0,
    shortLabel: 'Welcome',
    title: 'Welcome to The Dual Dart',
    description:
      'Follow the tapping hand through Regular Game, Daily Blitz (Stranger Things & Festival), Settings, and Multiplayer.',
  },
  {
    index: 1,
    shortLabel: 'Regular',
    title: 'Regular Game',
    description:
      'Tap the highlighted Play button to open Level 1. We won’t start a timed match or tap arrows for you.',
    actionHint: 'Tap Play to enter Regular Game.',
  },
  {
    index: 2,
    shortLabel: TUTORIAL_THEME_1.label,
    title: `Daily Blitz · ${TUTORIAL_THEME_1.label}`,
    description: `Follow the tapping hand on the live ${TUTORIAL_THEME_1.label} board — no rewards or daily progress are changed.`,
    actionHint: `Tap a free arrow on the ${TUTORIAL_THEME_1.label} board.`,
    themeId: TUTORIAL_THEME_1.id,
  },
  {
    index: 3,
    shortLabel: TUTORIAL_THEME_2.label,
    title: `Daily Blitz · ${TUTORIAL_THEME_2.label}`,
    description: `Follow the tapping hand on the live ${TUTORIAL_THEME_2.label} board — no rewards or daily progress are changed.`,
    actionHint: `Tap a free arrow on the ${TUTORIAL_THEME_2.label} board.`,
    themeId: TUTORIAL_THEME_2.id,
  },
  {
    index: 4,
    shortLabel: 'Settings',
    title: 'Settings',
    description:
      'Tap Settings in the navigation menu to explore your actual options. Nothing is changed automatically.',
    actionHint: 'Tap the Settings tab to explore.',
  },
  {
    index: 5,
    shortLabel: 'Multiplayer',
    title: 'Multiplayer',
    description:
      'Tap Multiplayer to see 1v1, Two player, and Add Friends live. We never create matches, send invites, or spend coins automatically.',
    actionHint: 'Open Multiplayer to see Add Friends live.',
  },
  {
    index: 6,
    shortLabel: 'Done',
    title: 'You’re ready to play!',
    description:
      'Return Home or jump straight into Regular Game whenever you’re ready.',
  },
] as const;

export const MULTIPLAYER_TOPICS: readonly {
  id: MultiplayerTopic;
  label: string;
  summary: string;
}[] = [
  {
    id: 'find',
    label: 'Find',
    summary:
      'Choose 1v1 (Speed Race) or Two player → Online player to match automatically. Each online match uses a 50-coin entry fee.',
  },
  {
    id: 'invite',
    label: 'Invite',
    summary:
      'In Two player → Room code → New, create a 4-character room code and tap Share invite link (or share a Stream watch link for spectators).',
  },
  {
    id: 'join',
    label: 'Join',
    summary:
      'Enter a friend’s 4-character room code under Room code → Join, or open Stream to watch a live match by code or watch link.',
  },
] as const;
