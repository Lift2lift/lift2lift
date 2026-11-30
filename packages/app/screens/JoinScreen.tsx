import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { AppHeader } from '../components/AppHeader';
import { Brand, Button, Card, FormScreen, Heading, Loading, Notice } from '../components/ui';
import { cleanCode, COMMUNITY_CODE_LENGTH, formatCode, savePendingInvite, takePendingInvite } from '../lib/communities';
import { useTheme } from '../lib/theme';
import type { CommunityInvite } from '../lib/types';
import { useApi, useAuth, useDevice, useNav } from '../providers';
import { CommunityBadge } from './CommunitiesScreen';

const NO_MATCH = "This invite doesn't work anymore. The admin may have made a new code. Ask them for a new invite.";

/**
 * Where an invite link (and its QR code) lands: /join?code=ABCDEFGHJ. Signed in, it shows the community and
 * a Join button; nothing is joined until that's tapped. Signed out, it keeps the code on this device and
 * offers sign-up or sign-in, and the app comes back here afterwards (PendingInviteGate).
 */
export function JoinScreen({ code }: { code?: string }) {
  const t = useTheme();
  const api = useApi();
  const nav = useNav();
  const device = useDevice();
  const { session, loading } = useAuth();
  const signedIn = !!session;

  const clean = cleanCode(code ?? '');
  const complete = clean.length === COMMUNITY_CODE_LENGTH;

  const [invite, setInvite] = useState<CommunityInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Signed out: remember the invite through sign-up. Signed in: this screen has it, so nothing is left waiting.
  useEffect(() => {
    if (loading || !complete) return;
    if (signedIn) void takePendingInvite(device).catch(() => {});
    else void savePendingInvite(device, clean).catch(() => {});
  }, [loading, signedIn, complete, clean, device]);

  useEffect(() => {
    if (loading || !signedIn || !complete) return;
    let alive = true;
    setInvite(null);
    setError(null);
    api
      .communityInvite(clean)
      .then((v) => {
        if (!alive) return;
        // A brand-new code: the Communities tab names it and makes this person its admin.
        if (v.status === 'needs_setup') nav.replace('/communities', { code: clean });
        else setInvite(v);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, loading, signedIn, complete, clean]);

  async function join() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.joinCommunity(clean);
      if (r.status === 'joined' || r.status === 'already') {
        nav.replace('/community', { id: r.id, ...(r.status === 'joined' ? { welcome: r.role === 'admin' ? 'admin' : '1' } : {}) });
      } else if (r.status === 'needs_setup') {
        nav.replace('/communities', { code: clean });
      } else {
        setInvite({ status: 'not_found' });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <FormScreen>
        <Loading label="Loading…" />
      </FormScreen>
    );
  }

  /* ---------------- Signed out: sign up or sign in first ---------------- */
  if (!signedIn) {
    return (
      <FormScreen>
        <Brand tagline="Rides from the Hill · Colorado" />
        {complete ? (
          <>
            <Heading title="You're invited" subtitle="A club on Lift2Lift invited you to its private community: its events, and rides only members can see." />
            <Card highlight style={{ padding: 16, gap: 4, alignItems: 'center' }}>
              <Text style={{ color: t.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>YOUR INVITE CODE</Text>
              <Text style={{ color: t.ink, fontSize: 24, fontWeight: '900', letterSpacing: 3 }}>{formatCode(clean)}</Text>
              <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' }}>
                Saved on this device. We'll take you to the community as soon as you're signed in.
              </Text>
            </Card>
          </>
        ) : (
          <>
            <Heading title="This invite link isn't complete" subtitle="Ask the person who sent it for the link again, or for the 9-character code." />
          </>
        )}
        <Button title="Create an account" onPress={() => nav.push('/sign-up')} />
        <Button title="I have an account. Sign in" variant="ghost" onPress={() => nav.push('/sign-in')} />
      </FormScreen>
    );
  }

  /* ---------------- Signed in ---------------- */
  const enterCode = <Button title="Enter a code instead" variant="ghost" onPress={() => nav.replace('/communities')} />;
  return (
    <FormScreen header={<AppHeader />}>
      {!complete ? (
        <>
          <Notice kind="error">This invite link isn't complete. Ask the person who sent it for the link again, or for the 9-character code.</Notice>
          {enterCode}
        </>
      ) : error ? (
        <>
          <Notice kind="error">{error}</Notice>
          {enterCode}
        </>
      ) : !invite ? (
        <Loading label="Finding your community…" />
      ) : invite.status !== 'ok' ? (
        <>
          <Notice kind="error">{NO_MATCH}</Notice>
          {enterCode}
        </>
      ) : (
        <Card highlight style={{ padding: 20, gap: 16, alignItems: 'center' }}>
          <CommunityBadge name={invite.name} photoUrl={invite.photoUrl} size={84} />
          <View style={{ gap: 4, alignItems: 'center' }}>
            <Text style={{ color: t.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>
              {invite.already ? "YOU'RE ALREADY IN" : "YOU'RE INVITED TO JOIN"}
            </Text>
            <Text accessibilityRole="header" style={{ color: t.ink, fontSize: 28, fontWeight: '900', textTransform: 'uppercase', textAlign: 'center' }}>
              {invite.name}
            </Text>
            <Text style={{ color: t.muted, fontSize: 14 }}>
              {invite.memberCount} {invite.memberCount === 1 ? 'member' : 'members'}
            </Text>
          </View>
          {invite.already ? null : (
            <Text style={{ color: t.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
              Members see the club's events and rides that only members can book. Other members can see your name and photo.
            </Text>
          )}
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            {invite.already ? (
              <Button title={`Open ${invite.name}`} onPress={() => nav.replace('/community', { id: invite.id })} />
            ) : (
              <>
                <Button title={`Join ${invite.name}`} loading={busy} onPress={join} />
                <Button title="Not now" variant="ghost" onPress={() => nav.replace('/communities')} />
              </>
            )}
          </View>
        </Card>
      )}
    </FormScreen>
  );
}
