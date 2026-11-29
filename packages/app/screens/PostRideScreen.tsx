import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { AppHeader } from '../components/AppHeader';
import { SetupModal } from '../components/SetupModal';
import { DayPicker } from '../components/Pickers';
import { PlacePicker, placeKey, type TownPlace } from '../components/PlacePicker';
import { Button, Chip, ChipRow, Field, FormScreen, Heading, Label, Loading, Notice } from '../components/ui';
import { GEAR_OPTIONS } from '../lib/config';
import { addDays, clockFromHHMM, dayLabel, driveText, isoDay, longDay, nextSaturday, toISO } from '../lib/dates';
import { forecastFor } from '../lib/forecast';
import { RESORT_BY_ID, RESORTS } from '../lib/resorts';
import { CARPOOL_DISCLAIMER, earliestDeparture, MAX_PASSENGERS, maxGasPerRider, mileageCents, tripGasCap, tripMiles } from '../lib/rules';
import { mySeatOn, oneWayShare, TRIP_LABEL } from '../lib/trips';
import { isPlaceGone } from '../lib/types';
import type { Community, CommunityEvent, EditableRide, PickupSpot, RouteQuote, RouteQuoteRequest, TripEnd, TripType } from '../lib/types';
import { useTheme } from '../lib/theme';
import { useForecast } from '../lib/useForecast';
import { canHost, type DriverVerification } from '../lib/types';
import { useApi, useAuth, useMyRides, useNav } from '../providers';

