import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { readProgress } from '../progress';

export function playMoveHaptic() {
  if (!readProgress().hap) return;

  const feedback =
    Platform.OS === 'android'
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick)
      : Platform.OS === 'ios'
        ? Haptics.selectionAsync()
        : null;

  if (feedback) {
    void feedback.catch((error: unknown) => {
      if (__DEV__) console.warn('Move haptic failed', error);
    });
  }
}
