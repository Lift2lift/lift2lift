import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { AppHeader } from '../components/AppHeader';
import { ClubCalendarCard } from '../components/ClubCalendarCard';
import { CommunityMembers } from '../components/CommunityMembers';
import { CommunityRides } from '../components/CommunityRides';
import { CommunitySettings } from '../components/CommunitySettings';
import { EventCalendar } from '../components/EventCalendar';
import { EventForm } from '../components/EventForm';
import { EventHero } from '../components/EventHero';
import { MountainRides } from '../components/MountainRides';
import { RideCard } from '../components/RideCard';
import { SetupModal } from '../components/SetupModal';
import { Button, Card, FormScreen, Label, Loading, Notice, Tabs } from '../components/ui';
import { addDays, clock, denverDay, isoDay, longDay, MON, parseDay } from '../lib/dates';
import { dayMarks, eventDays, eventIsOver, eventsOn, initialDay, kicker, memberRidesByMountain, nextEvent, ridesForEvent } from '../lib/events';
import { useCompact } from '../lib/layout';
import { useTheme } from '../lib/theme';
import { busyLegsByDay } from '../lib/trips';
import type { BoardRide, CommunityEvent, CommunityPage, NewCommunityEvent } from '../lib/types';
import { useForecast } from '../lib/useForecast';
import { useApi, useAuth, useNav } from '../providers';
import { CommunityBadge } from './CommunitiesScreen';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** How far ahead the calendar goes. */
const HORIZON_DAYS = 180;

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/** "Saturday, Nov 21" */
function weekdayLong(day: string) {
  const d = parseDay(day);
  return `${WEEKDAYS[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`;
}

/** "Nov 21" */
function monthDay(day: string) {
  const d = parseDay(day);
  return `${MON[d.getMonth()]} ${d.getDate()}`;
}

type Tab = 'events' | 'rides' | 'members' | 'settings';
const TAB_IDS: Tab[] = ['events', 'rides', 'members', 'settings'];
const asTab = (view: string | undefined): Tab => (TAB_IDS.includes(view as Tab) ? (view as Tab) : 'events');

/**
 * One community, in tabs. Events is a calendar of club events with a day panel: the selected day's event
 * (with the rides to it) and the other members-only rides that day, by mountain. Rides lists every upcoming
 * members-only ride. Members has the search and, for admins, requests to join and each member's menu.
 * Settings (admins only) has the photo, name, description, invite QR code and club calendar.
 * `view` picks the tab the page opens on.
 */
