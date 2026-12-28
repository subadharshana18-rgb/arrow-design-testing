import { useEffect } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { playSfx } from '../audio/sfx';
import { colors } from '../theme';
import { SfxPressable } from './SfxPressable';

type Props = {
  visible: boolean;
  title?: string;
  leaveLabel?: string;
  cancelLabel?: string;
  cardColor?: string;
  inkColor?: string;
  softColor?: string;
  detail?: string;
  onLeave: () => void;
  onCancel: () => void;
};

/** “Are you sure you want to leave?” overlay for solo and multiplayer. */
export function LeaveConfirm({
  visible,
  title = 'Do you want to leave?',
  leaveLabel = 'Leave',
  cancelLabel = 'Cancel',
  cardColor = colors.card,
  inkColor = colors.ink,
  softColor = colors.line,
  detail,
  onLeave,
  onCancel,
}: Props) {
  useEffect(() => {
    if (visible) playSfx('popup');
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onCancel}>
      <View style={styles.veil}>
        <SfxPressable
          accessibilityRole="button"
          accessibilityLabel="Cancel leave"
          sfx="none"
          onPress={onCancel}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.card, { backgroundColor: cardColor }]}>
          <Text style={[styles.title, { color: inkColor }]}>{title}</Text>
          {detail ? <Text style={[styles.detail, { color: inkColor }]}>{detail}</Text> : null}
          <SfxPressable accessibilityRole="button" sfx="click" onPress={onLeave} style={[styles.cta, { backgroundColor: colors.accent }]}>
            <Text style={styles.leaveText}>{leaveLabel}</Text>
          </SfxPressable>
          <SfxPressable accessibilityRole="button" sfx="option" onPress={onCancel} style={[styles.cta, { backgroundColor: softColor }]}>
            <Text style={[styles.cancelText, { color: inkColor }]}>{cancelLabel}</Text>
          </SfxPressable>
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
    opacity: 0.75,
  },
  cta: {
    minHeight: 52,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  leaveText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
