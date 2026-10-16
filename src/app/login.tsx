import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AUTH_MESSAGES, validateEmail, validateName, type AuthFailure } from '../auth/accounts';
import { useSession } from '../auth/session';
import { AuthScreen, AuthSwitch, ContinueWithGoogle, PlayAsGuest, type AuthField } from '../components/AuthScreen';
import { LegalAgreement } from '../components/LegalDocument';
import { colors } from '../theme';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn, isLoading } = useSession();
  const passwordRef = useRef<TextInput>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [pendingVerify, setPendingVerify] = useState<{ email: string; name: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [guesting, setGuesting] = useState(false);
  const [showReset, setShowReset] = useState(false);

  if (isLoading) return <View style={styles.blank} />;

  function clear(key: 'email' | 'password') {
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }));
    setPendingVerify(null);
  }

  async function submit() {
    const next: { email?: string; password?: string; form?: string } = {};
    const loginError = email.includes('@') ? validateEmail(email) : email.trim() ? validateName(email) : 'email';
    if (!email.trim()) next.email = 'Enter your username or email.';
    else if (loginError === 'email') next.email = AUTH_MESSAGES.email;
    else if (loginError === 'name') next.email = AUTH_MESSAGES.name;
    if (!password) next.password = 'Enter your password.';
    if (next.email || next.password) {
      setErrors(next);
      setPendingVerify(null);
      return;
    }

    setSubmitting(true);
    setPendingVerify(null);
    try {
      const error = await signIn(email, password);
      if (error === 'super') {
        router.replace('/super-admin');
        return;
      }
      if (error === 'admin') {
        router.replace('/admin');
        return;
      }
      if (error && typeof error === 'object' && 'unverified' in error) {
        setPendingVerify({ email: error.email, name: error.name });
        setErrors({ form: AUTH_MESSAGES.unverified });
        setSubmitting(false);
        return;
      }
      if (error) {
        setErrors(fieldErrors(error));
        setSubmitting(false);
        return;
      }
    } catch {
      setErrors({ form: AUTH_MESSAGES.storage });
      setSubmitting(false);
      return;
    }
    router.replace('/');
  }

  const fields: AuthField[] = [
    {
      key: 'email',
      label: 'Username or email',
      value: email,
      onChangeText: (value) => {
        setEmail(value);
        clear('email');
      },
      error: errors.email,
      placeholder: 'username or you@email.com',
      autoComplete: 'username',
      textContentType: 'username',
      returnKeyType: 'next',
      onSubmitEditing: () => passwordRef.current?.focus(),
      maxLength: 80,
    },
    {
      key: 'password',
      label: 'Password',
      value: password,
      onChangeText: (value) => {
        setPassword(value);
        clear('password');
      },
      error: errors.password,
      secure: true,
      autoComplete: 'current-password',
      textContentType: 'password',
      returnKeyType: 'done',
      inputRef: passwordRef,
      maxLength: 128,
    },
  ];

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Sign in to continue."
      fields={fields}
      formError={errors.form}
      submitLabel="Sign in"
      submittingLabel="Signing in…"
      submitting={submitting}
      busy={guesting}
      onSubmit={() => {
        void submit();
      }}
      below={
        <View style={{ gap: 12 }}>
          {pendingVerify ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                router.push({
                  pathname: '/signup',
                  params: { verify: '1', email: pendingVerify.email, name: pendingVerify.name },
                });
              }}
            >
              <Text style={styles.verifyLink}>Enter verification code</Text>
            </Pressable>
          ) : null}
          <ContinueWithGoogle disabled={submitting || guesting} />
          <PlayAsGuest disabled={submitting} onPending={setGuesting} />
          <LegalAgreement lead="Read the" />
        </View>
      }
      extra={
        <View style={styles.reset}>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowReset((current) => !current)}>
            <Text style={styles.resetLink}>Forgot password?</Text>
          </Pressable>
          {showReset ? (
            <Text style={styles.resetNote}>
              Accounts stay on this device, so a password can’t be emailed. Create a new account if you don’t remember
              yours.
            </Text>
          ) : null}
        </View>
      }
      footer={<AuthSwitch prompt="New here?" action="Create an account" onPress={() => router.push('/signup')} />}
    />
  );
}

function fieldErrors(error: AuthFailure) {
  if (error === 'email' || error === 'unknown' || error === 'name' || error === 'unknownName') return { email: AUTH_MESSAGES[error] };
  if (error === 'wrong') return { password: AUTH_MESSAGES.wrong };
  if (error === 'credentials') return { form: AUTH_MESSAGES.credentials };
  if (error === 'unverified') return { form: AUTH_MESSAGES.unverified };
  return { form: AUTH_MESSAGES[error] };
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  reset: {
    alignItems: 'flex-end',
    gap: 8,
    marginBottom: 16,
  },
  resetLink: {
    color: colors.ink,
    fontWeight: '800',
    fontSize: 14,
  },
  verifyLink: {
    color: colors.teal,
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  resetNote: {
    color: colors.muted,
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'left',
    alignSelf: 'stretch',
  },
});
