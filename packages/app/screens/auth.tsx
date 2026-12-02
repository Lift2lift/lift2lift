import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';
import { Brand, Button, Field, FormScreen, Heading, Notice, TextLink } from '../components/ui';
import { isSchoolEmail, MIN_PASSWORD_LENGTH, SCHOOL_EMAIL_ERROR } from '../lib/config';
import { isValidEmail } from '../lib/errors';
import { CARPOOL_DISCLAIMER } from '../lib/rules';
import { useTheme } from '../lib/theme';
import { useApi, useNav } from '../providers';

const TAGLINE = 'Ski carpools for college students · Colorado';
const emailProps = {
  autoCapitalize: 'none',
  autoCorrect: false,
  autoComplete: 'email',
  keyboardType: 'email-address',
  textContentType: 'emailAddress',
  placeholder: 'you@school.edu',
} as const;

/** "I agree to the Terms and Privacy and cookies policy", required to create an account. */
function AgreeBox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel="I agree to the Terms and Privacy and cookies policy"
        hitSlop={8}
        style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: checked ? t.accent : t.line, backgroundColor: checked ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}
      >
        {checked ? <Text style={{ color: t.accentInk, fontWeight: '900', fontSize: 14 }}>✓</Text> : null}
      </Pressable>
      <Text style={{ color: t.ink, fontSize: 14, lineHeight: 21, flex: 1 }}>
        I'm 18 or older and agree to the{' '}
        <PageLink to="/terms" style={{ color: t.link, fontWeight: '700' }}>
          Terms and community guidelines
        </PageLink>{' '}
        (no tolerance for abusive content or users) and the{' '}
        <PageLink to="/privacy" style={{ color: t.link, fontWeight: '700' }}>
          Privacy and cookies policy
        </PageLink>
        .
      </Text>
    </View>
  );
}

/** A link to one of our own pages: a real <a href> on the web (so it works signed out, in a new tab, and for crawlers), a tap on iOS. */
function PageLink({ to, children, style }: { to: '/terms' | '/privacy'; children: ReactNode; style?: StyleProp<TextStyle> }) {
  const nav = useNav();
  const webProps = Platform.OS === 'web' ? ({ href: to } as object) : null;
  return (
    <Text
      accessibilityRole="link"
      style={style}
      onPress={(e) => {
        // On the web this is the click itself: leave cmd, ctrl, shift and alt clicks to the browser (new tab or window).
        const click = e as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean };
        if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
        e.preventDefault(); // otherwise move inside the app instead of reloading the page
        nav.push(to);
      }}
      {...webProps}
    >
      {children}
    </Text>
  );
}

/**
 * What Lift2Lift is and what it does with Google data, for people who land on the website signed out.
 * Web only: on iOS the App Store page says this.
 */
function About() {
  const t = useTheme();
  if (Platform.OS !== 'web') return null;
  const p = { color: t.muted, fontSize: 14, lineHeight: 21 };
  const link = { color: t.link, fontWeight: '600' as const };
  return (
    <View style={{ marginTop: 16, paddingTop: 24, borderTopWidth: 1, borderTopColor: t.line, gap: 10 }}>
      <Text accessibilityRole="header" style={{ color: t.ink, fontSize: 17, fontWeight: '800' }}>
        What is Lift2Lift?
      </Text>
      <Text style={p}>
        Lift2Lift is a ski carpool board. Drivers post open seats to Colorado ski areas, riders request them, and every ride shows the snow forecast for that mountain on that day.
      </Text>
      <Text style={p}>Organizations get their own page, where members see the organization's events, say they're going and offer rides to them.</Text>
      <Text style={p}>
        <Text style={{ color: t.ink, fontWeight: '700' }}>Google Calendar. </Text>
        An organization admin can connect a Google Calendar so the organization's events appear on its Lift2Lift page. Lift2Lift only reads the one calendar the admin picks, never changes anything in the Google account, and the admin can disconnect it at any time.
      </Text>
      <Text style={p}>
        <PageLink to="/privacy" style={link}>
          Privacy and cookies policy
        </PageLink>
        {'  ·  '}
        <PageLink to="/terms" style={link}>
          Terms
        </PageLink>
      </Text>
    </View>
  );
}

