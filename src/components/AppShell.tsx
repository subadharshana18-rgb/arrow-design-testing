import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import Constants from 'expo-constants';

import { playSfx, setSuppressDefaultSfx } from '../audio/sfx';
import { AUTH_MESSAGES } from '../auth/accounts';
import { useSession } from '../auth/session';
import { playableCellSize } from '../game/boardLayout';
import { makeBotPlan, type BotPlan } from '../game/bot';
import {
  DUEL_HUMAN_MOVE_SECONDS,
  duelMoveSecondsForUi,
  duelTurnDeadlineForUi,
  isHumanOnlineDuel,
  normalizeWebHumanDuelRoom,
} from '../game/duelClock';
import { resolveBotTurnState as resolveBotDuelTurn } from '../game/botDuel';
import { arrowsAfterErase, freeArrows, withoutArrow } from '../game/engine';
import {
  makeDailyLevel,
  makeLevel,
  soloIsBossLevel,
  soloBeatClockSeconds,
  soloThemeForLevel,
  type SoloTheme,
  SOLO_BOSS_ARROW_COUNT,
  SOLO_LEVEL_COUNT,
} from '../game/generate';
import { makeQuickDuelLevel } from '../game/quickDuel';
import type { Arrow, Level } from '../game/types';
import {
  DAILY_BLITZ_SETTINGS_ORDER,
  DAILY_BLITZ_THEME_LIST,
  dailyBlitzThemeIndex,
  dailyBlitzUnlockMessage,
  isDailyBlitzThemeUnlocked,
  type DailyBlitzThemeId,
} from '../game/dailyBlitz';
import {
  buyEraser,
  canAffordMatch,
  claimDailyGift,
  coinBalance,
  consumeEraser,
  dailyChallengeReward,
  ERASER_PRICE,
  MATCH_ENTRY_COINS,
  patchProgress,
  readProgress,
  recordDailyLogin,
  recordGameClear,
  todayKey,
  useProgress,
  type DailyBlitzThemeChoice,
  type GameClearResult,
  type HolidayTheme,
  type ThemeName,
} from '../progress';
import { matchResultLabel, useOnlineMatchPurse } from '../game/matchPurse';
import { colors, type Seat, type WinReason, MULTIPLAYER_HEARTS, SOLO_HEARTS } from '../theme';
import { ArrowMark } from './ArrowMark';
import { LegalLinks } from './LegalDocument';
import { Board } from './Board';
import { BoardZoom } from './BoardZoom';
import { MatchEntryPrompt } from './MatchEntryPrompt';
import { PathGuideToggle } from './ArrowPathGuides';
import { HeartBreakImpact, HeartMeter } from './HeartMeter';
import { GameBottomBanner, MultiplayerWaitAds, MultiplayerWaitBanner } from './MultiplayerWaitAds';
import { ResultEmoji } from './ResultEmoji';
import { LeaveConfirm } from './LeaveConfirm';
import { StreakEarnedModal, type StreakEarnedInfo } from './StreakEarnedModal';
import { DailyClaimFlow } from './DailyClaimFlow';
import {
  DailyBlitz,
  getDailyBlitzThemeConfig,
  startDailyBlitzThemeAmbient,
  stopAllDailyBlitzAmbients,
  THEME_INSTANT_BG,
} from './DailyBlitz';
import { FriendsModal } from './FriendsModal';
import { ReferModal } from './ReferModal';
import {
  ensureUserSyncedOnServer,
  fetchFriends,
  inviteFriendToMatch,
  qualifyReferralOnServer,
  type FriendEntry,
  type MatchInviteEntry,
} from '../net/social';
import { SeasonalEffects } from './SeasonalEffects';
import { GameChromeIntro, GameStageIntro, useStageAutoZoom, useStageIntroArrows } from './GameStageIntro';
import { SfxPressable as Pressable } from './SfxPressable';
import { SharedDuel } from './SharedDuel';
import { SpeedRace } from './SpeedRace';
import { io, type Socket } from 'socket.io-client';
import { OnboardingProvider, TutorialTarget, useOnboarding } from '../onboarding/context';
import { OnboardingBar, OnboardingGridRowBar, OnboardingPointers, OnboardingWelcomeBanner } from '../onboarding/OnboardingOverlay';
import { TUTORIAL_THEME_1, TUTORIAL_THEME_2 } from '../onboarding/steps';
import { ONBOARDING_STEP_COUNT } from '../onboarding/types';
import { apiBase, SOCKET_OPTIONS } from '../net/server';
import { shareRoomInvite } from '../net/roomInvite';
import { showMultiplayerInterstitialIfDue } from '../ads/showMultiplayerInterstitial';
import { parseWatchCode } from '../net/watchLink';

type ScreenName = 'home' | 'levels' | 'daily' | 'shop' | 'settings' | 'game' | 'multiplayer' | 'duel' | 'race';

/** Native driver is unavailable on web — avoid the RCTAnimation warning. */
const nativeDriver = Platform.OS !== 'web';


/** Shown only on a cleared level — picks a fresh line each pass (avoids the last one). */
const WIN_GREETINGS = [
  'hooray!',
  'awesome!',
  'nice!',
  'clear!',
  'well done!',
  'yes!',
  'great!',
  'you did it!',
  'brilliant!',
  'smooth!',
  'nailed it!',
  'perfect!',
] as const;

function nextWinGreeting(previous: string) {
  if (WIN_GREETINGS.length < 2) return WIN_GREETINGS[0];
  let pick = WIN_GREETINGS[Math.floor(Math.random() * WIN_GREETINGS.length)];
  for (let tries = 0; tries < 6 && pick === previous; tries += 1) {
    pick = WIN_GREETINGS[Math.floor(Math.random() * WIN_GREETINGS.length)];
  }
  return pick;
}

const TABS: ScreenName[] = ['home', 'levels', 'daily', 'shop', 'settings'];
const TAB_ROOTS: ScreenName[] = ['home', 'levels', 'daily', 'shop', 'settings'];
const TAB_LABELS: Partial<Record<ScreenName, string>> = {
  home: 'Home',
  levels: 'Levels',
  daily: 'Daily',
  shop: 'Shop',
  settings: 'Settings',
};
const THEMES: { name: ThemeName; swatch: string; unlock: number }[] = [
  { name: 'paper', swatch: '#F6F3EC', unlock: 1 },
  { name: 'ink', swatch: '#111114', unlock: 3 },
  { name: 'sage', swatch: '#A9C4A6', unlock: 6 },
];
const DAILY_BLITZ_THEME_SWATCHES: Record<
  DailyBlitzThemeId,
  { bg: string; ink: string; rim: string; icon: string; tagline: string }
> = {
  festival: {
    bg: '#7C2D12',
    ink: '#FFF7D6',
    rim: 'rgba(253,186,116,0.48)',
    icon: '🎆',
    tagline: 'Fireworks & crackers',
  },
  'stranger-things': {
    bg: '#2B1018',
    ink: '#F8FAFC',
    rim: 'rgba(252,165,165,0.45)',
    icon: '💡',
    tagline: 'Upside Down lights',
  },
  'egypt-vault': {
    bg: '#3B2B12',
    ink: '#FEF3C7',
    rim: 'rgba(253,230,138,0.45)',
    icon: '🏺',
    tagline: 'Sundial & relics',
  },
  'night-beach': {
    bg: '#082F49',
    ink: '#ECFEFF',
    rim: 'rgba(125,211,252,0.45)',
    icon: '🌊',
    tagline: 'Moonlit tide & pearls',
  },
  'knot-lock': {
    bg: '#2A1E15',
    ink: '#FDE68A',
    rim: 'rgba(252,211,77,0.45)',
    icon: '⚓',
    tagline: 'Rope knots & locks',
  },
  'deep-space': {
    bg: '#0F172A',
    ink: '#E0F2FE',
    rim: 'rgba(186,230,253,0.42)',
    icon: '🪐',
    tagline: 'Beacon & orrery',
  },
  dreamland: {
    bg: '#4A1D61',
    ink: '#FDF2F8',
    rim: 'rgba(251,207,232,0.46)',
    icon: '🦄',
    tagline: 'Fairy glow & clouds',
  },
};

