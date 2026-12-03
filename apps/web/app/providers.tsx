'use client';

import { AppProviders, AUTH_ROUTES, CarpoolNoticeGate, Loading, PendingInviteGate, PUBLIC_ROUTES, useAuth, withQuery, type Nav, type Route } from '@lift2lift/app';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getApi } from '../lib/api';
import { CropHost } from '../lib/cropper';
import { webDevice } from '../lib/device';
import { Landing } from './site/Landing';

/** Website pages that are plain HTML: no app, no account, rendered on the server. */
const SITE_PAGES = ['/support'];

/** Supabase's sign-in redirects (Google) come back to "/" with these in the URL. */
const AUTH_CALLBACK = /[#&?](access_token|refresh_token|code|error_description)=/;

/**
 * True when this browser may be signed in: it has a saved Supabase sign-in
 * (which may have expired), or it just came back from Google sign-in and the
 * app still has to read the session from the URL.
 */
function maybeSignedIn() {
  try {
    if (AUTH_CALLBACK.test(window.location.search + window.location.hash)) return true;
    return Object.keys(window.localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
  } catch {
    return false;
  }
}

/** If checking a saved sign-in takes longer than this, show the landing page instead of a spinner. */
const HOME_LOADING_LIMIT_MS = 8000;

/**
 * Sends signed-out people to sign-in, and signed-in people away from it.
 * The home page is the exception: signed out, it shows the public landing page.
 */
function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const pathname = usePathname() as Route;
  const router = useRouter();
  const onHome = pathname === '/';
  const onAuthPage = AUTH_ROUTES.includes(pathname);
  const isPublic = PUBLIC_ROUTES.includes(pathname);
  const allowed = isPublic || (loading ? false : session ? !onAuthPage : onAuthPage);

  useEffect(() => {
    if (loading || isPublic) return;
    if (!session && !onAuthPage && !onHome) router.replace('/sign-in');
    if (session && onAuthPage) router.replace('/');
  }, [loading, session, onAuthPage, onHome, isPublic, router]);

  // A hung token refresh shouldn't leave a signed-out visitor on a spinner.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const id = setTimeout(() => setSlow(true), HOME_LOADING_LIMIT_MS);
    return () => clearTimeout(id);
  }, [loading]);

  if (onHome && !session) return loading && !slow && maybeSignedIn() ? <Loading label="Loading…" /> : <Landing />;
  if (!allowed) return <Loading label="Loading…" />;
  return <>{children}</>;
}

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() as Route;
  // The app runs fully in the browser (the session is in localStorage), so
  // render after mount to avoid server/client mismatches.
  const [mounted, setMounted] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  useEffect(() => {
    try {
      getApi();
    } catch (e) {
      setConfigError((e as Error).message);
    }
    setMounted(true);
    // From here AuthGate decides what the home page shows (see layout.tsx).
    delete document.documentElement.dataset.session;
  }, []);

  const nav = useMemo<Nav>(
    () => ({
      push: (route, params) => router.push(withQuery(route, params)),
      replace: (route, params) => router.replace(withQuery(route, params)),
      back: () => (window.history.length > 1 ? router.back() : router.replace('/')),
      current: pathname,
    }),
    [router, pathname],
  );

  if (SITE_PAGES.includes(pathname)) return <>{children}</>;
  // The server can't see the sign-in (it's in localStorage), so it sends the
  // landing page for the home page; layout.tsx hides it from signed-in visitors.
  // With no saved sign-in, the home page stays a plain website: no app, so no
  // intro splash or carpool notice on top of it.
  if (pathname === '/' && (!mounted || !maybeSignedIn())) return <Landing />;
  if (!mounted) return null;
  if (configError) {
    return (
      <View style={{ padding: 24 }}>
        <Loading label={configError} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppProviders api={getApi()} nav={nav} device={webDevice}>
        <View style={{ flex: 1, minHeight: '100%' as unknown as number }}>
          <AuthGate>{children}</AuthGate>
        </View>
        <PendingInviteGate />
        <CarpoolNoticeGate />
        <CropHost />
      </AppProviders>
    </SafeAreaProvider>
  );
}
