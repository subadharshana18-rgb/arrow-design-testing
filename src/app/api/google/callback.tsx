import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../../theme';

export default function GoogleCallbackScreen() {
  return (
    <View style={styles.page}>
      <Text style={styles.text}>Signing in…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  text: {
    color: colors.text,
    fontSize: 18,
  },
});
