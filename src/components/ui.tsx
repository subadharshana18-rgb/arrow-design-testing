import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';
import { SfxPressable } from './SfxPressable';

type ButtonProps = {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'teal' | 'blue' | 'ghost';
  disabled?: boolean;
};

export function Button({ label, onPress, tone = 'primary', disabled }: ButtonProps) {
  const background =
    tone === 'teal' ? colors.teal : tone === 'blue' ? colors.blue : tone === 'ghost' ? colors.card : colors.ink;
  const textColor = tone === 'ghost' ? colors.text : tone === 'blue' ? colors.ink : colors.accentInk;

  return (
    <SfxPressable
      accessibilityRole="button"
      disabled={disabled}
      sfx="click"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.4 : pressed ? 0.86 : 1 },
        tone === 'ghost' && styles.ghost,
      ]}
    >
      <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
    </SfxPressable>
  );
}

export function TopBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.top}>
      <SfxPressable accessibilityRole="button" sfx="click" onPress={onBack} style={styles.back} hitSlop={8}>
        <Text style={styles.backText}>Back</Text>
      </SfxPressable>
      <Text style={styles.topTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.back} />
    </View>
  );
}

export function ProgressBar({ value, color }: { value: number; color: string }) {
  const width = `${Math.max(0, Math.min(1, value)) * 100}%` as `${number}%`;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width, backgroundColor: color }]} />
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <SfxPressable
      accessibilityRole="button"
      sfx="option"
      onPress={onPress}
      style={[styles.chip, active ? styles.chipOn : null]}
    >
      <Text style={[styles.chipText, active ? styles.chipTextOn : null]}>{label}</Text>
    </SfxPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  ghost: {
    borderWidth: 1,
    borderColor: colors.line,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '800',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  back: {
    width: 64,
  },
  backText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  track: {
    height: 8,
    borderRadius: 99,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 99,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.line,
  },
  chipOn: {
    backgroundColor: colors.ink,
  },
  chipText: {
    color: colors.muted,
    fontWeight: '800',
    fontSize: 14,
  },
  chipTextOn: {
    color: colors.accentInk,
  },
});
