import { useEffect, useState } from 'react';
import { BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LEGAL_UPDATED, type LegalSection } from '../legal/documents';
import { colors } from '../theme';
import { LeaveConfirm } from './LeaveConfirm';

const CONTACT_EMAIL = 'contact@sharedboxchess.com';
const DELETE_ACCOUNT_URL = 'https://arrow.sharedboxchess.com/delete-account';

function LegalParagraph({ text }: { text: string }) {
  const router = useRouter();
  const parts = text.split(new RegExp(`(${CONTACT_EMAIL}|${DELETE_ACCOUNT_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`));

  return (
    <Text style={styles.body}>
      {parts.map((part, index) => {
        if (part === CONTACT_EMAIL) {
          return (
            <Text
              key={`${part}-${index}`}
              accessibilityRole="link"
              style={styles.mail}
              onPress={() => {
                void Linking.openURL(`mailto:${CONTACT_EMAIL}`);
              }}
            >
              {CONTACT_EMAIL}
            </Text>
          );
        }
        if (part === DELETE_ACCOUNT_URL) {
          return (
            <Text
              key={`${part}-${index}`}
              accessibilityRole="link"
              style={styles.mail}
              onPress={() => router.push('/delete-account')}
            >
              {DELETE_ACCOUNT_URL}
            </Text>
          );
        }
        return <Text key={`${part}-${index}`}>{part}</Text>;
      })}
    </Text>
  );
}

export function LegalDocument({ title, sections }: { title: string; sections: LegalSection[] }) {
  const router = useRouter();
  const [leaveAsk, setLeaveAsk] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaveAsk) {
        setLeaveAsk(false);
        return true;
      }
      setLeaveAsk(true);
      return true;
    });
    return () => sub.remove();
  }, [leaveAsk]);

  function goBackToSettings() {
    setLeaveAsk(false);
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/', params: { tab: 'settings' } });
  }

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.column}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => setLeaveAsk(true)}
          style={styles.back}
        >
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.updated}>Updated {LEGAL_UPDATED}</Text>
        {sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.heading}>{section.heading}</Text>
            {section.paragraphs.map((paragraph) => (
              <LegalParagraph key={paragraph} text={paragraph} />
            ))}
          </View>
        ))}
      </ScrollView>
      <LeaveConfirm
        visible={leaveAsk}
        title="Do you want to leave?"
        detail="Return to Settings."
        leaveLabel="Yes"
        cancelLabel="Cancel"
        cardColor={colors.card}
        inkColor={colors.ink}
        softColor={colors.line}
        onLeave={goBackToSettings}
        onCancel={() => setLeaveAsk(false)}
      />
    </SafeAreaView>
  );
}

export function LegalLinks({ ink, mute }: { ink: string; mute: string }) {
  const router = useRouter();
  const links = [
    { href: '/terms' as const, label: 'Terms of Service' },
    { href: '/privacy' as const, label: 'Privacy Policy' },
    { href: '/delete-account' as const, label: 'Delete account' },
  ];

  return (
    <View>
      {links.map((link) => (
        <Pressable
          key={link.href}
          accessibilityRole="button"
          onPress={() => router.push(link.href)}
          style={styles.linkRow}
        >
          <Text style={[styles.linkLabel, { color: ink }]}>{link.label}</Text>
          <Text style={[styles.linkMark, { color: mute }]}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function LegalAgreement({
  lead = 'By creating an account or playing as a guest, you agree to the',
}: {
  lead?: string;
}) {
  const router = useRouter();

  return (
    <Text style={styles.agree}>
      {lead}{' '}
      <Text accessibilityRole="link" style={styles.agreeLink} onPress={() => router.push('/terms')}>
        Terms of Service
      </Text>{' '}
      and{' '}
      <Text accessibilityRole="link" style={styles.agreeLink} onPress={() => router.push('/privacy')}>
        Privacy Policy
      </Text>
      .
    </Text>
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
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 40,
  },
  back: {
    alignSelf: 'flex-start',
    backgroundColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 18,
  },
  backText: {
    color: colors.ink,
    fontWeight: '800',
    fontSize: 14,
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  updated: {
    color: colors.muted,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 22,
  },
  section: {
    marginBottom: 18,
    gap: 8,
  },
  heading: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  body: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 24,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 12,
  },
  linkLabel: {
    flex: 1,
    fontWeight: '800',
    fontSize: 16,
  },
  linkMark: {
    fontWeight: '800',
    fontSize: 22,
  },
  agree: {
    color: colors.muted,
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 14,
  },
  agreeLink: {
    color: colors.accent,
    fontWeight: '800',
  },
  mail: {
    color: colors.accent,
    fontWeight: '800',
  },
});
