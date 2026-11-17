import * as Application from 'expo-application';
import { Platform } from 'react-native';

import { apiBase } from '../net/server';

type RemoteVersion = {
  minVersionCode?: number;
  latestVersionCode?: number;
};

function installedVersionCode(): number {
  const raw = Application.nativeBuildVersion;
  const code = Number(raw);
  return Number.isFinite(code) ? code : 0;
}

async function fetchRemoteVersion(): Promise<RemoteVersion | null> {
  try {
    const res = await fetch(`${apiBase()}/api/app/version`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as RemoteVersion;
  } catch {
    return null;
  }
}

/**
 * On launch: Google Play in-app update when possible; server min/latest versionCode as fallback popup.
 */
export async function runAppUpdateCheck(handlers: {
  onRequiredUpdate: () => void;
  onOptionalUpdate: () => void;
}): Promise<void> {
  if (Platform.OS === 'web' || __DEV__) {
    return;
  }

  const installed = installedVersionCode();
  const remote = await fetchRemoteVersion();

  if (remote?.minVersionCode && installed > 0 && installed < remote.minVersionCode) {
    handlers.onRequiredUpdate();
    return;
  }

  let updatesModule: typeof import('sp-react-native-in-app-updates') | null = null;
  try {
    // Load only after launch checks so an app binary missing the native module can use the fallback.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    updatesModule = require('sp-react-native-in-app-updates') as typeof import('sp-react-native-in-app-updates');
  } catch (error) {
    console.warn('Native in-app updates are unavailable; using the store fallback.', error);
  }

  if (updatesModule) {
    try {
      const inAppUpdates = new updatesModule.default(false);
      const result = await inAppUpdates.checkNeedsUpdate({
        curVersion: Application.nativeApplicationVersion ?? undefined,
      });
      if (result.shouldUpdate) {
        if (Platform.OS === 'android') {
          await inAppUpdates.startUpdate({ updateType: updatesModule.IAUUpdateKind.FLEXIBLE });
        } else {
          await inAppUpdates.startUpdate({
            title: 'Update available',
            message: 'A new version of Dual Dart: Multiplayer Arrow is ready.',
            buttonUpgradeText: 'Update',
            buttonCancelText: 'Not now',
          });
        }
        return;
      }
    } catch (error) {
      console.warn('In-app update check failed; using the server/store fallback.', error);
    }
  }

  if (remote?.latestVersionCode && installed > 0 && installed < remote.latestVersionCode) {
    handlers.onOptionalUpdate();
  }
}
