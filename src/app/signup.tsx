import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AUTH_MESSAGES, validateEmail, validateName, validatePassword, type AuthFailure } from '../auth/accounts';
import { fetchPendingVerification, useSession } from '../auth/session';
import { AuthScreen, AuthSwitch, ContinueWithGoogle, PlayAsGuest, type AuthField } from '../components/AuthScreen';
import { LegalAgreement } from '../components/LegalDocument';
import { SfxPressable as Pressable } from '../components/SfxPressable';
import { colors } from '../theme';

const PASSWORD_HINT = 'At least 8 characters, with a letter and a number.';

function paramText(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

export default function SignupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ verify?: string; email?: string; name?: string }>();
  const { beginSignUp, completeSignUp, isLoading } = useSession();
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [step, setStep] = useState<'form' | 'code'>(() => (paramText(params.verify) === '1' ? 'code' : 'form'));
  const [name, setName] = useState(() => paramText(params.name));
  const [email, setEmail] = useState(() => paramText(params.email));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    confirm?: string;
    code?: string;
    form?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [guesting, setGuesting] = useState(false);
  const [resuming, setResuming] = useState(paramText(params.verify) === '1');
  /** Keep password fields on the code step when finishing from Sign in. */
  const [askPassword, setAskPassword] = useState(paramText(params.verify) === '1');
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  useEffect(() => {
    if (paramText(params.verify) !== '1') return;
    const login = paramText(params.email) || paramText(params.name);
    if (!login) {
      setStep('form');
      setResuming(false);
      setAskPassword(false);
      return;
    }
    let alive = true;
    void (async () => {
      const pending = await fetchPendingVerification(login);
      if (!alive) return;
      if (!pending) {
        setErrors({ form: AUTH_MESSAGES.expired });
        setStep('form');
        setResuming(false);
        setAskPassword(false);
        return;
      }
      setName(pending.name);
      setEmail(pending.email);
      setStep('code');
      setResuming(true);
      setAskPassword(true);
      setErrors({ form: AUTH_MESSAGES.unverified });
    })();
    return () => {
      alive = false;
    };
  }, [params.verify, params.email, params.name]);

  if (isLoading) return <View style={styles.blank} />;

  function clear(key: 'name' | 'email' | 'password' | 'confirm' | 'code') {
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }));
    setAlreadyRegistered(false);
  }

  async function sendCode() {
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
      setAlreadyRegistered(false);
      return;
    }

    setSubmitting(true);
    setAlreadyRegistered(false);
    try {
      const error = await beginSignUp(name, email);
      if (error) {
        if (error === 'exists') setAlreadyRegistered(true);
        setErrors(fieldErrors(error));
        setSubmitting(false);
        return;
      }
      setStep('code');
      setCode('');
      setErrors({});
      setResuming(false);
      setAskPassword(false);
    } catch {
      setErrors({ form: AUTH_MESSAGES.mail });
    }
    setSubmitting(false);
  }

  async function verifyAndCreate() {
    const next: typeof errors = {};
    if (askPassword) {
      const passwordError = validatePassword(password);
      if (passwordError) next.password = AUTH_MESSAGES[passwordError];
      if (password !== confirm) next.confirm = 'Passwords do not match.';
    }
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) next.code = 'Enter the 6-digit code from your email.';
    if (next.password || next.confirm || next.code) {
      setErrors(next);
      return;
    }
    setSubmitting(true);
    try {
      const error = await completeSignUp(name, email, password, trimmed);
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

  async function resend() {
    if (!name.trim() || !email.trim()) {
      setErrors({ form: AUTH_MESSAGES.expired });
      return;
    }
    setResending(true);
    setErrors({});
    try {
      const error = await beginSignUp(name, email);
      if (error) setErrors(fieldErrors(error));
      else setErrors({ form: 'A new code was sent. Check your email.' });
    } catch {
      setErrors({ form: AUTH_MESSAGES.mail });
    }
    setResending(false);
  }

  if (step === 'code') {
    const codeFields: AuthField[] = [
      ...(askPassword
        ? ([
            {
              key: 'password',
              label: 'Password',
              value: password,
              onChangeText: (value: string) => {
                setPassword(value);
                clear('password');
              },
              error: errors.password,
              hint: PASSWORD_HINT,
              secure: true,
              autoComplete: 'new-password',
              textContentType: 'newPassword',
              returnKeyType: 'next',
              maxLength: 128,
            },
            {
              key: 'confirm',
              label: 'Confirm password',
              value: confirm,
              onChangeText: (value: string) => {
                setConfirm(value);
                clear('confirm');
              },
              error: errors.confirm,
              secure: true,
              autoComplete: 'new-password',
              textContentType: 'newPassword',
              returnKeyType: 'next',
              maxLength: 128,
            },
          ] as AuthField[])
        : []),
      {
        key: 'code',
        label: 'Verification code',
        value: code,
        onChangeText: (value) => {
          setCode(value.replace(/\D/g, '').slice(0, 6));
          clear('code');
        },
        error: errors.code,
        hint: errors.code ? undefined : `We sent a 6-digit code to ${email.trim()}.`,
        placeholder: '123456',
        keyboardType: 'number-pad',
        autoComplete: 'one-time-code',
        textContentType: 'oneTimeCode',
        returnKeyType: 'done',
        maxLength: 6,
      },
    ];

    return (
      <AuthScreen
        title="Verify email"
        subtitle={resuming ? 'Finish verifying to create your account.' : 'Enter the code to finish creating your account.'}
        fields={codeFields}
        formError={errors.form}
        submitLabel="Verify & create account"
        submittingLabel="Verifying…"
        submitting={submitting}
        busy={resending || guesting}
        onSubmit={() => {
          void verifyAndCreate();
        }}
        below={
          <View style={{ gap: 10 }}>
            <Pressable accessibilityRole="button" sfx="option" disabled={submitting || resending} onPress={() => void resend()}>
              <Text style={styles.link}>{resending ? 'Sending…' : 'Resend code'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              sfx="option"
              disabled={submitting || resending}
              onPress={() => {
                setStep('form');
                setCode('');
                setResuming(false);
                setAskPassword(false);
                setErrors({});
              }}
            >
              <Text style={styles.link}>Back to details</Text>
            </Pressable>
          </View>
        }
        footer={<AuthSwitch prompt="Already have an account?" action="Sign in" onPress={() => router.replace('/login')} />}
      />
    );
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
      subtitle="We’ll email you a code to verify your address."
      fields={fields}
      formError={errors.form}
      submitLabel="Register"
      submittingLabel="Registering…"
      submitting={submitting}
      busy={guesting}
      onSubmit={() => {
        void sendCode();
      }}
      extra={<LegalAgreement />}
      below={
        <View style={{ gap: 12 }}>
          {alreadyRegistered ? (
            <Pressable accessibilityRole="button" sfx="option" onPress={() => router.replace('/login')}>
              <Text style={styles.signInLink}>Sign in to continue</Text>
            </Pressable>
          ) : null}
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
  if (error === 'email') return { email: AUTH_MESSAGES[error] };
  if (error === 'exists') return { form: AUTH_MESSAGES.exists };
  if (error === 'password') return { password: AUTH_MESSAGES.password };
  if (error === 'code') return { code: AUTH_MESSAGES.code };
  if (error === 'expired') return { code: AUTH_MESSAGES.expired };
  if (error === 'unverified') return { form: AUTH_MESSAGES.unverified };
  return { form: AUTH_MESSAGES[error] };
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  link: {
    color: colors.ink,
    fontWeight: '800',
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  signInLink: {
    color: colors.teal,
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
});
