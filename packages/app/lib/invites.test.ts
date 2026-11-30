// Run with: node --test packages/app/lib/invites.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanCode, formatCode, inviteLink, inviteMessage, savePendingInvite, SIGN_UP_LINK, takePendingInvite } from './invites.ts';

/** A device's saved values, in memory. */
function prefs() {
  const store = new Map<string, string>();
  return {
    store,
    getPref: async (key: string) => store.get(key) ?? null,
    setPref: async (key: string, value: string) => void store.set(key, value),
  };
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

test('codes are cleaned and formatted', () => {
  assert.equal(cleanCode('abc-def ghj'), 'ABCDEFGHJ');
  assert.equal(cleanCode('ABCDEFGHJKLM'), 'ABCDEFGHJ');
  assert.equal(formatCode('abcdefghj'), 'ABC-DEF-GHJ');
});

test('the invite link carries the clean code and nothing else', () => {
  assert.equal(inviteLink('abc-def-ghj'), 'https://www.lift2lift.net/join?code=ABCDEFGHJ');
  assert.equal(inviteLink('ABC&x=1 DEF/GHJ'), 'https://www.lift2lift.net/join?code=ABCX1DEFG');
  assert.equal(SIGN_UP_LINK, 'https://www.lift2lift.net/sign-up');
});

test('the invite message has the link and the typed code', () => {
  const m = inviteMessage('CU Freeride', 'ABCDEFGHJ');
  assert.ok(m.includes('CU Freeride'));
  assert.ok(m.includes('https://www.lift2lift.net/join?code=ABCDEFGHJ'));
  assert.ok(m.includes('ABC-DEF-GHJ'));
});

test('a saved invite comes back once', async () => {
  const d = prefs();
  await savePendingInvite(d, 'abc-def-ghj', 1000);
  assert.equal(await takePendingInvite(d, 1000 + HOUR), 'ABCDEFGHJ');
  assert.equal(await takePendingInvite(d, 1000 + HOUR), null);
});

test('an incomplete code is never saved', async () => {
  const d = prefs();
  await savePendingInvite(d, 'ABC', 1000);
  assert.equal(d.store.size, 0);
  assert.equal(await takePendingInvite(d, 2000), null);
});

test('a saved invite expires after a week', async () => {
  const d = prefs();
  await savePendingInvite(d, 'ABCDEFGHJ', 1000);
  assert.equal(await takePendingInvite(d, 1000 + 7 * DAY + 1), null);
  // Expired invites are cleared too.
  assert.equal(await takePendingInvite(d, 1000 + HOUR), null);

  await savePendingInvite(d, 'ABCDEFGHJ', 1000);
  assert.equal(await takePendingInvite(d, 1000 + 7 * DAY), 'ABCDEFGHJ');
});

test('junk in storage is ignored and cleared', async () => {
  for (const raw of ['not json', '{"code":"ABCDEFGHJ"}', '{"code":12,"at":5}', '{"code":"SHORT","at":5}', '{"code":"ABCDEFGHJ","at":99999999999999}']) {
    const d = prefs();
    d.store.set('lift2lift.pendingInvite', raw);
    assert.equal(await takePendingInvite(d, 10), null, raw);
    assert.equal(d.store.get('lift2lift.pendingInvite'), '', raw);
  }
});
