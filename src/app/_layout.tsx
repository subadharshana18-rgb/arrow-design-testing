import { useEffect, useRef } from 'react';
import { router, Stack } from 'expo-router';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { NotificationResponse } from 'expo-notifications';

import { initMetaAppEvents } from '../ads/initMeta';
import { initSfx } from '../audio/sfx';
import { PlayUpdateGate } from '../components/PlayUpdateGate';
import { SessionProvider, useSession } from '../auth/session';
import { colors } from '../theme';

export default function RootLayout() {
  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
    void initSfx();
    void initMetaAppEvents();
  }, []);

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <PlayUpdateGate />
        <PushNotificationRouter />
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function PushNotificationRouter() {
  const lastHandled = useRef('');

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    let responseSubscription: { remove: () => void } | null = null;

    void import('expo-notifications')
      .then((Notifications) => {
        if (!active) return;
        const openWatch = (response: NotificationResponse) => {
          const requestId = response.notification.request.identifier;
          if (requestId !== lastHandled.current) {
            const data = response.notification.request.content.data;
            const code = typeof data?.code === 'string' ? data.code.toUpperCase() : '';
            if (/^[A-Z2-9]{4}$/.test(code)) {
              lastHandled.current = requestId;
              router.push({ pathname: '/watch', params: { code } });
            }
          }
          Notifications.clearLastNotificationResponse();
        };
        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldPlaySound: true,
            shouldSetBadge: false,
            shouldShowBanner: true,
            shouldShowList: true,
          }),
        });
        responseSubscription = Notifications.addNotificationResponseReceivedListener(openWatch);
        const lastResponse = Notifications.getLastNotificationResponse();
        if (lastResponse) openWatch(lastResponse);
      })
      .catch((error: unknown) => {
        console.error('Could not initialize live-match notifications.', error);
      });

    return () => {
      active = false;
      responseSubscription?.remove();
    };
  }, []);

  return null;
}

function RootNavigator() {
  const { user } = useSession();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
      </Stack.Protected>
      <Stack.Screen name="terms" />
      <Stack.Screen name="privacy" />
      <Stack.Screen name="delete-account" />
      <Stack.Screen name="admin" />
      <Stack.Screen name="super-admin" />
      <Stack.Screen name="api/google/callback" />
    </Stack>
  );
}
