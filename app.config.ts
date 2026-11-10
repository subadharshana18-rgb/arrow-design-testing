import type { ExpoConfig, ConfigContext } from 'expo/config';

function metaPlugins(): NonNullable<ExpoConfig['plugins']> {
  const appID = (process.env.EXPO_PUBLIC_FACEBOOK_APP_ID ?? process.env.FACEBOOK_APP_ID ?? '').trim();
  const clientToken = (
    process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN ??
    process.env.FACEBOOK_CLIENT_TOKEN ??
    ''
  ).trim();
  if (!appID || !clientToken) {
    return [];
  }

  const displayName = process.env.EXPO_PUBLIC_APP_DISPLAY_NAME?.trim() || 'Dual Dart: Multiplayer Arrow';

  return [
    [
      'react-native-fbsdk-next',
      {
        appID,
        clientToken,
        displayName,
        scheme: `fb${appID}`,
        advertiserIDCollectionEnabled: true,
        autoLogAppEventsEnabled: true,
        isAutoInitEnabled: true,
        iosUserTrackingPermission:
          'This helps measure installs from ads and improve campaign performance.',
      },
    ],
    'expo-tracking-transparency',
  ];
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  plugins: [...(config.plugins ?? []), ...metaPlugins()],
});
