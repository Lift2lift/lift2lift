import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { timeAgo } from '../lib/dates';
import { useCompact } from '../lib/layout';
import { useTheme } from '../lib/theme';
import { useMySchool } from '../lib/useMySchool';
import type { CommunityMember, CommunityPage, CommunityRole } from '../lib/types';
import { useApi, useNav } from '../providers';
import { Avatar } from './Avatar';
import { Button, Card, Chip, ChipRow, Label, Loading, Muted, Notice } from './ui';

const PAGE = 50;
type RoleFilter = 'all' | CommunityRole;

const first = (name: string) => name.split(' ')[0] || 'They';

/**
 * A community's Members tab: requests to join (admins), a search box, the members a page at a time, and
 * "Leave community". Admins open a member's ⋯ menu to make them an admin or remove them. The screen shows
 * messages and reloads the page.
 */
export function CommunityMembers({
  page,
  me,
  onChanged,
  onMessage,
}: {
  page: CommunityPage;
  me: string | undefined;
  /** Reload the page (counts and requests). */
  onChanged: () => Promise<void>;
  /** `null` clears the banner. */
  onMessage: (text: string | null, kind?: 'success' | 'error') => void;
}) {
  const t = useTheme();
  const api = useApi();
  const nav = useNav();
  const compact = useCompact();
  const admin = page.myRole === 'admin';
  // A school community has no code: everyone with a confirmed email at that school is in.
  const { school } = useMySchool();
  const schoolWide = !!page.schoolId;
  const schoolName = school && school.id === page.schoolId ? school.shortName : page.name;

  /* ---------------- The list ---------------- */
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<RoleFilter>('all');
  const [members, setMembers] = useState<CommunityMember[] | null>(null);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // Only the newest request may fill the list, so a slow answer never overwrites a newer search.
  const latest = useRef(0);

  // Search as they type, after a short pause.
  useEffect(() => {
    const id = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(id);
  }, [text]);

  const fetchMembers = useCallback(
    async (offset: number, limit: number) => {
      const ticket = ++latest.current;
      try {
        const r = await api.communityMembers(page.id, { search: query, role: role === 'all' ? undefined : role, offset, limit });
        if (ticket !== latest.current) return;
        setMembers((old) => (offset === 0 ? r.members : [...(old ?? []), ...r.members.filter((m) => !(old ?? []).some((o) => o.id === m.id))]));
        setTotal(r.total);
        setListError(null);
      } catch (e) {
        if (ticket === latest.current) setListError((e as Error).message);
      }
    },
    [api, page.id, query, role],
  );
  // The old list stays up while a new search loads, so typing doesn't flash a spinner.
  useEffect(() => {
    void fetchMembers(0, PAGE);
  }, [fetchMembers]);

  /** After a change: the same stretch of the list again, and the page's counts. */
  const refresh = async () => {
    await Promise.all([fetchMembers(0, Math.min(100, Math.max(PAGE, members?.length ?? 0))), onChanged()]);
  };

  /* ---------------- Actions ---------------- */
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'leave' | { remove: string }>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>, done?: string) {
    setBusy(true);
    onMessage(null);
    try {
      await fn();
      if (done) onMessage(done, 'success');
      setConfirm(null);
      setOpenId(null);
    } catch (e) {
      onMessage((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  /* ---------------- Requests to join ---------------- */
  // The request being answered: only its own button spins. Answered ones leave the list at once,
  // without waiting for the page to reload.
  const [answering, setAnswering] = useState<{ id: string; approve: boolean } | null>(null);
  const [answered, setAnswered] = useState<string[]>([]);
  const requests = page.requests.filter((q) => !answered.includes(q.id));

  async function answer(id: string, name: string, approve: boolean) {
    if (answering) return;
    setAnswering({ id, approve });
    onMessage(null);
    try {
      await api.respondJoinRequest(page.id, id, approve);
      setAnswered((list) => [...list, id]);
      onMessage(approve ? `${first(name)} is in.` : `Declined ${first(name)}'s request.`, 'success');
      // Counts, and the new member in the list. A failure here isn't worth an error: the answer was saved.
      await (approve ? refresh() : onChanged()).catch(() => {});
    } catch (e) {
      onMessage((e as Error).message, 'error');
    } finally {
      setAnswering(null);
    }
  }

  const otherAdmins = page.adminCount - (admin ? 1 : 0);
  const plainMembers = Math.max(0, page.memberCount - page.adminCount);

  return (
    <>
      {/* A school community: no code, membership comes from the school email. */}
      {schoolWide ? (
        <Card style={{ padding: 14, gap: 2 }}>
          <Text style={{ color: t.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>WHOLE SCHOOL</Text>
          <Text style={{ color: t.ink, fontSize: 15, fontWeight: '700', lineHeight: 21 }}>
            {`Everyone with a confirmed ${schoolName} email is in this community.`}
          </Text>
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>There's no invite code. New students join when they confirm their school email.</Text>
        </Card>
      ) : null}

      {/* Requests to join: admins approve or decline. */}
      {admin && requests.length ? (
        <View style={{ gap: 8 }}>
          <Label>{`Requests to join · ${requests.length}`}</Label>
          <Card highlight style={{ padding: 0 }}>
            {requests.map((q, i) => {
              const mine = answering?.id === q.id;
              const buttons = (
                <>
                  <View style={compact ? { flex: 1 } : undefined}>
                    <Button small variant="ghost" title="Decline" loading={mine && !answering.approve} onPress={() => answer(q.id, q.name, false)} />
                  </View>
                  <View style={compact ? { flex: 1 } : undefined}>
                    <Button small title="Approve" loading={mine && answering.approve} onPress={() => answer(q.id, q.name, true)} />
                  </View>
                </>
              );
              return (
                <View key={q.id} style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.line }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Pressable
                      onPress={() => nav.push('/u', { id: q.id })}
                      accessibilityRole="link"
                      accessibilityLabel={`${q.name || 'Someone'} asked to join. Open profile`}
                      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, minHeight: 44, opacity: pressed ? 0.7 : 1 })}
                    >
                      <Avatar uri={q.avatarUrl} name={q.name} gender={q.gender} size={40} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: t.ink, fontSize: 15, fontWeight: '700' }}>
                          {q.name || 'Lift2Lift member'}
                        </Text>
                        <Text numberOfLines={1} style={{ color: t.muted, fontSize: 12 }}>
                          Asked {timeAgo(q.requestedAt)} · <Text style={{ color: t.link, fontWeight: '700' }}>View profile</Text>
                        </Text>
                      </View>
                    </Pressable>
                    {compact ? null : <View style={{ flexDirection: 'row', gap: 8 }}>{buttons}</View>}
                  </View>
                  {compact ? <View style={{ flexDirection: 'row', gap: 8 }}>{buttons}</View> : null}
                </View>
              );
            })}
          </Card>
        </View>
      ) : null}

      {/* Search and filter */}
      <View style={{ gap: 8 }}>
        <View style={{ borderWidth: 1.5, borderColor: t.line, borderRadius: 12, paddingHorizontal: 14, backgroundColor: t.surface }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={`Search ${page.memberCount} ${page.memberCount === 1 ? 'member' : 'members'}`}
            placeholderTextColor={t.muted}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="while-editing"
            accessibilityLabel="Search members by name"
            style={[{ color: t.ink, fontSize: 16, paddingVertical: 11 }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
          />
        </View>
        <ChipRow>
          <Chip label="Everyone" count={page.memberCount} selected={role === 'all'} onPress={() => setRole('all')} />
          <Chip label="Admins" count={page.adminCount} selected={role === 'admin'} onPress={() => setRole('admin')} />
          <Chip label="Members" count={plainMembers} selected={role === 'member'} onPress={() => setRole('member')} />
        </ChipRow>
      </View>

      {/* Members */}
      {listError ? (
        <Notice kind="error">{listError}</Notice>
      ) : !members ? (
        <Loading label="Loading members…" />
      ) : members.length === 0 ? (
        <Muted center>{query ? `Nobody here matches "${query}".` : role === 'member' ? 'No members yet, only admins.' : 'Nobody to show.'}</Muted>
      ) : (
        <View style={{ gap: 8 }}>
          <Card style={{ padding: 0 }}>
            {members.map((m, i) => {
              const open = openId === m.id;
              const removing = !!confirm && typeof confirm === 'object' && confirm.remove === m.id;
              return (
                <View key={m.id} style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.line, paddingLeft: 14, paddingRight: admin && m.id !== me ? 4 : 14, paddingVertical: 8, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Pressable
                      onPress={() => nav.push('/u', { id: m.id })}
                      accessibilityRole="link"
                      accessibilityLabel={`${m.name || 'Member'}${m.role === 'admin' ? ', admin' : ''}. Open profile`}
                      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, minHeight: 44, opacity: pressed ? 0.7 : 1 })}
                    >
                      <Avatar uri={m.avatarUrl} name={m.name} gender={m.gender} size={40} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: t.ink, fontSize: 15, fontWeight: '700' }}>
                          {m.name || 'Lift2Lift member'}
                          {m.id === me ? <Text style={{ color: t.muted, fontWeight: '500' }}> (you)</Text> : null}
                        </Text>
                        <Text style={{ color: m.role === 'admin' ? t.ink : t.muted, fontSize: 12, fontWeight: m.role === 'admin' ? '800' : '500' }}>
                          {m.role === 'admin' ? 'Admin' : 'Member'}
                        </Text>
                      </View>
                    </Pressable>
                    {admin && m.id !== me ? (
                      <Pressable
                        onPress={() => {
                          setOpenId(open ? null : m.id);
                          setConfirm(null);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open }}
                        accessibilityLabel={`Manage ${m.name || 'member'}`}
                        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: open || pressed ? t.chip : 'transparent' })}
                      >
                        <Text style={{ color: t.ink, fontSize: 20, fontWeight: '900', lineHeight: 22 }}>⋯</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {open && !removing ? (
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', paddingRight: 10, paddingBottom: 4 }}>
                      <Button
                        small
                        variant="ghost"
                        title={m.role === 'admin' ? 'Make a member' : 'Make an admin'}
                        loading={busy}
                        onPress={() =>
                          run(async () => {
                            await api.setCommunityRole(page.id, m.id, m.role === 'admin' ? 'member' : 'admin');
                            await refresh();
                          }, m.role === 'admin' ? `${first(m.name)} is a member now.` : `${first(m.name)} is now an admin.`)
                        }
                      />
                      {m.role === 'member' ? <Button small variant="danger" title="Remove" onPress={() => setConfirm({ remove: m.id })} /> : null}
                    </View>
                  ) : null}
                  {open && m.role === 'admin' && !removing ? (
                    <Text style={{ color: t.muted, fontSize: 12, lineHeight: 17, paddingRight: 10, paddingBottom: 4 }}>To remove an admin, make them a member first.</Text>
                  ) : null}

                  {removing ? (
                    <View style={{ gap: 8, paddingRight: 10, paddingBottom: 4 }}>
                      <Notice kind="error">
                        Remove {first(m.name)} from {page.name}? They stop seeing its rides, and they'd need an invite to come back.
                      </Notice>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button small variant="ghost" title="Keep" onPress={() => setConfirm(null)} />
                        <Button
                          small
                          variant="danger"
                          title="Remove"
                          loading={busy}
                          onPress={() =>
                            run(async () => {
                              await api.removeCommunityMember(page.id, m.id);
                              await refresh();
                            }, `Removed ${first(m.name)}.`)
                          }
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
          {total > members.length ? (
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Text style={{ color: t.muted, fontSize: 13 }}>
                Showing {members.length} of {total}
              </Text>
              <Button
                variant="ghost"
                title={`Show ${Math.min(PAGE, total - members.length)} more`}
                loading={loadingMore}
                onPress={async () => {
                  setLoadingMore(true);
                  await fetchMembers(members.length, PAGE);
                  setLoadingMore(false);
                }}
              />
            </View>
          ) : null}
        </View>
      )}

      {/* Leave */}
      {confirm === 'leave' ? (
        <View style={{ gap: 8 }}>
          <Notice kind="error">
            {`Leave ${page.name}? You'll stop seeing its rides (except ones you're booked on).`}
            {admin && otherAdmins < 1 && page.memberCount > 1 ? ' The longest-standing member becomes admin.' : ''}
            {schoolWide ? " You won't be added back automatically." : ''}
          </Notice>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small variant="ghost" title="Stay" onPress={() => setConfirm(null)} />
            <Button
              small
              variant="danger"
              title="Leave community"
              loading={busy}
              onPress={() =>
                run(async () => {
                  await api.leaveCommunity(page.id);
                  nav.replace('/communities');
                })
              }
            />
          </View>
        </View>
      ) : (
        <Text style={{ textAlign: 'center' }}>
          <Text onPress={() => setConfirm('leave')} accessibilityRole="button" style={{ color: t.danger, fontSize: 14, fontWeight: '700' }}>
            Leave community
          </Text>
        </Text>
      )}
    </>
  );
}
