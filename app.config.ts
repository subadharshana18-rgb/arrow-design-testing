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
  name: config.name ?? 'Dual Dart: Multiplayer Arrow',
  slug: config.slug ?? 'arrow-rush',
  ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim()
    ? {
        extra: {
          ...config.extra,
          eas: {
            ...config.extra?.eas,
            projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID.trim(),
          },
        },
      }
    : {}),
  plugins: [...(config.plugins ?? []), ...metaPlugins()],
});