export function CommunityScreen({ communityId, welcome, view }: { communityId?: string; welcome?: string; view?: string }) {
  const t = useTheme();
  const api = useApi();
  const nav = useNav();
  const compact = useCompact();
  const { session } = useAuth();
  const me = session?.userId;
  const { forecast } = useForecast();

  const [page, setPage] = useState<CommunityPage | null>(null);
  const [rides, setRides] = useState<BoardRide[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; kind: 'success' | 'error' } | null>(
    welcome === 'admin'
      ? { text: "You're the admin. Open Settings to add a photo and send the invite to your club.", kind: 'success' }
      : welcome
        ? { text: "You're in. Club events and members-only rides show up here.", kind: 'success' }
        : null,
  );

  // The tab lives here so switching is instant. On the web it's also in the address, so a refresh (or coming
  // back from Google's calendar sign-in) lands on the same tab.
  const [tab, setTab] = useState<Tab>(() => asTab(view));
  useEffect(() => setTab(asTab(view)), [view]);
  function openTab(next: Tab) {
    setTab(next);
    setMessage(null);
    if (Platform.OS === 'web' && communityId) nav.replace('/community', next === 'events' ? { id: communityId } : { id: communityId, view: next });
  }

  const load = useCallback(async () => {
    if (!communityId) return setError('No community picked.');
    try {
      const [p, r] = await Promise.all([api.communityPage(communityId), api.listRides()]);
      setPage(p);
      setRides(r);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, communityId]);
  useEffect(() => {
    load();
  }, [load]);

  // Events: loaded once for this month through the horizon. The page still works when they fail to load.
  const range = useMemo(() => {
    const now = new Date();
    const last = addDays(now, HORIZON_DAYS);
    const minMonth = firstOfMonth(now);
    return { today: isoDay(now), fromDay: isoDay(minMonth), toDay: isoDay(last), minMonth, maxMonth: firstOfMonth(last) };
  }, []);
  const { today } = range;
  const [events, setEvents] = useState<CommunityEvent[] | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  // An event picked from the day's list; null shows the day's lead event. Cleared when the day changes.
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [month, setMonth] = useState<Date>(range.minMonth);
  const [formFor, setFormFor] = useState<null | 'new' | CommunityEvent>(null);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const opened = useRef(false);

  /** Never throws: a failure shows as `eventsError`. */
  const loadEvents = useCallback(async () => {
    if (!communityId) return;
    try {
      const list = await api.communityEvents(communityId, range.fromDay, range.toDay);
      setEvents(list);
      setEventsError(null);
      // The first load picks the day the page opens on.
      if (!opened.current) {
        opened.current = true;
        const first = initialDay(list, new Date());
        setDay(first);
        setMonth(firstOfMonth(parseDay(first)));
      }
    } catch (e) {
      setEventsError((e as Error).message);
      if (!opened.current) {
        opened.current = true;
        setDay(range.today);
      }
    }
  }, [api, communityId, range]);
  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const [profileReady, setProfileReady] = useState(true);
  const [setupOpen, setSetupOpen] = useState(false);
  useEffect(() => {
    if (!me) return;
    api.getProfile(me).then((p) => setProfileReady(!!p?.profileComplete)).catch(() => {});
  }, [api, me]);

  const now = Date.now();
  const communityRides = useMemo(
    () =>
      (rides ?? [])
        .filter((r) => r.communityId === communityId && new Date(r.returnAt ?? r.departAt).getTime() > now)
        .sort((a, b) => a.departAt.localeCompare(b.departAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rides, communityId],
  );
  const busyDays = useMemo(() => busyLegsByDay(rides ?? [], me), [rides, me]);

  const eventList = useMemo(() => events ?? [], [events]);
  const selectedDay = day ?? today;
  const dayEvents = useMemo(() => eventsOn(eventList, selectedDay), [eventList, selectedDay]);
  const event = dayEvents.find((e) => e.id === chosenId) ?? dayEvents[0] ?? null;
  const otherEvents = dayEvents.filter((e) => e !== event);
  const upNext = useMemo(() => nextEvent(eventList, new Date()), [eventList]);
  const marks = useMemo(() => dayMarks(month, eventList, communityRides), [month, eventList, communityRides]);
  const selectedDays = useMemo(() => new Set(event ? eventDays(event) : [selectedDay]), [event, selectedDay]);
  const groups = useMemo(() => memberRidesByMountain(communityRides, selectedDay), [communityRides, selectedDay]);
  const eventRides = useMemo(() => (event ? ridesForEvent(communityRides, event.id) : []), [communityRides, event]);

  // Requests to join
  const admin = page?.myRole === 'admin';
  const [, setBusy] = useState(false);

  async function run(fn: () => Promise<void>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      if (done) setMessage({ text: done, kind: 'success' });
    } catch (e) {
      setMessage({ text: (e as Error).message, kind: 'error' });
    } finally {
      setBusy(false);
    }
  }

  /** Select the tapped day; the hero shows that day's lead event. */
  function pick(next: string) {
    if (next !== selectedDay) setChosenId(null);
    setDay(next);
    setMonth(firstOfMonth(parseDay(next)));
  }

  async function toggleIn(e: CommunityEvent) {
    const going = !e.iAmIn;
    setRsvpBusy(true);
    setEvents((list) => list && list.map((x) => (x.id === e.id ? { ...x, iAmIn: going, going: x.going + (going ? 1 : -1) } : x)));
    try {
      await api.setEventRsvp(e.id, going);
      await loadEvents();
    } catch (err) {
      await loadEvents();
      setMessage({ text: (err as Error).message, kind: 'error' });
    } finally {
      setRsvpBusy(false);
    }
  }

  /** Rejects with the API's message so the form stays open and shows it; the form closes itself on success. */
  async function saveEvent(input: NewCommunityEvent) {
    if (!communityId) return;
    const editing = formFor && formFor !== 'new' ? formFor : null;
    let id: string;
    if (editing) {
      await api.updateCommunityEvent(editing.id, input);
      id = editing.id;
    } else id = await api.createCommunityEvent(communityId, input);
    // An edit can release rides that no longer fall on the event, so rides reload too.
    await Promise.all([loadEvents(), load()]);
    const first = input.allDay ? denverDay(input.startsAt) : isoDay(new Date(input.startsAt));
    const target = first > today ? first : today;
    setDay(target);
    setChosenId(id);
    setMonth(firstOfMonth(parseDay(target)));
    setMessage({ text: editing ? 'Saved.' : 'Event added.', kind: 'success' });
  }

  function postRide(forEvent: CommunityEvent | null) {
    if (!page) return;
    const params: Record<string, string> = { community: page.id, day: selectedDay };
    if (forEvent) params.event = forEvent.id;
    if (forEvent?.resortId) params.resort = forEvent.resortId;
    nav.push('/post', params);
  }

  const renderRide = (r: BoardRide) => (
    <RideCard
      key={r.id}
      ride={r}
      forecast={forecast}
      busyDays={busyDays}
      profileReady={profileReady}
      onNeedsSetup={() => setSetupOpen(true)}
      onChanged={load}
      onMessage={(text, kind = 'success') => setMessage({ text, kind })}
    />
  );

  if (error) {
    return (
      <FormScreen header={<AppHeader />} wide>
        <BackLink />
        <Notice kind="error">{error}</Notice>
      </FormScreen>
    );
  }
  // Members who open a Settings link land on Members.
  const shown: Tab = tab === 'settings' && page && page.myRole !== 'admin' ? 'members' : tab;
  if (!page || !rides || (shown === 'events' && day === null)) {
    return (
      <FormScreen header={<AppHeader />} wide>
        <BackLink />
        <Loading label="Loading community…" />
      </FormScreen>
    );
  }

  const notice = message ? <Notice kind={message.kind}>{message.text}</Notice> : null;
  const onMessage = (text: string | null, kind?: 'success' | 'error') => setMessage(text === null ? null : { text, kind: kind ?? 'success' });
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'events', label: 'Events' },
    { id: 'rides', label: 'Rides' },
    { id: 'members', label: 'Members', badge: admin ? page.requests.length : 0 },
    ...(admin ? [{ id: 'settings' as const, label: 'Settings' }] : []),
  ];

  return (
    <FormScreen header={<AppHeader />} wide>
      <SetupModal visible={setupOpen} role="rider" profileReady={profileReady} onClose={() => setSetupOpen(false)} />
      {admin ? (
        <EventForm visible={formFor !== null} initial={formFor && formFor !== 'new' ? formFor : undefined} defaultDay={selectedDay} onClose={() => setFormFor(null)} onSave={saveEvent} />
      ) : null}
      <BackLink />

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <CommunityBadge name={page.name} photoUrl={page.photoUrl} size={56} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: t.ink, fontSize: compact ? 24 : 28, fontWeight: '900', textTransform: 'uppercase' }} accessibilityRole="header">
              {page.name}
            </Text>
            <Text style={{ color: t.muted, fontSize: 14 }}>
              {page.memberCount} {page.memberCount === 1 ? 'member' : 'members'} · {admin ? "You're an admin" : 'Member'}
            </Text>
          </View>
        </View>
        {page.description ? <Text style={{ color: t.ink, fontSize: 15, lineHeight: 22 }}>{page.description}</Text> : null}
      </View>

      <Tabs tabs={tabs} value={shown} onChange={openTab} />

      {notice}

      {shown === 'members' ? (
        <CommunityMembers page={page} me={me} onChanged={load} onMessage={onMessage} />
      ) : shown === 'settings' ? (
        <CommunitySettings page={page} onChanged={load} onMessage={onMessage}>
          <ClubCalendarCard communityId={page.id} onSynced={() => void Promise.all([loadEvents(), load()])} />
        </CommunitySettings>
      ) : shown === 'rides' ? (
        <CommunityRides rides={communityRides} communityName={page.name} me={me} renderRide={renderRide} onPost={() => nav.push('/post', { community: page.id })} />
      ) : (
        <>
          {eventsError ? <Notice kind="error">{eventsError}</Notice> : null}
          {admin ? (
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button small variant="ghost" title="+ Add event" onPress={() => setFormFor('new')} />
            </View>
          ) : null}

          {/* Day panel, then the calendar: side by side when wide, stacked on phones. */}
          <View style={compact ? { gap: 20 } : { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 20 }}>
            <View style={[{ gap: 14, minWidth: 0 }, !compact && { flexGrow: 1, flexShrink: 1, flexBasis: 420 }]}>
              {event ? (
                <EventHero
                  event={event}
                  kicker={kicker(event, upNext, today)}
                  rides={eventRides}
                  busy={rsvpBusy}
                  over={eventIsOver(event, new Date(now))}
                  canEdit={admin && event.source === 'manual'}
                  onToggleIn={() => toggleIn(event)}
                  onOfferRide={() => postRide(event)}
                  onEdit={() => setFormFor(event)}
                  onCancel={() =>
                    run(async () => {
                      await api.cancelCommunityEvent(event.id);
                      await Promise.all([loadEvents(), load()]);
                    }, 'Event cancelled. Rides to it stay up as member rides.')
                  }
                  renderRide={renderRide}
                />
              ) : (
                <Label>{weekdayLong(selectedDay)}</Label>
              )}

              {/* The day's other events: tapping one shows it above. */}
              {otherEvents.length ? (
                <View style={{ gap: 8 }}>
                  <Label>{`Also on ${monthDay(selectedDay)}`}</Label>
                  <Card style={{ padding: 0 }}>
                    {otherEvents.map((e, i) => {
                      const when = e.allDay ? 'All day' : clock(e.startsAt);
                      const going = `${e.going} going`;
                      return (
                        <Pressable
                          key={e.id}
                          onPress={() => setChosenId(e.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`${e.title}, ${when}, ${going}. Show this event`}
                          style={({ pressed }) => ({
                            minHeight: 44,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderTopWidth: i === 0 ? 0 : 1,
                            borderTopColor: t.line,
                            backgroundColor: pressed ? t.chip : 'transparent',
                          })}
                        >
                          <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: t.ink, fontSize: 15, fontWeight: '800' }}>
                            {e.title}
                          </Text>
                          <Text style={{ color: t.muted, fontSize: 13 }}>{`${when} · ${going}`}</Text>
                        </Pressable>
                      );
                    })}
                  </Card>
                </View>
              ) : null}

              <MountainRides title={event ? 'Other member rides' : 'Member rides'} note={`by mountain · ${longDay(selectedDay)}`} groups={groups} renderRide={renderRide} />

              {event || groups.length ? (
                <View style={{ flexDirection: 'row' }}>
                  <Button small variant="ghost" title={`+ Post a ride for ${monthDay(selectedDay)}`} onPress={() => postRide(null)} />
                </View>
              ) : null}

              {!event && !groups.length ? (
                <View style={{ borderWidth: 2, borderStyle: 'dashed', borderColor: t.line, borderRadius: 16, paddingVertical: 28, paddingHorizontal: 24, alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: t.ink, fontSize: 18, fontWeight: '900', textAlign: 'center' }}>Nothing on yet</Text>
                  <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>
                    Driving up? Post a ride and only {page.name} members will see it.
                  </Text>
                  <View style={{ marginTop: 6 }}>
                    <Button small title={`+ Post a ride for ${monthDay(selectedDay)}`} onPress={() => postRide(null)} />
                  </View>
                </View>
              ) : null}
            </View>

            <View style={compact ? undefined : { flexGrow: 1, flexShrink: 1, flexBasis: 340, maxWidth: 380 }}>
              <EventCalendar
                month={month}
                onMonth={setMonth}
                minMonth={range.minMonth}
                maxMonth={range.maxMonth}
                marks={marks}
                selectedDays={selectedDays}
                focusDay={selectedDay}
                today={today}
                onPick={pick}
              />
            </View>
          </View>
        </>
      )}
    </FormScreen>
  );
}

function BackLink({ label = '‹ Communities', onPress }: { label?: string; onPress?: () => void }) {
  const t = useTheme();
  const nav = useNav();
  return (
    <Pressable onPress={onPress ?? (() => nav.replace('/communities'))} accessibilityRole="link" style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
      <Text style={{ color: t.link, fontSize: 15, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
