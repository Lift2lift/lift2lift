// Community codes and invite links. No React Native imports, so this runs under `node --test`.
import { SITE_URL } from './config.ts';
import type { DeviceServices } from './types.ts';

export const COMMUNITY_CODE_LENGTH = 9;

/** Capitals and digits only, at most 9: what the person typed, ready to check. */
export function cleanCode(text: string) {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, COMMUNITY_CODE_LENGTH);
}

/** ABCDEFGHJ → ABC-DEF-GHJ, easier to read out loud and copy. */
export function formatCode(code: string) {
  return (cleanCode(code).match(/.{1,3}/g) ?? []).join('-');
}

/**
 * The link an invite's QR code holds. With the iPhone app installed it opens the app on the Join screen
 * (a universal link); without it, it opens the same screen on the website.
 */
export function inviteLink(code: string) {
  return `${SITE_URL}/join?code=${cleanCode(code)}`;
}

/** The link the "get Lift2Lift" QR code holds: the app if it's installed, the sign-up page if not. */
export const SIGN_UP_LINK = `${SITE_URL}/sign-up`;

/** The invite text an admin sends: the link first, the code for anyone who'd rather type it. */
export function inviteMessage(name: string, code: string) {
  return `Join ${name} on Lift2Lift: ${inviteLink(code)}\nOr open the Communities tab and enter ${formatCode(code)}`;
}

/*
 * An invite opened before signing in. The code waits on this device while the person signs in or makes an
 * account (which can mean leaving for their email), then the Join screen opens with it. It's dropped after
 * a week so an old link can't pop up out of nowhere.
 */
const PENDING_INVITE_KEY = 'lift2lift.pendingInvite';
const PENDING_INVITE_DAYS = 7;
type Prefs = Pick<DeviceServices, 'getPref' | 'setPref'>;

export async function savePendingInvite(device: Prefs, code: string, now = Date.now()) {
  const clean = cleanCode(code);
  if (clean.length !== COMMUNITY_CODE_LENGTH) return;
  await device.setPref(PENDING_INVITE_KEY, JSON.stringify({ code: clean, at: now }));
}

/** The waiting invite code, or null. Reading it clears it, so it opens once. */
export async function takePendingInvite(device: Prefs, now = Date.now()): Promise<string | null> {
  const raw = await device.getPref(PENDING_INVITE_KEY);
  if (!raw) return null;
  await device.setPref(PENDING_INVITE_KEY, '');
  try {
    const saved = JSON.parse(raw) as { code?: unknown; at?: unknown };
    if (typeof saved.code !== 'string' || typeof saved.at !== 'number') return null;
    if (now - saved.at > PENDING_INVITE_DAYS * 24 * 60 * 60 * 1000 || now < saved.at) return null;
    const clean = cleanCode(saved.code);
    return clean.length === COMMUNITY_CODE_LENGTH ? clean : null;
  } catch {
    return null;
  }
}