function Footer({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={{ color: t.muted, textAlign: 'center', fontSize: 15 }}>{children}</Text>;
}

/** "Continue with Google", web only for now (iOS needs a native auth session). */
function GoogleButton({ onError }: { onError: (msg: string) => void }) {
  const api = useApi();
  const t = useTheme();
  const [loading, setLoading] = useState(false);
  if (Platform.OS !== 'web') return null;

  async function go() {
    setLoading(true);
    try {
      await api.signInWithGoogle(); // the page leaves for Google on success
    } catch (e) {
      onError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
        <Text style={{ color: t.muted, fontSize: 13 }}>or</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
      </View>
      <Button title="Continue with Google" variant="ghost" onPress={go} loading={loading} />
    </>
  );
}

/* ---------------- Sign in ---------------- */

export function SignInScreen() {
  const api = useApi();
  const nav = useNav();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  async function submit() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!isValidEmail(clean)) return setError('Enter a valid email address.');
    // No school-email check here: sign-up enforces it, and the App Review demo account uses another domain.
    if (!password) return setError('Enter your password.');
    setLoading(true);
    try {
      await api.signIn(clean, password); // the app opens when the session arrives
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.startsWith('Confirm your email')) {
        await api.resendSignup(clean).catch(() => {});
        nav.push('/verify', { email: clean });
      } else setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <FormScreen>
      <Brand tagline={TAGLINE} />
      <Heading title="Sign in" subtitle="Find a ride or fill your empty seats." />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Field label="Email" value={email} onChangeText={setEmail} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} {...emailProps} />
      <Field
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <View style={{ alignItems: 'flex-end', marginTop: -6 }}>
        <TextLink onPress={() => nav.push('/forgot-password', { email: email.trim() })}>Forgot password?</TextLink>
      </View>
      <Button title="Sign in" onPress={submit} loading={loading} />
      <GoogleButton onError={setError} />
      <Text style={{ color: useTheme().muted, fontSize: 12, textAlign: 'center' }}>
        By continuing you agree to the <PageLink to="/terms" style={{ textDecorationLine: 'underline' }}>Terms</PageLink> and{' '}
        <PageLink to="/privacy" style={{ textDecorationLine: 'underline' }}>Privacy and cookies policy</PageLink>.
      </Text>
      <Footer>
        New here? <TextLink onPress={() => nav.push('/sign-up')}>Create an account</TextLink>
      </Footer>
      <About />
    </FormScreen>
  );
}

/* ---------------- Sign up ---------------- */

