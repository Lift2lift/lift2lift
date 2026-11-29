// Driving miles for one ride, so the database can enforce Colorado's gas cap (C.R.S. 43-1-127) from the
// real route instead of miles from Boulder.
//
// Body: { resort_id, trip_end: 'pickup' | 'drop_off', pickup_spot_id }
//    or { resort_id, trip_end, place_id }   (place_id from place-search retrieve)
//   →  { quote_id, one_way_miles, label, expires_at }
//
// The town end always comes from the server: a pickup_spots row, or a searched_places row this person
// retrieved in the last hour. Coordinates and labels are never taken from the app. The same place_id
// can be quoted again (another mountain, the other trip end) without another search.
//
// 'pickup' routes from the spot to the mountain (to_mountain and round_trip rides); 'drop_off' routes from
// the mountain to the spot (from_mountain rides). Mapbox Directions (driving profile, no traffic, so the
// distance doesn't change with the time of day). Miles are rounded to 0.1.
//
// The quote is saved in route_quotes for 60 minutes. The app sends quote_id as rides.route_quote_id; a
// trigger copies the miles and label onto the ride and deletes the quote, so coordinates never stay
// with a ride. A new quote replaces the person's other unused quotes (the app only holds one).
//
// Limits: at most CALLS_PER_HOUR calls per person per hour (edge_calls), counted before Mapbox is
// called; each is one Directions request (100,000 free a month). Every call also deletes everyone's
// location data older than a day (purge_stale_locations). Uses MAPBOX_TOKEN, like drive-times.
//
// Privacy: coordinates are never logged.

import { adminClient, corsHeaders, json, userClient } from '../_shared/http.ts';
import { allowCall, purgeStaleLocations } from '../_shared/limits.ts';

const CALLS_PER_HOUR = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESORT_ID = /^[a-z0-9-]{1,40}$/;
// Colorado's bounding box (the same limits as the pickup_spots, searched_places and route_quotes checks).
const CO = { south: 36.99, north: 41.01, west: -109.07, east: -102.03 };

function inColorado(lat: number, lon: number) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= CO.south && lat <= CO.north && lon >= CO.west && lon <= CO.east;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'Use POST.' }, 405);

  const user = userClient(req);
  const { data: auth } = await user.auth.getUser();
  if (!auth.user) return json(req, { error: 'Sign in first.' }, 401);
  const userId = auth.user.id;

  const token = Deno.env.get('MAPBOX_TOKEN');
  if (!token) return json(req, { error: 'Route miles are not set up yet.' }, 503);

  const body = (await req.json().catch(() => ({}))) as {
    resort_id?: unknown; trip_end?: unknown; pickup_spot_id?: unknown; place_id?: unknown;
  };
  const resortId = typeof body.resort_id === 'string' ? body.resort_id : '';
  if (!RESORT_ID.test(resortId)) return json(req, { error: 'Pick a mountain.' }, 400);
  const tripEnd = body.trip_end;
  if (tripEnd !== 'pickup' && tripEnd !== 'drop_off') return json(req, { error: "trip_end is 'pickup' or 'drop_off'." }, 400);
  const spotId = typeof body.pickup_spot_id === 'string' ? body.pickup_spot_id : '';
  const placeId = typeof body.place_id === 'string' ? body.place_id : '';
  if (!!spotId === !!placeId) return json(req, { error: 'Send a pickup_spot_id or a place_id.' }, 400);
  if (!UUID.test(spotId || placeId)) return json(req, { error: 'Pick a spot from the list or search again.' }, 400);

  const admin = adminClient();
  try {
    await purgeStaleLocations(admin);
    if (!(await allowCall(admin, userId, 'route-quote', CALLS_PER_HOUR))) {
      return json(req, { error: 'That’s a lot of route checks. Try again in a bit.' }, 429);
    }
  } catch (e) {
    console.error('route-quote', (e as Error).message);
    return json(req, { error: "Couldn't work out the miles. Try again." }, 500);
  }

  // The town end, from the server only.
  let lat: number;
  let lon: number;
  let label: string;
  if (spotId) {
    const { data: spot } = await user.from('pickup_spots').select('label, lat, lon').eq('id', spotId).maybeSingle();
    if (!spot) return json(req, { error: 'That spot is gone. Pick another one.' }, 404);
    ({ lat, lon, label } = spot as { lat: number; lon: number; label: string });
  } else {
    const { data: place } = await admin
      .from('searched_places')
      .select('label, lat, lon')
      .eq('id', placeId)
      .eq('user_id', userId)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (!place) return json(req, { error: 'Search for that place again.' }, 404);
    ({ lat, lon, label } = place as { lat: number; lon: number; label: string });
  }
  if (!inColorado(lat, lon)) return json(req, { error: 'Pick a spot in Colorado.' }, 400);

  const { data: resort } = await admin.from('resorts').select('lat, lon').eq('id', resortId).maybeSingle();
  if (!resort) return json(req, { error: 'Pick a mountain.' }, 400);

  const town = `${lon.toFixed(5)},${lat.toFixed(5)}`;
  const mountain = `${resort.lon},${resort.lat}`;
  const coords = tripEnd === 'pickup' ? `${town};${mountain}` : `${mountain};${town}`;

  let meters: number;
  try {
    const params = new URLSearchParams({ access_token: token, alternatives: 'false', overview: 'false', steps: 'false' });
    const res = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?${params}`);
    if (!res.ok) throw new Error(`Mapbox ${res.status}`);
    const data = (await res.json()) as { code?: string; routes?: { distance?: number }[] };
    if (data.code === 'NoRoute' || data.code === 'NoSegment') {
      return json(req, { error: "We couldn't find a driving route from there. Pick a spot on a road." }, 422);
    }
    const distance = data.routes?.[0]?.distance;
    if (data.code !== 'Ok' || typeof distance !== 'number' || !Number.isFinite(distance)) throw new Error(`Mapbox ${data.code}`);
    meters = distance;
  } catch (e) {
    // Only the status: never the coordinates.
    console.error('route-quote', (e as Error).message);
    return json(req, { error: "Couldn't work out the miles. Try again." }, 502);
  }

  // At least 0.1 so a spot at the mountain still makes a valid quote.
  const oneWayMiles = Math.max(0.1, Math.round((meters / 1609.344) * 10) / 10);

  const { data: quote, error } = await admin
    .from('route_quotes')
    .insert({ user_id: userId, resort_id: resortId, trip_end: tripEnd, label, lat, lon, one_way_miles: oneWayMiles })
    .select('id, one_way_miles, label, expires_at')
    .single();
  if (error || !quote) return json(req, { error: "Couldn't work out the miles. Try again." }, 500);

  // One quote per person: this one replaces any unused ones.
  const { error: cleanupError } = await admin.from('route_quotes').delete().eq('user_id', userId).neq('id', quote.id);
  if (cleanupError) console.error('route-quote cleanup', cleanupError.message);

  return json(req, {
    quote_id: quote.id,
    one_way_miles: Number(quote.one_way_miles),
    label: quote.label,
    expires_at: quote.expires_at,
  });
});