const RETURN_TIMES = ['12:00', '13:00', '14:00', '15:00', '15:30', '16:00', '16:30', '17:00', '18:00', '20:00'];
const TIMES = ['05:00', '05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '12:00', '15:00', '16:00'];
const GAS_STEP = 5;
const SEAT_OPTIONS = Array.from({ length: MAX_PASSENGERS }, (_, i) => i + 1);
const NEARBY = 12; // closest mountains shown before "All mountains"
const DAYS_AHEAD = 60; // how far out a ride can be posted
/** Re-quote before posting when a quote has less than this left (quotes last 60 minutes). */
const QUOTE_MARGIN_MS = 2 * 60 * 1000;
/** route-quote is rate limited (60 an hour), so wait for the picks to settle before quoting. */
const QUOTE_DEBOUNCE_MS = 600;
const pad = (n: number) => String(n).padStart(2, '0');
const tripEndOf = (tt: TripType): TripEnd => (tt === 'from_mountain' ? 'drop_off' : 'pickup');
const fmtMiles = (m: number) => String(Math.round(m * 10) / 10);

function quoteRequest(resortId: string, tripEnd: TripEnd, place: TownPlace): RouteQuoteRequest | null {
  if (place.kind === 'spot') return { resortId, tripEnd, pickupSpotId: place.id };
  if (place.kind === 'address') return { resortId, tripEnd, placeId: place.placeId };
  return null;
}

/** Quote errors from the database trigger: the quote ran out or was already used. */
function isQuoteError(message: string) {
  return /quote|expired|more than an hour old|pick your (pickup|drop-off) spot again/i.test(message);
}
const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Post a ride, or edit one you posted (`editRideId`). `initialCommunity` starts it as that community's ride. */
export function PostRideScreen({
  initialResort,
  editRideId,
  initialCommunity,
  initialEvent,
  initialDay,
}: {
  initialResort?: string;
  editRideId?: string;
  initialCommunity?: string;
  initialEvent?: string;
  initialDay?: string;
}) {
  const t = useTheme();
  const api = useApi();
  const nav = useNav();
  const { session } = useAuth();
  const { forecast } = useForecast();
  const { refresh: refreshMyRides } = useMyRides();
  const today = isoDay(new Date());
  const lastDay = isoDay(addDays(new Date(), DAYS_AHEAD));

  const [resortId, setResortId] = useState(initialResort && RESORT_BY_ID[initialResort] ? initialResort : '');
  const [day, setDay] = useState(() => (initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) && initialDay >= today && initialDay <= lastDay ? initialDay : nextSaturday()));
  const [tripType, setTripType] = useState<TripType>('round_trip');
  const [time, setTime] = useState('06:30');
  const [returnTime, setReturnTime] = useState('16:00');
  const [returnMeet, setReturnMeet] = useState('');
  // The town end of the trip: the pickup (up / round trip) or the drop-off (ride down).
  const [town, setTownState] = useState<TownPlace | null>(null);
  // Why the searched address was cleared (it ran out on the server), until another spot is picked.
  const [townNotice, setTownNotice] = useState<string | null>(null);
  const setTown = (p: TownPlace | null) => {
    setTownState(p);
    setTownNotice(null);
  };
  /** The searched place ran out on the server: clear it so the driver searches again. */
  const dropGonePlace = (place: TownPlace, message: string) => {
    setTownState((cur) => (cur && placeKey(cur) === placeKey(place) ? null : cur));
    setTownNotice(message);
  };
  // Rides down: where to meet at the mountain.
  const [mountainMeet, setMountainMeet] = useState('');
  const [spots, setSpots] = useState<PickupSpot[] | null>(null);
  const [spotsError, setSpotsError] = useState<string | null>(null);
  useEffect(() => {
    api
      .myPickupSpots()
      .then(setSpots)
      .catch(() => {
        setSpots([]);
        setSpotsError("Couldn't load pickup spots. Search an address instead.");
      });
  }, [api]);
  const [seats, setSeats] = useState(3);
  const [gas, setGas] = useState(15);
  const [gear, setGear] = useState(GEAR_OPTIONS[0]);
  const [contact, setContact] = useState('');
  const [notes, setNotes] = useState('');
  const [allMountains, setAllMountains] = useState(false);
  // Who sees it: everyone (null) or one of your communities.
  const [communityId, setCommunityId] = useState<string | null>(initialCommunity ?? null);
  const [communities, setCommunities] = useState<Community[]>([]);
  useEffect(() => {
    api.myCommunities().then(setCommunities).catch(() => {});
  }, [api]);
  // Events of the chosen community on the chosen day, for the "For event" chips.
  const [eventId, setEventId] = useState<string | null>(null);
  const [loadedEvents, setLoadedEvents] = useState<{ key: string; list: CommunityEvent[] } | null>(null);
  const pendingEvent = useRef(initialEvent && !editRideId ? initialEvent : null);
  const eventsKey = communityId ? `${communityId}|${day}` : '';
  useEffect(() => {
    if (!communityId) return setLoadedEvents(null);
    let stale = false;
    api
      .communityEvents(communityId, day, day)
      .then((list) => {
        if (stale) return;
        setLoadedEvents({ key: `${communityId}|${day}`, list });
        setEventId((prev) => {
          if (prev && list.some((e) => e.id === prev)) return prev;
          const want = pendingEvent.current;
          if (want && list.some((e) => e.id === want)) {
            pendingEvent.current = null;
            return want;
          }
          return null;
        });
      })
      .catch(() => {
        if (!stale) setLoadedEvents(null);
      });
    return () => {
      stale = true;
    };
  }, [api, communityId, day]);
  const eventList = loadedEvents && loadedEvents.key === eventsKey ? loadedEvents.list : [];
  const community = communityId ? communities.find((c) => c.id === communityId) ?? null : null;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Editing: load the ride, then lock what booked riders signed up for.
  const [original, setOriginal] = useState<EditableRide | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  useEffect(() => {
    if (!editRideId) return;
    api
      .rideForEdit(editRideId)
      .then((r) => {
        if (!r) return setEditError("This ride can't be edited. It may have been cancelled, or it isn't yours.");
        setOriginal(r);
        setResortId(r.resortId);
        setDay(isoDay(new Date(r.departAt)));
        setTripType(r.tripType);
        setTime(hhmm(r.departAt));
        if (r.returnAt) setReturnTime(hhmm(r.returnAt));
        setReturnMeet(r.returnMeet);
        if (r.tripType === 'from_mountain') {
          setMountainMeet(r.leaveFrom);
          setTown(r.dropOff ? { kind: 'existing', label: r.dropOff } : null);
        } else {
          setTown(r.leaveFrom ? { kind: 'existing', label: r.leaveFrom } : null);
        }
        setSeats(r.seatsTotal);
        setGas(r.gasPerRider);
        setGear(r.gear || GEAR_OPTIONS[0]);
        setContact(r.contact);
        setNotes(r.notes);
        setCommunityId(r.communityId);
        setEventId(r.eventId);
      })
      .catch((e: Error) => setEditError(e.message));
  }, [api, editRideId]);
  const editing = !!editRideId;
  const booked = !!original && original.riders > 0;
  const minSeats = original ? Math.max(1, original.seatsTakenTo, original.seatsTakenFrom) : 1;

  // First time hosting? Drivers need a finished profile and insurance on file.
  const [verification, setVerification] = useState<DriverVerification | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [verificationChecked, setVerificationChecked] = useState(false);
  useEffect(() => {
    if (!session) return;
    Promise.all([api.getDriverVerification(), api.getProfile(session.userId)])
      .then(([ver, prof]) => {
        setVerification(ver);
        setProfileReady(!!prof?.profileComplete);
      })
      .catch(() => {})
      .finally(() => setVerificationChecked(true));
  }, [api, session]);
  const needsVerification = !editing && verificationChecked && (!profileReady || !canHost(verification));

  // Days this person already drives or rides (one ride per person per day).
  const [busyDays, setBusyDays] = useState<Set<string>>(new Set());
  useEffect(() => {
    const me = session?.userId;
    if (!me) return;
    api
      .listRides()
      .then((rides) => setBusyDays(new Set(rides.filter((r) => r.id !== editRideId && (r.driverId === me || !!mySeatOn(r, me))).map((r) => r.rideDate))))
      .catch(() => {});
  }, [api, session?.userId, editRideId]);

  const wx = resortId ? forecastFor(forecast, resortId, day) : null;

  // Departures have to be at least 2 hours out so riders can book ahead.
  const earliest = earliestDeparture();
  // When editing, the current time stays available even inside the 2-hour window (it isn't changing).
  const keepTime = original && day === isoDay(new Date(original.departAt)) ? hhmm(original.departAt) : null;
  const validTimes = [...new Set([...TIMES, ...(keepTime ? [keepTime] : [])])]
    .sort()
    .filter((tm) => tm === keepTime || new Date(toISO(day, tm)) >= earliest);
  const timeValue = validTimes.includes(time) ? time : validTimes[0];

  // Route miles for the town end, measured on the server (route-quote). Re-quoted whenever the
  // mountain, the trip end or the spot changes. Editing keeps the ride's miles while none of those change.
  const tripEnd = tripEndOf(tripType);
  const keepMiles =
    !!original && original.oneWayMiles != null && town?.kind === 'existing' && resortId === original.resortId && tripEnd === tripEndOf(original.tripType)
      ? original.oneWayMiles
      : null;
  const quoteKey = resortId && town && town.kind !== 'existing' ? `${resortId}|${tripEnd}|${placeKey(town)}` : '';
  const [quoteState, setQuoteState] = useState<{ key: string; quote: RouteQuote | null; error: string | null } | null>(null);
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const townRef = useRef(town);
  townRef.current = town;
  useEffect(() => {
    const place = townRef.current;
    const req = quoteKey && place ? quoteRequest(resortId, tripEnd, place) : null;
    if (!req) return;
    let stale = false;
    // Spinner right away; the request waits until the picks stop changing.
    setQuoteState({ key: quoteKey, quote: null, error: null });
    const timer = setTimeout(() => {
      api
        .routeQuote(req)
        .then((quote) => {
          if (!stale) setQuoteState({ key: quoteKey, quote, error: null });
        })
        .catch((e: Error) => {
          if (stale) return;
          if (isPlaceGone(e) && place) dropGonePlace(place, e.message);
          else setQuoteState({ key: quoteKey, quote: null, error: e.message });
        });
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // quoteKey covers the mountain, trip end and place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, quoteKey, quoteAttempt]);
  const current = quoteKey && quoteState?.key === quoteKey ? quoteState : null;
  const quote = current?.quote ?? null;
  const quoting = !!quoteKey && (!current || (!current.quote && !current.error));
  const quoteError = current?.error ?? null;
  // An edited ride's spot that can't be reused (mountain or trip changed, or an older ride without miles).
  const needsRepick = town?.kind === 'existing' && keepMiles == null;
  const miles = keepMiles ?? quote?.oneWayMiles ?? null;

  // Colorado gas cap for this trip, and the most each rider can be asked for.
  const sampleDepart = toISO(day, timeValue ?? '06:30');
  const cap = miles != null ? tripGasCap(miles, sampleDepart, tripType) : 0;
  const maxPer = miles != null ? maxGasPerRider(miles, sampleDepart, seats, tripType) : 0;
  const keepReturn = original?.returnAt ? hhmm(original.returnAt) : null;
  const validReturns = [...new Set([...RETURN_TIMES, ...(keepReturn ? [keepReturn] : [])])].sort().filter((tm) => tm > (timeValue ?? '00:00'));
  const returnValue = validReturns.includes(returnTime) ? returnTime : validReturns[validReturns.length - 1];
  const gasValue = miles != null ? Math.min(gas, maxPer) : gas;
  const gasOptions = useMemo(() => {
    if (miles == null) return [];
    const opts: number[] = [];
    // Once riders are booked, gas money can only go down.
    const top = booked && original ? Math.min(maxPer, original.gasPerRider) : maxPer;
    for (let g = 0; g <= top; g += GAS_STEP) opts.push(g);
    if (top % GAS_STEP !== 0) opts.push(top);
    return opts;
  }, [miles, maxPer, booked, original]);
  const busy = busyDays.has(day);

  async function submit() {
    setError(null);
    if (!resortId) return setError('Pick a mountain.');
    if (busy) return setError('You already have a ride that day. It\'s one ride per person per day, so pick another day.');
    if (!timeValue) return setError('Rides have to leave at least 2 hours from now. Pick a later day.');
    const departAt = toISO(day, timeValue);
    if (timeValue !== keepTime && new Date(departAt) < earliestDeparture()) return setError('Rides have to leave at least 2 hours from now so riders can book ahead.');
    if (tripType === 'from_mountain' && !mountainMeet.trim()) return setError('Add where to meet at the mountain so riders can find you.');
    if (!town) return setError(tripType === 'from_mountain' ? 'Pick where you\'re dropping riders off.' : "Pick where you're leaving from so riders know where to meet.");
    const spotWord = tripType === 'from_mountain' ? 'drop-off' : 'pickup';
    if (needsRepick) return setError(`Pick your ${spotWord} spot again so we can work out the miles.`);
    if (quoting) return setError('Still working out the miles. One moment.');
    if (miles == null) return setError(quoteError ?? `Pick your ${spotWord} spot again so we can work out the miles.`);
    if (!contact.trim()) return setError('Add a phone number or handle so riders can reach you.');
    if (tripType === 'round_trip' && !returnValue) return setError('Pick a time for the ride back.');
    setSaving(true);
    try {
      // A quote that's about to run out gets replaced before posting.
      let q = keepMiles != null ? null : quote;
      const req = quoteRequest(resortId, tripEnd, town);
      const requote = async () => {
        if (!req) throw new Error(`Pick your ${spotWord} spot again so we can work out the miles.`);
        const fresh = await api.routeQuote(req);
        setQuoteState({ key: quoteKey, quote: fresh, error: null });
        return fresh;
      };
      if (q && new Date(q.expiresAt).getTime() - Date.now() < QUOTE_MARGIN_MS) q = await requote();
      const townLabel = (q?.label || town.label).trim().slice(0, 80);
      const ride = {
        resortId,
        tripType,
        departAt,
        returnAt: tripType === 'round_trip' && returnValue ? toISO(day, returnValue) : null,
        returnMeet: tripType === 'round_trip' ? (returnMeet.trim() || `${RESORT_BY_ID[resortId].name} base area`).slice(0, 80) : '',
        leaveFrom: tripType === 'from_mountain' ? mountainMeet.trim().slice(0, 80) : townLabel,
        dropOff: tripType === 'from_mountain' ? townLabel : '',
        routeQuoteId: q?.quoteId ?? null,
        seatsTotal: seats,
        gasPerRider: gasValue,
        gear,
        notes: notes.trim().slice(0, 280),
        contact: contact.trim().slice(0, 60),
        communityId,
        eventId: !communityId
          ? null
          : loadedEvents && loadedEvents.key === eventsKey
            ? (eventList.some((e) => e.id === eventId) ? eventId : null)
            : original && communityId === original.communityId && day === isoDay(new Date(original.departAt))
              ? original.eventId
              : null,
      };
      // If the server says the quote ran out (or was used), get a new one and try once more.
      const withQuoteRetry = async (save: () => Promise<void>) => {
        try {
          await save();
        } catch (e) {
          if (!q || !isQuoteError((e as Error).message)) throw e;
          q = await requote();
          ride.routeQuoteId = q.quoteId;
          await save();
        }
      };
      if (editRideId) {
        // Keep the exact original times when the picker didn't change them.
        if (original && timeValue === keepTime) ride.departAt = original.departAt;
        if (original?.returnAt && returnValue === keepReturn && ride.returnAt) ride.returnAt = original.returnAt;
        await withQuoteRetry(() => api.updateRide(editRideId, ride));
        await refreshMyRides();
        nav.replace('/rides', { saved: editRideId });
        return;
      }
      await withQuoteRetry(() => api.postRide(ride));
      refreshMyRides();
      if (communityId) nav.replace('/community', { id: communityId });
      else nav.replace('/', { resort: resortId, day });
    } catch (e) {
      if (isPlaceGone(e)) dropGonePlace(town, e.message);
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <FormScreen header={<AppHeader />}>
      <SetupModal visible={needsVerification} role="driver" profileReady={profileReady} onClose={() => nav.back()} />

      {editing ? (
        <Heading
          title="Edit ride"
          subtitle={booked ? `${original!.riders} ${original!.riders === 1 ? 'rider is' : 'riders are'} booked. They'll see your changes in the ride chat and get a notification.` : 'Nobody has booked yet, so you can change anything.'}
        />
      ) : (
        <Heading
          title="Post a ride"
          subtitle={
            community
              ? `Only ${community.name} members see this ride. Only people who claim a seat see how to reach you.`
              : 'Riders see this on the board. Only people who claim a seat see how to reach you.'
          }
        />
      )}
      {editError ? (
        <>
          <Notice kind="error">{editError}</Notice>
          <Button variant="ghost" title="Back to Rides" onPress={() => nav.replace('/rides')} />
        </>
      ) : editing && !original ? (
        <Loading label="Loading your ride…" />
      ) : (
      <>

      {communities.length || communityId ? (
        <View style={{ gap: 8 }}>
          <Label>Post to</Label>
          {booked ? (
            <Text style={{ color: t.ink, fontSize: 16, fontWeight: '800' }}>
              {community ? community.name : 'Everyone on Lift2Lift'}
              <Text style={{ color: t.muted, fontSize: 13, fontWeight: '500' }}>{'  Riders are booked, so who can see it stays the same.'}</Text>
            </Text>
          ) : (
            <>
              <ChipRow wrap>
                <Chip label="Everyone on Lift2Lift" selected={!communityId} onPress={() => setCommunityId(null)} />
                {communities.map((c) => (
                  <Chip key={c.id} label={c.name} selected={communityId === c.id} onPress={() => setCommunityId(c.id)} />
                ))}
              </ChipRow>
              <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
                {community
                  ? `Members only: just ${community.name} members can see and book this ride.`
                  : 'Anyone on Lift2Lift can see and book it. Pick a community to keep it to your club.'}
              </Text>
            </>
          )}
        </View>
      ) : null}

      {communityId && eventList.length ? (
        <View style={{ gap: 8 }}>
          <Label>For event</Label>
          <ChipRow wrap>
            <Chip label="No event" selected={!eventId} onPress={() => setEventId(null)} />
            {eventList.map((e) => (
              <Chip key={e.id} label={e.title} selected={eventId === e.id} onPress={() => setEventId(e.id)} />
            ))}
          </ChipRow>
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>Shows under the event so members can find a ride to it.</Text>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Label>Mountain</Label>
        {booked ? (
          <Text style={{ color: t.ink, fontSize: 16, fontWeight: '800' }}>
            {RESORT_BY_ID[resortId]?.name}
            <Text style={{ color: t.muted, fontSize: 13, fontWeight: '500' }}>{'  Riders booked this mountain. To go somewhere else, cancel and post a new ride.'}</Text>
          </Text>
        ) : (
        <ChipRow wrap>
          {(allMountains ? RESORTS : RESORTS.filter((r, i) => i < NEARBY || r.id === resortId)).map((r) => (
            <Chip key={r.id} label={`${r.name} · ${driveText(r.driveMinutes)}`} selected={resortId === r.id} onPress={() => setResortId(r.id)} />
          ))}
          {!allMountains ? <Chip label={`All ${RESORTS.length} mountains…`} onPress={() => setAllMountains(true)} /> : null}
        </ChipRow>
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Label>Day</Label>
        {booked ? (
          <Text style={{ color: t.ink, fontSize: 16, fontWeight: '800' }}>
            {longDay(day)}
            <Text style={{ color: t.muted, fontSize: 13, fontWeight: '500' }}>{'  Riders are booked for this day. You can still change the time.'}</Text>
          </Text>
        ) : (
          <View style={{ alignSelf: 'flex-start' }}>
            <DayPicker
              value={day}
              onChange={setDay}
              minDay={today}
              maxDay={lastDay}
              disabled={busyDays}
              disabledNote="Faded days are ones you already have a ride. It's one ride per person per day."
            />
          </View>
        )}
        {busy ? (
          <Text style={{ color: t.danger, fontSize: 13, fontWeight: '600' }}>
            You already have a ride {dayLabel(day).toLowerCase() === 'today' ? 'today' : `on ${dayLabel(day)}`}. It's one ride per person per day.
          </Text>
        ) : null}
        {wx ? (
          <Text style={{ color: wx.snowIn >= 0.5 ? t.snow : t.muted, fontSize: 13, fontWeight: '600' }}>
            {RESORT_BY_ID[resortId].name}, {dayLabel(day)}: {wx.snowIn >= 0.5 ? `❄ ${wx.snowIn}" new snow` : 'no new snow'} · {wx.hi}°/{wx.lo}°
          </Text>
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <Label>Trip</Label>
        <ChipRow wrap>
          {(['round_trip', 'to_mountain', 'from_mountain'] as TripType[]).filter((tt) => !booked || tt === tripType).map((tt) => (
            <Chip key={tt} label={TRIP_LABEL[tt]} selected={tripType === tt} onPress={() => setTripType(tt)} />
          ))}
        </ChipRow>
        <Text style={{ color: t.muted, fontSize: 13 }}>
          {tripType === 'round_trip'
            ? 'Up and back. Riders can book both ways or just one, and a one-way seat pays half.'
            : tripType === 'to_mountain'
              ? 'Just the drive up. Riders find their own way back.'
              : 'Just the drive back down from the mountain.'}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Label>{tripType === 'from_mountain' ? 'Leaving the mountain at' : 'Leaving at'}</Label>
        {validTimes.length ? (
          <ChipRow>
            {validTimes.map((tm) => (
              <Chip key={tm} label={clockFromHHMM(tm)} selected={timeValue === tm} onPress={() => setTime(tm)} />
            ))}
          </ChipRow>
        ) : (
          <Text style={{ color: t.muted, fontSize: 13 }}>Rides have to leave at least 2 hours out. Pick a later day.</Text>
        )}
      </View>

      {tripType === 'from_mountain' ? (
        <Field
          label="Meet at the mountain"
          value={mountainMeet}
          onChangeText={setMountainMeet}
          placeholder="e.g. Peak 8 base, by the ticket office"
          maxLength={80}
        />
      ) : null}

      <View style={{ gap: 8 }}>
        <PlacePicker
          label={tripType === 'from_mountain' ? 'Dropping off at' : 'Leaving from'}
          value={town}
          onChange={setTown}
          spots={spots}
          spotsError={spotsError}
        />
        {townNotice && !town ? (
          <Text style={{ color: t.danger, fontSize: 13, lineHeight: 19 }}>{townNotice}</Text>
        ) : needsRepick ? (
          <Text style={{ color: t.danger, fontSize: 13, lineHeight: 19 }}>
            {`Pick your ${tripType === 'from_mountain' ? 'drop-off' : 'pickup'} spot again so we can work out the miles${resortId ? ` to ${RESORT_BY_ID[resortId].name}` : ''}.`}
          </Text>
        ) : !resortId && town ? (
          <Text style={{ color: t.muted, fontSize: 13 }}>Pick a mountain to work out the miles.</Text>
        ) : quoting ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator color={t.muted} />
            <Text style={{ color: t.muted, fontSize: 13 }}>Working out the miles…</Text>
          </View>
        ) : quoteError ? (
          <Text style={{ color: t.danger, fontSize: 13, lineHeight: 19 }}>
            {quoteError}{' '}
            <Text onPress={() => setQuoteAttempt((n) => n + 1)} accessibilityRole="button" style={{ color: t.link, fontWeight: '700' }}>
              Try again
            </Text>
          </Text>
        ) : miles != null && resortId ? (
          <Text style={{ color: t.muted, fontSize: 13 }}>
            {`${fmtMiles(miles)} mi ${tripType === 'from_mountain' ? 'from' : 'to'} ${RESORT_BY_ID[resortId].name}, one way.`}
          </Text>
        ) : null}
      </View>

      {tripType === 'round_trip' ? (
        <View style={{ gap: 8 }}>
          <Label>Heading back at</Label>
          <ChipRow>
            {validReturns.map((tm) => (
              <Chip key={tm} label={clockFromHHMM(tm)} selected={returnValue === tm} onPress={() => setReturnTime(tm)} />
            ))}
          </ChipRow>
          <Field
            label="Meet for the ride back"
            value={returnMeet}
            onChangeText={setReturnMeet}
            placeholder={resortId ? `${RESORT_BY_ID[resortId].name} base area` : 'Base area parking lot'}
            maxLength={80}
          />
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Label>Open seats</Label>
        <ChipRow wrap>
          {SEAT_OPTIONS.filter((n) => n >= minSeats).map((n) => (
            <Chip key={n} label={String(n)} selected={seats === n} onPress={() => setSeats(n)} />
          ))}
        </ChipRow>
        {booked && minSeats > 1 ? <Text style={{ color: t.muted, fontSize: 13 }}>{minSeats} seats are booked, so you can't go lower than that.</Text> : null}
      </View>

      <View style={{ gap: 8 }}>
        <Label>Gas money per rider</Label>
        {booked ? <Text style={{ color: t.muted, fontSize: 13 }}>Riders agreed to ${original!.gasPerRider}, so you can lower it but not raise it.</Text> : null}
        {gasOptions.length ? (
          <ChipRow wrap>
            {gasOptions.map((g) => (
              <Chip key={g} label={g === 0 ? 'Free' : `$${g}`} selected={gasValue === g} onPress={() => setGas(g)} />
            ))}
          </ChipRow>
        ) : null}
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
          {miles != null
            ? `Colorado caps gas money at your real driving cost: ${tripType === 'round_trip' ? `${fmtMiles(miles)} mi each way, ${fmtMiles(tripMiles(miles, tripType))} mi round trip` : `${fmtMiles(miles)} mi one way`} × ${mileageCents(new Date(sampleDepart).getFullYear())}¢ = $${cap} for this trip. With ${seats} seat${seats > 1 ? 's' : ''}, that's up to $${maxPer} per rider.${tripType === 'round_trip' && gasValue > 0 ? ` One-way riders pay $${oneWayShare(gasValue)}.` : ''}`
            : `Pick a mountain and ${tripType === 'from_mountain' ? 'a drop-off' : 'a pickup'} spot to see the most you can ask. Colorado caps gas money at your real driving cost.`}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Label>Gear space</Label>
        <ChipRow wrap>
          {GEAR_OPTIONS.map((g) => (
            <Chip key={g} label={g} selected={gear === g} onPress={() => setGear(g)} />
          ))}
        </ChipRow>
      </View>

      <Field
        label="How riders reach you"
        value={contact}
        onChangeText={setContact}
        placeholder="Phone number or Instagram handle"
        maxLength={60}
        hint="Only shown to you and people who claim a seat."
      />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="AWD with snow tires. Back by 5. Aux is open." maxLength={280} multiline />

      <Notice kind="info">{CARPOOL_DISCLAIMER}</Notice>

      {error ? <Notice kind="error">{error}</Notice> : null}

      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button variant="ghost" title={editing ? 'Discard changes' : 'Cancel'} onPress={() => nav.back()} />
        <Button title={editing ? 'Save changes' : 'Post ride'} onPress={submit} loading={saving} disabled={busy || needsVerification || quoting || !!quoteError} />
      </View>

      {editing ? (
        confirmCancel ? (
          <View style={{ gap: 8 }}>
            <Notice kind="error">{booked ? 'Cancel this ride for everyone? Your riders get a notification and will need another way up.' : 'Cancel this ride? It comes off the board.'}</Notice>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button small variant="ghost" title="Keep it" onPress={() => setConfirmCancel(false)} />
              <Button
                small
                variant="danger"
                title="Cancel ride"
                loading={saving}
                onPress={async () => {
                  setSaving(true);
                  try {
                    await api.cancelRide(editRideId!);
                    await refreshMyRides();
                    nav.replace('/rides');
                  } catch (e) {
                    setError((e as Error).message);
                    setSaving(false);
                  }
                }}
              />
            </View>
          </View>
        ) : (
          <Text style={{ textAlign: 'center' }}>
            <Text onPress={() => setConfirmCancel(true)} accessibilityRole="button" style={{ color: t.danger, fontSize: 14, fontWeight: '700' }}>
              Cancel this ride
            </Text>
          </Text>
        )
      ) : null}
      </>
      )}
    </FormScreen>
  );
}
