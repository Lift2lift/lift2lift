import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { formatCode, inviteLink, inviteMessage, shareOrCopy } from '../lib/communities';
import { useTheme } from '../lib/theme';
import type { CommunityPage } from '../lib/types';
import { useApi, useDevice } from '../providers';
import { CommunityBadge } from '../screens/CommunitiesScreen';
import { QrCode, QrModal, saveQrImage } from './QrCode';
import { Button, Card, Field, Label, Notice } from './ui';

const NAME_MAX = 40;
const DESCRIPTION_MAX = 280;

/**
 * A community's Settings tab, admins only: its photo, name and description, the invite (QR code, link and
 * code), the club calendar (passed in as `children`) and whether it's listed in Popular communities.
 */
export function CommunitySettings({
  page,
  onChanged,
  onMessage,
  children,
}: {
  page: CommunityPage;
  /** Reload the page. */
  onChanged: () => Promise<void>;
  /** `null` clears the banner. */
  onMessage: (text: string | null, kind?: 'success' | 'error') => void;
  /** The club calendar card. */
  children?: ReactNode;
}) {
  const t = useTheme();
  const api = useApi();
  const device = useDevice();

  const [name, setName] = useState(page.name);
  const [description, setDescription] = useState(page.description);
  // Follow the saved values when they change underneath (saved here, or by another admin).
  useEffect(() => {
    setName(page.name);
    setDescription(page.description);
  }, [page.name, page.description]);
  const changed = name.trim() !== page.name || description.trim() !== page.description;

  const [busy, setBusy] = useState<null | 'profile' | 'photo' | 'listed' | 'code'>(null);
  const [confirmCode, setConfirmCode] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  async function run(what: NonNullable<typeof busy>, fn: () => Promise<void>, done?: string) {
    setBusy(what);
    onMessage(null);
    try {
      await fn();
      if (done) onMessage(done, 'success');
    } catch (e) {
      onMessage((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function changePhoto() {
    onMessage(null);
    let photo;
    try {
      photo = await device.pickPhoto({ square: true });
    } catch (e) {
      return onMessage((e as Error).message, 'error');
    }
    if (!photo) return;
    await run('photo', async () => {
      await api.setCommunityPhoto(page.id, photo);
      await onChanged();
    }, 'Photo updated.');
  }

  const link = page.code ? inviteLink(page.code) : null;
  const saveQr = () => {
    if (!link || !page.code) return;
    const file = `${page.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'community'}-lift2lift-qr.png`;
    if (saveQrImage(link, file, page.name, 'Scan to join on Lift2Lift')) onMessage('Saved the QR code as an image.', 'success');
    else onMessage("Couldn't save the image here. Take a screenshot of the QR code instead.", 'error');
  };

  return (
    <>
      {/* Photo, name, description */}
      <View style={{ gap: 8 }}>
        <Label>Profile</Label>
        <Card style={{ padding: 14, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <Pressable
              onPress={changePhoto}
              disabled={busy === 'photo'}
              accessibilityRole="button"
              accessibilityLabel={page.photoUrl ? 'Change the community photo' : 'Add a community photo'}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              <CommunityBadge name={page.name} photoUrl={page.photoUrl} size={72} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 150, gap: 2 }}>
              <Text style={{ color: t.ink, fontSize: 15, fontWeight: '800' }}>Community photo</Text>
              <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>Pick a photo, then move and zoom it to fit the square.</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {page.photoUrl ? (
                <Button
                  small
                  variant="ghost"
                  title="Remove"
                  onPress={() =>
                    run('photo', async () => {
                      await api.setCommunityPhoto(page.id, null);
                      await onChanged();
                    }, 'Photo removed.')
                  }
                />
              ) : null}
              <Button small variant="ghost" title={page.photoUrl ? 'Change photo' : 'Add photo'} loading={busy === 'photo'} onPress={changePhoto} />
            </View>
          </View>
          <Field label="Name" value={name} onChangeText={setName} maxLength={NAME_MAX} />
          <Field
            label="Description"
            value={description}
            onChangeText={setDescription}
            maxLength={DESCRIPTION_MAX}
            multiline
            placeholder="Who it's for and what you get up to. Leave it empty if the name says it all."
            hint={`Shows under the name and in Popular communities. ${description.length}/${DESCRIPTION_MAX}`}
          />
          {changed ? (
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
              <Button
                small
                variant="ghost"
                title="Undo"
                onPress={() => {
                  setName(page.name);
                  setDescription(page.description);
                }}
              />
              <Button
                small
                title="Save"
                loading={busy === 'profile'}
                onPress={() =>
                  run('profile', async () => {
                    await api.updateCommunity(page.id, name.trim(), description.trim());
                    await onChanged();
                  }, 'Saved.')
                }
              />
            </View>
          ) : null}
        </Card>
      </View>

      {/* Invite: QR code, link and code */}
      {page.code && link ? (
        <View style={{ gap: 8 }}>
          <Label>Invite people</Label>
          <Card style={{ padding: 14, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <Pressable onPress={() => setQrOpen(true)} accessibilityRole="button" accessibilityLabel="Show the QR code full size" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
                <QrCode value={link} size={132} label={`QR code to join ${page.name}`} />
              </Pressable>
              <View style={{ flex: 1, minWidth: 170, gap: 4 }}>
                <Text style={{ color: t.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>INVITE CODE</Text>
                <Text selectable style={{ color: t.ink, fontSize: 22, fontWeight: '900', letterSpacing: 2 }}>
                  {formatCode(page.code)}
                </Text>
                <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
                  People scan the QR code with their phone camera, or type the code on the Communities tab. Anyone with either can join.
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button small title="Show QR code" onPress={() => setQrOpen(true)} />
              <Button
                small
                variant="ghost"
                title="Send invite"
                onPress={async () => {
                  const r = await shareOrCopy(inviteMessage(page.name, page.code!));
                  if (r === 'copied') onMessage('Copied the invite. Paste it into your club chat or a text.', 'success');
                  else if (r === 'failed') onMessage(`Couldn't share. The code is ${formatCode(page.code!)}.`, 'error');
                }}
              />
              {Platform.OS === 'web' ? <Button small variant="ghost" title="Save QR image" onPress={saveQr} /> : null}
            </View>

            {confirmCode ? (
              <View style={{ gap: 8 }}>
                <Notice kind="error">
                  Make a new code? The current code, its link and any QR codes you've printed stop working right away. Everyone already in stays in.
                </Notice>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button small variant="ghost" title="Keep this code" onPress={() => setConfirmCode(false)} />
                  <Button
                    small
                    variant="danger"
                    title="Make a new code"
                    loading={busy === 'code'}
                    onPress={() =>
                      run('code', async () => {
                        const c = await api.resetCommunityCode(page.id);
                        await onChanged();
                        setConfirmCode(false);
                        onMessage(`New code: ${formatCode(c)}. The QR code changed too. Send or print it again for anyone who still needs to join.`, 'success');
                      })
                    }
                  />
                </View>
              </View>
            ) : (
              <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
                Code got out?{' '}
                <Text onPress={() => setConfirmCode(true)} accessibilityRole="button" style={{ color: t.link, fontWeight: '700' }}>
                  Make a new code
                </Text>
              </Text>
            )}
          </Card>
          <QrModal
            visible={qrOpen}
            onClose={() => setQrOpen(false)}
            value={link}
            title={page.name}
            caption="Scan with your phone camera to join"
            footnote={`Or enter ${formatCode(page.code)} on the Communities tab`}
            onSave={Platform.OS === 'web' ? saveQr : undefined}
          />
        </View>
      ) : null}

      {/* Club calendar */}
      {children}

      {/* Popular communities. A whole-school community is never listed: its students are in it already. */}
      {page.schoolId ? null : (
      <View style={{ gap: 8 }}>
        <Label>Who can find it</Label>
        <Card style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
            <Text style={{ color: t.ink, fontSize: 15, fontWeight: '800' }}>{page.listed ? 'Listed in Popular communities' : 'Hidden from Popular communities'}</Text>
            <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
              {page.listed
                ? 'Anyone on Lift2Lift can see its name and ask to join. You approve each request.'
                : 'People can only join with your invite.'}
            </Text>
          </View>
          <Button
            small
            variant="ghost"
            title={page.listed ? 'Hide' : 'List it'}
            loading={busy === 'listed'}
            onPress={() =>
              run('listed', async () => {
                await api.setCommunityListed(page.id, !page.listed);
                await onChanged();
              }, page.listed ? 'Hidden from Popular communities.' : 'Listed in Popular communities.')
            }
          />
        </Card>
      </View>
      )}
    </>
  );
}
