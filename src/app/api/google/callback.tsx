import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { GOOGLE_APP_RETURN } from '../../../auth/google';
import { colors } from '../../../theme';

function appReturnUrl() {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  if (!params.get('code') && !params.get('error')) return '';
  return `${GOOGLE_APP_RETURN}?${params.toString()}`;
}

export default function GoogleCallbackScreen() {
  const [returnUrl, setReturnUrl] = useState('');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const next = appReturnUrl();
    setReturnUrl(next);
    if (!next || window.opener) return;
    window.location.replace(next);
  }, []);

  return (
    <View style={styles.page}>
      <Text style={styles.text}>Signing in…</Text>
      {returnUrl ? (
        <Pressable accessibilityRole="link" onPress={() => window.location.assign(returnUrl)} style={styles.button}>
          <Text style={styles.buttonText}>Open the app</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    gap: 16,
  },
  text: {
    color: colors.text,
    fontSize: 18,
  },
  button: {
    backgroundColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
});
