import { Linking } from 'react-native';

const ANDROID_PACKAGE = 'com.dualdartmultiplayerarrow.app';
const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/** Opens the Play Store listing. */
export function openAppStore(): void {
  void Linking.openURL(PLAY_STORE_URL);
}
