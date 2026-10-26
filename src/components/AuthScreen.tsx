import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { Prompt, ResponseType, useAuthRequest } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowMark } from './ArrowMark';

import { AUTH_MESSAGES } from '../auth/accounts';
import { SOLO_LEVEL_COUNT } from '../game/generate';
import { GOOGLE_APP_RETURN, GOOGLE_WEB_CLIENT_ID, googleDiscovery, googleRedirectUri } from '../auth/google';
import { useSession } from '../auth/session';
import { apiBase } from '../net/server';
import { colors } from '../theme';
import { SfxPressable as Pressable } from './SfxPressable';
import { Button } from './ui';

export type AuthField = {
  key: string;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  hint?: string;
  secure?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  autoComplete?: TextInputProps['autoComplete'];
  textContentType?: TextInputProps['textContentType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: () => void;
  inputRef?: RefObject<TextInput | null>;
  maxLength?: number;
  placeholder?: string;
};

type Props = {
  title: string;
  subtitle: string;
  fields: AuthField[];
  extra?: ReactNode;
  formError?: string;
  submitLabel: string;
  submittingLabel: string;
  submitting: boolean;
  busy?: boolean;
  onSubmit: () => void;
  below?: ReactNode;
  footer: ReactNode;
};

export function AuthScreen({
  title,
  subtitle,
  fields,
  extra,
  formError,
  submitLabel,
  submittingLabel,
  submitting,
  busy,
  onSubmit,
  below,
  footer,
}: Props) {
  function submit() {
    Keyboard.dismiss();
    onSubmit();
  }

  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const body = (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            {wide ? null : (
              <View style={styles.mark}>
                <ArrowMark size={88} color={colors.ink} accent={colors.accent} />
              </View>
            )}
            {wide ? null : <Text style={styles.kicker}>Dual Dart: Multiplayer Arrow</Text>}
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
            <View style={styles.fields}>
              {fields.map((field) => (
                <Field key={field.key} field={field} onSubmit={submit} />
              ))}
            </View>
            {extra}
            {formError ? (
              <Text accessibilityLiveRegion="polite" style={styles.formError}>
                {formError}
              </Text>
            ) : null}
            <Button
              label={submitting ? submittingLabel : submitLabel}
              disabled={submitting || busy}
              onPress={submit}
            />
            {below ? <View style={styles.below}>{below}</View> : null}
            <View style={styles.footer}>{footer}</View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
  );

  if (wide) {
    return (
      <View style={styles.desk}>
        <View style={styles.aside}>
          <ArrowMark size={92} color="#F6F3EC" accent={colors.accent} />
          <View style={styles.asideCopy}>
            <Text style={styles.asideKicker}>Dual Dart: Multiplayer Arrow</Text>
            <Text style={styles.asideTitle}>Clear the board.</Text>
            <Text style={styles.asideBody}>
              Tap an arrow once its path is open. Keep a daily streak, spend coins on hints, then race a friend.
            </Text>
          </View>
          <View style={styles.asideRow}>
            {[`${SOLO_LEVEL_COUNT} levels`, 'Daily puzzle', 'Two players'].map((item) => (
              <View key={item} style={styles.asidePill}>
                <Text style={styles.asidePillText}>{item}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={styles.deskForm}>{body}</View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      {body}
    </SafeAreaView>
  );
}

function Field({ field, onSubmit }: { field: AuthField; onSubmit: () => void }) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const secure = Boolean(field.secure && !visible);

  return (
    <View>
      <Text style={styles.label}>{field.label}</Text>
      <View
        style={[
          styles.inputWrap,
          { borderColor: field.error ? colors.accent : focused ? colors.ink : colors.line },
        ]}
      >
        <TextInput
          ref={field.inputRef}
          value={field.value}
          onChangeText={field.onChangeText}
          secureTextEntry={secure}
          keyboardType={field.keyboardType}
          autoComplete={field.autoComplete}
          textContentType={field.textContentType}
          autoCapitalize={field.autoCapitalize ?? 'none'}
          autoCorrect={false}
          spellCheck={false}
          returnKeyType={field.returnKeyType ?? 'done'}
          onSubmitEditing={field.onSubmitEditing ?? onSubmit}
          maxLength={field.maxLength}
          placeholder={field.placeholder}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          editable
          accessibilityLabel={field.label}
          style={styles.input}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {field.secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            sfx="option"
            hitSlop={8}
            onPress={() => setVisible((current) => !current)}
            style={styles.reveal}
          >
            <Text style={styles.revealText}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
      {field.error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {field.error}
        </Text>
      ) : field.hint ? (
        <Text style={styles.hint}>{field.hint}</Text>
      ) : null}
    </View>
  );
}

export function AuthSwitch({ prompt, action, onPress }: { prompt: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchPrompt}>{prompt}</Text>
      <Pressable accessibilityRole="button" sfx="option" hitSlop={8} onPress={onPress}>
        <Text style={styles.switchAction}>{action}</Text>
      </Pressable>
    </View>
  );
}

export function ContinueWithGoogle({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const { continueWithGoogle } = useSession();
  const redirectUri = googleRedirectUri();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const handled = useRef('');
  const [request, response, promptAsync] = useAuthRequest(
    {
      clientId: GOOGLE_WEB_CLIENT_ID || 'unset',
      redirectUri,
      scopes: ['openid', 'profile', 'email'],
      responseType: ResponseType.Code,
      prompt: Prompt.SelectAccount,
    },
    googleDiscovery,
  );

  useEffect(() => {
    if (response?.type !== 'success') {
      if (response?.type === 'error') setError(AUTH_MESSAGES.google);
      return;
    }
    const code = response.params.code;
    const codeVerifier = request?.codeVerifier;
    if (!code || !codeVerifier || handled.current === code) return;
    handled.current = code;
    setPending(true);
    setError('');
    void (async () => {
      try {
        const result = await fetch(`${apiBase()}/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, codeVerifier, redirectUri }),
        });
        const body = (await result.json()) as { sub?: string; email?: string; name?: string };
        if (!result.ok || !body.sub || !body.email) {
          setError(AUTH_MESSAGES.google);
          setPending(false);
          return;
        }
        const failure = await continueWithGoogle({ sub: body.sub, email: body.email, name: body.name ?? '' });
        if (failure === 'super') {
          router.replace('/super-admin');
          return;
        }
        if (failure === 'admin') {
          router.replace('/admin');
          return;
        }
        if (failure) {
          setError(AUTH_MESSAGES[failure]);
          setPending(false);
          return;
        }
        router.replace('/');
      } catch {
        setError(AUTH_MESSAGES.google);
        setPending(false);
      }
    })();
  }, [response, request, redirectUri, continueWithGoogle, router]);

  async function signInWithBrowser() {
    if (!request?.url || !request.codeVerifier) return;
    setError('');
    const result = await WebBrowser.openAuthSessionAsync(request.url, GOOGLE_APP_RETURN);
    if (result.type !== 'success' || !('url' in result) || !result.url) return;
    let code = '';
    let state = '';
    try {
      const returned = new URL(result.url);
      code = returned.searchParams.get('code') ?? '';
      state = returned.searchParams.get('state') ?? '';
    } catch {
      setError(AUTH_MESSAGES.google);
      return;
    }
    if (!code || state !== request.state) {
      setError(AUTH_MESSAGES.google);
      return;
    }
    setPending(true);
    try {
      const exchange = await fetch(`${apiBase()}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, codeVerifier: request.codeVerifier, redirectUri }),
      });
      const body = (await exchange.json()) as { sub?: string; email?: string; name?: string };
      if (!exchange.ok || !body.sub || !body.email) {
        setError(AUTH_MESSAGES.google);
        setPending(false);
        return;
      }
      const failure = await continueWithGoogle({ sub: body.sub, email: body.email, name: body.name ?? '' });
      if (failure === 'super') {
        router.replace('/super-admin');
        return;
      }
      if (failure === 'admin') {
        router.replace('/admin');
        return;
      }
      if (failure) {
        setError(AUTH_MESSAGES[failure]);
        setPending(false);
        return;
      }
      router.replace('/');
    } catch {
      setError(AUTH_MESSAGES.google);
      setPending(false);
    }
  }

  return (
    <View style={styles.guest}>
      <Button
        label={pending ? 'Opening Google…' : 'Continue with Google'}
        tone="ghost"
        disabled={disabled || pending || !request}
        onPress={() => {
          if (!GOOGLE_WEB_CLIENT_ID) {
            setError('Google sign-in needs a client ID on this site.');
            return;
          }
          setError('');
          if (Platform.OS === 'web') void promptAsync();
          else void signInWithBrowser();
        }}
      />
      {error ? <Text style={styles.guestError}>{error}</Text> : null}
    </View>
  );
}

export function PlayAsGuest({
  disabled,
  onPending,
}: {
  disabled?: boolean;
  onPending?: (pending: boolean) => void;
}) {
  const router = useRouter();
  const { continueAsGuest } = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    setError('');
    setPending(true);
    onPending?.(true);
    try {
      const failure = await continueAsGuest();
      if (failure) {
        setError(AUTH_MESSAGES[failure]);
        setPending(false);
        onPending?.(false);
        return;
      }
    } catch {
      setError(AUTH_MESSAGES.storage);
      setPending(false);
      onPending?.(false);
      return;
    }
    router.replace('/');
  }

  return (
    <View style={styles.guest}>
      <Button
        label={pending ? 'Starting…' : 'Play as guest'}
        tone="ghost"
        disabled={disabled || pending}
        onPress={() => {
          void start();
        }}
      />
      {/* <Text style={error ? styles.guestError : styles.guestNote}>
        {error || 'A guest ID is saved on this device.'}
      </Text> */}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  desk: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#E7E1D4',
  },
  aside: {
    flex: 1.05,
    backgroundColor: colors.ink,
    paddingHorizontal: 56,
    paddingVertical: 48,
    justifyContent: 'space-between',
  },
  asideCopy: {
    gap: 14,
    maxWidth: 460,
  },
  asideKicker: {
    color: 'rgba(246,243,236,0.62)',
    fontWeight: '800',
    letterSpacing: 1.8,
    fontSize: 13,
    textTransform: 'uppercase',
  },
  asideTitle: {
    color: '#F6F3EC',
    fontSize: 64,
    lineHeight: 66,
    fontWeight: '800',
    letterSpacing: -2,
  },
  asideBody: {
    color: 'rgba(246,243,236,0.74)',
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '600',
  },
  asideRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  asidePill: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(246,243,236,0.28)',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  asidePillText: {
    color: '#F6F3EC',
    fontWeight: '700',
    fontSize: 14,
  },
  deskForm: {
    flex: 0.95,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 28,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  mark: {
    width: 88,
    height: 88,
    marginBottom: 8,
  },
  kicker: {
    color: colors.muted,
    fontWeight: '700',
    letterSpacing: 1.6,
    fontSize: 12,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 6,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 22,
  },
  fields: {
    gap: 16,
    marginBottom: 16,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  inputWrap: {
    minHeight: 56,
    borderRadius: 18,
    borderWidth: 1.5,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: 56,
    paddingHorizontal: 16,
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  reveal: {
    paddingRight: 16,
    paddingLeft: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  revealText: {
    color: colors.ink,
    fontWeight: '800',
    fontSize: 14,
  },
  error: {
    color: colors.accent,
    fontWeight: '700',
    fontSize: 13,
    marginTop: 6,
  },
  hint: {
    color: colors.muted,
    fontWeight: '600',
    fontSize: 13,
    marginTop: 6,
  },
  formError: {
    color: colors.accent,
    fontWeight: '700',
    fontSize: 14,
    marginBottom: 12,
  },
  below: {
    marginTop: 12,
  },
  guest: {
    gap: 8,
  },
  guestNote: {
    color: colors.muted,
    fontWeight: '600',
    fontSize: 13,
    textAlign: 'center',
  },
  guestError: {
    color: colors.accent,
    fontWeight: '700',
    fontSize: 13,
    textAlign: 'center',
  },
  footer: {
    marginTop: 18,
    alignItems: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  switchPrompt: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: '600',
  },
  switchAction: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '800',
  },
});
