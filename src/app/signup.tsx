import { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AUTH_MESSAGES, validateEmail, validateName, validatePassword, type AuthFailure } from '../auth/accounts';
import { useSession } from '../auth/session';
import { AuthScreen, AuthSwitch, ContinueWithGoogle, PlayAsGuest, type AuthField } from '../components/AuthScreen';
import { LegalAgreement } from '../components/LegalDocument';
import { colors } from '../theme';

const PASSWORD_HINT = 'At least 8 characters, with a letter and a number.';

export default function SignupScreen() {
  const router = useRouter();
  const { signUp, isLoading } = useSession();
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; confirm?: string; form?: string }>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);
  const [guesting, setGuesting] = useState(false);

  if (isLoading) return <View style={styles.blank} />;

  function clear(key: 'name' | 'email' | 'password' | 'confirm') {
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }));
  }

  async function submit() {
    const next: typeof errors = {};
    const nameError = validateName(name);
    const emailError = validateEmail(email);
    const passwordError = validatePassword(password);
    if (nameError) next.name = AUTH_MESSAGES[nameError];
    if (emailError) next.email = AUTH_MESSAGES[emailError];
    if (passwordError) next.password = AUTH_MESSAGES[passwordError];
    if (password !== confirm) next.confirm = 'Passwords do not match.';
    if (next.name || next.email || next.password || next.confirm) {
      setErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      const error = await signUp(name, email, password);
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
      key: 'name',
      label: 'Username',
      value: name,
      onChangeText: (value) => {
        setName(value);
        clear('name');
      },
      error: errors.name,
      hint: errors.name ? undefined : '6 to 20 characters. Letters, numbers, and _ only.',
      placeholder: 'Username',
      autoCapitalize: 'none',
      autoComplete: 'username',
      textContentType: 'username',
      returnKeyType: 'next',
      onSubmitEditing: () => emailRef.current?.focus(),
      maxLength: 20,
    },
    {
      key: 'email',
      label: 'Email',
      value: email,
      onChangeText: (value) => {
        setEmail(value);
        clear('email');
      },
      error: errors.email,
      placeholder: 'you@email.com',
      keyboardType: 'email-address',
      autoComplete: 'email',
      textContentType: 'emailAddress',
      returnKeyType: 'next',
      inputRef: emailRef,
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
      hint: PASSWORD_HINT,
      secure: true,
      autoComplete: 'new-password',
      textContentType: 'newPassword',
      returnKeyType: 'next',
      inputRef: passwordRef,
      onSubmitEditing: () => confirmRef.current?.focus(),
      maxLength: 128,
    },
    {
      key: 'confirm',
      label: 'Confirm password',
      value: confirm,
      onChangeText: (value) => {
        setConfirm(value);
        clear('confirm');
      },
      error: errors.confirm,
      secure: true,
      autoComplete: 'new-password',
      textContentType: 'newPassword',
      returnKeyType: 'done',
      inputRef: confirmRef,
      maxLength: 128,
    },
  ];

  return (
    <AuthScreen
      title="Create account"
      subtitle="Your account stays on this device."
      fields={fields}
      formError={errors.form}
      submitLabel="Create account"
      submittingLabel="Creating account…"
      submitting={submitting}
      busy={guesting}
      onSubmit={() => {
        void submit();
      }}
      extra={<LegalAgreement />}
      below={
        <View style={{ gap: 12 }}>
          <ContinueWithGoogle disabled={submitting || guesting} />
          <PlayAsGuest disabled={submitting} onPending={setGuesting} />
        </View>
      }
      footer={<AuthSwitch prompt="Already have an account?" action="Sign in" onPress={() => router.replace('/login')} />}
    />
  );
}

function fieldErrors(error: AuthFailure) {
  if (error === 'name' || error === 'taken') return { name: AUTH_MESSAGES[error] };
  if (error === 'email' || error === 'exists') return { email: AUTH_MESSAGES[error] };
  if (error === 'password') return { password: AUTH_MESSAGES.password };
  return { form: AUTH_MESSAGES[error] };
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});
