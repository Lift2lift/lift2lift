// Address and place search for the post-a-ride form, so the Mapbox token stays on the server.
//
// Body: { action: 'suggest', q, session_token }  →  { suggestions: [{ id, name, address }] }
//       { action: 'retrieve', id, session_token } →  { label, lat, lon }
//
// Proxies Mapbox's Search Box API (v1). Suggestions are limited to the US and biased to Colorado
// (bounding box plus a point between Boulder and Denver). Mapbox bills a search session (any number of
// suggest calls followed by one retrieve with the same session_token) as one request, so the app sends
// one random session_token per search and starts a new one after a retrieve.
//
// Uses MAPBOX_TOKEN, the same secret as drive-times. Privacy: the search text and the places found are
// never stored or logged.

import { corsHeaders, json, userClient } from '../_shared/http.ts';

const SEARCH = 'https://api.mapbox.com/search/searchbox/v1';
// Colorado, west,south,east,north.
const COLORADO_BBOX = '-109.06,36.99,-102.04,41.01';
const PROXIMITY = '-105.13,39.87';
const LIMIT = 6;
const LABEL_MAX = 80;

const SESSION_TOKEN = /^[A-Za-z0-9-]{8,64}$/;
const MAPBOX_ID = /^[A-Za-z0-9._:=+/-]{1,512}$/;

type Suggestion = { mapbox_id?: string; name?: string; full_address?: string; place_formatted?: string; address?: string };
type Feature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { name?: string; full_address?: string; place_formatted?: string; coordinates?: { latitude?: number; longitude?: number } };
};

function label(name: string, place: string) {
  const full = place && !name.includes(place) ? `${name}, ${place}` : name;
  return (full.length <= LABEL_MAX ? full : name).slice(0, LABEL_MAX).trim();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'Use POST.' }, 405);

  const { data: auth } = await userClient(req).auth.getUser();
  if (!auth.user) return json(req, { error: 'Sign in first.' }, 401);

  const token = Deno.env.get('MAPBOX_TOKEN');
  if (!token) return json(req, { error: 'Address search is not set up yet.' }, 503);

  const body = (await req.json().catch(() => ({}))) as { action?: unknown; q?: unknown; id?: unknown; session_token?: unknown };
  const session = typeof body.session_token === 'string' ? body.session_token : '';
  if (!SESSION_TOKEN.test(session)) return json(req, { error: 'Send a session_token.' }, 400);

  try {
    if (body.action === 'suggest') {
      const q = typeof body.q === 'string' ? body.q.trim() : '';
      if (q.length < 2 || q.length > 200) return json(req, { error: 'Type 2 to 200 characters.' }, 400);
      const params = new URLSearchParams({
        q,
        access_token: token,
        session_token: session,
        country: 'us',
        bbox: COLORADO_BBOX,
        proximity: PROXIMITY,
        limit: String(LIMIT),
        language: 'en',
      });
      const res = await fetch(`${SEARCH}/suggest?${params}`);
      if (!res.ok) throw new Error(`Mapbox ${res.status}`);
      const data = (await res.json()) as { suggestions?: Suggestion[] };
      const suggestions = (data.suggestions ?? [])
        .filter((s) => s.mapbox_id && s.name)
        .slice(0, LIMIT)
        .map((s) => ({ id: s.mapbox_id!, name: s.name!, address: s.full_address ?? s.place_formatted ?? s.address ?? '' }));
      return json(req, { suggestions });
    }

    if (body.action === 'retrieve') {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!MAPBOX_ID.test(id)) return json(req, { error: 'Send the id of a suggestion.' }, 400);
      const params = new URLSearchParams({ access_token: token, session_token: session });
      const res = await fetch(`${SEARCH}/retrieve/${encodeURIComponent(id)}?${params}`);
      if (res.status === 404) return json(req, { error: 'That place is gone. Search again.' }, 404);
      if (!res.ok) throw new Error(`Mapbox ${res.status}`);
      const data = (await res.json()) as { features?: Feature[] };
      const f = data.features?.[0];
      const lon = f?.properties?.coordinates?.longitude ?? f?.geometry?.coordinates?.[0];
      const lat = f?.properties?.coordinates?.latitude ?? f?.geometry?.coordinates?.[1];
      const name = f?.properties?.name?.trim() ?? '';
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        return json(req, { error: 'That place is gone. Search again.' }, 404);
      }
      return json(req, { label: label(name, f?.properties?.place_formatted?.trim() ?? ''), lat, lon });
    }

    return json(req, { error: "Use action 'suggest' or 'retrieve'." }, 400);
  } catch (e) {
    // Only the status: never the search text or the place.
    console.error('place-search', (e as Error).message);
    return json(req, { error: "Couldn't search right now. Try again." }, 502);
  }
});