export function SignUpScreen() {
  const api = useApi();
  const nav = useNav();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  async function submit() {
    setError(null);
    const cleanName = name.trim();
    const clean = email.trim().toLowerCase();
    if (!cleanName) return setError('Add your name so drivers and riders know who you are.');
    if (!isValidEmail(clean)) return setError('Enter a valid email address.');
    if (!isSchoolEmail(clean)) return setError(SCHOOL_EMAIL_ERROR);
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`);
    if (!agreed) return setError('Agree to the Terms and Privacy and cookies policy to create an account.');
    setLoading(true);
    try {
      const { needsVerification } = await api.signUp(cleanName, clean, password);
      if (needsVerification) nav.push('/verify', { email: clean });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <FormScreen>
      <Brand tagline={TAGLINE} />
      <Heading title="Create your account" subtitle="For college students with a .edu email. Takes 30 seconds." />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="First and last"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <Field
        ref={emailRef}
        label="School email (.edu)"
        hint="Lift2Lift is just for college students. We'll email you a code to confirm it's yours."
        value={email}
        onChangeText={setEmail}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        {...emailProps}
      />
      <Field
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Notice kind="info">{CARPOOL_DISCLAIMER}</Notice>
      <AgreeBox checked={agreed} onChange={setAgreed} />
      <Button title="Create account" onPress={submit} loading={loading} />
      {agreed ? <GoogleButton onError={setError} /> : null}
      <Footer>
        Already have an account? <TextLink onPress={() => nav.replace('/sign-in')}>Sign in</TextLink>
      </Footer>
    </FormScreen>
  );
}

/* ---------------- Confirm email code ---------------- */

const RESEND_WAIT = 60;

function CodeField(props: { label: string; value: string; onChange: (v: string) => void; onSubmit?: () => void }) {
  return (
    <Field
      label={props.label}
      value={props.value}
      onChangeText={(v) => props.onChange(v.replace(/\D/g, '').slice(0, 10))}
      placeholder="123456"
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      maxLength={10}
      returnKeyType="go"
      onSubmitEditing={props.onSubmit}
      style={{ fontSize: 22, letterSpacing: 6, fontWeight: '700' }}
    />
  );
}

export function VerifyScreen({ email }: { email: string }) {
  const api = useApi();
  const nav = useNav();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [wait, setWait] = useState(RESEND_WAIT);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function verify() {
    setError(null);
    setInfo(null);
    if (code.length < 6) return setError('Enter the code from the email.');
    setLoading(true);
    try {
      await api.verifySignup(email, code); // the app opens when the session arrives
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      await api.resendSignup(email);
      setInfo(`New code sent to ${email}.`);
      setWait(RESEND_WAIT);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!email) {
    return (
      <FormScreen>
        <Brand />
        <Notice kind="error">This page needs an email address. Go back and sign up or sign in.</Notice>
        <Button title="Back to sign in" variant="ghost" onPress={() => nav.replace('/sign-in')} />
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <Brand tagline={TAGLINE} />
      <Heading title="Check your email" subtitle={`We sent a code to ${email}. Enter it to finish signing up.`} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {info ? <Notice kind="success">{info}</Notice> : null}
      <CodeField label="Confirmation code" value={code} onChange={setCode} onSubmit={verify} />
      <Button title="Confirm and continue" onPress={verify} loading={loading} />
      <Footer>
        {wait > 0 ? `Didn't get it? You can resend in ${wait}s.` : "Didn't get it? "}
        {wait <= 0 ? <TextLink onPress={resend}>Send a new code</TextLink> : null}
      </Footer>
      <Footer>
        <TextLink onPress={() => nav.replace('/sign-in')}>Use a different email</TextLink>
      </Footer>
    </FormScreen>
  );
}

/* ---------------- Forgot password ---------------- */

export function ForgotPasswordScreen({ initialEmail = '' }: { initialEmail?: string }) {
  const api = useApi();
  const nav = useNav();
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendCode() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!isValidEmail(clean) || !isSchoolEmail(clean)) return setError('Enter the school email (.edu) you signed up with.');
    setLoading(true);
    try {
      await api.sendPasswordReset(clean);
      setEmail(clean);
      setStep('reset');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function reset() {
    setError(null);
    if (code.length < 6) return setError('Enter the code from the email.');
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your new password.`);
    setLoading(true);
    try {
      await api.resetPassword(email, code, password); // signs in with the new password
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  if (step === 'email') {
    return (
      <FormScreen>
        <Brand tagline={TAGLINE} />
        <Heading title="Reset your password" subtitle="Enter your email and we'll send you a code." />
        {error ? <Notice kind="error">{error}</Notice> : null}
        <Field label="School email (.edu)" value={email} onChangeText={setEmail} returnKeyType="go" onSubmitEditing={sendCode} {...emailProps} />
        <Button title="Send code" onPress={sendCode} loading={loading} />
        <Footer>
          <TextLink onPress={() => nav.replace('/sign-in')}>Back to sign in</TextLink>
        </Footer>
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <Brand tagline={TAGLINE} />
      <Heading title="Pick a new password" subtitle={`If ${email} has an account, a code is on its way. Enter it with your new password.`} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <CodeField label="Code from email" value={code} onChange={setCode} />
      <Field
        label="New password"
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        returnKeyType="go"
        onSubmitEditing={reset}
      />
      <Button title="Save password and sign in" onPress={reset} loading={loading} />
      <Footer>
        Wrong email?{' '}
        <TextLink
          onPress={() => {
            setStep('email');
            setCode('');
            setError(null);
          }}
        >
          Start over
        </TextLink>
      </Footer>
    </FormScreen>
  );
}