function DailyBlitzThemeCard({
  theme,
  palette,
  selected = false,
  wide = false,
  onPress,
}: {
  theme: (typeof DAILY_BLITZ_THEME_LIST)[number];
  palette: (typeof PALETTE)['paper'];
  selected?: boolean;
  wide?: boolean;
  onPress: () => void;
}) {
  const meta = DAILY_BLITZ_THEME_SWATCHES[theme.id];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${theme.label} Daily Blitz`}
      accessibilityState={{ selected }}
      sfx="option"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: wide ? '22%' : '45%',
        minWidth: wide ? 108 : 132,
        minHeight: 68,
        borderRadius: 18,
        paddingHorizontal: 12,
        paddingVertical: 11,
        backgroundColor: selected ? `${theme.accent}18` : palette.paper,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? theme.accent : palette.soft,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        opacity: pressed ? 0.78 : 1,
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: `${theme.accent}24`,
          borderWidth: 1,
          borderColor: `${theme.accent}5E`,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 18 }}>{meta.icon}</Text>
      </View>
      <Text
        numberOfLines={1}
        style={{
          color: palette.ink,
          fontWeight: '800',
          fontSize: 11.5,
          textAlign: 'center',
        }}
      >
        {theme.label}
      </Text>
    </Pressable>
  );
}
const PALETTE = {
  paper: { paper: '#F6F3EC', ink: '#16161A', mute: '#8D8A82', soft: '#E9E5DA', acc: '#FF5A3C', card: '#FFFDF8' },
  ink: { paper: '#111114', ink: '#F1EFE8', mute: '#77756E', soft: '#26262B', acc: '#FF5A3C', card: '#1A1A1F' },
  sage: { paper: '#E3EBE0', ink: '#1C2B20', mute: '#78897B', soft: '#CFDCCB', acc: '#2F9E6B', card: '#EEF4EC' },
};
const HOLIDAY_PALETTES: Partial<Record<HolidayTheme, (typeof PALETTE)['paper']>> = {
  christmas: {
    paper: '#F4F2E9',
    ink: '#174734',
    mute: '#687C70',
    soft: '#DCE5D8',
    acc: '#B52A32',
    card: '#FFFCF5',
  },
  newYear: {
    paper: '#17182E',
    ink: '#FFF4D6',
    mute: '#B5B1C9',
    soft: '#343553',
    acc: '#F2C14E',
    card: '#22243D',
  },
};

export function AppShell() {
  const { user } = useSession();
  return (
    <OnboardingProvider userId={user?.id}>
      <AppShellInner />
    </OnboardingProvider>
  );
}

function AppShellInner() {
  const progress = useProgress();
  const onboarding = useOnboarding();
  const { width, height } = useWindowDimensions();
  const wide = width >= 768;
  const spacious = width >= 600 && width < 768;
  const palette = useMemo(
    () => HOLIDAY_PALETTES[progress.holidayTheme] ?? PALETTE[progress.theme],
    [progress.holidayTheme, progress.theme],
  );
  const params = useLocalSearchParams<{ tab?: string }>();
  const [screen, setScreen] = useState<ScreenName>(() =>
    params.tab === 'settings' ? 'settings' : 'home',
  );
  const [prev, setPrev] = useState<ScreenName>('levels');
  const [levelNumber, setLevelNumber] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [daily, setDaily] = useState(false);
  const [dailyThemeOverride, setDailyThemeOverride] = useState<DailyBlitzThemeId | null>(null);
  const [mpSubStep, setMpSubStep] = useState<'1v1' | 'friends'>('1v1');
  const visitedMp1v1Ref = useRef(false);
  const visitedMpFriendsRef = useRef(false);
  const [toast, setToast] = useState('');
  const [sheet, setSheet] = useState<'win' | 'lose' | null>(null);
  const [resultStars, setResultStars] = useState(3);
  const [passLine, setPassLine] = useState<string>(WIN_GREETINGS[0]);
  const passLineRef = useRef(passLine);
  passLineRef.current = passLine;
  const [giftOpen, setGiftOpen] = useState(false);
  const dailyFlowPromptedRef = useRef(false);
  const [streakEarned, setStreakEarned] = useState<StreakEarnedInfo | null>(null);
  const [showStreakEarned, setShowStreakEarned] = useState(false);
  const [winRewardCoins, setWinRewardCoins] = useState(0);
  const [exitAsk, setExitAsk] = useState(false);
  const [tabLeaveAsk, setTabLeaveAsk] = useState(false);
  const [hubLeaveAsk, setHubLeaveAsk] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [referOpen, setReferOpen] = useState(false);
  const [liveFriends, setLiveFriends] = useState<FriendEntry[]>([]);
  const [liveMatchInvites, setLiveMatchInvites] = useState<MatchInviteEntry[]>([]);
  const [liveIncomingCount, setLiveIncomingCount] = useState(0);
  const [incomingInvite, setIncomingInvite] = useState<{ code: string; from: string } | null>(null);
  const [duelAutoAction, setDuelAutoAction] = useState<
    | { type: 'create'; inviteFriendId: string; inviteFriendName: string; nonce: number }
    | { type: 'join'; code: string; nonce: number }
    | null
  >(null);

  function queueStreakThenWin(clear: GameClearResult) {
    if (user?.id) void qualifyReferralOnServer(user.id);
    if (clear.streakCredited) {
      setStreakEarned({ streak: clear.streak, weekBonus: clear.weekBonus });
    }
    showWinSheet();
  }

  function showWinSheet() {
    setShowStreakEarned(false);
    setPassLine(nextWinGreeting(passLineRef.current));
    setSheet('win');
  }
  const { user, invite, clearInvite } = useSession();
  const freePlay = user?.role === 'admin' || user?.role === 'super';
  const [maintenance, setMaintenance] = useState<{ enabled: boolean; message: string } | null>(null);
  useEffect(() => {
    recordDailyLogin();
  }, []);
  useEffect(() => {
    let stop = false;
    void fetch(`${apiBase()}/api/status`)
      .then((response) => response.json())
      .then((body) => {
        if (!stop) setMaintenance({ enabled: Boolean(body.maintenance), message: String(body.message || '') });
      })
      .catch(() => undefined);
    if (user?.guest) {
      void fetch(`${apiBase()}/api/announcements?audience=guest`)
        .then((response) => response.json())
        .then((body: { announcements?: { subject?: string; message?: string }[] }) => {
          const firstNotice = body.announcements?.[0];
          if (!stop && firstNotice?.message) showToast(`${firstNotice.subject || 'Notice'}: ${firstNotice.message}`);
        })
        .catch(() => undefined);
    }
    return () => {
      stop = true;
    };
  }, [user?.guest]);
  useEffect(() => {
    if (!invite) return;
    setIncomingInvite(invite);
    playSfx('popup');
    clearInvite();
  }, [invite, clearInvite]);

  useEffect(() => {
    if (!user?.id || (screen !== 'home' && screen !== 'multiplayer' && screen !== 'duel')) return;
    let stop = false;
    let syncedOnce = false;
    const poll = async () => {
      let response = await fetchFriends(user.id);
      if (response.error === 'user_not_found' && !syncedOnce) {
        syncedOnce = true;
        await ensureUserSyncedOnServer(user);
        response = await fetchFriends(user.id);
      }
      if (stop || response.error || !response.data) return;
      setLiveFriends(response.data.friends);
      setLiveIncomingCount(response.data.incoming.length);
      setLiveMatchInvites(response.data.matchInvites ?? []);
    };
    const kickoff = setTimeout(() => {
      void poll();
    }, 0);
    const interval = setInterval(() => {
      void poll();
    }, 12000);
    return () => {
      stop = true;
      clearTimeout(kickoff);
      clearInterval(interval);
    };
  }, [screen, user]);

  const liveOnlineFriends = useMemo(
    () => liveFriends.filter((friend) => friend.online),
    [liveFriends],
  );
  const liveRequestBadge = liveIncomingCount + liveMatchInvites.length;

  function handleChallengeFriend(friend: FriendEntry) {
    if (!canAffordMatch(coinBalance())) {
      showToast(`You need ${MATCH_ENTRY_COINS} coins to play online.`);
      return;
    }
    setFriendsOpen(false);
    setPrev(screen === 'duel' ? prev : screen);
    setDuelAutoAction({
      type: 'create',
      inviteFriendId: friend.id,
      inviteFriendName: friend.name,
      nonce: Date.now(),
    });
    setScreen('duel');
    slide.setValue(0);
    fade.setValue(1);
  }

  function joinInviteRoom(code: string) {
    if (!canAffordMatch(coinBalance())) {
      showToast(`You need ${MATCH_ENTRY_COINS} coins to play online.`);
      return;
    }
    const targetCode = code.trim().toUpperCase();
    setIncomingInvite(null);
    setFriendsOpen(false);
    setPrev(screen === 'duel' ? prev : screen);
    setDuelAutoAction({ type: 'join', code: targetCode, nonce: Date.now() });
    setScreen('duel');
    slide.setValue(0);
    fade.setValue(1);
  }

  function acceptIncomingInvite() {
    if (!incomingInvite) return;
    joinInviteRoom(incomingInvite.code);
  }

  const incomingInviteModal = (
    <Modal
      visible={incomingInvite != null}
      transparent
      animationType="fade"
      onRequestClose={() => setIncomingInvite(null)}
    >
      <View style={[styles.veil, styles.veilCenter]}>
        <View style={[styles.leaveCard, { backgroundColor: palette.card }]}>
          <Text style={{ fontSize: 38, textAlign: 'center' }}>⚔️</Text>
          <Text style={{ color: palette.ink, fontWeight: '900', fontSize: 22, textAlign: 'center' }}>
            Match Invite
          </Text>
          <Text style={{ color: palette.mute, fontWeight: '700', fontSize: 15, textAlign: 'center' }}>
            {incomingInvite?.from} invited you to play!
          </Text>
          <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 13, textAlign: 'center' }}>
            Room {incomingInvite?.code} · {MATCH_ENTRY_COINS} coins entry
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={acceptIncomingInvite}
            style={[styles.cta, { backgroundColor: '#10B981' }]}
          >
            <Text style={[styles.ctaText, { color: '#fff' }]}>Accept &amp; Play</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            sfx="option"
            onPress={() => setIncomingInvite(null)}
            style={[styles.cta, { backgroundColor: palette.soft }]}
          >
            <Text style={[styles.ctaText, { color: palette.ink }]}>Decline</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
  const slide = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const screenTransitionRef = useRef(false);
  const transitionSafetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pill = useRef(new Animated.Value(0)).current;
  const navY = useRef(new Animated.Value(0)).current;
  const toastY = useRef(new Animated.Value(-80)).current;
  const [navW, setNavW] = useState(0);

  function showToast(message: string) {
    setToast(message);
    toastY.setValue(-80);
    Animated.spring(toastY, { toValue: 0, useNativeDriver: nativeDriver, speed: 16, bounciness: 7 }).start();
    setTimeout(() => {
      Animated.timing(toastY, { toValue: -80, duration: 280, useNativeDriver: nativeDriver }).start();
    }, 2200);
  }

  function safeMultiplayerBackTarget(): ScreenName {
    return prev === 'multiplayer' || prev === 'race' || prev === 'duel' || prev === 'game' ? 'home' : prev;
  }

  function leaveMultiplayer() {
    clearTransitionLock();
    fade.stopAnimation();
    slide.stopAnimation();
    setHubLeaveAsk(false);
    setFriendsOpen(false);
    setScreen(safeMultiplayerBackTarget());
    slide.setValue(0);
    fade.setValue(1);
  }

  function leaveGameInstant(target: ScreenName) {
    clearTransitionLock();
    fade.stopAnimation();
    slide.stopAnimation();
    setScreen(target);
    slide.setValue(0);
    fade.setValue(1);
  }

  function leaveTutorialToHome() {
    clearTransitionLock();
    fade.stopAnimation();
    slide.stopAnimation();
    setFriendsOpen(false);
    setReferOpen(false);
    setExitAsk(false);
    setTabLeaveAsk(false);
    setHubLeaveAsk(false);
    onboarding.skipTutorial();
    setScreen('home');
    slide.setValue(0);
    fade.setValue(1);
  }

  function clearTransitionLock() {
    if (transitionSafetyRef.current) {
      clearTimeout(transitionSafetyRef.current);
      transitionSafetyRef.current = null;
    }
    screenTransitionRef.current = false;
  }

  function go(next: ScreenName, dir = 1) {
    if (next === 'settings' && onboarding.active && onboarding.step === 4) {
      onboarding.markSettingsEntered();
    }
    if (next === screen) return;
    if (screenTransitionRef.current) {
      clearTransitionLock();
      fade.stopAnimation();
      slide.stopAnimation();
    }
    screenTransitionRef.current = true;
    transitionSafetyRef.current = setTimeout(clearTransitionLock, 520);
    Animated.timing(fade, { toValue: 0, duration: 110, useNativeDriver: nativeDriver }).start(({ finished }) => {
      if (!finished) {
        clearTransitionLock();
        return;
      }
      setScreen(next);
      slide.setValue(dir * 32);
      fade.setValue(0);
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 240, useNativeDriver: nativeDriver }),
        Animated.spring(slide, { toValue: 0, useNativeDriver: nativeDriver, speed: 18, bounciness: 5 }),
      ]).start(() => {
        clearTransitionLock();
      });
    });
  }

  useEffect(() => {
    if (!TAB_ROOTS.includes(screen)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'home') {
        if (exitAsk) {
          setExitAsk(false);
          return true;
        }
        setExitAsk(true);
        return true;
      }
      if (tabLeaveAsk) {
        setTabLeaveAsk(false);
        return true;
      }
      setTabLeaveAsk(true);
      return true;
    });
    return () => sub.remove();
  }, [screen, exitAsk, tabLeaveAsk]);

  useEffect(() => {
    if (screen !== 'multiplayer') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (hubLeaveAsk) {
        setHubLeaveAsk(false);
        return true;
      }
      setHubLeaveAsk(true);
      return true;
    });
    return () => sub.remove();
  }, [screen, hubLeaveAsk]);

  useEffect(() => {
    const index = TABS.indexOf(screen);
    if (index >= 0) {
      Animated.spring(pill, { toValue: index, useNativeDriver: nativeDriver, speed: 16, bounciness: 8 }).start();
    }
    const onboardingThemeView =
      onboarding.active && (onboarding.step === 2 || onboarding.step === 3);
    Animated.spring(navY, {
      toValue:
        onboardingThemeView || screen === 'game' || screen === 'multiplayer' || screen === 'duel' || screen === 'race'
          ? 140
          : 0,
      useNativeDriver: nativeDriver,
      speed: 14,
      bounciness: 4,
    }).start();
  }, [navY, onboarding.active, onboarding.step, pill, screen]);

  useEffect(() => {
    if (!onboarding.hydrated || onboarding.active) return;
    if (screen !== 'home' || dailyFlowPromptedRef.current) return;
    const timer = setTimeout(() => {
      if (dailyFlowPromptedRef.current || onboarding.active) return;
      dailyFlowPromptedRef.current = true;
      const current = readProgress();
      const today = todayKey();
      if (current.claimed !== today || !current.dailyDone.includes(today)) setGiftOpen(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [onboarding.active, onboarding.hydrated, progress.claimed, progress.dailyDone, screen]);

  useEffect(() => {
    if (!onboarding.active) return;
    const timer = setTimeout(() => {
      if (onboarding.step === 0 && screen !== 'home') {
        setScreen('home');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 1 && !onboarding.completion.enteredRegularGame && screen !== 'home') {
        setScreen('home');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 1 && onboarding.completion.enteredRegularGame && (screen !== 'game' || daily)) {
        setDaily(false);
        setScreen('game');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 4 && !onboarding.completion.enteredSettings && screen === 'game') {
        setScreen('home');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 4 && onboarding.completion.enteredSettings && screen !== 'settings' && !(screen === 'game' && daily)) {
        setScreen('settings');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 5 && !onboarding.completion.enteredMultiplayer && screen !== 'home') {
        setScreen('home');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 5 && onboarding.completion.enteredMultiplayer && screen !== 'multiplayer' && screen !== 'race') {
        setScreen('multiplayer');
        slide.setValue(0);
        fade.setValue(1);
      } else if (onboarding.step === 6 && screen !== 'multiplayer') {
        setScreen('multiplayer');
        slide.setValue(0);
        fade.setValue(1);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [
    daily,
    fade,
    onboarding.active,
    onboarding.completion.enteredMultiplayer,
    onboarding.completion.enteredRegularGame,
    onboarding.completion.enteredSettings,
    onboarding.step,
    screen,
    slide,
  ]);

  useEffect(() => {
    if (sheet !== 'win' || !daily || streakEarned) return;
    const timer = setTimeout(() => {
      setSheet(null);
      go('daily', -1);
    }, 2000);
    return () => clearTimeout(timer);
  }, [sheet, daily, streakEarned]);

  function play(level: number, isDaily = false, themeOverride: DailyBlitzThemeId | null = null) {
    clearTransitionLock();
    fade.stopAnimation();
    slide.stopAnimation();
    const unlocked = readProgress().lv;
    if (!isDaily && !freePlay && level > unlocked) {
      showToast(`Finish level ${unlocked} first`);
      return;
    }
    setPrev(screen === 'game' ? prev : screen);
    setLevelNumber(level);
    setDaily(isDaily);
    setDailyThemeOverride(isDaily ? themeOverride : null);
    setAttempt((current) => current + 1);
    setShowStreakEarned(false);
    setStreakEarned(null);
    setSheet(null);
    setResultStars(3);
    if (screen !== 'game') {
      slide.setValue(0);
      if (isDaily) {
        fade.setValue(1);
        setScreen('game');
      } else {
        fade.setValue(0);
        setScreen('game');
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: nativeDriver }).start();
      }
    } else {
      fade.setValue(1);
      slide.setValue(0);
    }
    if (!isDaily && onboarding.active && (onboarding.step === 0 || onboarding.step === 1)) {
      onboarding.markRegularGameEntered();
      if (onboarding.step === 0) onboarding.goToStep(1);
    }
  }

  /** After a clear, always open the next level (unlock first if needed). */
  function advanceAfterWin() {
    if (onboarding.active && !daily && (onboarding.step === 1 || levelNumber === 1)) {
      // Never advance into Level 2 during onboarding — jump straight to Daily Blitz: Stranger Things.
      setShowStreakEarned(false);
      setStreakEarned(null);
      setSheet(null);
      onboarding.markRegularGameEntered();
      onboarding.goToStep(2);
      return;
    }
    if (streakEarned) {
      setSheet(null);
      setShowStreakEarned(true);
      return;
    }
    continueAfterWin();
  }

  function continueAfterWin() {
    setShowStreakEarned(false);
    setStreakEarned(null);
    if (daily) {
      setSheet(null);
      go('daily', -1);
      return;
    }
    if (onboarding.active && (onboarding.step === 1 || levelNumber === 1)) {
      // After clearing the Regular Game tutorial level, advance straight into Daily Blitz: Stranger Things.
      setSheet(null);
      onboarding.markRegularGameEntered();
      onboarding.goToStep(2);
      return;
    }
    if (levelNumber >= SOLO_LEVEL_COUNT) {
      setSheet(null);
      go('levels', -1);
      return;
    }
    const target = levelNumber + 1;
    const unlocked = readProgress().lv;
    if (target > unlocked) {
      patchProgress({ lv: Math.min(SOLO_LEVEL_COUNT + 1, target) });
    }
    setSheet(null);
    setPrev(screen === 'game' ? prev : screen);
    setLevelNumber(target);
    setDaily(false);
    setAttempt((current) => current + 1);
    if (screen !== 'game') go('game', 1);
  }

  function playDuel() {
    if (onboarding.active && onboarding.step === 5) {
      visitedMp1v1Ref.current = false;
      visitedMpFriendsRef.current = false;
      setMpSubStep('1v1');
      onboarding.markMultiplayerEntered();
    }
    setPrev(screen === 'multiplayer' || screen === 'duel' || screen === 'race' ? prev : screen);
    go('multiplayer', 1);
  }

  function closeFriendsModal() {
    setFriendsOpen(false);
    if (onboarding.active && onboarding.step === 5 && visitedMpFriendsRef.current) {
      visitedMpFriendsRef.current = false;
      onboarding.goToStep(6);
    }
  }

  useEffect(() => {
    if (!onboarding.active || onboarding.step !== 5 || !friendsOpen || !visitedMpFriendsRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      visitedMpFriendsRef.current = false;
      setFriendsOpen(false);
      onboarding.goToStep(6);
    }, 3000);
    return () => clearTimeout(timer);
  }, [friendsOpen, onboarding]);

  useEffect(() => {
    if (!onboarding.active || onboarding.step !== 5 || screen !== 'settings') return;
    const timer = setTimeout(() => {
      setScreen('home');
      slide.setValue(0);
      fade.setValue(1);
    }, 0);
    return () => clearTimeout(timer);
  }, [fade, onboarding.active, onboarding.step, screen, slide]);

  const onboardingThemePreview = onboarding.active
    ? onboarding.step === 2
      ? {
          themeId: TUTORIAL_THEME_1.id, // Stranger Things
          showHand: !onboarding.completion.strangerInteracted,
          onInteract: onboarding.markStrangerInteracted,
          onBoardClear: () => {
            onboarding.markStrangerInteracted();
            onboarding.goToStep(3);
          },
        }
      : onboarding.step === 3
        ? {
            themeId: TUTORIAL_THEME_2.id, // Festival
            showHand: !onboarding.completion.festivalInteracted,
            onInteract: onboarding.markFestivalInteracted,
            onBoardClear: () => {
              onboarding.markFestivalInteracted();
              onboarding.goToStep(4);
            },
          }
        : null
    : null;

  const onboardingResumeBanner =
    onboarding.paused && screen === 'home' ? (
      <View
        style={{
          marginHorizontal: 18,
          marginTop: 8,
          marginBottom: 4,
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 16,
          backgroundColor: palette.ink,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Text style={{ color: palette.paper, fontWeight: '800', fontSize: 13, flex: 1 }}>
          Tutorial paused · Step {onboarding.step + 1} of {ONBOARDING_STEP_COUNT}
        </Text>
        <Pressable accessibilityRole="button" onPress={onboarding.resume} style={{ backgroundColor: palette.acc, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Resume</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onboarding.skipTutorial} hitSlop={8}>
          <Text style={{ color: palette.paper, opacity: 0.78, fontWeight: '700', fontSize: 12 }}>Skip</Text>
        </Pressable>
      </View>
    ) : null;

  const showTutorialBarOnTop = width < 768 || height < 520 || Platform.OS !== 'web';
  const showTutorialInlineNextToGrid =
    !showTutorialBarOnTop &&
    onboarding.active &&
    onboarding.step !== 6 &&
    screen === 'game' &&
    !daily &&
    !onboardingThemePreview;
  const onboardingBarNode = (
    <OnboardingBar
      currentScreen={screen}
      isDailyGame={daily}
      placement={showTutorialBarOnTop ? 'top' : 'bottom'}
      pauseAuto={friendsOpen}
      multiplayerSubStep={mpSubStep}
      onMultiplayerSubStepChange={setMpSubStep}
      onAutoEnter1v1={() => {
        visitedMp1v1Ref.current = true;
        go('race', 1);
      }}
      onAutoExit1v1={() => {
        visitedMp1v1Ref.current = false;
        setMpSubStep('friends');
        go('multiplayer', -1);
      }}
      onAutoOpenFriends={() => {
        visitedMpFriendsRef.current = true;
        setFriendsOpen(true);
      }}
      onExitToHome={leaveTutorialToHome}
      onFinishHome={() => {
        onboarding.finishTutorial();
        if (screen !== 'multiplayer') {
          setScreen('multiplayer');
          slide.setValue(0);
          fade.setValue(1);
        }
      }}
      onStartPlaying={() => {
        onboarding.finishTutorial();
        const currentLv = readProgress().lv;
        if (currentLv < 2) {
          patchProgress({ lv: 2 });
        }
        const target = Math.max(2, Math.min(currentLv, SOLO_LEVEL_COUNT));
        play(target, false);
      }}
    />
  );

  const onboardingPointersNode = (
    <OnboardingPointers currentScreen={screen} isDailyGame={daily} multiplayerSubStep={mpSubStep} />
  );

  const slot = navW > 0 ? (navW - 14) / TABS.length : 0;
  const shellWidth = wide ? Math.min(width - 48, 1120) : width;
  const stage = onboardingThemePreview ? (
    <DailyBlitz
      key={`tutorial-blitz-${onboarding.step}-${onboardingThemePreview.themeId}`}
      palette={palette}
      wide={width >= 1080}
      previewThemeId={onboardingThemePreview.themeId}
      tutorialMode
      showTutorialHand={onboardingThemePreview.showHand}
      onTutorialInteract={onboardingThemePreview.onInteract}
      onTutorialBoardClear={onboardingThemePreview.onBoardClear}
      onBack={leaveTutorialToHome}
      onComplete={() => 0}
      onContinue={onboarding.nextStep}
    />
  ) : (
    <>
      {onboardingResumeBanner}
      {screen === 'home' ? (
        <Home
          palette={palette}
          wide={wide}
          spacious={spacious}
          progress={progress}
          onlineFriendCount={liveOnlineFriends.length}
          pendingSocialCount={liveRequestBadge}
          onPlay={() => play(Math.min(progress.lv, SOLO_LEVEL_COUNT))}
          onDaily={() => go('daily', 1)}
          onGift={() => setGiftOpen(true)}
          onRace={playDuel}
          onFriends={() => setFriendsOpen(true)}
          onRefer={() => setReferOpen(true)}
        />
      ) : null}
      {screen === 'levels' ? (
        <Levels
          palette={palette}
          wide={wide}
          progress={progress}
          onPlay={play}
          onLocked={() => showToast(`Finish level ${progress.lv} first`)}
        />
      ) : null}
      {screen === 'daily' ? (
        <Daily
          palette={palette}
          wide={wide}
          progress={progress}
          onPlay={() => play(9, true)}
          onPlayTheme={(themeId) => {
            if (
              !isDailyBlitzThemeUnlocked(
                themeId,
                progress.lv,
                progress.multiplayerCompletedMatches,
              )
            ) {
              showToast(
                dailyBlitzUnlockMessage(
                  themeId,
                  progress.lv,
                  progress.multiplayerCompletedMatches,
                ),
              );
              return;
            }
            play(9, true, themeId);
          }}
        />
      ) : null}
      {screen === 'shop' ? <Shop palette={palette} wide={wide} progress={progress} onToast={showToast} onRefer={() => setReferOpen(true)} /> : null}
      {screen === 'settings' ? (
        <Settings
          palette={palette}
          wide={wide}
          progress={progress}
          onToast={showToast}
        />
      ) : null}
      {screen === 'game' && daily ? (
        <DailyBlitz
          key={`daily-blitz-${attempt}-${dailyThemeOverride ?? progress.dailyBlitzTheme ?? 'auto'}`}
          palette={palette}
          wide={width >= 1080}
          previewThemeId={
            dailyThemeOverride ??
            (progress.dailyBlitzTheme &&
            progress.dailyBlitzTheme !== 'auto' &&
            progress.dailyBlitzTheme !== 'off'
              ? progress.dailyBlitzTheme
              : undefined)
          }
          onBack={() => leaveGameInstant(prev === 'game' ? 'daily' : prev)}
          onComplete={(result) => {
            const reward = dailyChallengeReward(readProgress(), new Date(), result.coinsEarned);
            if (!reward) return 0;
            patchProgress({
              coins: coinBalance() + reward.coinsEarned,
              daily: reward.daily,
              dailyDone: reward.dailyDone,
              hints: reward.hints,
            });
            const clear = recordGameClear();
            if (user?.id) void qualifyReferralOnServer(user.id);
            if (clear.weekBonus > 0) showToast(`+${clear.weekBonus} coins`);
            if (clear.streakCredited) {
              setStreakEarned({ streak: clear.streak, weekBonus: clear.weekBonus });
            }
            return reward.coinsEarned;
          }}
          onContinue={() => {
            if (streakEarned) {
              setShowStreakEarned(true);
              return;
            }
            setStreakEarned(null);
            go('daily', -1);
          }}
        />
      ) : null}
      {screen === 'game' && !daily ? (
        <Game
          key={`${daily ? 'd' : 'l'}-${levelNumber}-${attempt}`}
          palette={palette}
          wide={width >= 1080}
          levelNumber={levelNumber}
          daily={daily}
          attempt={attempt}
          worldTheme={progress.worldTheme}
          tutorialMode={onboarding.active}
          hints={progress.hints}
          erasers={progress.erasers}
          inlineTutorialBar={
            showTutorialInlineNextToGrid ? (
              <OnboardingGridRowBar
                currentScreen={screen}
                isDailyGame={daily}
                onExitToHome={leaveTutorialToHome}
              />
            ) : null
          }
          onBack={() =>
            onboarding.active
              ? leaveTutorialToHome()
              : leaveGameInstant(prev === 'game' ? 'levels' : prev)
          }
          onHint={() => {
            if (progress.hints < 1) showToast('💡 0');
            else patchProgress({ hints: progress.hints - 1 });
          }}
          onBuyEraser={() => {
            if (!buyEraser()) {
              showToast('Not enough coins');
              return false;
            }
            showToast(`Eraser bought · ${ERASER_PRICE} coins`);
            return true;
          }}
          onUseEraser={consumeEraser}
          onWin={(stars) => {
            setResultStars(stars);
            const dailyReward = daily ? dailyChallengeReward(progress) : null;
            const rewardCoins = daily ? dailyReward?.coinsEarned ?? 0 : 10 * stars;
            setWinRewardCoins(rewardCoins);
            const starsMap = {
              ...progress.stars,
              [String(levelNumber)]: Math.max(progress.stars[String(levelNumber)] || 0, stars),
            };
            const winPatch: Parameters<typeof patchProgress>[0] = {
              coins: coinBalance() + rewardCoins,
              stars: starsMap,
            };
            if (!daily && levelNumber >= 1 && levelNumber <= SOLO_LEVEL_COUNT) {
              winPatch.lv = Math.max(progress.lv, Math.min(SOLO_LEVEL_COUNT + 1, levelNumber + 1));
            }
            if (dailyReward) {
              winPatch.daily = dailyReward.daily;
              winPatch.hints = dailyReward.hints;
              winPatch.dailyDone = dailyReward.dailyDone;
            }
            patchProgress(winPatch);
            const clear = recordGameClear();
            if (user?.id) void qualifyReferralOnServer(user.id);
            if (clear.weekBonus > 0) showToast(`+${clear.weekBonus} coins`);
            queueStreakThenWin(clear);
          }}
          onLose={() => {
            setShowStreakEarned(false);
            setSheet('lose');
          }}
        />
      ) : null}
      {screen === 'multiplayer' ? (
        <View style={[styles.pad, { flex: 1, justifyContent: 'flex-start' }]}>
          <View style={styles.bar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              onPress={() => setHubLeaveAsk(true)}
              style={[styles.chip, { backgroundColor: palette.soft }]}
            >
              <Text style={[styles.chipText, { color: palette.ink }]}>←</Text>
            </Pressable>
            <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 22, flex: 1, textAlign: 'center' }}>Multiplayer</Text>
            <View style={{ width: 44 }} />
          </View>
          <Text style={{ color: palette.mute, fontWeight: '700', textAlign: 'center', marginBottom: 18 }}>
            Choose how you want to compete
          </Text>
          <TutorialTarget id="multiplayer-1v1" style={{ marginBottom: 12 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (onboarding.active && onboarding.step === 5 && mpSubStep === '1v1') {
                  visitedMp1v1Ref.current = true;
                }
                go('race', 1);
              }}
              style={[styles.cta, { backgroundColor: palette.acc }]}
            >
              <Text style={[styles.ctaText, { color: '#fff' }]}>⚡ 1v1</Text>
              <Text style={{ color: '#fff', fontWeight: '600', marginTop: 4 }}>Clear your own board as fast as you can</Text>
            </Pressable>
          </TutorialTarget>
          <TutorialTarget id="multiplayer-add-friend">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add Friend"
              sfx="option"
              onPress={() => {
                if (onboarding.active && onboarding.step === 5 && mpSubStep === 'friends') {
                  visitedMpFriendsRef.current = true;
                }
                setFriendsOpen(true);
              }}
              style={[
                styles.cta,
                {
                  backgroundColor: palette.card,
                  borderWidth: liveRequestBadge > 0 ? 1.5 : 1,
                  borderColor: liveRequestBadge > 0 ? '#EF4444' : palette.soft,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                },
              ]}
            >
              <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(47,107,255,0.14)', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                <SocialIcon name="userPlus" color="#2F6BFF" size={18} />
                {liveRequestBadge > 0 ? (
                  <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 99, backgroundColor: '#EF4444', paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: palette.card }}>
                    <Text style={{ color: '#fff', fontSize: 9, fontWeight: '900' }}>{liveRequestBadge > 9 ? '9+' : liveRequestBadge}</Text>
                  </View>
                ) : liveOnlineFriends.length > 0 ? (
                  <View style={{ position: 'absolute', right: -1, bottom: -1, width: 10, height: 10, borderRadius: 99, backgroundColor: '#10B981', borderWidth: 2, borderColor: palette.card }} />
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-start' }}>
                <Text style={[styles.ctaText, { color: palette.ink }]}>Add Friend</Text>
                <Text style={{ color: liveRequestBadge > 0 ? '#EF4444' : liveOnlineFriends.length > 0 ? '#059669' : palette.mute, fontWeight: '600', fontSize: 12.5 }}>
                  {liveRequestBadge > 0
                    ? `${liveRequestBadge} new request${liveRequestBadge === 1 ? '' : 's'}`
                    : liveOnlineFriends.length > 0
                      ? `${liveOnlineFriends.length} online · invite to play`
                      : 'Find friends and invite them to play'}
                </Text>
              </View>
            </Pressable>
          </TutorialTarget>
        </View>
      ) : null}
      {screen === 'duel' ? (
        <Duel
          palette={palette}
          autoAction={duelAutoAction}
          onAutoActionHandled={() => setDuelAutoAction(null)}
          onBack={() => go(prev, -1)}
          onOpenFriends={() => setFriendsOpen(true)}
          onlineFriendCount={liveOnlineFriends.length}
          pendingSocialCount={liveRequestBadge}
        />
      ) : null}
      {screen === 'race' ? (
        <SpeedRace
          palette={palette}
          tutorialMode={onboarding.active}
          onTutorialSkip={leaveTutorialToHome}
          onBack={() => {
            if (onboarding.active && onboarding.step === 5 && visitedMp1v1Ref.current) {
              visitedMp1v1Ref.current = false;
              setMpSubStep('friends');
            }
            go('multiplayer', -1);
          }}
        />
      ) : null}
    </>
  );

  if (maintenance?.enabled && !freePlay) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0f172a', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        <Text style={{ color: '#f8fafc', fontSize: 32, fontWeight: '800' }}>Maintenance</Text>
        <Text style={{ color: '#cbd5e1', fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 12 }}>{maintenance.message}</Text>
      </View>
    );
  }

  if (wide) {
    const canvas =
      progress.holidayTheme !== 'off'
        ? palette.paper
        : progress.theme === 'ink'
          ? '#0C0C0F'
          : progress.theme === 'sage'
            ? '#D5E2D2'
            : '#E6E0D4';
    const player =
      user?.guest && !user.nameChange ? `Guest ${user.id}` : user ? user.nameChange || user.name : 'Player';
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: canvas }} edges={['top', 'bottom']}>
      {showTutorialBarOnTop ? onboardingBarNode : <OnboardingWelcomeBanner />}
      <View style={{ flex: 1, width: '100%', position: 'relative' }}>
      <View style={[desk.page, { backgroundColor: canvas }]}>
        <View style={[desk.side, { backgroundColor: palette.paper, borderRightColor: palette.soft }]}>
          <View style={{ gap: 22 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Dual Dart: Multiplayer Arrow" onPress={() => go('home', -1)} style={desk.brand}>
              <ArrowMark size={46} color={palette.ink} accent={palette.acc} />
              <Text numberOfLines={2} style={{ color: palette.ink, fontWeight: '800', fontSize: 15, flex: 1 }}>Dual Dart: Multiplayer Arrow</Text>
            </Pressable>
            <View style={{ gap: 6 }}>
              {TABS.map((tab) => {
                const on = screen === tab;
                const item = (
                  <Pressable
                    key={tab}
                    accessibilityRole="button"
                    accessibilityLabel={TAB_LABELS[tab]}
                    sfx="option"
                    onPress={() => go(tab, TABS.indexOf(tab) >= TABS.indexOf(screen) ? 1 : -1)}
                    style={[desk.navItem, { backgroundColor: on ? palette.ink : 'transparent' }]}
                  >
                    <NavIcon name={tab} color={on ? palette.paper : palette.mute} />
                    <Text style={{ color: on ? palette.paper : palette.ink, fontWeight: '800', fontSize: 15 }}>{TAB_LABELS[tab]}</Text>
                  </Pressable>
                );
                if (tab === 'settings') {
                  return (
                    <TutorialTarget key={tab} id="settings-tab">
                      {item}
                    </TutorialTarget>
                  );
                }
                return item;
              })}
            </View>
          </View>
          <View style={{ gap: 4 }}>
            <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 16 }} numberOfLines={1}>{player}</Text>
            <Text style={{ color: palette.mute, fontWeight: '700' }}>Level {progress.lv} · {progress.coins} coins</Text>
          </View>
        </View>
        <View style={desk.main}>
          <Animated.View style={[styles.screen, { opacity: fade, transform: [{ translateX: slide }] }]}>
            {stage}
            <SeasonalEffects theme={progress.holidayTheme} />
          </Animated.View>
          {toast ? (
            <Animated.View style={[styles.toast, { backgroundColor: palette.ink, transform: [{ translateY: toastY }] }]}>
              <Text style={[styles.toastText, { color: palette.paper }]}>{toast}</Text>
            </Animated.View>
          ) : null}
          <ResultSheet
            sheet={sheet}
            daily={daily}
            levelNumber={levelNumber}
            resultStars={resultStars}
            passLine={passLine}
            coinsEarned={winRewardCoins}
            palette={palette}
            wide
            streakPending={Boolean(streakEarned)}
            tutorialNextLabel={onboarding.active && !daily && (onboarding.step === 1 || levelNumber === 1) ? 'Next: Stranger Things' : undefined}
            onWinNext={advanceAfterWin}
            onRestart={() => play(levelNumber, daily)}
          />
          <StreakEarnedModal
            info={showStreakEarned ? streakEarned : null}
            blocking
            cardColor={palette.card}
            paperColor={palette.paper}
            inkColor={palette.ink}
            muteColor={palette.mute}
            accentColor={palette.acc}
            onDismiss={continueAfterWin}
          />
          <DailyClaimFlow
            visible={giftOpen}
            claimAvailable={progress.claimed !== todayKey()}
            challengeComplete={progress.dailyDone.includes(todayKey())}
            palette={palette}
            onClaim={claimDailyGift}
            onPlayChallenge={() => {
              setGiftOpen(false);
              play(9, true);
            }}
            onDismiss={() => setGiftOpen(false)}
          />
          <LeaveConfirm
            visible={exitAsk}
            title={onboarding.active ? 'Do you want to skip?' : 'Do you want to leave?'}
            leaveLabel={onboarding.active ? 'Skip' : 'Leave'}
            cardColor={palette.card}
            inkColor={palette.ink}
            softColor={palette.soft}
            detail={
              onboarding.active
                ? 'Skip the tutorial and go to Home.'
                : 'This will close the app.'
            }
            onLeave={() => {
              setExitAsk(false);
              if (onboarding.active) leaveTutorialToHome();
              else BackHandler.exitApp();
            }}
            onCancel={() => setExitAsk(false)}
          />
          <LeaveConfirm
            visible={tabLeaveAsk}
            title={onboarding.active ? 'Do you want to skip?' : 'Do you want to leave?'}
            leaveLabel={onboarding.active ? 'Skip' : 'Leave'}
            cardColor={palette.card}
            inkColor={palette.ink}
            softColor={palette.soft}
            detail={
              onboarding.active
                ? 'Skip the tutorial and go to Home.'
                : 'Return to the home screen.'
            }
            onLeave={() => {
              setTabLeaveAsk(false);
              if (onboarding.active) leaveTutorialToHome();
              else go('home', -1);
            }}
            onCancel={() => setTabLeaveAsk(false)}
          />
          <LeaveConfirm
            visible={hubLeaveAsk}
            title={onboarding.active ? 'Do you want to skip?' : 'Do you want to leave?'}
            leaveLabel={onboarding.active ? 'Skip' : 'Leave'}
            cardColor={palette.card}
            inkColor={palette.ink}
            softColor={palette.soft}
            detail={
              onboarding.active
                ? 'Skip the tutorial and go to Home.'
                : undefined
            }
            onLeave={() => {
              if (onboarding.active) leaveTutorialToHome();
              else leaveMultiplayer();
            }}
            onCancel={() => setHubLeaveAsk(false)}
          />
          <FriendsModal
            visible={friendsOpen}
            userId={user?.id}
            user={user}
            palette={palette}
            onClose={closeFriendsModal}
            onToast={showToast}
            onChallengeFriend={handleChallengeFriend}
            onAcceptMatchInvite={(inv) => joinInviteRoom(inv.code)}
            onSummaryChange={(snap) => {
              setLiveFriends(snap.friends);
              setLiveIncomingCount(snap.incomingCount);
              setLiveMatchInvites(snap.matchInvites);
            }}
            onOpenRefer={() => {
              setFriendsOpen(false);
              setReferOpen(true);
            }}
          />
          {incomingInviteModal}
          <ReferModal
            visible={referOpen}
            userId={user?.id}
            user={user}
            palette={palette}
            onClose={() => setReferOpen(false)}
            onToast={showToast}
            onOpenFriends={() => {
              setReferOpen(false);
              setFriendsOpen(true);
            }}
          />
        </View>
      </View>
      {onboardingPointersNode}
      </View>
      {showTutorialBarOnTop || showTutorialInlineNextToGrid ? null : onboardingBarNode}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: palette.paper }]} edges={['top', 'bottom']}>
      {showTutorialBarOnTop ? onboardingBarNode : null}
      <View style={{ flex: 1, width: '100%', alignItems: 'center', position: 'relative' }}>
      <View style={[styles.device, { width: shellWidth, backgroundColor: palette.paper, borderRadius: wide ? 28 : 0 }]}>
        <Animated.View style={[styles.screen, { opacity: fade, transform: [{ translateX: slide }] }]}>
          {stage}
          <SeasonalEffects theme={progress.holidayTheme} />
        </Animated.View>

        <Animated.View
          pointerEvents={
            onboardingThemePreview || sheet || screen === 'game' || screen === 'multiplayer' || screen === 'duel' || screen === 'race'
              ? 'none'
              : 'auto'
          }
          style={[styles.nav, { backgroundColor: palette.card, borderColor: palette.soft, transform: [{ translateY: navY }] }]}
          onLayout={(event) => setNavW(event.nativeEvent.layout.width)}
        >
          <Animated.View
            style={[
              styles.pill,
              {
                width: Math.max(0, slot - 4),
                backgroundColor: palette.ink,
                transform: [
                  {
                    translateX: pill.interpolate({
                      inputRange: [0, 1, 2, 3, 4],
                      outputRange: [7, 7 + slot, 7 + slot * 2, 7 + slot * 3, 7 + slot * 4],
                    }),
                  },
                ],
              },
            ]}
          />
          {TABS.map((item, index) => {
            const btn = (
              <Pressable key={item} accessibilityRole="button" accessibilityLabel={TAB_LABELS[item]} sfx="option" style={styles.navBtn} onPress={() => go(item, index >= TABS.indexOf(screen) ? 1 : -1)}>
                <NavIcon name={item} color={screen === item ? palette.paper : palette.mute} />
              </Pressable>
            );
            if (item === 'settings') {
              return (
                <TutorialTarget key={item} id="settings-tab" style={{ flex: 1 }}>
                  {btn}
                </TutorialTarget>
              );
            }
            return btn;
          })}
        </Animated.View>

        {toast ? (
          <Animated.View style={[styles.toast, { backgroundColor: palette.ink, transform: [{ translateY: toastY }] }]}>
            <Text style={[styles.toastText, { color: palette.paper }]}>{toast}</Text>
          </Animated.View>
        ) : null}

        <ResultSheet
          sheet={sheet}
          daily={daily}
          levelNumber={levelNumber}
          resultStars={resultStars}
          passLine={passLine}
          coinsEarned={winRewardCoins}
          palette={palette}
          streakPending={Boolean(streakEarned)}
          tutorialNextLabel={onboarding.active && !daily && (onboarding.step === 1 || levelNumber === 1) ? 'Next: Stranger Things' : undefined}
          onWinNext={advanceAfterWin}
          onRestart={() => play(levelNumber, daily)}
        />
        <StreakEarnedModal
          info={showStreakEarned ? streakEarned : null}
          blocking
          cardColor={palette.card}
          paperColor={palette.paper}
          inkColor={palette.ink}
          muteColor={palette.mute}
          accentColor={palette.acc}
          onDismiss={continueAfterWin}
        />

        <DailyClaimFlow
          visible={giftOpen}
          claimAvailable={progress.claimed !== todayKey()}
          challengeComplete={progress.dailyDone.includes(todayKey())}
          palette={palette}
          onClaim={claimDailyGift}
          onPlayChallenge={() => {
            setGiftOpen(false);
            play(9, true);
          }}
          onDismiss={() => setGiftOpen(false)}
        />
        <LeaveConfirm
          visible={exitAsk}
          title={onboarding.active ? 'Do you want to skip?' : 'Do you want to leave?'}
          leaveLabel={onboarding.active ? 'Skip' : 'Leave'}
          cardColor={palette.card}
          inkColor={palette.ink}
          softColor={palette.soft}
          detail={
            onboarding.active
              ? 'Skip the tutorial and go to Home.'
              : 'This will close the app.'
          }
          onLeave={() => {
            setExitAsk(false);
            if (onboarding.active) leaveTutorialToHome();
            else BackHandler.exitApp();
          }}
          onCancel={() => setExitAsk(false)}
        />
        <LeaveConfirm
          visible={tabLeaveAsk}
          title={onboarding.active ? 'Do you want to skip?' : 'Do you want to leave?'}
          leaveLabel={onboarding.active ? 'Skip' : 'Leave'}
          cardColor={palette.card}
          inkColor={palette.ink}
          softColor={palette.soft}
          detail={
            onboarding.active
              ? 'Skip the tutorial and go to Home.'
              : 'Return to the home screen.'
          }
          onLeave={() => {
            setTabLeaveAsk(false);
            if (onboarding.active) leaveTutorialToHome();
            else go('home', -1);
          }}
          onCancel={() => setTabLeaveAsk(false)}
        />
        <LeaveConfirm
          visible={hubLeaveAsk}
          title={onboarding.active ? 'Do you want to skip?' : 'Do you want to leave?'}
          leaveLabel={onboarding.active ? 'Skip' : 'Leave'}
          cardColor={palette.card}
          inkColor={palette.ink}
          softColor={palette.soft}
          detail={
            onboarding.active
              ? 'Skip the tutorial and go to Home.'
              : undefined
          }
          onLeave={() => {
            if (onboarding.active) leaveTutorialToHome();
            else leaveMultiplayer();
          }}
          onCancel={() => setHubLeaveAsk(false)}
        />
        <FriendsModal
          visible={friendsOpen}
          userId={user?.id}
          user={user}
          palette={palette}
          onClose={closeFriendsModal}
          onToast={showToast}
          onChallengeFriend={handleChallengeFriend}
          onAcceptMatchInvite={(inv) => joinInviteRoom(inv.code)}
          onSummaryChange={(snap) => {
            setLiveFriends(snap.friends);
            setLiveIncomingCount(snap.incomingCount);
            setLiveMatchInvites(snap.matchInvites);
          }}
          onOpenRefer={() => {
            setFriendsOpen(false);
            setReferOpen(true);
          }}
        />
        {incomingInviteModal}
        <ReferModal
          visible={referOpen}
          userId={user?.id}
          user={user}
          palette={palette}
          onClose={() => setReferOpen(false)}
          onToast={showToast}
          onOpenFriends={() => {
            setReferOpen(false);
            setFriendsOpen(true);
          }}
        />
      </View>
      {onboardingPointersNode}
      </View>
      {showTutorialBarOnTop ? null : onboardingBarNode}
    </SafeAreaView>
  );
}

function soloWinContinueLabel(levelNumber: number, daily: boolean, finishedSolo: boolean): string {
  if (daily) return 'Done';
  if (finishedSolo || levelNumber >= SOLO_LEVEL_COUNT) return 'Level map';
  return `Play level ${levelNumber + 1}`;
}

function ResultSheet({
  sheet,
  daily,
  levelNumber,
  resultStars,
  passLine,
  coinsEarned,
  palette,
  wide = false,
  streakPending = false,
  tutorialNextLabel,
  onWinNext,
  onRestart,
}: {
  sheet: 'win' | 'lose' | null;
  daily: boolean;
  levelNumber: number;
  resultStars: number;
  passLine: string;
  coinsEarned: number;
  palette: (typeof PALETTE)['paper'];
  wide?: boolean;
  streakPending?: boolean;
  tutorialNextLabel?: string;
  onWinNext: () => void;
  onRestart: () => void;
}) {
  // Keep last win/lose while Modal fades out — otherwise sheet=null paints "failed!" for a beat.
  const [shown, setShown] = useState<'win' | 'lose' | null>(null);
  useEffect(() => {
    if (sheet) setShown(sheet);
  }, [sheet]);
  useEffect(() => {
    if (sheet) playSfx(sheet === 'win' ? 'popup' : 'heartBreak');
  }, [sheet]);

  const progress = useProgress();
  const kind = sheet ?? shown;
  const won = kind === 'win';
  const clearedSolo = !daily && levelNumber >= SOLO_LEVEL_COUNT;
  const continueLabel = tutorialNextLabel ?? (streakPending ? 'View streak' : soloWinContinueLabel(levelNumber, daily, clearedSolo));
  const autoAdvanceLevel = won && !daily && levelNumber > 0 && levelNumber < SOLO_LEVEL_COUNT;
  const [autoSec, setAutoSec] = useState(0);
  const autoCancelledRef = useRef(false);

  useEffect(() => {
    if (!autoAdvanceLevel || sheet !== 'win') {
      setAutoSec(0);
      autoCancelledRef.current = false;
      return;
    }
    autoCancelledRef.current = false;
    const waitSec = levelNumber <= 3 ? 6 : 0;
    if (waitSec === 0) return;
    setAutoSec(waitSec);
    const start = Date.now();
    const tick = setInterval(() => {
      if (autoCancelledRef.current) {
        clearInterval(tick);
        return;
      }
      const left = Math.max(0, waitSec - Math.floor((Date.now() - start) / 1000));
      setAutoSec(left);
      if (left <= 0) {
        clearInterval(tick);
        onWinNext();
      }
    }, 250);
    return () => clearInterval(tick);
  }, [autoAdvanceLevel, sheet, levelNumber, onWinNext]);

  function cancelAutoAnd(fn: () => void) {
    autoCancelledRef.current = true;
    setAutoSec(0);
    fn();
  }

  return (
    <Modal visible={sheet != null} transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={[styles.veil, styles.veilCenter]}>
        <View style={[styles.sheet, styles.sheetCenter, wide ? desk.sheetCard : null, { backgroundColor: palette.card }]}>
          {won ? (
            <View style={styles.hoorayWrap}>
              <WinBlast />
              <ResultEmoji won active={sheet != null} />
              <Text style={[styles.sheetTitle, { color: palette.ink }]}>{passLine}</Text>
              {!daily ? (
                <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 14, textAlign: 'center' }}>
                  Level {levelNumber} complete
                  {coinsEarned > 0 ? ` · +${coinsEarned} coins` : ''}
                </Text>
              ) : coinsEarned > 0 ? (
                <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 14, textAlign: 'center' }}>
                  +{coinsEarned} coins · +1 hint
                </Text>
              ) : null}
            </View>
          ) : (
            <View style={styles.hoorayWrap}>
              <ResultEmoji won={false} active={sheet != null} />
              <Text style={[styles.sheetTitle, { color: colors.accent }]}>failed!</Text>
            </View>
          )}
          <>
              <Text style={styles.stars}>
                {won ? `${'★'.repeat(resultStars)}${'☆'.repeat(3 - resultStars)}` : '☆☆☆'}
              </Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                style={[styles.cta, { backgroundColor: palette.ink, alignSelf: 'stretch' }]}
                onPress={() => {
                  if (won) cancelAutoAnd(onWinNext);
                  else onRestart();
                }}
              >
                <Text style={[styles.ctaText, { color: palette.paper }]}>
                  {won
                    ? autoSec > 0
                      ? `${continueLabel} (${autoSec}s)`
                      : continueLabel
                    : 'Restart'}
                </Text>
              </Pressable>
          </>
        </View>
      </View>
    </Modal>
  );
}

function matchEndCopy(won: boolean, reason: WinReason | null): { title: string; detail: string } {
  if (won) {
    if (reason === 'hearts') return { title: 'You win', detail: 'Opponent is out of hearts' };
    if (reason === 'clear') return { title: 'You win', detail: 'You cleared your arrows' };
    if (reason === 'stuck') return { title: 'You win', detail: 'Opponent had no move' };
    if (reason === 'leave') return { title: 'You win', detail: 'Opponent left the game' };
    if (reason === 'rocket') return { title: 'You win', detail: 'Rocket blast' };
    return { title: 'You win', detail: 'Match over' };
  }
  if (reason === 'hearts') return { title: 'You lost', detail: 'You are out of hearts' };
  if (reason === 'clear') return { title: 'You lost', detail: 'Opponent cleared their arrows' };
  if (reason === 'stuck') return { title: 'You lost', detail: 'No moves left' };
  if (reason === 'leave') return { title: 'You lost', detail: 'You left the match' };
  if (reason === 'rocket') return { title: 'You lost', detail: 'Opponent rocket blast' };
  return { title: 'You lost', detail: 'Match over' };
}

function MatchEndSheet({
  visible,
  won,
  reason,
  note,
  palette,
  myId,
  rematch,
  onRematch,
  onAcceptRematch,
  onDeclineRematch,
  onDone,
}: {
  visible: boolean;
  won: boolean;
  reason: WinReason | null;
  note: string;
  palette: (typeof PALETTE)['paper'];
  myId: string;
  rematch: { fromId: string; expiresAt: number } | null;
  onRematch: () => void;
  onAcceptRematch: () => void;
  onDeclineRematch: () => void;
  onDone: () => void;
}) {
  const copy = matchEndCopy(won, reason);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (visible) playSfx(won ? 'popup' : 'heartBreak');
  }, [visible, won]);
  useEffect(() => {
    if (!rematch) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [rematch?.fromId, rematch?.expiresAt]);

  const secondsLeft = rematch ? Math.max(0, Math.ceil((rematch.expiresAt - now) / 1000)) : 0;
  const iAsked = Boolean(rematch && rematch.fromId === myId);
  const theyAsked = Boolean(rematch && rematch.fromId !== myId);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={[styles.veil, styles.veilCenter]}>
        <View style={[styles.sheet, styles.sheetCenter, { backgroundColor: palette.card }]}>
          {won ? (
            <View style={styles.hoorayWrap}>
              <WinBlast />
              <ResultEmoji won active={visible} />
              <Text style={[styles.sheetTitle, { color: palette.ink }]}>{copy.title}</Text>
            </View>
          ) : (
            <View style={styles.hoorayWrap}>
              <ResultEmoji won={false} active={visible} />
              <Text style={[styles.sheetTitle, { color: colors.accent }]}>{copy.title}</Text>
            </View>
          )}
          <Text style={{ color: palette.mute, fontWeight: '700', textAlign: 'center', marginTop: 4 }}>{copy.detail}</Text>
          {note ? (
            <Text style={{ color: palette.acc, fontWeight: '800', textAlign: 'center', marginTop: 6 }}>{note}</Text>
          ) : null}
          <Text style={styles.stars}>{won ? '★★★' : '☆☆☆'}</Text>
          {theyAsked ? (
            <>
              <Text style={{ color: palette.ink, fontWeight: '800', textAlign: 'center' }}>
                Opponent wants a rematch ({secondsLeft}s)
              </Text>
              <Pressable accessibilityRole="button" onPress={onAcceptRematch} style={[styles.cta, { backgroundColor: palette.ink, alignSelf: 'stretch' }]}>
                <Text style={[styles.ctaText, { color: palette.paper }]}>Accept</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onDeclineRematch} style={[styles.cta, { backgroundColor: palette.soft, alignSelf: 'stretch' }]}>
                <Text style={[styles.ctaText, { color: palette.ink }]}>Decline</Text>
              </Pressable>
            </>
          ) : iAsked ? (
            <>
              <Text style={{ color: palette.ink, fontWeight: '800', textAlign: 'center' }}>
                Waiting for opponent… ({secondsLeft}s)
              </Text>
              <Pressable accessibilityRole="button" onPress={onDone} style={[styles.cta, { backgroundColor: palette.soft, alignSelf: 'stretch' }]}>
                <Text style={[styles.ctaText, { color: palette.ink }]}>Done</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable accessibilityRole="button" onPress={onRematch} style={[styles.cta, { backgroundColor: palette.ink, alignSelf: 'stretch' }]}>
                <Text style={[styles.ctaText, { color: palette.paper }]}>Rematch</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onDone} style={[styles.cta, { backgroundColor: palette.soft, alignSelf: 'stretch' }]}>
                <Text style={[styles.ctaText, { color: palette.ink }]}>Done</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function WinBlast() {
  const bits = useRef(
    Array.from({ length: 18 }, (_, index) => {
      const angle = (Math.PI * 2 * index) / 18;
      const distance = 58 + (index % 4) * 16;
      return {
        color: ['#FF5A3C', '#F5A524', '#3B82F6', '#12B981'][index % 4],
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        size: index % 3 === 0 ? 10 : 7,
        progress: new Animated.Value(0),
      };
    }),
  ).current;

  useEffect(() => {
    Animated.stagger(
      16,
      bits.map((bit) =>
        Animated.timing(bit.progress, {
          toValue: 1,
          duration: 720,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: nativeDriver,
        }),
      ),
    ).start();
  }, [bits]);

  return (
    <View pointerEvents="none" style={styles.blast}>
      {bits.map((bit, index) => (
        <Animated.View
          key={index}
          style={{
            position: 'absolute',
            width: bit.size,
            height: bit.size,
            borderRadius: bit.size / 2,
            backgroundColor: bit.color,
            opacity: bit.progress.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: bit.progress.interpolate({ inputRange: [0, 1], outputRange: [0, bit.x] }) },
              { translateY: bit.progress.interpolate({ inputRange: [0, 1], outputRange: [0, bit.y] }) },
              { scale: bit.progress.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.3, 1, 0.4] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

function LogoMark({ color, accent }: { color: string; accent: string }) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const beat = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: nativeDriver }),
        Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: nativeDriver }),
      ]),
    );
    beat.start();
    return () => beat.stop();
  }, [pulse]);

  return (
    <View style={styles.logo}>
      <Animated.View style={{ transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
        <ArrowMark size={148} color={color} accent={accent} />
      </Animated.View>
    </View>
  );
}

function Home({
  palette,
  wide,
  progress,
  onlineFriendCount = 0,
  pendingSocialCount = 0,
  onPlay,
  onDaily,
  onGift,
  onRace,
  onFriends,
  onRefer,
  spacious = false,
}: {
  palette: (typeof PALETTE)['paper'];
  wide: boolean;
  spacious?: boolean;
  progress: ReturnType<typeof useProgress>;
  onlineFriendCount?: number;
  pendingSocialCount?: number;
  onPlay: () => void;
  onDaily: () => void;
  onGift: () => void;
  onRace: () => void;
  onFriends: () => void;
  onRefer: () => void;
}) {
  const router = useRouter();
  const { user } = useSession();
  const done = progress.daily === todayKey();
  const friendStatusText =
    pendingSocialCount > 0
      ? `${pendingSocialCount} new request${pendingSocialCount === 1 ? '' : 's'}`
      : onlineFriendCount > 0
        ? `${onlineFriendCount} online now`
        : 'Play together';

  const topSocialStrip = (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add Friend"
        sfx="option"
        onPress={onFriends}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: palette.card,
          borderWidth: pendingSocialCount > 0 ? 1.5 : 1,
          borderColor: pendingSocialCount > 0 ? '#EF4444' : palette.soft,
          borderRadius: 20,
          paddingHorizontal: 11,
          paddingVertical: 10,
          shadowColor: '#000',
          shadowOpacity: 0.06,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: 'rgba(47,107,255,0.14)', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
          <SocialIcon name="userPlus" color="#2F6BFF" size={20} />
          {pendingSocialCount > 0 ? (
            <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 17, height: 17, borderRadius: 99, backgroundColor: '#EF4444', paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: palette.card }}>
              <Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '900' }}>{pendingSocialCount > 9 ? '9+' : pendingSocialCount}</Text>
            </View>
          ) : onlineFriendCount > 0 ? (
            <View style={{ position: 'absolute', right: -1, bottom: -1, width: 11, height: 11, borderRadius: 99, backgroundColor: '#10B981', borderWidth: 2, borderColor: palette.card }} />
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 13.5 }} numberOfLines={1}>Add Friend</Text>
          <Text style={{ color: pendingSocialCount > 0 ? '#EF4444' : onlineFriendCount > 0 ? '#059669' : palette.mute, fontWeight: '700', fontSize: 11 }} numberOfLines={1}>
            {friendStatusText}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Refer and Earn"
        sfx="option"
        onPress={onRefer}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: palette.acc,
          borderRadius: 20,
          paddingHorizontal: 11,
          paddingVertical: 10,
          shadowColor: palette.acc,
          shadowOpacity: 0.28,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
          elevation: 3,
        }}
      >
        <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
          <SocialIcon name="gift" color="#FFF7ED" size={20} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13.5 }} numberOfLines={1}>Refer &amp; Earn</Text>
          <Text style={{ color: '#FEF08A', fontWeight: '800', fontSize: 11 }} numberOfLines={1}>Get 500 coins</Text>
        </View>
      </Pressable>
    </View>
  );

  if (wide) {
    const hello =
      user?.guest && !user.nameChange
        ? `Guest ${user.id}`
        : user
          ? `${['Hi', 'Hello', 'Welcome back'][new Date().getDate() % 3]} ${user.nameChange || user.name}!`
          : 'Dual Dart: Multiplayer Arrow';
    return (
      <View style={desk.home}>
        <View style={[desk.hero, { backgroundColor: palette.ink }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
            <ArrowMark size={80} color={palette.paper} accent={palette.acc} />
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add Friend"
                sfx="option"
                onPress={onFriends}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 9,
                  backgroundColor: palette.card,
                  borderWidth: pendingSocialCount > 0 ? 1.5 : 1,
                  borderColor: pendingSocialCount > 0 ? '#EF4444' : 'rgba(47,107,255,0.2)',
                  borderRadius: 18,
                  paddingLeft: 9,
                  paddingRight: 14,
                  paddingVertical: 8,
                  shadowColor: '#000',
                  shadowOpacity: 0.12,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 3 },
                  elevation: 3,
                }}
              >
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(47,107,255,0.14)', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                  <SocialIcon name="userPlus" color="#2F6BFF" size={18} />
                  {pendingSocialCount > 0 ? (
                    <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 99, backgroundColor: '#EF4444', paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: palette.card }}>
                      <Text style={{ color: '#fff', fontSize: 9, fontWeight: '900' }}>{pendingSocialCount > 9 ? '9+' : pendingSocialCount}</Text>
                    </View>
                  ) : onlineFriendCount > 0 ? (
                    <View style={{ position: 'absolute', right: -1, bottom: -1, width: 10, height: 10, borderRadius: 99, backgroundColor: '#10B981', borderWidth: 2, borderColor: palette.card }} />
                  ) : null}
                </View>
                <View style={{ gap: 1 }}>
                  <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>
                    Add Friend
                  </Text>
                  <Text
                    style={{
                      color: pendingSocialCount > 0 ? '#EF4444' : onlineFriendCount > 0 ? '#059669' : palette.mute,
                      fontWeight: '700',
                      fontSize: 10.5,
                    }}
                    numberOfLines={1}
                  >
                    {friendStatusText}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refer and Earn"
                sfx="option"
                onPress={onRefer}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 9,
                  backgroundColor: palette.acc,
                  borderRadius: 18,
                  paddingLeft: 9,
                  paddingRight: 14,
                  paddingVertical: 8,
                  shadowColor: palette.acc,
                  shadowOpacity: 0.35,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 4,
                }}
              >
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                  <SocialIcon name="gift" color="#FFF7ED" size={18} />
                </View>
                <View style={{ gap: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }} numberOfLines={1}>
                    Refer &amp; Earn
                  </Text>
                  <Text style={{ color: '#FEF08A', fontWeight: '800', fontSize: 10.5 }} numberOfLines={1}>
                    Get 500 coins
                  </Text>
                </View>
              </Pressable>
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ color: palette.paper, opacity: 0.7, fontWeight: '700', fontSize: 16 }}>{hello}</Text>
            <Text style={[desk.heroLevel, { color: palette.paper }]}>Level {progress.lv}</Text>
            <Text style={[desk.heroBody, { color: palette.paper }]}>
              Open a path, then tap the arrow. Clear the board to move on.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <TutorialTarget id="home-play">
              <Pressable accessibilityRole="button" onPress={onPlay} style={[desk.play, { backgroundColor: '#2F6BFF' }]}>
                <Text style={[styles.ctaText, { color: '#fff' }]}>{progress.lv > SOLO_LEVEL_COUNT ? 'Play again' : `Play level ${Math.min(progress.lv, SOLO_LEVEL_COUNT)}`}</Text>
              </Pressable>
            </TutorialTarget>
            <Pressable accessibilityRole="button" accessibilityLabel="Leaderboard" onPress={() => router.push('/leaderboard')} style={[desk.play, { backgroundColor: palette.card }]}>
              <Text style={[styles.ctaText, { color: palette.ink }]}>🏆 Leaderboard</Text>
            </Pressable>
          </View>
        </View>
        <View style={desk.homeGrid}>
          <Pressable accessibilityRole="button" onPress={onGift} style={[desk.stat, { backgroundColor: palette.card, borderColor: palette.soft }]}>
            <Text style={{ color: palette.mute, fontWeight: '800' }}>Streak</Text>
            <Text style={[desk.statNum, { color: palette.ink }]}>{progress.streak}</Text>
            <Text style={{ color: palette.mute, fontWeight: '700' }}>Daily claim</Text>
          </Pressable>
          <View style={[desk.stat, { backgroundColor: palette.card, borderColor: palette.soft }]}>
            <Text style={{ color: palette.mute, fontWeight: '800' }}>Coins</Text>
            <Text style={[desk.statNum, { color: palette.ink }]}>{progress.coins}</Text>
            <Text style={{ color: palette.mute, fontWeight: '700' }}>Spend them in the shop</Text>
          </View>
          <View style={[desk.stat, { backgroundColor: palette.card, borderColor: palette.soft }]}>
            <Text style={{ color: palette.mute, fontWeight: '800' }}>Hints</Text>
            <Text style={[desk.statNum, { color: palette.ink }]}>{progress.hints}</Text>
            <Text style={{ color: palette.mute, fontWeight: '700' }}>Marks a free arrow</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Daily" onPress={onDaily} style={[desk.stat, { backgroundColor: palette.card, borderColor: palette.soft }]}>
            <Text style={{ color: palette.mute, fontWeight: '800' }}>Daily puzzle</Text>
            <Text style={[desk.statNum, { color: palette.ink }]}>{done ? 'Done' : 'Open'}</Text>
            <Text style={{ color: palette.mute, fontWeight: '700' }}>{done ? 'Come back tomorrow' : 'One board for today'}</Text>
          </Pressable>
          <TutorialTarget id="multiplayer-button">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Multiplayer"
              onPress={onRace}
              style={[desk.wideCard, { backgroundColor: palette.acc, borderColor: palette.soft }]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>Multiplayer</Text>
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '700' }}>
                  {onlineFriendCount > 0 ? `${onlineFriendCount} friend${onlineFriendCount === 1 ? '' : 's'} online · 1v1` : '1v1 Speed Race'}
                </Text>
              </View>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 22 }}>Play</Text>
            </Pressable>
          </TutorialTarget>
        </View>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={[styles.pad, spacious && styles.homeWide]}>
      <View style={spacious ? styles.homeMain : undefined}>
        <Rise index={0}>
          <View style={styles.bar}>
            <Pressable accessibilityRole="button" onPress={onGift} style={[styles.chip, { backgroundColor: palette.soft }]}>
              <Text style={[styles.chipText, { color: palette.ink }]}>🔥 {progress.streak}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onDaily()} style={[styles.chip, { backgroundColor: palette.soft }]}>
              <Text style={[styles.chipText, { color: palette.ink }]}>💡 {progress.hints}</Text>
            </Pressable>
            <View style={[styles.chip, { backgroundColor: palette.soft }]}>
              <Text style={[styles.chipText, { color: palette.ink }]}>🪙 {progress.coins}</Text>
            </View>
          </View>
        </Rise>
        <Rise index={0}>
          <View style={{ marginTop: 12 }}>
            {topSocialStrip}
          </View>
        </Rise>
        <Rise index={1}>
          <View style={styles.mini}>
            <LogoMark color={palette.ink} accent={palette.acc} />
          </View>
        </Rise>
        <Rise index={2}>
          {user?.guest && !user.nameChange ? (
            <Text accessibilityLabel={`Guest ID ${user.id}`} style={[styles.kicker, { color: palette.mute }]}>
              Guest {user.id}
            </Text>
          ) : user ? (
            <Text style={[styles.greeting, { color: palette.mute }]}>
              {['Hi', 'Hello', 'Welcome back'][new Date().getDate() % 3]} {user.nameChange || user.name}!
            </Text>
          ) : null}
          <Text style={[styles.kicker, { color: palette.mute }]}>Level</Text>
          <Text style={[styles.levelNum, { color: palette.ink }]}>{progress.lv}</Text>
        </Rise>
      </View>
      <View style={[styles.homeActions, spacious && styles.homeSide]}>
        <Rise index={4}>
          <View style={styles.tileRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Daily" onPress={onDaily} style={[styles.tile, { backgroundColor: palette.card, borderColor: palette.soft }]}>
              <Text style={styles.tileMark}>📅</Text>
              {done ? <Text style={{ color: palette.ink, fontWeight: '800' }}>✓</Text> : <View style={[styles.dot, { backgroundColor: palette.acc }]} />}
            </Pressable>
            <TutorialTarget id="multiplayer-button" style={{ flex: 1 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Multiplayer" onPress={onRace} style={[styles.tile, { backgroundColor: palette.card, borderColor: palette.soft }]}>
                <Text style={styles.tileMark}>👥</Text>
                <Text style={{ color: onlineFriendCount > 0 ? '#059669' : palette.mute, fontWeight: '800', fontSize: 12 }}>
                  {onlineFriendCount > 0 ? `${onlineFriendCount} live` : '1v1'}
                </Text>
              </Pressable>
            </TutorialTarget>
            <Pressable accessibilityRole="button" accessibilityLabel="Leaderboard" onPress={() => router.push('/leaderboard')} style={[styles.tile, { backgroundColor: palette.card, borderColor: palette.soft }]}>
              <Text style={styles.tileMark}>🏆</Text>
              <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 12 }}>Today</Text>
            </Pressable>
          </View>
        </Rise>
        <Rise index={5}>
          <TutorialTarget id="home-play">
            <Pressable accessibilityRole="button" onPress={onPlay} style={[styles.cta, { backgroundColor: '#2F6BFF' }]}>
              <Text style={[styles.ctaText, { color: '#fff' }]}>{progress.lv > SOLO_LEVEL_COUNT ? '↺' : 'Play'}</Text>
            </Pressable>
          </TutorialTarget>
        </Rise>
      </View>
    </ScrollView>
  );
}

function Levels({
  palette,
  progress,
  onPlay,
  onLocked,
  freePlay = false,
  wide = false,
}: {
  palette: (typeof PALETTE)['paper'];
  progress: ReturnType<typeof useProgress>;
  onPlay: (level: number) => void;
  onLocked: () => void;
  freePlay?: boolean;
  wide?: boolean;
}) {
  const starTotal = Object.values(progress.stars).reduce((sum, value) => sum + value, 0);
  // Highest playable level. The next one is added only after this level is cleared.
  const reached = Math.min(Math.max(progress.lv, 1), SOLO_LEVEL_COUNT);
  const visible = 10;
  const finished = progress.lv > SOLO_LEVEL_COUNT;
  const end = Math.min(SOLO_LEVEL_COUNT, freePlay || finished ? Math.max(reached, visible) : reached);
  const start = Math.max(1, end - visible + 1);
  const path = (
    <ScrollView style={{ alignSelf: 'stretch', flex: 1 }} contentContainerStyle={styles.lmap} showsVerticalScrollIndicator={false}>
      {Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => {
        const level = start + index;
        const state: 'done' | 'cur' | 'lock' =
          freePlay || finished || level < progress.lv ? 'done' : level === reached ? 'cur' : 'lock';
        const themeStart = SOLO_THEME_ZONE_STARTS.includes(level);
        const zoneTheme = soloThemeForLevel(level);
        return (
          <View key={level} style={{ alignItems: 'center', gap: 14 }}>
            {themeStart && zoneTheme && progress.worldTheme ? (
              <View style={{ alignItems: 'center', gap: 6, maxWidth: 280 }}>
                <View style={[styles.themeZoneChip, { backgroundColor: zoneTheme.accent }]}>
                  <Text style={{ fontSize: 18 }}>{zoneTheme.emoji}</Text>
                  <Text style={{ color: zoneTheme.accentInk, fontWeight: '900', fontSize: 13 }}>{zoneTheme.label} world</Text>
                </View>
                <Text style={{ color: palette.mute, fontWeight: '700', fontSize: 12, textAlign: 'center' }}>
                  {zoneTheme.tagline} · Lv {zoneTheme.fromLevel}–{zoneTheme.toLevel}
                </Text>
              </View>
            ) : null}
            <LevelNode
              level={level}
              state={state}
              palette={palette}
              delay={index * 35}
              onPress={() => {
                if (state === 'lock') onLocked();
                else onPlay(level);
              }}
            />
          </View>
        );
      })}
      {finished ? (
        <Text style={{ color: palette.mute, fontWeight: '800', fontSize: 16, textAlign: 'center', marginTop: 8 }}>Upcoming levels are soon</Text>
      ) : null}
    </ScrollView>
  );
  if (wide) {
    return (
      <View style={desk.levelPath}>
        <View style={[styles.chip, desk.starCorner, { backgroundColor: palette.card }]}>
          <Text style={[styles.chipText, { color: palette.ink }]}>★ {starTotal}</Text>
        </View>
        <Text style={[styles.h, { color: palette.ink, marginTop: 0 }]}>Levels</Text>
        {path}
      </View>
    );
  }
  return (
    <View style={[styles.pad, { flex: 1 }]}>
      <View style={styles.bar}>
        <View />
        <View style={[styles.chip, { backgroundColor: palette.soft }]}>
          <Text style={[styles.chipText, { color: palette.ink }]}>★ {starTotal}</Text>
        </View>
      </View>
      <Text style={[styles.h, { color: palette.ink }]}>★</Text>
      {path}
    </View>
  );
}

function LevelNode({
  level,
  state,
  palette,
  delay,
  onPress,
}: {
  level: number;
  state: 'done' | 'cur' | 'lock';
  palette: (typeof PALETTE)['paper'];
  delay: number;
  onPress: () => void;
}) {
  const shake = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(16)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, delay, duration: 380, useNativeDriver: nativeDriver }),
      Animated.timing(y, { toValue: 0, delay, duration: 380, useNativeDriver: nativeDriver }),
    ]).start();
  }, [delay, opacity, y]);
  return (
    <Animated.View style={{ transform: [{ translateX: Math.round(Math.sin(level * 0.9) * 78) }, { translateX: shake }, { translateY: y }], opacity }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (state === 'lock') {
            Animated.sequence([
              Animated.timing(shake, { toValue: -8, duration: 50, useNativeDriver: nativeDriver }),
              Animated.timing(shake, { toValue: 8, duration: 50, useNativeDriver: nativeDriver }),
              Animated.timing(shake, { toValue: 0, duration: 50, useNativeDriver: nativeDriver }),
            ]).start();
          }
          onPress();
        }}
        style={[
          styles.node,
          {
            backgroundColor: state === 'done' ? palette.ink : state === 'cur' ? palette.acc : palette.soft,
            borderRadius: level % 10 === 0 ? 18 : 28,
          },
        ]}
      >
        <Text style={{ color: state === 'lock' ? palette.mute : '#fff', fontWeight: '800', fontSize: 18 }}>
          {state === 'lock' ? '🔒' : level}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function Daily({
  palette,
  progress,
  onPlay,
  onPlayTheme,
  wide = false,
}: {
  palette: (typeof PALETTE)['paper'];
  progress: ReturnType<typeof useProgress>;
  onPlay: () => void;
  onPlayTheme: (themeId: DailyBlitzThemeId) => void;
  wide?: boolean;
}) {
  const done = progress.daily === todayKey();
  const activeDailyTheme =
    (progress.dailyBlitzTheme &&
    progress.dailyBlitzTheme !== 'auto' &&
    progress.dailyBlitzTheme !== 'off'
      ? DAILY_BLITZ_THEME_LIST.find((t) => t.id === progress.dailyBlitzTheme)
      : undefined) ?? DAILY_BLITZ_THEME_LIST[dailyBlitzThemeIndex(new Date(), DAILY_BLITZ_THEME_LIST.length)];
  const activeDailyMeta = DAILY_BLITZ_THEME_SWATCHES[activeDailyTheme.id];
  const dailyGamesGrid = (
    <View style={{ gap: 10 }}>
      <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 16 }}>
        Play all 7 Daily Blitz games
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {DAILY_BLITZ_THEME_LIST.map((theme) => (
          <DailyBlitzThemeCard
            key={theme.id}
            theme={theme}
            palette={palette}
            selected={progress.dailyBlitzTheme === theme.id}
            wide={wide}
            onPress={() => onPlayTheme(theme.id)}
          />
        ))}
      </View>
    </View>
  );
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const today = now.getDate();
  const joined = new Date(progress.joinedOn || todayKey());
  const joinedTime = new Date(joined.getFullYear(), joined.getMonth(), joined.getDate()).getTime();
  const todayTime = new Date(year, month, today).getTime();
  const week = Math.min(7, progress.streak % 7 || (progress.streak ? 7 : 0));
  const calendar = (
      <View style={styles.cal}>
        {'MTWTFSS'.split('').map((day, i) => (
          <Text key={`${day}-${i}`} style={[styles.calHead, { color: palette.mute }]}>{day}</Text>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <View key={`e${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1;
          const cellTime = new Date(year, month, day).getTime();
          const beforeJoin = cellTime < joinedTime;
          const completed = !beforeJoin && progress.dailyDone.includes(new Date(year, month, day).toDateString());
          const isToday = cellTime === todayTime;
          return (
            <View
              key={day}
              accessibilityState={{ disabled: beforeJoin }}
              style={[
                styles.calCell,
                {
                  backgroundColor: completed ? palette.ink : palette.soft,
                  opacity: beforeJoin ? 0.35 : 1,
                },
                isToday && !completed && { backgroundColor: 'transparent', borderWidth: 2, borderColor: palette.acc },
              ]}
            >
              <Text style={{ color: completed ? palette.paper : beforeJoin ? palette.mute : palette.ink, fontWeight: '700', fontSize: 12 }}>
                {completed ? '✓' : day}
              </Text>
            </View>
          );
        })}
      </View>
  );
  if (wide) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={desk.pagePad}>
        <Text style={[desk.pageTitle, { color: palette.ink }]}>
          {now.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </Text>
        <View style={desk.split}>
          <View style={[desk.panel, { flex: 1.3, backgroundColor: palette.card, borderColor: palette.soft }]}>
            <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 18, marginBottom: 12 }}>This month</Text>
            {calendar}
            <Text style={{ color: palette.mute, fontWeight: '700' }}>Days before you joined stay faded. A tick means that puzzle is done.</Text>
          </View>
          <View style={[desk.panel, { flex: 0.8, backgroundColor: palette.ink, borderColor: palette.ink, justifyContent: 'space-between' }]}>
            <View>
              <Text style={{ color: palette.paper, opacity: 0.7, fontWeight: '800' }}>Streak</Text>
              <Text style={{ color: palette.paper, fontSize: 72, lineHeight: 76, fontWeight: '800' }}>{progress.streak}</Text>
            </View>
            <View style={styles.pipRow}>
              {Array.from({ length: 7 }, (_, i) => (
                <View key={i} style={[styles.pip, { backgroundColor: i < week ? palette.paper : 'rgba(255,255,255,0.2)' }]} />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={done}
              onPress={onPlay}
              style={[
                styles.cta,
                {
                  backgroundColor: done ? 'rgba(255,255,255,0.2)' : palette.acc,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                },
              ]}
            >
              <Text style={{ fontSize: 19 }}>{done ? '✓' : activeDailyMeta.icon}</Text>
              <View style={{ alignItems: 'flex-start' }}>
                <Text style={[styles.ctaText, { color: '#fff', fontSize: 15.5 }]}>
                  {done ? 'Done for today' : `Play ${activeDailyTheme.label}`}
                </Text>
                {done ? null : (
                  <Text style={{ color: 'rgba(255,255,255,0.88)', fontWeight: '700', fontSize: 11.5 }}>
                    Daily Blitz · {activeDailyMeta.tagline}
                  </Text>
                )}
              </View>
            </Pressable>
          </View>
        </View>
        <View style={[desk.panel, { marginTop: 14, backgroundColor: palette.card, borderColor: palette.soft }]}>
          {dailyGamesGrid}
        </View>
      </ScrollView>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={[styles.h, { color: palette.ink }]}>
        {now.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
      </Text>
      <Rise index={0}>
        <Text style={[styles.hero, { fontSize: 56, lineHeight: 60, color: palette.ink }]}>🔥 {progress.streak}</Text>
      </Rise>
      <View style={styles.cal}>
        {'MTWTFSS'.split('').map((day, i) => (
          <Text key={`${day}-${i}`} style={[styles.calHead, { color: palette.mute }]}>{day}</Text>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <View key={`e${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1;
          const cellTime = new Date(year, month, day).getTime();
          const beforeJoin = cellTime < joinedTime;
          const completed = !beforeJoin && progress.dailyDone.includes(new Date(year, month, day).toDateString());
          const isToday = cellTime === todayTime;
          return (
            <View
              key={day}
              accessibilityState={{ disabled: beforeJoin }}
              style={[
                styles.calCell,
                {
                  backgroundColor: completed ? palette.ink : palette.soft,
                  opacity: beforeJoin ? 0.35 : 1,
                },
                isToday && !completed && { backgroundColor: 'transparent', borderWidth: 2, borderColor: palette.acc },
              ]}
            >
              <Text style={{ color: completed ? palette.paper : beforeJoin ? palette.mute : palette.ink, fontWeight: '700', fontSize: 12 }}>
                {completed ? '✓' : day}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.soft, justifyContent: 'space-between' }]}>
        <View style={styles.pipRow}>
          {Array.from({ length: 7 }, (_, i) => (
            <View key={i} style={[styles.pip, { backgroundColor: i < week ? palette.ink : palette.soft }]} />
          ))}
        </View>
        <Text style={{ fontSize: 28 }}>🎁</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={done}
        onPress={onPlay}
        style={[
          styles.cta,
          {
            backgroundColor: done ? palette.ink : palette.acc,
            opacity: done ? 0.45 : 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          },
        ]}
      >
        <Text style={{ fontSize: 19 }}>{done ? '✓' : activeDailyMeta.icon}</Text>
        <View style={{ alignItems: 'flex-start' }}>
          <Text style={[styles.ctaText, { color: '#fff', fontSize: 15.5 }]}>
            {done ? 'Done for today' : `Play ${activeDailyTheme.label}`}
          </Text>
          {done ? null : (
            <Text style={{ color: 'rgba(255,255,255,0.88)', fontWeight: '700', fontSize: 11.5 }}>
              Daily Blitz · {activeDailyMeta.tagline}
            </Text>
          )}
        </View>
      </Pressable>
      <View style={{ marginTop: 14 }}>
        {dailyGamesGrid}
      </View>
    </ScrollView>
  );
}

function Shop({
  palette,
  progress,
  onToast,
  onRefer,
  wide = false,
}: {
  palette: (typeof PALETTE)['paper'];
  progress: ReturnType<typeof useProgress>;
  onToast: (message: string) => void;
  onRefer: () => void;
  wide?: boolean;
}) {
  const { user: shopUser } = useSession();
  const freePlay = shopUser?.role === 'admin' || shopUser?.role === 'super';
  const packs = [
    [1, 30],
    [3, 80],
    [10, 220],
  ] as const;
  function buy(count: number, price: number) {
    if (progress.coins < price) {
      onToast('Not enough coins');
      return;
    }
    patchProgress({ coins: progress.coins - price, hints: progress.hints + count });
    onToast(`+${count} hints`);
  }
  if (wide) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={desk.pagePad}>
        <View style={desk.pageHead}>
          <View>
            <Text style={[desk.pageTitle, { color: palette.ink }]}>Shop</Text>
            <Text style={{ color: palette.mute, fontWeight: '700', marginTop: 4 }}>Hints mark one arrow you can clear.</Text>
          </View>
          <View style={[styles.chip, { backgroundColor: palette.card }]}>
            <Text style={[styles.chipText, { color: palette.ink }]}>{progress.coins} coins</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refer and Earn"
          onPress={onRefer}
          style={[desk.wideCard, { backgroundColor: palette.ink, borderColor: palette.ink }]}
        >
          <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: palette.acc, alignItems: 'center', justifyContent: 'center' }}>
            <SocialIcon name="gift" color="#fff" size={22} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: palette.paper, fontWeight: '900', fontSize: 18 }}>Invite &amp; Earn +500 Coins</Text>
            <Text style={{ color: palette.paper, opacity: 0.78, fontWeight: '600' }}>You get 500 coins and your friend gets 100 coins after their first game.</Text>
          </View>
          <Text style={{ color: palette.acc, fontWeight: '900', fontSize: 15 }}>Refer →</Text>
        </Pressable>
        <View style={desk.packRow}>
          {packs.map(([count, price]) => (
            <Pressable
              key={count}
              accessibilityRole="button"
              onPress={() => buy(count, price)}
              style={[desk.packCard, { backgroundColor: palette.card, borderColor: palette.soft }]}
            >
              <Text style={{ color: palette.mute, fontWeight: '800' }}>{count === 1 ? '1 hint' : `${count} hints`}</Text>
              <Text style={[desk.statNum, { color: palette.ink }]}>{count}</Text>
              <Text style={{ color: palette.ink, fontWeight: '800' }}>{price} coins</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[styles.section, { color: palette.mute, marginTop: 8 }]}>Themes</Text>
        <View style={desk.packRow}>
          {THEMES.map((theme) => {
            const locked = !freePlay && progress.lv < theme.unlock;
            const equipped = progress.theme === theme.name;
            return (
              <Pressable
                key={theme.name}
                accessibilityRole="button"
                accessibilityLabel={theme.name}
                sfx="option"
                onPress={() => {
                  if (locked) {
                    onToast(`Reach level ${theme.unlock} to unlock`);
                  } else {
                    patchProgress({ theme: theme.name });
                  }
                }}
                style={[desk.packCard, { backgroundColor: theme.swatch, borderColor: equipped ? palette.ink : palette.soft, borderWidth: equipped ? 3 : 1, opacity: locked ? 0.55 : 1 }]}
              >
                <Text style={{ color: theme.name === 'ink' ? '#F1EFE8' : '#16161A', fontWeight: '800', fontSize: 18, textTransform: 'capitalize' }}>{theme.name}</Text>
                <Text style={{ color: theme.name === 'ink' ? '#F1EFE8' : '#16161A', fontWeight: '700' }}>
                  {locked ? `Level ${theme.unlock}` : equipped ? 'In use' : 'Use this'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <View style={styles.bar}>
        <View />
        <View style={[styles.chip, { backgroundColor: palette.soft }]}>
          <Text style={[styles.chipText, { color: palette.ink }]}>🪙 {progress.coins}</Text>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Refer and Earn"
        onPress={onRefer}
        style={[styles.card, { backgroundColor: palette.ink, borderColor: palette.ink, marginTop: 4 }]}
      >
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: palette.acc, alignItems: 'center', justifyContent: 'center' }}>
          <SocialIcon name="gift" color="#fff" size={20} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: palette.paper, fontWeight: '900', fontSize: 15 }}>Refer &amp; Earn +500 Coins</Text>
          <Text style={{ color: palette.paper, opacity: 0.75, fontWeight: '600', fontSize: 12 }}>You +500 · Friend +100 after 1st game</Text>
        </View>
        <Text style={{ color: palette.acc, fontWeight: '900', fontSize: 14 }}>→</Text>
      </Pressable>
      <Text style={[styles.h, { color: palette.ink }]}>💡</Text>
      <View style={styles.grid3}>
        {packs.map(([count, price]) => (
          <Pressable
            key={count}
            accessibilityRole="button"
            onPress={() => {
              if (progress.coins < price) {
                onToast('🪙');
                return;
              }
              patchProgress({ coins: progress.coins - price, hints: progress.hints + count });
              onToast(`+${count} 💡`);
            }}
            style={[styles.pack, { backgroundColor: palette.card, borderColor: palette.soft }]}
          >
            <Text style={styles.tileMark}>💡</Text>
            <Text style={[styles.packN, { color: palette.ink }]}>{count}</Text>
            <Text style={[styles.price, { backgroundColor: palette.soft, color: palette.ink }]}>{price}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.tileRow}>
        {THEMES.map((theme) => {
          const locked = !freePlay && progress.lv < theme.unlock;
          const equipped = progress.theme === theme.name;
          return (
            <Pressable
              key={theme.name}
              accessibilityRole="button"
              accessibilityLabel={theme.name}
              sfx="option"
              onPress={() => {
                if (locked) {
                  onToast(`Reach level ${theme.unlock} to unlock`);
                } else {
                  patchProgress({ theme: theme.name });
                }
              }}
              style={[styles.tile, { backgroundColor: theme.swatch, borderColor: equipped ? palette.ink : palette.soft, borderWidth: equipped ? 3 : 1, opacity: locked ? 0.45 : 1 }]}
            >
              <Text style={{ fontSize: 18 }}>{locked ? '🔒' : equipped ? '✓' : ''}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function Settings({
  palette,
  progress,
  onToast,
  wide = false,
}: {
  palette: (typeof PALETTE)['paper'];
  progress: ReturnType<typeof useProgress>;
  onToast: (message: string) => void;
  wide?: boolean;
}) {
  const router = useRouter();
  const { user, signOut, rename, deleteAccount } = useSession();
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showMoreAccount, setShowMoreAccount] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const shown = user ? user.nameChange || user.name : '';
  const initial = (shown.trim().charAt(0) || 'P').toUpperCase();
  const freePlay = user?.role === 'admin' || user?.role === 'super';
  const activeWorldTheme = soloThemeForLevel(progress.lv);
  const appVersion = Constants.expoConfig?.version ?? '1.1.16';
  const rows: {
    key: 'snd' | 'hap' | 'rem' | 'worldTheme' | 'pathGuides';
    label: string;
    subtitle: string;
    tint: string;
    bg: string;
  }[] = [
    { key: 'snd', label: 'Sound', subtitle: 'Effects & UI clicks', tint: '#EA580C', bg: 'rgba(234,88,12,0.13)' },
    { key: 'hap', label: 'Haptics', subtitle: 'Touch vibration feedback', tint: '#7C3AED', bg: 'rgba(124,58,237,0.13)' },
    ...(activeWorldTheme
      ? [{ key: 'worldTheme' as const, label: activeWorldTheme.label, subtitle: 'World stage colors & decor', tint: '#059669', bg: 'rgba(16,185,129,0.14)' }]
      : []),
    { key: 'pathGuides', label: 'Path grid lines', subtitle: 'Show arrow exit lanes', tint: '#2563EB', bg: 'rgba(37,99,235,0.13)' },
    { key: 'rem', label: 'Reminder', subtitle: 'Daily streak nudge', tint: '#D97706', bg: 'rgba(245,158,11,0.15)' },
  ];

  const deleteReasons = [
    'Taking a break',
    'Too hard or confusing',
    'Starting fresh',
    'Privacy or other',
  ] as const;
  const deleteTypedOk = deleteConfirmText.trim().toUpperCase() === 'DELETE';

  function closeDeleteModal() {
    if (deleting) return;
    setDeleteAsk(false);
    setDeleteStep(1);
    setDeleteReason('');
    setDeleteConfirmText('');
  }

  function runDelete() {
    if (deleting || !deleteTypedOk) return;
    setDeleting(true);
    void deleteAccount().then((error) => {
      setDeleting(false);
      setDeleteAsk(false);
      setDeleteStep(1);
      setDeleteReason('');
      setDeleteConfirmText('');
      if (error) onToast('Could not delete this account');
    });
  }

  function runCopyGuestId() {
    if (!user?.guest) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard
        .writeText(user.id)
        .then(() => onToast(`Copied ${user.id}`))
        .catch(() => {
          void Share.share({ message: user.id }).catch(() => undefined);
        });
      return;
    }
    void Share.share({ message: user.id }).catch(() => undefined);
  }

  function submitRename() {
    setSaving(true);
    void rename(draft).then((error) => {
      setSaving(false);
      if (error) {
        onToast(error === 'name' || error === 'taken' ? AUTH_MESSAGES[error] : 'Could not save');
        return;
      }
      setEditing(false);
      onToast('Name saved');
    });
  }

  const deletePrompt = (
    <Modal visible={deleteAsk} transparent animationType="fade" onRequestClose={closeDeleteModal}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.52)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <View style={[styles.leaveCard, { backgroundColor: palette.card, gap: 12, maxWidth: 400, width: '100%' }]}>
          {deleteStep === 1 ? (
            <>
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 19, textAlign: 'center' }}>
                Before you go…
              </Text>
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 13.5, textAlign: 'center', lineHeight: 19 }}>
                Why do you want to delete your account? Your level, coins, streak, and friends will be removed.
              </Text>
              <View style={{ gap: 8 }}>
                {deleteReasons.map((reason) => {
                  const picked = deleteReason === reason;
                  return (
                    <Pressable
                      key={reason}
                      accessibilityRole="button"
                      sfx="option"
                      onPress={() => setDeleteReason(reason)}
                      style={{
                        borderRadius: 14,
                        borderWidth: picked ? 2 : 1,
                        borderColor: picked ? palette.acc : palette.soft,
                        backgroundColor: picked ? 'rgba(255,90,60,0.1)' : palette.paper,
                        paddingVertical: 11,
                        paddingHorizontal: 14,
                      }}
                    >
                      <Text style={{ color: palette.ink, fontWeight: picked ? '800' : '600', fontSize: 13.5, textAlign: 'center' }}>
                        {reason}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable accessibilityRole="button" disabled={deleting} sfx="option" onPress={closeDeleteModal} style={[styles.cta, { backgroundColor: palette.ink }]}>
                <Text style={[styles.ctaText, { color: palette.paper, fontSize: 15.5 }]}>Keep my account</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!deleteReason}
                sfx="option"
                hitSlop={8}
                onPress={() => setDeleteStep(2)}
                style={{ alignSelf: 'center', opacity: deleteReason ? 1 : 0.4, paddingVertical: 4 }}
              >
                <Text style={{ color: palette.mute, fontWeight: '700', fontSize: 12.5, textDecorationLine: 'underline' }}>
                  Continue to delete
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 19, textAlign: 'center' }}>
                Confirm delete
              </Text>
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 13.5, textAlign: 'center', lineHeight: 19 }}>
                This cannot be undone. Type <Text style={{ color: palette.ink, fontWeight: '900' }}>DELETE</Text> below to confirm.
              </Text>
              <TextInput
                value={deleteConfirmText}
                onChangeText={setDeleteConfirmText}
                accessibilityLabel="Type DELETE to confirm"
                placeholder="Type DELETE"
                placeholderTextColor={palette.mute}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={10}
                style={[
                  styles.nameInput,
                  {
                    color: palette.ink,
                    backgroundColor: palette.paper,
                    borderColor: deleteTypedOk ? colors.red : palette.soft,
                    textAlign: 'center',
                    letterSpacing: 1.5,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                disabled={deleting}
                sfx="option"
                onPress={closeDeleteModal}
                style={[styles.cta, { backgroundColor: palette.ink }]}
              >
                <Text style={[styles.ctaText, { color: palette.paper, fontSize: 15.5 }]}>Keep my account</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={deleting || !deleteTypedOk}
                sfx="click"
                onPress={runDelete}
                style={[
                  styles.cta,
                  {
                    backgroundColor: colors.red,
                    opacity: deleting || !deleteTypedOk ? 0.35 : 1,
                  },
                ]}
              >
                <Text style={[styles.ctaText, { color: colors.accentInk, fontSize: 15.5 }]}>
                  {deleting ? 'Deleting…' : 'Delete permanently'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={deleting}
                sfx="option"
                hitSlop={6}
                onPress={() => setDeleteStep(1)}
                style={{ alignSelf: 'center', paddingVertical: 2 }}
              >
                <Text style={{ color: palette.mute, fontWeight: '700', fontSize: 12 }}>← Back</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );

  useEffect(() => {
    if (deleteAsk) playSfx('popup');
  }, [deleteAsk]);

  const cardSurface = {
    backgroundColor: palette.card,
    borderColor: palette.soft,
    borderWidth: 1,
    borderRadius: 22,
    padding: wide ? 20 : 16,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  } as const;

  const sectionLabel = {
    color: palette.acc,
    fontWeight: '800' as const,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase' as const,
  };

  const profileCard = user ? (
    <View style={[cardSurface, { gap: 12 }]}>
      {editing ? (
        <View style={{ gap: 10 }}>
          <Text style={sectionLabel}>Edit username</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            accessibilityLabel="Username"
            placeholder="Username"
            placeholderTextColor={palette.mute}
            maxLength={20}
            autoCapitalize="none"
            style={[styles.nameInput, { color: palette.ink, backgroundColor: palette.paper, borderColor: palette.soft }]}
          />
          <View style={styles.editRow}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => {
                setEditing(false);
                setShowMoreAccount(false);
              }}
              style={[styles.editBtn, { flex: 1, backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 14 }}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={saving} onPress={submitRename} style={[styles.editBtn, { flex: 1, backgroundColor: palette.ink }]}>
              <Text style={{ color: palette.paper, fontWeight: '800', fontSize: 14 }}>{saving ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          </View>
          {showMoreAccount ? (
            <Pressable
              accessibilityRole="button"
              sfx="option"
              hitSlop={8}
              onPress={() => {
                setEditing(false);
                setShowMoreAccount(false);
                setDeleteAsk(true);
              }}
              style={{ alignSelf: 'center', marginTop: 4 }}
            >
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 12, textDecorationLine: 'underline' }}>
                Delete account
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More account options"
              sfx="option"
              hitSlop={8}
              onPress={() => setShowMoreAccount(true)}
              style={{ alignSelf: 'center', marginTop: 4, opacity: 0.65 }}
            >
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 11.5 }}>
                More options
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: 'rgba(255,90,60,0.14)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: palette.acc,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontSize: 19, fontWeight: '900' }}>{initial}</Text>
            </View>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 18, flexShrink: 1 }} numberOfLines={1}>
                {shown}
              </Text>
              <View
                style={{
                  backgroundColor: 'rgba(245,158,11,0.16)',
                  borderRadius: 99,
                  paddingHorizontal: 9,
                  paddingVertical: 2,
                }}
              >
                <Text style={{ color: '#B45309', fontWeight: '800', fontSize: 11 }}>
                  Lv {progress.lv}
                </Text>
              </View>
            </View>
            {user.guest && user.nameChange ? (
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 12.5 }}>Guest account</Text>
            ) : user.guest ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy Guest ID"
                sfx="option"
                hitSlop={6}
                onPress={runCopyGuestId}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' }}
              >
                <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 13 }} numberOfLines={1}>
                  Guest · {user.id}
                </Text>
                <SettingsIcon name="copy" color={palette.mute} />
              </Pressable>
            ) : (
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 13 }} numberOfLines={1}>
                {user.email}
              </Text>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit name"
            sfx="option"
            onPress={() => {
              setDraft(shown);
              setShowMoreAccount(false);
              setEditing(true);
            }}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 99,
              backgroundColor: 'rgba(47,107,255,0.12)',
            }}
          >
            <Text style={{ color: '#2F6BFF', fontWeight: '800', fontSize: 13 }}>Edit</Text>
          </Pressable>
        </View>
      )}
    </View>
  ) : null;

  const appearanceCard = (
    <View style={[cardSurface, { gap: 14 }]}>
      <View style={{ gap: 10 }}>
        <Text style={sectionLabel}>Theme</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {THEMES.map((theme) => {
            const locked = !freePlay && progress.lv < theme.unlock;
            const equipped = progress.theme === theme.name;
            const labelColor = theme.name === 'ink' ? '#F1EFE8' : '#16161A';
            return (
              <Pressable
                key={theme.name}
                accessibilityRole="button"
                accessibilityLabel={theme.name}
                sfx="option"
                onPress={() => {
                  if (locked) onToast(`Reach level ${theme.unlock} to unlock`);
                  else patchProgress({ theme: theme.name });
                }}
                style={{
                  flex: 1,
                  minHeight: 54,
                  borderRadius: 16,
                  backgroundColor: theme.swatch,
                  borderColor: equipped ? palette.acc : palette.soft,
                  borderWidth: equipped ? 2.5 : 1,
                  opacity: locked ? 0.52 : 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  {equipped ? <SettingsIcon name="check" color={labelColor} /> : locked ? <SettingsIcon name="lock" color={labelColor} /> : null}
                  <Text style={{ color: labelColor, fontWeight: '800', fontSize: 13, textTransform: 'capitalize' }}>
                    {theme.name}
                  </Text>
                </View>
                {locked ? (
                  <Text style={{ color: labelColor, fontSize: 10.5, fontWeight: '700', opacity: 0.8 }}>
                    Lv {theme.unlock}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: palette.soft }} />
      <View style={{ gap: 8 }}>
        <Text style={sectionLabel}>Seasonal</Text>
        <HolidayThemePicker selected={progress.holidayTheme} palette={palette} />
      </View>
      <View style={{ height: 1, backgroundColor: palette.soft }} />
      <TutorialTarget id="settings-theme" style={{ gap: 8 }}>
        <Text style={{ color: palette.ink, fontWeight: '900', fontSize: 17 }}>
          Daily Blitz themes
        </Text>
        <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 12.5, lineHeight: 17 }}>
          Background, colours and sounds across the whole app.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Turn Daily Blitz theme off"
            accessibilityState={{
              selected: (progress.dailyBlitzTheme ?? 'off') === 'off' || progress.dailyBlitzTheme === 'auto',
            }}
            sfx="option"
            onPress={() => {
              patchProgress({ dailyBlitzTheme: 'off' });
              onToast('Default theme active');
            }}
            style={{
              paddingHorizontal: 18,
              paddingVertical: 11,
              borderRadius: 999,
              backgroundColor:
                (progress.dailyBlitzTheme ?? 'off') === 'off' || progress.dailyBlitzTheme === 'auto'
                  ? palette.ink
                  : palette.soft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                color:
                  (progress.dailyBlitzTheme ?? 'off') === 'off' || progress.dailyBlitzTheme === 'auto'
                    ? palette.paper
                    : palette.ink,
                fontWeight: '800',
                fontSize: 13.5,
              }}
            >
              Off
            </Text>
          </Pressable>
          {DAILY_BLITZ_SETTINGS_ORDER.map((themeId) => {
            const theme = DAILY_BLITZ_THEME_LIST.find((t) => t.id === themeId);
            if (!theme) return null;
            const meta = DAILY_BLITZ_THEME_SWATCHES[theme.id];
            const unlocked = isDailyBlitzThemeUnlocked(
              theme.id,
              progress.lv,
              progress.multiplayerCompletedMatches,
            );
            const selected = (progress.dailyBlitzTheme ?? 'off') === theme.id;
            return (
              <Pressable
                key={theme.id}
                accessibilityRole="button"
                accessibilityLabel={
                  unlocked
                    ? `${theme.label} Daily Blitz theme`
                    : `${theme.label} locked`
                }
                accessibilityState={{ selected, disabled: !unlocked }}
                sfx="option"
                onPress={() => {
                  if (!unlocked) {
                    onToast(
                      dailyBlitzUnlockMessage(
                        theme.id,
                        progress.lv,
                        progress.multiplayerCompletedMatches,
                      ),
                    );
                    return;
                  }
                  patchProgress({ dailyBlitzTheme: theme.id });
                  onToast(`${theme.label} theme selected`);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 15,
                  paddingVertical: 11,
                  borderRadius: 999,
                  backgroundColor: selected ? palette.ink : palette.soft,
                  opacity: unlocked ? 1 : 0.62,
                  borderWidth: selected ? 1.5 : 0,
                  borderColor: selected ? palette.acc : 'transparent',
                }}
              >
                <Text style={{ fontSize: 14 }}>{unlocked ? meta.icon : '🔒'}</Text>
                <Text
                  style={{
                    color: selected ? palette.paper : unlocked ? palette.ink : palette.mute,
                    fontWeight: '800',
                    fontSize: 13.5,
                  }}
                >
                  {theme.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 12, lineHeight: 17, marginTop: 2 }}>
          Locked themes open with multiplayer games and solo levels. Tap one to see what&apos;s left.
        </Text>
      </TutorialTarget>
    </View>
  );

  const preferencesCard = (
    <View style={[cardSurface, { paddingBottom: 6, gap: 4 }]}>
      <Text style={[sectionLabel, { marginBottom: 2 }]}>Preferences</Text>
      {rows.map((row, idx) => {
        const active = progress[row.key];
        return (
          <View
            key={row.key}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 13,
              borderBottomColor: palette.soft,
              borderBottomWidth: idx < rows.length - 1 ? 1 : 0,
            }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                backgroundColor: active ? row.bg : palette.soft,
                opacity: active ? 1 : 0.65,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <SettingsIcon name={row.key} color={active ? row.tint : palette.mute} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={{ color: palette.ink, fontWeight: '700', fontSize: 15 }}>{row.label}</Text>
              <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 12 }}>{row.subtitle}</Text>
            </View>
            <Toggle
              on={active}
              ink={row.tint}
              soft={palette.soft}
              paper="#FFFFFF"
              onPress={() => {
                patchProgress({ [row.key]: !active });
                if (row.key === 'rem' && !active) onToast('Daily reminder enabled');
              }}
            />
          </View>
        );
      })}
    </View>
  );

  const accountCard = (
    <View style={[cardSurface, { gap: 10 }]}>
      <Pressable
        accessibilityRole="button"
        onPress={signOut}
        style={{
          minHeight: 46,
          borderRadius: 15,
          backgroundColor: 'rgba(239,68,68,0.08)',
          borderWidth: 1,
          borderColor: 'rgba(239,68,68,0.22)',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 15 }}>Sign out</Text>
      </Pressable>
      {freePlay ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(user?.role === 'super' ? '/super-admin' : '/admin')}
          style={{
            minHeight: 46,
            borderRadius: 15,
            backgroundColor: palette.acc,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: colors.accentInk, fontWeight: '800', fontSize: 15 }}>Admin panel</Text>
        </Pressable>
      ) : null}
      <View style={{ borderTopWidth: 1, borderTopColor: palette.soft, paddingTop: 4 }}>
        <LegalLinks ink={palette.ink} mute={palette.mute} />
      </View>
    </View>
  );

  const versionFooter = (
    <Text style={{ color: palette.mute, fontWeight: '600', fontSize: 11.5, textAlign: 'center', opacity: 0.72, paddingVertical: 4 }}>
      Dual Dart · v{appVersion}
    </Text>
  );

  if (wide) {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 32, paddingBottom: 48, gap: 20, maxWidth: 960, width: '100%', alignSelf: 'center' }}
        >
          <Text style={[desk.pageTitle, { color: palette.ink }]}>Settings</Text>
          <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
            <View style={{ flex: 1.05, gap: 16 }}>
              {profileCard}
              {appearanceCard}
            </View>
            <View style={{ flex: 0.95, gap: 16 }}>
              {preferencesCard}
              {accountCard}
            </View>
          </View>
          {versionFooter}
        </ScrollView>
        {deletePrompt}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.pad, { gap: 14 }]}>
        <Text style={[styles.h, { color: palette.ink }]}>Settings</Text>
        {profileCard}
        {appearanceCard}
        {preferencesCard}
        {accountCard}
        {versionFooter}
      </ScrollView>
      {deletePrompt}
    </View>
  );
}

function SettingsIcon({
  name,
  color,
}: {
  name: 'snd' | 'hap' | 'rem' | 'worldTheme' | 'pathGuides' | 'off' | 'christmas' | 'newYear' | 'check' | 'lock' | 'copy';
  color: string;
}) {
  const stroke = {
    width: 18,
    height: 18,
    fill: 'none' as const,
    stroke: color,
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (name === 'snd') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Path d="M11 5L6 9H3v6h3l5 4V5z" />
        <Path d="M15.5 8.5a5 5 0 010 7" />
        <Path d="M18.5 6a8.5 8.5 0 010 12" />
      </Svg>
    );
  }
  if (name === 'hap') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Rect x="7" y="4" width="10" height="16" rx="2" />
        <Path d="M4 9v6M20 9v6" />
      </Svg>
    );
  }
  if (name === 'worldTheme') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="8" />
        <Path d="M4.5 12h15M12 4a12 12 0 010 16M12 4a12 12 0 000 16" />
      </Svg>
    );
  }
  if (name === 'pathGuides') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Rect x="4" y="4" width="16" height="16" rx="2" />
        <Line x1="4" y1="12" x2="20" y2="12" />
        <Line x1="12" y1="4" x2="12" y2="20" />
      </Svg>
    );
  }
  if (name === 'rem') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Path d="M6 17h12l-1.5-2.5V10a4.5 4.5 0 00-9 0v4.5L6 17z" />
        <Path d="M10 19a2 2 0 004 0" />
      </Svg>
    );
  }
  if (name === 'off') {
    return (
      <Svg {...stroke} width={14} height={14} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="7" />
      </Svg>
    );
  }
  if (name === 'check') {
    return (
      <Svg {...stroke} width={13} height={13} strokeWidth={2.6} viewBox="0 0 24 24">
        <Path d="M5 12.5l4.5 4.5L19 7.5" />
      </Svg>
    );
  }
  if (name === 'lock') {
    return (
      <Svg {...stroke} width={12.5} height={12.5} strokeWidth={2.1} viewBox="0 0 24 24">
        <Rect x="5" y="11" width="14" height="10" rx="2" />
        <Path d="M8 11V8a4 4 0 018 0v3" />
      </Svg>
    );
  }
  if (name === 'copy') {
    return (
      <Svg {...stroke} width={12.5} height={12.5} strokeWidth={2} viewBox="0 0 24 24">
        <Rect x="9" y="9" width="11" height="11" rx="2" />
        <Path d="M5 15H4a1 1 0 01-1-1V5a2 2 0 012-2h9a1 1 0 011 1v1" />
      </Svg>
    );
  }
  if (name === 'christmas') {
    return (
      <Svg {...stroke} width={14} height={14} viewBox="0 0 24 24">
        <Path d="M12 3L6 11h4l-3 6h10l-3-6h4L12 3z" />
        <Line x1="12" y1="17" x2="12" y2="21" />
      </Svg>
    );
  }
  return (
    <Svg {...stroke} width={14} height={14} viewBox="0 0 24 24">
      <Path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
    </Svg>
  );
}

function HolidayThemePicker({
  selected,
  palette,
}: {
  selected: HolidayTheme;
  palette: (typeof PALETTE)['paper'];
}) {
  const options: { value: HolidayTheme; label: string; activeBg: string; activeFg: string }[] = [
    { value: 'off', label: 'Off', activeBg: palette.ink, activeFg: palette.paper },
    { value: 'christmas', label: 'Christmas', activeBg: '#059669', activeFg: '#FFFFFF' },
    { value: 'newYear', label: 'New Year', activeBg: '#7C3AED', activeFg: '#FFFFFF' },
  ];

  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: palette.soft,
        borderRadius: 14,
        padding: 4,
        gap: 4,
      }}
    >
      {options.map((option) => {
        const active = selected === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={`${option.label} seasonal theme`}
            sfx="option"
            onPress={() => patchProgress({ holidayTheme: option.value })}
            style={{
              flex: 1,
              minHeight: 38,
              borderRadius: 11,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              backgroundColor: active ? option.activeBg : 'transparent',
            }}
          >
            <SettingsIcon name={option.value} color={active ? option.activeFg : palette.ink} />
            <Text style={{ color: active ? option.activeFg : palette.ink, fontWeight: '800', fontSize: 12.5 }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Toggle({ on, ink, soft, paper, onPress }: { on: boolean; ink: string; soft: string; paper: string; onPress: () => void }) {
  const x = useRef(new Animated.Value(on ? 22 : 0)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: on ? 22 : 0, useNativeDriver: nativeDriver, speed: 18, bounciness: 8 }).start();
  }, [on, x]);
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} sfx="option" onPress={onPress} style={[styles.tg, { backgroundColor: on ? ink : soft }]}>
      <Animated.View style={[styles.knob, { backgroundColor: paper, transform: [{ translateX: x }] }]} />
    </Pressable>
  );
}

function builtDuel(seed: number): Level | null {
  try {
    return makeQuickDuelLevel(seed >>> 0);
  } catch {
    return null;
  }
}

type NetPlayer = { id: string; name: string; emoji: string; seat: Seat; bot?: boolean };

type NetRoom = {
  code: string;
  seed: number;
  started: boolean;
  winnerId: string | null;
  winReason: WinReason | null;
  hostId: string;
  turn: Seat;
  turnDeadline: number | null;
  moveSeconds?: number;
  hearts: Record<Seat, number>;
  blasts: Record<Seat, number>;
  removed: string[];
  reaction: { seat: Seat; emoji: string; nonce: number } | null;
  rematch?: { fromId: string; expiresAt: number } | null;
  players: NetPlayer[];
};

const ONLINE_SEARCH_SECONDS = 10;
const ONLINE_LOCAL_FALLBACK_MS = ONLINE_SEARCH_SECONDS * 1000;
const ONLINE_ROOM_EVENT_GRACE_MS = 250;
const BOT_NAMES = [
  'Saravanan', 'Liam', 'Arlo', 'Ravi', 'Milan', 'Soren', 'Malik', 'Mateo', 'Kiran', 'Rafael',
  'Magnus', 'Callum', 'Xavier', 'Nikolai', 'Leandro', 'Giovanni', 'Santiago', 'Alistair', 'Leonardo', 'Benjamin',
];
const BOT_EMOJIS = ['🚀', '🐯', '👑', '🐸', '🦊', '🐼', '🦄', '🐺'];

function otherNetSeat(seat: Seat): Seat {
  return seat === 1 ? 2 : 1;
}

/** Bot match started on this device (local: player ids). */
function isLocalBotRoom(room: NetRoom | null | undefined) {
  if (!room?.players.some((player) => player.bot)) return false;
  return room.players.some((player) => String(player.id).startsWith('local:'));
}

/** Any match with a bot — always driven on this device (never wait on socket launches). */
function roomHasBot(room: NetRoom | null | undefined) {
  return Boolean(room?.players.some((player) => player.bot));
}

type DuelAutoAction =
  | { type: 'create'; inviteFriendId: string; inviteFriendName: string; nonce: number }
  | { type: 'join'; code: string; nonce: number }
  | null;

function Duel({
  palette,
  autoAction,
  onAutoActionHandled,
  onBack,
  onOpenFriends,
  onlineFriendCount = 0,
  pendingSocialCount = 0,
}: {
  palette: (typeof PALETTE)['paper'];
  autoAction?: DuelAutoAction;
  onAutoActionHandled?: () => void;
  onBack: () => void;
  onOpenFriends?: () => void;
  onlineFriendCount?: number;
  pendingSocialCount?: number;
}) {
  const router = useRouter();
  const { width: duelWidth } = useWindowDimensions();
  const progress = useProgress();
  const { user } = useSession();
  const playerName = user?.name || 'Player';
  const socketRef = useRef<Socket | null>(null);
  const localMatchRef = useRef(false);
  const pendingFriendInviteRef = useRef<{ id: string; name: string } | null>(null);
  const lastAutoNonceRef = useRef<number>(0);
  const onAutoActionHandledRef = useRef(onAutoActionHandled);
  onAutoActionHandledRef.current = onAutoActionHandled;
  const botMissedTurnRef = useRef<string | null>(null);
  const searchingRef = useRef(false);
  const searchAttemptRef = useRef(0);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchDeadlineRef = useRef<number | null>(null);
  const startLocalBotMatchRef = useRef<() => void>(() => {});
  const goBackRef = useRef<() => void>(() => {});
  const cancelSearchRef = useRef<() => void>(() => {});
  const myIdRef = useRef('');
  const [room, setRoom] = useState<NetRoom | null>(null);
  const [botThinkClock, setBotThinkClock] = useState<{ turnKey: string; deadline: number; durationMs: number } | null>(null);
  const botThinkClockRef = useRef<{ turnKey: string; deadline: number; durationMs: number } | null>(null);
  const [myId, setMyId] = useState('');
  const [code, setCode] = useState('');
  const [watchInput, setWatchInput] = useState('');
  const [note, setNote] = useState('');
  const [lobby, setLobby] = useState<'menu' | 'code' | 'online' | 'stream'>('menu');
  const [searchSeconds, setSearchSeconds] = useState(ONLINE_SEARCH_SECONDS);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [streakEarned, setStreakEarned] = useState<StreakEarnedInfo | null>(null);
  const [entryPromptVisible, setEntryPromptVisible] = useState(false);
  const pendingEntryActionRef = useRef<(() => void) | null>(null);
  const entryConfirmationRef = useRef(false);
  const roomCodeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomCodeConnectHandlerRef = useRef<(() => void) | null>(null);
  myIdRef.current = myId;

  function clientOwnsBotMatch(current: NetRoom | null | undefined) {
    // Bot games must run locally. Socket-driven bot rooms left the board disabled when
    // launches were ignored (reconnect / asBot miss) and the turn never left the bot.
    return roomHasBot(current);
  }

  function requestMatchEntry(action: () => void) {
    pendingEntryActionRef.current = action;
    setEntryPromptVisible(true);
  }

  async function confirmMatchEntry() {
    if (!canAffordMatch(coinBalance()) || entryConfirmationRef.current) return;
    const action = pendingEntryActionRef.current;
    if (!action) return;
    pendingEntryActionRef.current = null;
    entryConfirmationRef.current = true;
    try {
      await showMultiplayerInterstitialIfDue();
      setEntryPromptVisible(false);
      action();
    } finally {
      entryConfirmationRef.current = false;
    }
  }

  function cancelMatchEntry() {
    if (entryConfirmationRef.current) return;
    pendingEntryActionRef.current = null;
    setEntryPromptVisible(false);
  }

  useOnlineMatchPurse(
    room,
    myId,
    () => {
      setNote('You need 50 coins to play online.');
      socketRef.current?.disconnect();
      socketRef.current = null;
      localMatchRef.current = false;
      setRoom(null);
    },
    (result) => setNote(matchResultLabel(result)),
    (clear) => {
      if (clear.streakCredited) setStreakEarned({ streak: clear.streak, weekBonus: clear.weekBonus });
    },
    () => router.push('/leaderboard'),
  );

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (roomCodeTimeoutRef.current) clearTimeout(roomCodeTimeoutRef.current);
      if (roomCodeConnectHandlerRef.current) {
        socketRef.current?.off('connect', roomCodeConnectHandlerRef.current);
      }
      searchingRef.current = false;
      socketRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (lobby !== 'online' || !searchingRef.current) return;
    const timer = setInterval(() => {
      const deadline = searchDeadlineRef.current;
      const seconds = deadline == null ? 0 : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSearchSeconds(seconds);
      if (seconds === 0) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [lobby]);

  function clearSearchTimer() {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    searchDeadlineRef.current = null;
  }

  function dropSocket() {
    const socket = socketRef.current;
    if (!socket) return;
    try {
      socket.emit('queue-leave');
    } catch {
      /* ignore */
    }
    socket.removeAllListeners();
    socket.disconnect();
    socketRef.current = null;
  }

  function actingSeat(current: NetRoom, asBot?: boolean): Seat | null {
    if (asBot) {
      const botPlayer = current.players.find((player) => player.bot);
      if (!botPlayer || current.turn !== botPlayer.seat) return null;
      return botPlayer.seat;
    }
    const self = current.players.find((player) => player.id === myIdRef.current);
    if (self && current.turn === self.seat) return self.seat;
    // Local bot matches: allow the human seat even if myId briefly mismatches after a race.
    if (clientOwnsBotMatch(current)) {
      const human = current.players.find((player) => !player.bot);
      if (human && current.turn === human.seat) return human.seat;
    }
    return null;
  }

  function localDeadline(seconds: number) {
    return Date.now() + Math.max(1, seconds) * 1000;
  }

  function refreshHumanMoveClock() {
    setRoom((prev) => {
      if (!prev?.started || prev.winnerId || !roomHasBot(prev)) return prev;
      const human = prev.players.find((player) => !player.bot);
      if (!human || prev.turn !== human.seat) return prev;
      const moveSeconds = prev.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
      return { ...prev, turnDeadline: localDeadline(moveSeconds) };
    });
  }

  /** Successful arrow launch — only place the turn flips to the opponent. */
  function applyLocalLaunch(id: string, ownedLeft: number, asBot?: boolean) {
    setRoom((prev) => {
      if (!prev?.started || prev.winnerId) return prev;
      const seat = actingSeat(prev, asBot);
      if (seat == null || prev.removed.includes(id)) return prev;
      const removed = [...prev.removed, id];
      const moveSeconds = prev.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
      if (Number(ownedLeft) === 0) {
        const winner = prev.players.find((player) => player.seat === seat);
        return { ...prev, removed, winnerId: winner?.id ?? null, winReason: 'clear', turnDeadline: null };
      }
      let next: NetRoom = {
        ...prev,
        removed,
        turn: otherNetSeat(seat),
        turnDeadline: roomHasBot(prev) && prev.players.some((player) => player.bot && player.seat !== seat)
          ? null
          : localDeadline(moveSeconds),
      };
      return next;
    });
  }

  /**
   * Wrong tap: lose a heart, keep turn AND the same move deadline (one clock per move).
   * Clock expire: lose a heart, pass turn, fresh clock for the opponent.
   * Third heart lost → that player is out; opponent wins.
   */
  function applyLocalMiss(asBot?: boolean, passTurn = false) {
    setRoom((prev) => {
      if (!prev?.started || prev.winnerId) return prev;
      const seat = actingSeat(prev, asBot);
      if (seat == null) return prev;
      const moveSeconds = prev.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
      const hearts = { ...prev.hearts, [seat]: Math.max(0, (prev.hearts[seat] ?? 0) - 1) };
      if (hearts[seat] <= 0) {
        const winner = prev.players.find((player) => player.seat === otherNetSeat(seat));
        return { ...prev, hearts, winnerId: winner?.id ?? null, winReason: 'hearts', turnDeadline: null };
      }
      if (!passTurn) {
        return { ...prev, hearts };
      }
      return {
        ...prev,
        hearts,
        turn: otherNetSeat(seat),
        turnDeadline: localDeadline(moveSeconds),
      };
    });
  }

  function applyLocalStuck(asBot?: boolean) {
    setRoom((prev) => {
      if (!prev?.started || prev.winnerId) return prev;
      const seat = actingSeat(prev, asBot);
      if (seat == null) return prev;
      const winner = prev.players.find((player) => player.seat === otherNetSeat(seat));
      return { ...prev, winnerId: winner?.id ?? null, winReason: 'stuck', turnDeadline: null };
    });
  }

  function resolveBotTurnState(prev: NetRoom, preferredId?: string): NetRoom {
    const next: NetRoom = { ...prev, ...resolveBotDuelTurn(prev, preferredId, localDeadline) };
    const human = next.players.find((player) => !player.bot);
    if (!next.winnerId && human && next.turn === human.seat) {
      return { ...next, turnDeadline: null };
    }
    return next;
  }

  function startLocalBotMatch() {
    // Always allow (re)start — rematch used to no-op when localMatchRef was already true.
    clearSearchTimer();
    if (searchingRef.current) searchAttemptRef.current += 1;
    searchingRef.current = false;
    localMatchRef.current = true;
    dropSocket();
    const localId = `local:${Date.now()}`;
    const botName = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    const botEmoji = BOT_EMOJIS[Math.floor(Math.random() * BOT_EMOJIS.length)];
    setMyId(localId);
    myIdRef.current = localId;
    setNote('');
    setLobby('menu');
    const moveSeconds = DUEL_HUMAN_MOVE_SECONDS;
    setRoom({
      code: 'PLAY',
      seed: Math.floor(Math.random() * 1_000_000_000),
      started: true,
      winnerId: null,
      winReason: null,
      hostId: localId,
      turn: 1,
      turnDeadline: localDeadline(moveSeconds),
      moveSeconds,
      hearts: { 1: MULTIPLAYER_HEARTS, 2: MULTIPLAYER_HEARTS },
      blasts: { 1: 0, 2: 0 },
      removed: [],
      reaction: null,
      players: [
        { id: localId, name: playerName, emoji: '🚀', seat: 1, bot: false },
        { id: `bot:${localId}`, name: botName, emoji: botEmoji, seat: 2, bot: true },
      ],
    });
  }

  useEffect(() => {
    startLocalBotMatchRef.current = startLocalBotMatch;
  });

  function armBotFallback(reset = false) {
    if (searchTimerRef.current) {
      if (!reset) return;
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    const attempt = searchAttemptRef.current;
    const remainingSearchTime = Math.max(0, (searchDeadlineRef.current ?? Date.now()) - Date.now());
    const delay = reset
      ? remainingSearchTime + ONLINE_ROOM_EVENT_GRACE_MS
      : ONLINE_LOCAL_FALLBACK_MS;
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null;
      if (!searchingRef.current || localMatchRef.current || searchAttemptRef.current !== attempt) return;
      setSearchSeconds(0);
      startLocalBotMatchRef.current();
    }, delay);
  }

  function connectErrorNote() {
    const base = apiBase();
    if (Platform.OS === 'web' && (base.includes('localhost') || base.includes('127.0.0.1'))) {
      return 'Cannot reach the game server. Run npm run server, then try again.';
    }
    return 'Cannot reach the game server. Check your connection and try again.';
  }

  function clearRoomCodeRequest() {
    if (roomCodeTimeoutRef.current) {
      clearTimeout(roomCodeTimeoutRef.current);
      roomCodeTimeoutRef.current = null;
    }
    if (roomCodeConnectHandlerRef.current) {
      socketRef.current?.off('connect', roomCodeConnectHandlerRef.current);
      roomCodeConnectHandlerRef.current = null;
    }
  }

  function connect() {
    const existing = socketRef.current;
    if (existing?.connected) return existing;
    // Reuse an in-flight socket so create/join once('connect') handlers are not dropped.
    if (existing && !existing.disconnected) return existing;
    existing?.removeAllListeners();
    existing?.disconnect();
    localMatchRef.current = false;
    const socket = io(apiBase(), SOCKET_OPTIONS);
    socketRef.current = socket;
    socket.on('connect', () => {
      setMyId(socket.id ?? '');
      myIdRef.current = socket.id ?? '';
      if (user?.id) socket.emit('here', { userId: user.id, name: playerName });
      setNote('');
      if (searchingRef.current && !localMatchRef.current) {
        socket.emit('queue', { name: playerName, emoji: '🚀', coins: coinBalance() });
      }
    });
    socket.on('connect_error', (error) => {
      setNote(`${connectErrorNote()} (${error.message})`);
      if (searchingRef.current) armBotFallback();
    });
    socket.on('disconnect', () => {
      if (searchingRef.current) armBotFallback();
    });
    socket.on('queue', () => {
      if (searchingRef.current) {
        setNote('');
        armBotFallback(true);
      }
    });
    socket.on('room', (next: NetRoom) => {
      clearRoomCodeRequest();
      // Never let a late server room clobber an in-progress local bot match (breaks moves/timer).
      if (localMatchRef.current) return;
      if (!next?.started && !next?.code) return;
      if (searchingRef.current && !next.started) return;
      clearSearchTimer();
      searchAttemptRef.current += 1;
      searchingRef.current = false;
      // Server paired a bot → take over on device so human/bot taps always apply.
      if (roomHasBot(next)) {
        localMatchRef.current = true;
        const localId = `local:${Date.now()}`;
        myIdRef.current = localId;
        setMyId(localId);
        const moveSeconds = next.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
        setRoom({
          ...next,
          hostId: localId,
          players: next.players.map((player) => (player.bot ? player : { ...player, id: localId })),
          turnDeadline:
            next.turnDeadline != null && next.turnDeadline > Date.now() + 200
              ? next.turnDeadline
              : Date.now() + moveSeconds * 1000,
        });
        setNote('');
        setLobby('menu');
        dropSocket();
        return;
      }
      localMatchRef.current = false;
      setRoom(normalizeWebHumanDuelRoom(next));
      setNote('');
      setLobby('menu');
    });
    socket.on('error_msg', (message: string) => {
      clearRoomCodeRequest();
      if (searchingRef.current) {
        clearSearchTimer();
        searchAttemptRef.current += 1;
        searchingRef.current = false;
        setLobby('menu');
      }
      setNote(message);
    });
    socket.on('rematch_failed', (payload: { reason?: string } | undefined) => {
      setNote(payload?.reason === 'declined' ? 'Rematch declined' : 'Rematch not accepted');
    });
    return socket;
  }

  function requestRoomCodeEvent(
    event: 'create' | 'join',
    payload: Record<string, string | number>,
  ) {
    clearRoomCodeRequest();
    const socket = connect();
    const send = () => {
      if (roomCodeConnectHandlerRef.current === send) {
        socket.off('connect', send);
        roomCodeConnectHandlerRef.current = null;
      }
      if (socketRef.current !== socket) return;
      socket.emit(event, payload);
      roomCodeTimeoutRef.current = setTimeout(() => {
        clearRoomCodeRequest();
        setNote('Room request timed out. Check your connection and try again.');
      }, 12_000);
    };

    setNote('Connecting…');
    if (socket.connected) {
      send();
    } else {
      roomCodeConnectHandlerRef.current = send;
      socket.on('connect', send);
    }
  }

  function createRoom() {
    requestRoomCodeEvent('create', {
      name: playerName,
      emoji: '🚀',
      mode: 'duel',
      moveSeconds: 0,
      coins: coinBalance(),
    });
  }

  useEffect(() => {
    if (!autoAction || lastAutoNonceRef.current === autoAction.nonce) return;
    const currentAction = autoAction;
    const timer = setTimeout(() => {
      if (lastAutoNonceRef.current === currentAction.nonce) return;
      lastAutoNonceRef.current = currentAction.nonce;
      if (currentAction.type === 'create') {
        pendingFriendInviteRef.current = {
          id: currentAction.inviteFriendId,
          name: currentAction.inviteFriendName,
        };
        setLobby('code');
        setNote(`Creating room for ${currentAction.inviteFriendName}…`);
        requestRoomCodeEvent('create', {
          name: playerName,
          emoji: '🚀',
          mode: 'duel',
          moveSeconds: 0,
          coins: coinBalance(),
        });
      } else {
        const cleanCode = currentAction.code.trim().toUpperCase();
        setCode(cleanCode);
        setLobby('code');
        setNote(`Joining room ${cleanCode}…`);
        requestRoomCodeEvent('join', {
          code: cleanCode,
          name: playerName,
          emoji: '🐯',
          coins: coinBalance(),
        });
      }
      onAutoActionHandledRef.current?.();
    }, 0);
    return () => clearTimeout(timer);
  }, [autoAction, playerName]);

  useEffect(() => {
    if (!room || room.started || !room.code || !user?.id) return;
    const pending = pendingFriendInviteRef.current;
    if (!pending) return;
    pendingFriendInviteRef.current = null;
    void inviteFriendToMatch(user.id, pending.id, room.code).then((res) => {
      if (res.error) {
        setNote(`Room ${room.code} ready — share this code with ${pending.name}`);
      } else if (res.data?.delivered) {
        setNote(`Invite sent to ${pending.name} · waiting to join…`);
      } else {
        setNote(`${pending.name} is offline — share code ${room.code}`);
      }
    });
  }, [room, user?.id]);

  function joinRoom() {
    const next = code.trim().toUpperCase();
    if (next.length < 4) {
      setNote('Enter the 4-character room code.');
      return;
    }

    requestRoomCodeEvent('join', {
      code: next,
      name: playerName,
      emoji: '🐯',
      coins: coinBalance(),
    });
  }

  async function shareRoom(codeToShare: string) {
    try {
      await shareRoomInvite(codeToShare);
    } catch {
      setNote('Could not open the share menu. Please try again.');
    }
  }

  function findOnline() {
    setNote('');
    setSearchSeconds(ONLINE_SEARCH_SECONDS);
    searchDeadlineRef.current = Date.now() + ONLINE_SEARCH_SECONDS * 1000;
    setLobby('online');
    setRoom(null);
    localMatchRef.current = false;
    searchAttemptRef.current += 1;
    searchingRef.current = true;
    armBotFallback();
    const socket = connect();
    if (socket.connected && searchingRef.current && !localMatchRef.current) {
      socket.emit('queue', { name: playerName, emoji: '🚀', coins: coinBalance() });
    }
  }

  function openWatchStream() {
    const watchCode = parseWatchCode(watchInput);
    if (!watchCode) {
      setNote('Enter a valid 4-character room code or watch link.');
      return;
    }
    setNote('');
    router.push({ pathname: '/watch', params: { code: watchCode } });
  }

  function cancelSearch() {
    clearSearchTimer();
    searchDeadlineRef.current = null;
    searchAttemptRef.current += 1;
    searchingRef.current = false;
    dropSocket();
    localMatchRef.current = false;
    setRoom(null);
    setLeaveAsk(false);
    setLobby('menu');
    setSearchSeconds(ONLINE_SEARCH_SECONDS);
    setNote('');
  }

  const level = useMemo(() => (room?.started ? builtDuel(room.seed) : null), [room?.seed, room?.started]);
  const me =
    room?.players.find((player) => player.id === myId) ??
    (roomHasBot(room) ? room?.players.find((player) => !player.bot) : undefined);
  const you: Seat = me?.seat === 2 ? 2 : 1;
  const winner = room?.players.find((player) => player.id === room.winnerId);
  const bot = room?.players.find((player) => player.bot);
  const removed = room?.removed ?? [];
  const seatName = (seat: Seat) => room?.players.find((player) => player.seat === seat)?.name || String(seat);
  const botPlanRef = useRef<BotPlan | null>(null);
  const botMatchKey = bot && room ? `${room.code}:${room.seed}` : '';
  const activeBotTurnKey =
    bot && room ? `${room.code}:${room.seed}:${room.turn}:${room.removed.length}` : '';
  const opponentThinkDeadline =
    botThinkClock?.turnKey === activeBotTurnKey ? botThinkClock.deadline : null;
  const opponentThinkDurationMs =
    botThinkClock?.turnKey === activeBotTurnKey ? botThinkClock.durationMs : 0;
  const matchStartKey = room?.started ? `${room.code}:${room.seed}` : '';

  useEffect(() => {
    if (!botMatchKey) {
      botPlanRef.current = null;
      return;
    }
    botPlanRef.current = makeBotPlan();
  }, [botMatchKey]);

  useEffect(() => {
    if (matchStartKey) playSfx('start');
  }, [matchStartKey]);

  // Bot matches are always driven on this device (never rely on server clock / empty pass).
  useEffect(() => {
    if (roomHasBot(room) && room?.started) localMatchRef.current = true;
  }, [room?.code, room?.seed, room?.started, room?.players]);

  useEffect(() => {
    if (!clientOwnsBotMatch(room) || !room?.started || room.winnerId || room.turnDeadline == null) return;
    const botPlayer = room.players.find((player) => player.bot);
    if (botPlayer && room.turn === botPlayer.seat) return;
    const delay = Math.max(0, room.turnDeadline - Date.now());
    const turnAtArm = room.turn;
    const timer = setTimeout(() => {
      setRoom((prev) => {
        if (!clientOwnsBotMatch(prev) || !prev?.started || prev.winnerId || prev.turn !== turnAtArm) return prev;
        const seat = prev.turn;
        const moveSeconds = prev.moveSeconds || DUEL_HUMAN_MOVE_SECONDS;
        const hearts = { ...prev.hearts, [seat]: Math.max(0, (prev.hearts[seat] ?? 0) - 1) };
        if (hearts[seat] <= 0) {
          const winner = prev.players.find((player) => player.seat === otherNetSeat(seat));
          return { ...prev, hearts, winnerId: winner?.id ?? null, winReason: 'hearts', turnDeadline: null };
        }
        return {
          ...prev,
          hearts,
          turn: otherNetSeat(seat),
          turnDeadline: localDeadline(moveSeconds),
        };
      });
    }, delay);
    return () => clearTimeout(timer);
  }, [room?.started, room?.winnerId, room?.turn, room?.turnDeadline, room?.players]);

  // Web human duels: enforce duel move clock locally (some hosts still send long deadlines).
  useEffect(() => {
    if (Platform.OS !== 'web' || !isHumanOnlineDuel(room) || !room?.started || room.winnerId) return;
    if (room.turn !== you || room.turnDeadline == null) return;
    const deadline = duelTurnDeadlineForUi(room);
    if (deadline == null) return;
    const delay = Math.max(0, deadline - Date.now());
    const timer = setTimeout(() => emitTurnTimeout(), delay);
    return () => clearTimeout(timer);
  }, [room?.started, room?.winnerId, room?.turn, room?.turnDeadline, room?.players, you]);

  // Bot turns use a human-like, varying pause and can occasionally tap a blocked arrow.
  useEffect(() => {
    if (!roomHasBot(room) || !room?.started || room.winnerId) return;
    const botPlayer = room.players.find((player) => player.bot);
    if (!botPlayer || room.turn !== botPlayer.seat) return;
    localMatchRef.current = true;
    const turnKey = `${room.code}:${room.seed}:${room.turn}:${room.removed.length}`;
    const delayCycle = [2000, 5000, 3000];
    const botTurnIndex = Math.floor(room.removed.length / 2);
    const delay = botMissedTurnRef.current === turnKey ? 1500 : delayCycle[botTurnIndex % delayCycle.length];
    const moveClockMs = (room.moveSeconds || DUEL_HUMAN_MOVE_SECONDS) * 1000;
    const existingClock = botThinkClockRef.current?.turnKey === turnKey ? botThinkClockRef.current : null;
    const thinkDeadline = existingClock?.deadline ?? Date.now() + moveClockMs;
    const nextClock = { turnKey, deadline: thinkDeadline, durationMs: moveClockMs };
    botThinkClockRef.current = nextClock;
    const clockTimer = existingClock
      ? null
      : setTimeout(() => setBotThinkClock(nextClock), 0);
    const board = builtDuel(room.seed);
    if (!board) return () => clearTimeout(clockTimer);
    const gone = new Set(room.removed);
    const alive = board.arrows.filter((arrow) => !gone.has(arrow.id));
    const open = new Set(freeArrows({ rows: board.rows, cols: board.cols, arrows: alive }).map((arrow) => arrow.id));
    const blocked = alive.some((arrow) => arrow.owner === botPlayer.seat && !open.has(arrow.id));
    const shouldMiss = botMissedTurnRef.current !== turnKey && blocked && Math.random() < 0.2;
    const timer = setTimeout(() => {
      if (shouldMiss) botMissedTurnRef.current = turnKey;
      setRoom((prev) => {
        if (!prev?.started || prev.winnerId || !roomHasBot(prev)) return prev;
        const bp = prev.players.find((player) => player.bot);
        if (!bp || prev.turn !== bp.seat) return prev;
        const currentTurnKey = `${prev.code}:${prev.seed}:${prev.turn}:${prev.removed.length}`;
        if (currentTurnKey !== turnKey) return prev;

        if (shouldMiss) {
          const hearts = { ...prev.hearts, [bp.seat]: Math.max(0, (prev.hearts[bp.seat] ?? 0) - 1) };
          if (hearts[bp.seat] <= 0) {
            const winner = prev.players.find((player) => player.seat !== bp.seat);
            return { ...prev, hearts, winnerId: winner?.id ?? null, winReason: 'hearts', turnDeadline: null };
          }
          return { ...prev, hearts };
        }
        return resolveBotTurnState(prev);
      });
    }, delay);
    return () => {
      if (clockTimer) clearTimeout(clockTimer);
      clearTimeout(timer);
    };
  }, [room?.code, room?.started, room?.winnerId, room?.turn, room?.seed, room?.removed, room?.hearts, room?.players, room?.moveSeconds]);

  function forfeitActiveMatch() {
    if (!room || room.winnerId) {
      exitMatch();
      return;
    }
    const me = room.players.find((player) => player.id === myIdRef.current);
    const opponent = room.players.find((player) => player.seat !== me?.seat);
    const loss: NetRoom = {
      ...room,
      winnerId: opponent?.id ?? null,
      winReason: 'leave',
      turnDeadline: null,
    };
    if (clientOwnsBotMatch(room) || isLocalBotRoom(room) || localMatchRef.current) {
      setRoom(loss);
      return;
    }
    try {
      socketRef.current?.emit('leave-match');
    } catch {
      /* ignore */
    }
    setRoom(loss);
  }

  function confirmLeave() {
    setLeaveAsk(false);
    if (lobby === 'online' && !room) {
      cancelSearch();
      return;
    }
    if (!room && lobby === 'menu') {
      onBack();
      return;
    }
    if (room?.started && !room.winnerId) {
      forfeitActiveMatch();
      return;
    }
    if (room && !room.winnerId) {
      try {
        socketRef.current?.emit('leave-match');
      } catch {
        /* ignore */
      }
    }
    exitMatch();
  }

  function exitMatch() {
    setLeaveAsk(false);
    dropSocket();
    localMatchRef.current = false;
    setRoom(null);
    setLobby('menu');
    setNote('');
    onBack();
  }

  function emitLaunch(id: string, ownedLeft: number) {
    if (clientOwnsBotMatch(room)) applyLocalLaunch(id, ownedLeft);
    else socketRef.current?.emit('launch', { id, ownedLeft });
  }

  function emitMiss() {
    if (clientOwnsBotMatch(room)) applyLocalMiss();
    else socketRef.current?.emit('miss');
  }

  function emitTurnTimeout() {
    if (clientOwnsBotMatch(room)) {
      const botSeat = room?.players.find((player) => player.bot)?.seat;
      if (botSeat != null && room?.turn === botSeat) {
        setRoom((prev) => (prev ? resolveBotTurnState(prev) : prev));
        return;
      }
      applyLocalMiss(false, true);
      return;
    }
    socketRef.current?.emit('miss', { passTurn: true });
  }

  function emitStuck() {
    if (clientOwnsBotMatch(room)) applyLocalStuck();
    else socketRef.current?.emit('stuck');
  }

  function requestRematch() {
    if (clientOwnsBotMatch(room) || localMatchRef.current || isLocalBotRoom(room)) {
      startLocalBotMatch();
      return;
    }
    setNote('Waiting for opponent…');
    socketRef.current?.emit('rematch-ask', { coins: coinBalance() });
  }

  function acceptRematch() {
    socketRef.current?.emit('rematch-accept', { coins: coinBalance() });
  }

  function declineRematch() {
    socketRef.current?.emit('rematch-decline');
    setNote('Rematch declined');
  }

  function goBack() {
    if (leaveAsk) {
      setLeaveAsk(false);
      return;
    }
    if (room?.winnerId) {
      exitMatch();
      return;
    }
    if (lobby === 'online' && !room) {
      cancelSearch();
      return;
    }
    if (room && !room.winnerId) {
      setLeaveAsk(true);
      return;
    }
    if (lobby === 'code' || lobby === 'stream') {
      setLobby('menu');
      setNote('');
      return;
    }
    if (!room && lobby === 'menu') {
      setLeaveAsk(true);
      return;
    }
    onBack();
  }

  useEffect(() => {
    goBackRef.current = goBack;
    cancelSearchRef.current = cancelSearch;
  });

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (searchingRef.current) cancelSearchRef.current();
      else goBackRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const foe = room?.players.find((player) => player.seat !== you);
  const foeLabel = foe ? `${foe.emoji} ${foe.name}` : '👥';

  const duelMatchCompact = Boolean(room?.started && duelWidth < 768);

  return (
    <View
      style={[
        styles.pad,
        {
          flex: 1,
          paddingBottom: duelMatchCompact ? 6 : 16,
          paddingHorizontal: duelMatchCompact ? 4 : 22,
          paddingTop: duelMatchCompact ? 4 : 8,
          position: 'relative',
        },
      ]}
    >
      {!room && lobby === 'online' ? (
        <MultiplayerWaitBanner ink={palette.mute} soft={palette.soft} />
      ) : null}
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={lobby === 'online' && !room ? 'Cancel search and go back' : 'Back'}
          onPress={() => {
            if (lobby === 'online' && !room) cancelSearch();
            else goBack();
          }}
          style={[styles.chip, { backgroundColor: palette.soft }]}
        >
          <Text style={[styles.chipText, { color: palette.ink }]}>←</Text>
        </Pressable>
        <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 18, flex: 1, textAlign: 'center' }} numberOfLines={1}>
          {winner
            ? winner.id === myId
              ? 'You win'
              : `${winner.emoji}`
            : room?.started
              ? duelMatchCompact
                ? '⚔️'
                : foeLabel
              : '👥'}
        </Text>
        <View style={{ minWidth: 44, alignItems: 'flex-end' }}>
          {room?.started && you ? (
            <HeartMeter
              hearts={room.hearts[you]}
              maxHearts={MULTIPLAYER_HEARTS}
              filledColor={palette.acc}
              emptyColor={palette.mute}
              size={duelMatchCompact ? 16 : 18}
            />
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>
      </View>
      <Text
        pointerEvents="none"
        style={{ color: palette.acc, fontWeight: '800', textAlign: 'center', minHeight: 20, opacity: note ? 1 : 0 }}
      >
        {note || ' '}
      </Text>
      {!room && lobby === 'menu' ? (
        <View style={{ gap: 12 }}>
          <Text style={{ color: palette.mute, fontWeight: '700', textAlign: 'center' }}>
            🪙 {progress.coins} · {MATCH_ENTRY_COINS} to play
          </Text>
          <Pressable accessibilityRole="button" onPress={() => setLobby('code')} style={[styles.cta, { backgroundColor: '#2F6BFF' }]}>
            <Text style={[styles.ctaText, { color: '#fff' }]}>Room code</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => requestMatchEntry(findOnline)} style={[styles.cta, { backgroundColor: palette.ink }]}>
            <Text style={[styles.ctaText, { color: palette.paper }]}>Online player</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setWatchInput('');
              setNote('');
              setLobby('stream');
            }}
            style={[styles.cta, { backgroundColor: '#7652C8' }]}
          >
            <Text style={[styles.ctaText, { color: '#fff' }]}>Stream</Text>
            <Text style={{ color: '#fff', fontWeight: '600', marginTop: 4 }}>Watch with a room code or link</Text>
          </Pressable>
          {onOpenFriends ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add Friend"
              sfx="option"
              onPress={onOpenFriends}
              style={[
                styles.cta,
                {
                  backgroundColor: palette.card,
                  borderWidth: pendingSocialCount > 0 ? 1.5 : 1,
                  borderColor: pendingSocialCount > 0 ? '#EF4444' : palette.soft,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                },
              ]}
            >
              <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(47,107,255,0.14)', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                <SocialIcon name="userPlus" color="#2F6BFF" size={18} />
                {pendingSocialCount > 0 ? (
                  <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 99, backgroundColor: '#EF4444', paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: palette.card }}>
                    <Text style={{ color: '#fff', fontSize: 9, fontWeight: '900' }}>{pendingSocialCount > 9 ? '9+' : pendingSocialCount}</Text>
                  </View>
                ) : onlineFriendCount > 0 ? (
                  <View style={{ position: 'absolute', right: -1, bottom: -1, width: 10, height: 10, borderRadius: 99, backgroundColor: '#10B981', borderWidth: 2, borderColor: palette.card }} />
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-start' }}>
                <Text style={[styles.ctaText, { color: palette.ink }]}>Add Friend</Text>
                <Text style={{ color: pendingSocialCount > 0 ? '#EF4444' : onlineFriendCount > 0 ? '#059669' : palette.mute, fontWeight: '600', fontSize: 12.5 }}>
                  {pendingSocialCount > 0
                    ? `${pendingSocialCount} new request${pendingSocialCount === 1 ? '' : 's'}`
                    : onlineFriendCount > 0
                      ? `${onlineFriendCount} online · invite to play`
                      : 'Find friends and invite them to play'}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {!room && lobby === 'code' ? (
        <View style={{ gap: 12 }}>
          <Text style={{ color: palette.mute, fontWeight: '700', textAlign: 'center' }}>
            🪙 {progress.coins} · {MATCH_ENTRY_COINS} to play
          </Text>
          <TextInput
            value={code}
            onChangeText={(value) => setCode(value.toUpperCase())}
            onSubmitEditing={joinRoom}
            placeholder="CODE"
            placeholderTextColor={palette.mute}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={4}
            returnKeyType="go"
            submitBehavior="submit"
            style={[styles.codeBox, { color: palette.ink, backgroundColor: palette.card, borderColor: palette.soft }]}
          />
          <Pressable accessibilityRole="button" onPress={() => requestMatchEntry(createRoom)} style={[styles.cta, { backgroundColor: '#2F6BFF' }]}>
            <Text style={[styles.ctaText, { color: '#fff' }]}>New</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => requestMatchEntry(joinRoom)} style={[styles.cta, { backgroundColor: palette.ink }]}>
            <Text style={[styles.ctaText, { color: palette.paper }]}>Join</Text>
          </Pressable>
        </View>
      ) : null}
      {!room && lobby === 'stream' ? (
        <View style={{ gap: 12 }}>
          <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 20, textAlign: 'center' }}>
            Watch a live match
          </Text>
          <Text style={{ color: palette.mute, fontWeight: '600', textAlign: 'center' }}>
            Enter a 4-character room code or paste a watch link.
          </Text>
          <TextInput
            value={watchInput}
            onChangeText={setWatchInput}
            onSubmitEditing={openWatchStream}
            placeholder="Room code or watch link"
            placeholderTextColor={palette.mute}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            multiline
            maxLength={500}
            submitBehavior="submit"
            style={[
              styles.nameInput,
              {
                color: palette.ink,
                backgroundColor: palette.card,
                borderColor: palette.soft,
                minHeight: 72,
                textAlignVertical: 'top',
              },
            ]}
          />
          <Pressable accessibilityRole="button" onPress={openWatchStream} style={[styles.cta, { backgroundColor: '#7652C8' }]}>
            <Text style={[styles.ctaText, { color: '#fff' }]}>Watch stream</Text>
          </Pressable>
        </View>
      ) : null}
      {!room && lobby === 'online' ? (
        <MultiplayerWaitAds ink={palette.mute} soft={palette.soft} style={{ flex: 1 }}>
          <View style={{ gap: 12, paddingTop: 12, alignItems: 'center', width: '100%' }}>
            <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 22, textAlign: 'center' }}>
              {searchSeconds > 0 ? `Finding a player… ${searchSeconds}s` : 'No player found yet'}
            </Text>
            {note ? (
              <Text style={{ color: palette.mute, fontWeight: '700', fontSize: 14, textAlign: 'center' }}>
                {note}
              </Text>
            ) : null}
            <Pressable accessibilityRole="button" onPress={cancelSearch} style={[styles.cta, { backgroundColor: palette.soft, alignSelf: 'stretch' }]}>
              <Text style={[styles.ctaText, { color: palette.ink }]}>Cancel</Text>
            </Pressable>
          </View>
        </MultiplayerWaitAds>
      ) : null}
      {room && !room.started ? (
        <View style={{ alignItems: 'center', gap: 16, paddingTop: 28 }}>
          <Text style={[styles.hero, { fontSize: 64, lineHeight: 68, color: palette.ink }]}>{room.code}</Text>
          {room.hostId === myId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void shareRoom(room.code)}
              style={[styles.cta, { backgroundColor: '#2F6BFF', alignSelf: 'stretch' }]}
            >
              <Text style={[styles.ctaText, { color: '#fff' }]}>Share invite link</Text>
            </Pressable>
          ) : null}
          <Text style={{ fontSize: 42 }}>{room.players.length > 1 ? '👥' : '👤'}</Text>
        </View>
      ) : null}
      {room?.started && level ? (
        <SharedDuel
          key={room.seed}
          introKey={`${room.code}-${room.seed}`}
          arrowInk={palette.ink}
          level={level}
          rocketIds={[]}
          goal={1}
          names={{ 1: seatName(1), 2: seatName(2) }}
          emoji={{ 1: '⚫', 2: '🔴' }}
          you={you}
          opponentThinkDeadline={opponentThinkDeadline}
          opponentThinkDurationMs={opponentThinkDurationMs}
          moveSeconds={duelMoveSecondsForUi(room)}
          finished={room.winnerId != null}
          disabled={room.winnerId != null || room.turn !== you}
          sync={{
            turn: room.turn,
            hearts: room.hearts,
            blasts: room.blasts,
            removed: room.removed,
            deadline: duelTurnDeadlineForUi(room),
          }}
          reaction={room.reaction}
          onLaunch={(id, info) => {
            emitLaunch(id, info.ownedLeft);
          }}
          onMiss={emitMiss}
          onTurnTimeout={emitTurnTimeout}
          onStuck={emitStuck}
          onResetMoveClock={clientOwnsBotMatch(room) ? refreshHumanMoveClock : undefined}
          onWin={() => {
            const clear = recordGameClear();
            if (clear.streakCredited) setStreakEarned({ streak: clear.streak, weekBonus: clear.weekBonus });
            if (clear.weekBonus > 0) setNote(`+${clear.weekBonus} coins`);
          }}
        />
      ) : null}
      <StreakEarnedModal
        info={streakEarned}
        cardColor={palette.card}
        inkColor={palette.ink}
        muteColor={palette.mute}
        onDismiss={() => setStreakEarned(null)}
      />
      <LeaveConfirm
        visible={leaveAsk}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        detail={
          room?.started && !room.winnerId
            ? 'Your opponent will win the match.'
            : lobby === 'online'
              ? 'Stop searching for an online player.'
              : !room && lobby === 'menu'
                ? 'Leave Two player and return to multiplayer.'
                : undefined
        }
        onLeave={confirmLeave}
        onCancel={() => setLeaveAsk(false)}
      />
      <MatchEntryPrompt
        visible={entryPromptVisible}
        balance={progress.coins}
        onConfirm={confirmMatchEntry}
        onCancel={cancelMatchEntry}
        cardColor={palette.card}
        inkColor={palette.ink}
        softColor={palette.soft}
        accentColor={palette.acc}
      />
      <MatchEndSheet
        visible={Boolean(room?.started && (room.winnerId || room.winReason === 'draw'))}
        won={Boolean(winner && winner.id === myId)}
        reason={room?.winReason ?? null}
        note={note}
        palette={palette}
        myId={myId}
        rematch={room?.rematch ?? null}
        onRematch={() => requestMatchEntry(requestRematch)}
        onAcceptRematch={() => requestMatchEntry(acceptRematch)}
        onDeclineRematch={declineRematch}
        onDone={exitMatch}
      />
      {room?.started ? <GameBottomBanner ink={palette.mute} soft={palette.soft} /> : null}
    </View>
  );
}

function TapFinger({ x, y, cell }: { x: number; y: number; cell: number }) {
  const press = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(280),
        Animated.timing(press, { toValue: 1, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }),
        Animated.timing(press, { toValue: 0, duration: 260, useNativeDriver: nativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [press]);
  const size = Math.max(42, cell * 1.15);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x, top: y, width: cell, height: cell, zIndex: 30 }}>
      <Animated.View
        style={{
          position: 'absolute',
          left: cell / 2 - 16,
          top: cell / 2 - 16,
          width: 32,
          height: 32,
          borderRadius: 16,
          borderWidth: 3,
          borderColor: '#16161A',
          opacity: press.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0, 0.15, 0.7] }),
          transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.35] }) }],
        }}
      />
      <Animated.Text
        style={{
          position: 'absolute',
          left: cell * 0.15,
          top: cell * 0.2,
          fontSize: size,
          transform: [
            { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [-6, 8] }) },
            { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] }) },
          ],
        }}
      >
        👆
      </Animated.Text>
    </View>
  );
}

const SOLO_THEME_MILESTONES = [30, 60, 90, 120, 150];
/** First level of each solo world — shown on the level list, not in-game on mobile. */
const SOLO_THEME_ZONE_STARTS = SOLO_THEME_MILESTONES;

function SoloThemeBanner({ theme, compact }: { theme: SoloTheme; compact?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: compact ? 2 : 4,
        alignSelf: 'stretch',
      }}
    >
      <Text style={{ fontSize: compact ? 22 : 28 }}>{theme.emoji}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.themeBannerTitle, { color: theme.frame }]}>{theme.label} world</Text>
        <Text style={[styles.themeBannerSub, { color: theme.frame, opacity: 0.78 }]} numberOfLines={1}>
          {theme.tagline} · Lv {theme.fromLevel}–{theme.toLevel}
        </Text>
      </View>
    </View>
  );
}

/** Decorative label at the top of the solo play area. */
function SoloBoardTop({ theme }: { theme: SoloTheme }) {
  return (
    <View style={styles.soloBoardTop}>
      <Text style={[styles.soloBoardDecor, { color: theme.frame }]} pointerEvents="none">
        {theme.decor}
      </Text>
    </View>
  );
}


function Game({
  palette,
  wide,
  levelNumber,
  daily,
  attempt,
  worldTheme,
  tutorialMode = false,
  hints,
  erasers,
  inlineTutorialBar,
  onBack,
  onHint,
  onBuyEraser,
  onUseEraser,
  onWin,
  onLose,
}: {
  palette: (typeof PALETTE)['paper'];
  wide: boolean;
  levelNumber: number;
  daily: boolean;
  attempt: number;
  worldTheme: boolean;
  tutorialMode?: boolean;
  hints: number;
  erasers: number;
  inlineTutorialBar?: ReactNode;
  onBack: () => void;
  onHint: () => void;
  onBuyEraser: () => boolean;
  onUseEraser: () => boolean;
  onWin: (heartsLeft: number) => void;
  onLose: () => void;
}) {
  const progress = useProgress();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const pathGuides = progress.pathGuides;
  const selectedBlitzId =
    !daily &&
    progress.dailyBlitzTheme &&
    progress.dailyBlitzTheme !== 'off' &&
    progress.dailyBlitzTheme !== 'auto' &&
    isDailyBlitzThemeUnlocked(
      progress.dailyBlitzTheme,
      progress.lv,
      progress.multiplayerCompletedMatches,
    )
      ? progress.dailyBlitzTheme
      : null;
  const activeBlitzTheme = useMemo(
    () => (selectedBlitzId ? getDailyBlitzThemeConfig(selectedBlitzId) : undefined),
    [selectedBlitzId],
  );
  const level = useMemo(() => {
    const base = daily ? makeDailyLevel() : makeLevel(levelNumber);
    if (activeBlitzTheme) return { ...base, surface: 'transparent' };
    if (worldTheme) return base;
    return { ...base, surface: '#FFFDF8' };
  }, [activeBlitzTheme, daily, levelNumber, worldTheme]);
  const soloTheme = useMemo(() => {
    if (!worldTheme || activeBlitzTheme) return null;
    return soloThemeForLevel(daily ? 50 : levelNumber);
  }, [activeBlitzTheme, daily, levelNumber, worldTheme]);

  useEffect(() => {
    if (!activeBlitzTheme) return undefined;
    setSuppressDefaultSfx(true);
    startDailyBlitzThemeAmbient(activeBlitzTheme.id);
    return () => {
      stopAllDailyBlitzAmbients();
      setSuppressDefaultSfx(false);
    };
  }, [activeBlitzTheme]);
  const bossLevel = !daily && soloIsBossLevel(levelNumber);
  const bigBoard = daily || bossLevel || level.rows >= 32;
  const introKey = `${daily ? 'd' : 'l'}-${levelNumber}-${attempt}`;
  const introArrowsReady = useStageIntroArrows(introKey, level.arrows, level);
  const introAutoZoomReady = useStageAutoZoom(introKey);
  const [arrows, setArrows] = useState<Arrow[]>(level.arrows);
  const [hearts, setHearts] = useState(3);
  const [heartImpact, setHeartImpact] = useState<{ id: number; index: number } | null>(null);
  const [eraserArmed, setEraserArmed] = useState(false);
  const [gameEnded, setGameEnded] = useState(false);
  const [hintId, setHintId] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [leaveAsk, setLeaveAsk] = useState(false);
  const timerEnabled = !daily && (
    levelNumber === 5 ||
    bossLevel ||
    (levelNumber >= 14 && levelNumber % 7 === 0)
  );
  const timerDurationSeconds = timerEnabled ? soloBeatClockSeconds(level.arrows.length) : 30;
  const [secondsLeft, setSecondsLeft] = useState(30);
  const startedAt = useRef(0);
  const ended = useRef(false);
  const arrowsRef = useRef(arrows);
  const heartsRef = useRef(hearts);
  const heartImpactIdRef = useRef(0);
  const heartImpactTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onWinRef = useRef(onWin);
  const onLoseRef = useRef(onLose);
  arrowsRef.current = arrows;
  heartsRef.current = hearts;
  onWinRef.current = onWin;
  onLoseRef.current = onLose;

  useEffect(
    () => () => {
      if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
    },
    [],
  );

  useEffect(() => {
    setArrows(level.arrows);
    setHearts(3);
    heartsRef.current = 3;
    setHeartImpact(null);
    setHintId(null);
    setLeaveAsk(false);
    ended.current = false;
    startedAt.current = Date.now();
    setSecondsLeft(timerDurationSeconds);
    playSfx('start');
    if (!timerEnabled) return;

    const timer = setInterval(() => {
      if (ended.current) return;
      const elapsed = Date.now() - startedAt.current;
      const remaining = timerDurationSeconds * 1000 - elapsed;
      setSecondsLeft(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0) {
        ended.current = true;
        setGameEnded(true);
        onLoseRef.current();
      }
    }, 200);
    return () => clearInterval(timer);
  }, [level, timerEnabled, timerDurationSeconds]);

  const total = level.arrows.length;
  const cleared = total - arrows.length;
  const cell = playableCellSize(box.w || (wide ? 640 : 320), box.h || 420, level.cols, level.rows, wide ? 92 : 56);

  const teach = levelNumber === 1 && !daily && arrows.length > 0;
  const guide = teach ? freeArrows({ rows: level.rows, cols: level.cols, arrows })[0] : undefined;
  const head = guide?.cells[guide.cells.length - 1];

  function finish(kind: 'win' | 'lose') {
    if (ended.current) return;
    ended.current = true;
    setGameEnded(true);
    if (kind === 'win') {
      const elapsed = Date.now() - startedAt.current;
      const timerDurationMs = timerDurationSeconds * 1000;
      if (timerEnabled && elapsed >= timerDurationMs) {
        onLose();
        return;
      }
      const stars = timerEnabled
        ? elapsed <= timerDurationMs / 3 ? 3 : elapsed <= (timerDurationMs * 2) / 3 ? 2 : 1
        : Math.max(1, hearts);
      onWinRef.current(stars);
    } else {
      onLoseRef.current();
    }
  }

  function requestBack() {
    if (ended.current) {
      onBack();
      return;
    }
    setLeaveAsk(true);
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaveAsk) {
        setLeaveAsk(false);
        return true;
      }
      requestBack();
      return true;
    });
    return () => sub.remove();
  }, [leaveAsk, onBack]);

  function pressHint() {
    if (hints < 1) {
      onHint();
      return;
    }
    onHint();
    const free = freeArrows({ rows: level.rows, cols: level.cols, arrows });
    setHintId(free[0]?.id ?? null);
  }

  function breakHeart() {
    playSfx('heartBreak');
    const left = Math.max(0, heartsRef.current - 1);
    heartsRef.current = left;
    setHearts(left);
    const id = ++heartImpactIdRef.current;
    setHeartImpact({ id, index: left });
    if (heartImpactTimeoutRef.current) clearTimeout(heartImpactTimeoutRef.current);
    heartImpactTimeoutRef.current = setTimeout(() => {
      setHeartImpact((current) => (current?.id === id ? null : current));
      heartImpactTimeoutRef.current = null;
    }, 650);
    if (left === 0) setTimeout(() => finish('lose'), 450);
  }

  function removeArrow(id: string) {
    const next = withoutArrow(arrowsRef.current, id);
    arrowsRef.current = next;
    setArrows((current) => withoutArrow(current, id));
    setHintId(null);
    if (activeBlitzTheme?.playStrike) {
      void activeBlitzTheme.playStrike(next.length === 0);
    }
    if (next.length === 0) finish('win');
  }

  function armEraser() {
    if (eraserArmed) {
      setEraserArmed(false);
      return;
    }
    if (erasers > 0 || onBuyEraser()) setEraserArmed(true);
  }

  function eraseArrow(id: string) {
    if (!onUseEraser()) return false;
    setEraserArmed(false);
    const next = arrowsAfterErase(arrowsRef.current, id);
    arrowsRef.current = next;
    setArrows(next);
    setHintId(null);
    if (next.length === 0) finish('win');
    return true;
  }

  const board = (
    <View
      style={{
        width: level.cols * cell,
        height: level.rows * cell,
        position: 'relative',
      }}
    >
      <Board
        key={introKey}
        level={level}
        arrows={arrows}
        cellSize={cell}
        bare
        animateArrowsOnLoad
        hintId={hintId}
        disabled={gameEnded || !introArrowsReady}
        eraserArmed={eraserArmed}
        onErase={eraseArrow}
        lockMissesDuringFeedback
        onClear={removeArrow}
        clearOnTap="start"
        animateBlockedImpact
        showPathGuides={pathGuides}
        departPace="fast"
        touchBoost={1.5}
        tapSlop={20}
        tapRipple={false}
        monochrome={!activeBlitzTheme}
        colorFor={
          activeBlitzTheme
            ? (arrow) =>
                arrow.cells.length % 2 === 0
                  ? activeBlitzTheme.arrowPalette.even
                  : activeBlitzTheme.arrowPalette.odd
            : undefined
        }
        arrowStyle={activeBlitzTheme?.arrowStyle}
        onHammerImpact={(id) => {
          const next = arrowsRef.current.map((arrow) =>
            arrow.id === id ? { ...arrow, frozen: false } : arrow,
          );
          arrowsRef.current = next;
          setArrows(next);
        }}
        onMiss={() => {
          breakHeart();
        }}
      />
      {heartImpact ? <HeartBreakImpact key={heartImpact.id} /> : null}
      {head ? <TapFinger x={head.c * cell} y={head.r * cell} cell={cell} /> : null}
    </View>
  );

  const leave = (
    <LeaveConfirm
      visible={leaveAsk}
      title={tutorialMode ? 'Do you want to skip?' : 'Do you want to leave?'}
      leaveLabel={tutorialMode ? 'Skip' : 'Leave'}
      cardColor={palette.card}
      inkColor={palette.ink}
      softColor={palette.soft}
      detail={tutorialMode ? 'Skip the tutorial and go to Home.' : undefined}
      onLeave={() => {
        setLeaveAsk(false);
        onBack();
      }}
      onCancel={() => setLeaveAsk(false)}
    />
  );

  if (wide) {
    const stageBg = activeBlitzTheme
      ? THEME_INSTANT_BG[activeBlitzTheme.id]
      : soloTheme?.stage ?? colors.bg;
    return (
      <View style={[desk.game, { backgroundColor: stageBg, overflow: 'hidden' }]}>
        {activeBlitzTheme ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <activeBlitzTheme.Bg width={winWidth} height={winHeight} celebrating={false} />
          </View>
        ) : null}
        <View style={{ flex: 1, minHeight: 0, flexDirection: 'row', gap: 22 }}>
          <View style={[desk.gameSide, { backgroundColor: activeBlitzTheme ? 'rgba(15,23,42,0.78)' : palette.card, borderColor: activeBlitzTheme ? 'rgba(255,255,255,0.18)' : palette.soft }]}>
            <Pressable accessibilityRole="button" onPress={requestBack} style={[styles.chip, { backgroundColor: activeBlitzTheme ? 'rgba(255,255,255,0.16)' : palette.soft, alignSelf: 'flex-start' }]}>
              <Text style={[styles.chipText, { color: activeBlitzTheme ? '#FFFDF8' : palette.ink }]}>Back</Text>
            </Pressable>
            <View style={{ gap: 8 }}>
              <Text style={{ color: activeBlitzTheme ? 'rgba(255,253,248,0.7)' : palette.mute, fontWeight: '800' }}>{daily ? 'Daily puzzle' : 'Solo'}</Text>
              <Text style={{ color: activeBlitzTheme ? '#FFFDF8' : palette.ink, fontWeight: '800', fontSize: 40 }}>{daily ? 'Today' : levelNumber}</Text>
              {daily ? (
                <Text style={{ color: palette.mute, fontWeight: '800' }}>🔥 Hard mode</Text>
              ) : (
                soloTheme ? <SoloThemeBanner theme={soloTheme} /> : null
              )}
              {bossLevel ? (
                <Text style={{ color: palette.mute, fontWeight: '800' }}>Mega board · {SOLO_BOSS_ARROW_COUNT} arrows</Text>
              ) : null}
              {timerEnabled ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ color: '#2563EB', backgroundColor: '#DBEAFE', alignSelf: 'flex-start', overflow: 'hidden', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5, fontSize: 22, fontWeight: '800' }}>
                      {secondsLeft}s
                    </Text>
                    <TimerHandHint />
                  </View>
                  <Text style={{ color: palette.mute, fontWeight: '700', lineHeight: 20 }}>
                    Beat the clock! Clear the board before time’s up!
                  </Text>
                </>
              ) : null}
              <HeartMeter hearts={hearts} maxHearts={SOLO_HEARTS} impact={heartImpact} filledColor={palette.acc} emptyColor={activeBlitzTheme ? 'rgba(255,255,255,0.35)' : palette.mute} size={22} />
              <Text style={{ color: activeBlitzTheme ? 'rgba(255,253,248,0.78)' : palette.mute, fontWeight: '700', lineHeight: 20 }}>
                Tap an arrow when its path is clear. A blocked tap costs a heart.
              </Text>
            </View>
            <View style={{ gap: 16 }}>
              <View style={[styles.meter, { backgroundColor: activeBlitzTheme ? 'rgba(255,255,255,0.2)' : palette.soft }]}>
                <View
                  style={[
                    styles.meterFill,
                    { backgroundColor: activeBlitzTheme ? palette.acc : soloTheme?.accent ?? colors.accent, width: `${total === 0 ? 0 : (cleared / total) * 100}%` },
                  ]}
                />
              </View>
              <Pressable accessibilityRole="button" onPress={pressHint} style={[styles.cta, { backgroundColor: activeBlitzTheme ? palette.acc : palette.ink, flexDirection: 'row', gap: 8 }]}>
                <Text style={[styles.ctaText, { color: activeBlitzTheme ? '#FFFDF8' : palette.paper }]}>Hint · {hints}</Text>
              </Pressable>
            </View>
          </View>
          <View
            style={[desk.gameStage, { backgroundColor: activeBlitzTheme ? 'transparent' : soloTheme?.stage ?? colors.bg }]}
            onLayout={(event) => setBox({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })}
          >
            {!daily && soloTheme ? <SoloBoardTop theme={soloTheme} /> : null}
            <GameStageIntro introKey={introKey} style={styles.themeStage}>
              <View style={styles.boardStageWithToggle}>
                <BoardZoom
                  cellSize={cell}
                  fitScreen={bigBoard || levelNumber !== 13 || daily}
                  openPlayable={!bigBoard && levelNumber === 13 && !daily}
                  introZoom={level.arrows.length > 30}
                  autoZoomAfterReveal={level.arrows.length > 30 && introAutoZoomReady}
                  autoZoomDuration={480}
                  showZoomHint={bigBoard || (levelNumber === 13 && !daily)}
                >
                  {board}
                </BoardZoom>
                <PathGuideToggle
                  active={pathGuides}
                  ink={palette.ink}
                  accent={palette.acc}
                  onPress={() => patchProgress({ pathGuides: !pathGuides })}
                />
                {inlineTutorialBar}
              </View>
            </GameStageIntro>
          </View>
        </View>
        {!daily && levelNumber > 10 ? <GameBottomBanner ink={palette.mute} soft={palette.soft} /> : null}
        {leave}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.pad,
        {
          flex: 1,
          paddingBottom: 8,
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: activeBlitzTheme
            ? THEME_INSTANT_BG[activeBlitzTheme.id]
            : soloTheme?.stage ?? colors.bg,
        },
      ]}
    >
      {activeBlitzTheme ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <activeBlitzTheme.Bg width={winWidth} height={winHeight} celebrating={false} />
        </View>
      ) : null}
      <GameChromeIntro introKey={introKey}>
        <View style={styles.bar}>
          <Pressable accessibilityRole="button" onPress={requestBack} style={[styles.chip, { backgroundColor: activeBlitzTheme ? 'rgba(255,255,255,0.18)' : palette.soft }]}>
            <Text style={[styles.chipText, { color: activeBlitzTheme ? '#FFFDF8' : palette.ink }]}>←</Text>
          </Pressable>
          <View style={{ alignItems: 'center', flex: 1, paddingHorizontal: 6 }}>
            <Text style={{ color: activeBlitzTheme ? '#FFFDF8' : palette.ink, fontWeight: '800', fontSize: 18 }}>{daily ? '📅 Daily' : `Level ${levelNumber}`}</Text>
          </View>
          <HeartMeter hearts={hearts} maxHearts={SOLO_HEARTS} impact={heartImpact} filledColor={palette.acc} emptyColor={activeBlitzTheme ? 'rgba(255,255,255,0.35)' : palette.mute} size={20} />
        </View>
        {timerEnabled ? (
          <View style={{ alignItems: 'center', gap: 4, paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Text style={{ color: '#16161A', fontSize: 28, fontWeight: '900', textAlign: 'center' }}>{secondsLeft}s</Text>
              <TimerHandHint />
            </View>
            <Text
              style={{
                color: '#16161A',
                fontWeight: '700',
                fontSize: 12,
                textAlign: 'center',
                paddingHorizontal: 12,
                lineHeight: 16,
              }}
            >
              Beat the clock! Clear the board before time’s up!
            </Text>
          </View>
        ) : null}
        {daily ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
            <Text style={{ fontSize: 22 }}>🔥</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.themeBannerTitle, { color: '#8B4513' }]}>Hard daily</Text>
              <Text style={[styles.themeBannerSub, { color: '#8B4513', opacity: 0.78 }]}>Big board · extra challenge</Text>
            </View>
          </View>
        ) : null}
      </GameChromeIntro>
      <View style={styles.stage} onLayout={(event) => setBox({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })}>
        {!daily && soloTheme ? <SoloBoardTop theme={soloTheme} /> : null}
        <GameStageIntro introKey={introKey} style={styles.themeStage}>
          <View style={styles.boardStageWithToggle}>
            <BoardZoom
              cellSize={cell}
              fitScreen={bigBoard || levelNumber !== 13 || daily}
              openPlayable={!bigBoard && levelNumber === 13 && !daily}
              introZoom={level.arrows.length > 30}
              autoZoomAfterReveal={level.arrows.length > 30 && introAutoZoomReady}
              autoZoomDuration={480}
              showZoomHint={bigBoard || (levelNumber === 13 && !daily)}
            >
              {board}
            </BoardZoom>
            <PathGuideToggle
              active={pathGuides}
              ink={palette.ink}
              accent={palette.acc}
              onPress={() => patchProgress({ pathGuides: !pathGuides })}
            />
            {inlineTutorialBar}
          </View>
        </GameStageIntro>
      </View>
      <GameChromeIntro introKey={introKey}>
        <View style={styles.foot}>
        <View style={[styles.meter, { flex: 1, backgroundColor: palette.soft }]}>
          <View
            style={[
              styles.meterFill,
              { backgroundColor: daily ? '#C1440E' : (soloTheme?.accent ?? colors.accent), width: `${total === 0 ? 0 : (cleared / total) * 100}%` },
            ]}
          />
        </View>
        <Pressable accessibilityRole="button" onPress={pressHint} style={[styles.hintb, { backgroundColor: palette.soft }]}>
          <Text style={{ fontSize: 22 }}>💡</Text>
          <View style={[styles.hintCount, { backgroundColor: palette.acc }]}>
            <Text style={styles.badgeText}>{hints}</Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={eraserArmed ? 'Cancel eraser' : erasers > 0 ? `Eraser, ${erasers} left` : `Buy eraser for ${ERASER_PRICE} coins`}
          onPress={armEraser}
          disabled={gameEnded || arrows.length === 0}
          style={[styles.hintb, { backgroundColor: eraserArmed ? '#DBEAFE' : palette.soft, borderWidth: eraserArmed ? 2 : 0, borderColor: '#2563EB' }]}
        >
          <Text style={{ fontSize: 21 }}>{eraserArmed ? '✕' : '🧽'}</Text>
          <View style={[styles.hintCount, { backgroundColor: eraserArmed ? '#2563EB' : palette.acc }]}>
            <Text style={styles.badgeText}>{eraserArmed ? '✓' : erasers}</Text>
          </View>
        </Pressable>
        </View>
      </GameChromeIntro>
      {!daily && levelNumber > 10 ? <GameBottomBanner ink={palette.mute} soft={palette.soft} /> : null}
      {leave}
    </View>
  );
}

function TimerHandHint() {
  const [opacity] = useState(() => new Animated.Value(1));
  const [nudge] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const point = Animated.loop(
      Animated.sequence([
        Animated.timing(nudge, { toValue: -5, duration: 240, useNativeDriver: nativeDriver }),
        Animated.timing(nudge, { toValue: 3, duration: 240, useNativeDriver: nativeDriver }),
        Animated.timing(nudge, { toValue: 0, duration: 180, useNativeDriver: nativeDriver }),
        Animated.delay(260),
      ]),
      { iterations: 3 },
    );
    point.start(({ finished }) => {
      if (finished) {
        Animated.timing(opacity, { toValue: 0, duration: 450, useNativeDriver: nativeDriver }).start();
      }
    });
    return () => point.stop();
  }, [nudge, opacity]);

  return (
    <Animated.Text
      accessibilityLabel="Timer challenge"
      style={{
        opacity,
        fontSize: 25,
        transform: [{ translateX: nudge }],
      }}
    >
      👈
    </Animated.Text>
  );
}

function Rise({ index, children }: { index: number; children: ReactNode }) {
  const y = useRef(new Animated.Value(16)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, delay: index * 60, duration: 420, useNativeDriver: nativeDriver }),
      Animated.timing(y, { toValue: 0, delay: index * 60, duration: 420, useNativeDriver: nativeDriver }),
    ]).start();
  }, [index, opacity, y]);
  return <Animated.View style={{ opacity, transform: [{ translateY: y }] }}>{children}</Animated.View>;
}

function SocialIcon({
  name,
  color,
  size = 18,
}: {
  name: 'userPlus' | 'users' | 'gift' | 'zap' | 'swords';
  color: string;
  size?: number;
}) {
  const stroke = {
    width: size,
    height: size,
    fill: 'none' as const,
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (name === 'userPlus') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="9.5" cy="8" r="3.5" />
        <Path d="M3 19c0-3 2.9-5 6.5-5s6.5 2 6.5 5" />
        <Line x1="19" y1="8" x2="19" y2="14" />
        <Line x1="16" y1="11" x2="22" y2="11" />
      </Svg>
    );
  }
  if (name === 'users') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Circle cx="9" cy="8" r="3.5" />
        <Path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" />
        <Path d="M16 5a3 3 0 010 6M19.5 19c0-2.2-1.4-3.9-3.5-4.6" />
      </Svg>
    );
  }
  if (name === 'gift') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Rect x="3" y="8" width="18" height="4" rx="1" />
        <Path d="M5 12h14v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7z" />
        <Line x1="12" y1="8" x2="12" y2="21" />
        <Path d="M12 8H9a2.5 2.5 0 110-5c2.2 0 3 5 3 5zm0 0h3a2.5 2.5 0 100-5c-2.2 0-3 5-3 5z" />
      </Svg>
    );
  }
  if (name === 'zap') {
    return (
      <Svg {...stroke} viewBox="0 0 24 24">
        <Path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
      </Svg>
    );
  }
  return (
    <Svg {...stroke} viewBox="0 0 24 24">
      <Path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" />
      <Path d="M14.5 6.5L18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2" />
    </Svg>
  );
}

function NavIcon({ name, color }: { name: ScreenName; color: string }) {
  const common = { width: 24, height: 24, fill: 'none' as const, stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (name === 'home') return <Svg {...common} viewBox="0 0 24 24"><Path d="M4 11l8-7 8 7v9H4z" /></Svg>;
  if (name === 'levels') return <Svg {...common} viewBox="0 0 24 24"><Circle cx="6" cy="18" r="2" /><Circle cx="18" cy="6" r="2" /><Path d="M8 17c6 0 2-9 8-10" /></Svg>;
  if (name === 'daily') return <Svg {...common} viewBox="0 0 24 24"><Path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" /></Svg>;
  if (name === 'shop') return <Svg {...common} viewBox="0 0 24 24"><Path d="M5 8h14l-1 12H6zM9 8a3 3 0 016 0" /></Svg>;
  return <Svg {...common} viewBox="0 0 24 24"><Path d="M4 8h16M4 16h16M9 5v6M15 13v6" /></Svg>;
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center' },
  device: { flex: 1, overflow: 'hidden' },
  screen: { flex: 1 },
  pad: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 110, gap: 10 },
  homeWide: { flexDirection: 'row', alignItems: 'center', gap: 36, paddingTop: 28 },
  homeMain: { flex: 1.1 },
  homeSide: { flex: 0.9, gap: 10, marginTop: 0 },
  homeActions: { marginTop: 36 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 40 },
  chip: { borderRadius: 99, paddingVertical: 8, paddingHorizontal: 13 },
  chipText: { fontWeight: '700', fontSize: 14 },
  mini: { height: 168, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 240, height: 156, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontWeight: '700', letterSpacing: 1.6, fontSize: 12 },
  greeting: { fontWeight: '700', letterSpacing: 0.2, fontSize: 16 },
  hero: { fontSize: 96, lineHeight: 92, fontWeight: '800', letterSpacing: -3 },
  levelNum: { fontSize: 40, lineHeight: 44, fontWeight: '800', letterSpacing: -1 },
  h: { fontSize: 32, fontWeight: '800', letterSpacing: -0.6, marginTop: 8 },
  card: { borderRadius: 28, borderWidth: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10 },
  profileCard: { alignItems: 'stretch' },
  nameInput: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontWeight: '700' },
  editRow: { flexDirection: 'row', gap: 8 },
  editBtn: { borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  tileRow: { flexDirection: 'row', gap: 12, marginBottom: 10 },
  tile: { flex: 1, minHeight: 92, borderRadius: 28, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tileMark: { fontSize: 28 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pipRow: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center' },
  pip: { width: 14, height: 14, borderRadius: 7 },
  cardTitle: { fontWeight: '800', fontSize: 15 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  cta: { borderRadius: 28, paddingVertical: 18, alignItems: 'center' },
  ctaText: { fontSize: 18, fontWeight: '800' },
  codeBox: { borderWidth: 1, borderRadius: 28, minHeight: 64, textAlign: 'center', fontSize: 28, fontWeight: '800', letterSpacing: 6 },
  nav: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 14,
    height: 64,
    borderRadius: 26,
    borderWidth: 1,
    flexDirection: 'row',
    zIndex: 6,
  },
  pill: { position: 'absolute', top: 7, bottom: 7, left: 0, borderRadius: 20 },
  navBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lmap: { alignItems: 'center', gap: 14, paddingVertical: 12, paddingBottom: 40 },
  node: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  cal: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  calHead: { width: '12%', textAlign: 'center', fontSize: 11, fontWeight: '700' },
  calCell: { width: '12%', aspectRatio: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  meter: { height: 6, borderRadius: 9, overflow: 'hidden', marginTop: 7 },
  meterFill: { height: '100%', borderRadius: 9 },
  grid3: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  pack: { flex: 1, borderWidth: 1, borderRadius: 20, paddingVertical: 14, alignItems: 'center', gap: 4 },
  packN: { fontSize: 26, fontWeight: '800' },
  price: { fontWeight: '800', fontSize: 12, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  section: { fontSize: 13, letterSpacing: 1.2, fontWeight: '800', marginBottom: 8 },
  swatch: { width: 44, height: 44, borderRadius: 14, borderWidth: 1 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  seg: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segBtn: { borderRadius: 11, paddingVertical: 8, paddingHorizontal: 12 },
  tg: { width: 52, height: 30, borderRadius: 99, justifyContent: 'center' },
  knob: { width: 24, height: 24, borderRadius: 12, marginLeft: 3 },
  stage: { flex: 1, width: '100%', minHeight: 0 },
  soloBoardDecor: {
    width: '100%',
    textAlign: 'center',
    fontSize: 22,
    letterSpacing: 8,
    opacity: 0.58,
    fontWeight: '800',
    paddingTop: 4,
    paddingBottom: 2,
  },
  soloBoardTop: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  themeBannerTitle: { fontWeight: '900', fontSize: 16 },
  themeBannerSub: { fontWeight: '700', fontSize: 11, opacity: 0.92, marginTop: 2 },
  themeStage: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  boardStageWithToggle: { flex: 1, width: '100%', position: 'relative', alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  themeZoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    marginBottom: 4,
  },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 10 },
  hintb: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  hintCount: { position: 'absolute', top: -2, right: -2, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  veil: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
    zIndex: 9,
  },
  veilCenter: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 26, alignItems: 'center' },
  sheetCenter: {
    borderRadius: 28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    width: '100%',
    maxWidth: 360,
    marginHorizontal: 24,
  },
  sheetTitle: { fontSize: 30, fontWeight: '800' },
  hoorayWrap: { height: 112, alignItems: 'center', justifyContent: 'center', gap: 2 },
  leaveNotice: { minHeight: 96, alignItems: 'center', justifyContent: 'center', overflow: 'visible', gap: 2 },
  leaveAsk: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  leaveCard: { width: '100%', maxWidth: 360, borderRadius: 24, padding: 22, gap: 12 },
  blast: { position: 'absolute', width: 8, height: 8, left: '50%', top: '50%', marginLeft: -4, marginTop: -4 },
  nextPlain: { backgroundColor: 'transparent', paddingHorizontal: 28 },
  stars: { fontSize: 36, marginVertical: 8, color: colors.accent, letterSpacing: 8 },
  gift: { margin: 28, borderRadius: 28, padding: 26, alignItems: 'center', alignSelf: 'center', width: '84%' },
  toast: { position: 'absolute', top: 22, alignSelf: 'center', maxWidth: '88%', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 99, zIndex: 20 },
  toastText: { fontWeight: '700', fontSize: 13, textAlign: 'center' },
});

const desk = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row' },
  side: { width: 248, paddingHorizontal: 18, paddingVertical: 28, justifyContent: 'space-between', borderRightWidth: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16 },
  main: { flex: 1, minWidth: 0 },
  home: { flex: 1, flexDirection: 'row', gap: 22, padding: 28 },
  hero: { flex: 1.15, borderRadius: 32, padding: 36, justifyContent: 'space-between' },
  heroLevel: { fontSize: 64, lineHeight: 68, fontWeight: '800', letterSpacing: -2 },
  heroBody: { fontSize: 18, lineHeight: 26, fontWeight: '600', opacity: 0.78, maxWidth: 420 },
  play: { alignSelf: 'flex-start', borderRadius: 28, paddingVertical: 16, paddingHorizontal: 28 },
  homeGrid: { flex: 0.9, gap: 14 },
  stat: { flex: 1, borderRadius: 24, borderWidth: 1, padding: 18, justifyContent: 'space-between' },
  statNum: { fontSize: 36, lineHeight: 40, fontWeight: '800' },
  wideCard: { borderRadius: 24, borderWidth: 1, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pagePad: { padding: 32, paddingBottom: 48, gap: 18 },
  pageHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  pageTitle: { fontSize: 40, lineHeight: 44, fontWeight: '800', letterSpacing: -1 },
  banner: { borderRadius: 20, borderWidth: 1, paddingVertical: 16, paddingHorizontal: 18 },
  levelPath: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 28, paddingVertical: 24 },
  starCorner: { position: 'absolute', top: 24, right: 28 },
  levelCell: { width: 76, height: 76, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  split: { flexDirection: 'row', gap: 22, alignItems: 'stretch' },
  panel: { borderRadius: 28, borderWidth: 1, padding: 22, gap: 12 },
  packRow: { flexDirection: 'row', gap: 16 },
  packCard: { flex: 1, borderRadius: 24, borderWidth: 1, padding: 22, gap: 8, minHeight: 150, justifyContent: 'space-between' },
  game: { flex: 1, flexDirection: 'row', gap: 22, padding: 28, position: 'relative' },
  gameSide: { width: 280, borderRadius: 28, borderWidth: 1, padding: 22, justifyContent: 'space-between' },
  gameStage: { flex: 1, minWidth: 0, width: '100%' },
  veilCenter: { justifyContent: 'center', alignItems: 'center' },
  sheetCard: { width: 420, borderRadius: 28, margin: 0 },
});
