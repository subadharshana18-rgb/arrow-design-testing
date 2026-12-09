import Constants from 'expo-constants';
import { Platform } from 'react-native';

const LIVE_CHANNEL_ID = 'live_streams';
const LIVE_SOUND = 'start.wav';

export async function registerLivePushToken(): Promise<string> {
  if (Platform.OS === 'web') {
    throw new Error('Push alerts are available in the installed iOS and Android apps.');
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (typeof projectId !== 'string' || !projectId) {
    throw new Error('Push alerts need an EAS project ID. Set EXPO_PUBLIC_EAS_PROJECT_ID before building.');
  }

  const Notifications = await import('expo-notifications');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(LIVE_CHANNEL_ID, {
      name: 'Live match alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      sound: LIVE_SOUND,
    });
  }

  const current = await Notifications.getPermissionsAsync();
  const permission =
    current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error('Allow notifications in your device settings to get live-match alerts.');
  }

  const result = await Notifications.getExpoPushTokenAsync({ projectId });
  return result.data;
}
