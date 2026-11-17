import { useEffect } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { playSfx } from '../audio/sfx';
import { colors } from '../theme';
import { openAppStore } from '../updates/appStoreLink';
import { SfxPressable } from './SfxPressable';

type Props = {
  visible: boolean;
  required: boolean;
  onDismiss: () => void;
};

export function AppUpdatePrompt({ visible, required, onDismiss }: Props) {
  useEffect(() => {
    if (visible) playSfx('popup');
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={required ? undefined : onDismiss}>
      <View style={styles.veil}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.title, { color: colors.ink }]}>
            {required ? 'Update required' : 'Update available'}
          </Text>
          <Text style={[styles.detail, { color: colors.ink }]}>
            {required
              ? 'This version is outdated. Please update from the Play Store to keep playing online.'
              : 'A newer version of Dual Dart is on the Play Store with fixes and improvements.'}
          </Text>
          <SfxPressable
            accessibilityRole="button"
            sfx="click"
            onPress={() => openAppStore()}
            style={[styles.cta, { backgroundColor: colors.accent }]}
          >
            <Text style={styles.primaryText}>Update on Play Store</Text>
          </SfxPressable>
          {!required ? (
            <SfxPressable
              accessibilityRole="button"
              sfx="option"
              onPress={onDismiss}
              style={[styles.cta, { backgroundColor: colors.line }]}
            >
              <Text style={[styles.secondaryText, { color: colors.ink }]}>Not now</Text>
            </SfxPressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  veil: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    padding: 22,
    gap: 12,
  },
  title: {
    fontWeight: '800',
    fontSize: 20,
    textAlign: 'center',
  },
  detail: {
    fontWeight: '700',
    fontSize: 14,
    textAlign: 'center',
    opacity: 0.85,
  },
  cta: {
    minHeight: 52,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontWeight: '800',
    fontSize: 16,
    color: colors.paper,
  },
  secondaryText: {
    fontWeight: '800',
    fontSize: 16,
  },
});
