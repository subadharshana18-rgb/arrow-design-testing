import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PuzzlePlay } from '../../components/PuzzlePlay';
import { Button, TopBar } from '../../components/ui';
import { makeLevel, SOLO_LEVEL_COUNT } from '../../game/generate';
import { colors } from '../../theme';

export default function SoloScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ level?: string }>();
  const levelNumber = Math.min(SOLO_LEVEL_COUNT, Math.max(1, Number(params.level || 1) || 1));
  const level = useMemo(() => makeLevel(levelNumber), [levelNumber]);
  const [clearedLevel, setClearedLevel] = useState<number | null>(null);
  const cleared = clearedLevel === levelNumber;

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.column}>
        <TopBar
          title={`Level ${levelNumber}`}
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
        />
        <Text style={styles.kicker}>Practice</Text>
        <PuzzlePlay level={level} allowHint allowUndo accent={colors.accent} onWin={() => setClearedLevel(levelNumber)} />
        {cleared ? <Text style={styles.cleared}>Level clear.</Text> : null}
        <View style={styles.next}>
          {levelNumber >= SOLO_LEVEL_COUNT ? (
            <Text style={styles.note}>Upcoming levels are soon</Text>
          ) : (
            <Button
              label="Next level"
              onPress={() => router.replace({ pathname: '/solo', params: { level: String(levelNumber + 1) } })}
            />
          )}
        </View>
        <Text style={styles.note}>A blocked arrow shakes. Open its lane, then send it off.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  column: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  kicker: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  next: {
    marginTop: 12,
  },
  note: {
    marginTop: 10,
    textAlign: 'center',
    color: colors.muted,
    fontSize: 13,
  },
  cleared: {
    marginTop: 8,
    textAlign: 'center',
    color: colors.mint,
    fontWeight: '800',
  },
});
