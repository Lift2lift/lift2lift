import { useEffect, useRef } from 'react';
import { takePendingInvite } from '../lib/communities';
import { AUTH_ROUTES, useAuth, useDevice, useNav } from '../providers';

/**
 * Someone opened an invite link signed out, then signed in or made an account. Once they're in, this opens
 * the Join screen with the code that was waiting on this device. It looks once per sign-in and shows nothing.
 */
export function PendingInviteGate() {
  const { session, loading } = useAuth();
  const nav = useNav();
  const device = useDevice();
  const checkedFor = useRef<string | null>(null);
  const userId = session?.userId ?? null;
  const route = nav.current;

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      checkedFor.current = null;
      return;
    }
    // Wait until the app has left the sign-in pages. The Join screen picks up its own code.
    if (AUTH_ROUTES.includes(route) || route === '/join') return;
    if (checkedFor.current === userId) return;
    checkedFor.current = userId;
    takePendingInvite(device)
      .then((code) => {
        if (code) nav.push('/join', { code });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, userId, route, device]);

  return null;
}
