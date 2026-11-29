# Any .edu, schools, and per-ride gas-cap miles

## Why

Lift2Lift is opening past CU Boulder. Any `.edu` email can sign up; branding,
mountains and the carpool rules stay Colorado. Two things break when that happens:

1. **The gas cap.** Colorado's carpool law (C.R.S. 43-1-127) caps gas money at
   the driver's real cost. Today the cap comes from `resorts.round_trip_miles`,
   measured from Boulder. A driver leaving Golden or Denver is closer to the
   I-70 mountains, so the Boulder miles let them ask for more than their cost.
2. **Hard-coded CU Boulder.** The email rule, school name, pickup spots and copy
   are compiled into the app. Adding a school should be database rows, not a
   new App Store build.

## Approaches (picked: per-ride route miles)

1. Preset spots with precomputed miles plus a conservative fallback for typed
   addresses. Rejected by the owner: doesn't scale to "anywhere".
2. **Address search + server-side route miles (picked).** The app turns the
   typed or tapped spot into coordinates; a server function asks Mapbox
   Directions for the real driving miles and stores a short-lived quote; the
   ride references the quote and the database enforces the cap from it. A
   phone can't send its own miles.
3. Miles from the school's location. Wrong whenever someone leaves from
   somewhere else, and unknown `.edu` schools have no location.

Mapbox, not Google: the project already uses Mapbox (`drive-times`).

## Goals

- Any `.edu` address (and subdomains) can sign up, on the server and in the app.
  Look-alikes like `x@colorado.edu.evil.com` are still rejected. The test domain
  rows in `allowed_email_domains` keep working.
- A `schools` table maps email domains to a school (name, short name). The
  user's school is derived from their auth email. Unknown `.edu` = no school,
  shown as a generic college student.
- `pickup_spots` rows (school-specific, plus general Front Range spots with
  `school_id null`), each with coordinates. The post-a-ride form shows the
  user's school spots first, then general ones, and an address search.
- Every new ride's gas cap uses miles from Mapbox for that ride's town end
  (pickup for `to_mountain` / `round_trip`, drop-off for `from_mountain`).
- New schools and pickup spots appear in already-shipped builds with no update.
- EAS Update in the next build so later JS-only changes ship over the air.

## Non-goals / anti-goals

- No non-Colorado mountains or branding.
- Never store a rider's or driver's coordinates long term. Quotes hold
  coordinates only until used, then are deleted. Rides store miles and a label.
- Must not break the App Store build already in people's hands (it has no
  quotes, blocks non-CU emails client-side, and reads `gas_cap` from views).

## Data contract

### Tables

- `schools (id text pk, name text, short_name text, sort int)` — readable by
  anon + authenticated, writable by no client.
- `school_email_domains (domain text pk lower, school_id text fk)` — a domain
  matches exactly or as a parent (`cs.colorado.edu` → `colorado.edu`).
- `pickup_spots (id uuid pk, school_id text null fk, label text ≤ 80, lat, lon,
  sort int)` — readable by authenticated. `school_id null` = general spot.
- `route_quotes (id uuid pk, user_id, resort_id, trip_end text check in
  ('pickup','drop_off'), label text, lat, lon, one_way_miles numeric(6,1),
  created_at, expires_at)` — no client access at all; written only by the
  `route-quote` edge function (service role).
- `rides` gains `one_way_miles numeric(6,1) null` (select to authenticated),
  `drop_off text not null default ''` (≤ 80; insert/update/select), and
  write-only `route_quote_id uuid null` (insert/update, never read back).

### Rules (trigger on rides, before the existing rules)

- If `route_quote_id` is set: the quote must exist, belong to the driver, match
  `resort_id`, not be expired, and match the trip end (`pickup` for
  `to_mountain`/`round_trip`, `drop_off` for `from_mountain`). Copy
  `one_way_miles` onto the ride, set `leave_from` (pickup) or `drop_off` from
  the quote label, then delete the quote and set `route_quote_id` to null.
- If `resort_id` or `trip_type` changes on a ride that has `one_way_miles`
  without a fresh quote: raise "Pick your pickup spot again so we can work out
  the miles."
- Cap: `round_trip` = floor(2 × one_way_miles × rate / 100); one-way =
  floor(one_way_miles × rate / 100). Rate from `mileage_rates` as today.
- **Legacy fallback:** rides with `one_way_miles null` (old app build) keep
  today's math from `resorts.round_trip_miles`. Remove once that build is gone.
- Views/RPCs that expose `gas_cap` compute it from the ride's miles when set.

### RPCs

- `my_school()` → `{ id, name, short_name }` or null, from `auth.users.email`.
- `my_pickup_spots()` → the user's school spots, then general spots, each
  `{ id, label, school_id }` (no need to send coordinates to the client).
- `is_school_email(text)` → true for any well-formed `*.edu` domain, or a row
  in `allowed_email_domains` (test domains).

### Edge functions (JWT required, CORS like the others)

- `place-search` — proxy to Mapbox Search Box so the token stays server-side.
  `POST { action: 'suggest', q, session_token }` → `{ suggestions: [{ id, name,
  address }] }`, biased to Colorado (bbox + proximity). `POST { action:
  'retrieve', id, session_token }` → `{ label, lat, lon }`.
- `route-quote` — `POST { resort_id, trip_end, pickup_spot_id }` or
  `{ resort_id, trip_end, lat, lon, label }`. Rejects points outside Colorado.
  Calls Mapbox Directions (`driving`) between the point and the resort, rounds
  miles to 0.1, inserts a quote (expires in 60 minutes), deletes that user's
  quotes older than a day, returns `{ quote_id, one_way_miles, label,
  expires_at }`.

## App

- Sign-up accepts any `.edu`; copy says "your school email (.edu)".
- The school badge and account line use `my_school()`'s short name, or
  "College student".
- Post a ride: chips from `my_pickup_spots()`, plus "Search an address". Picking
  either calls `route-quote`; the form shows the cap from the returned miles and
  sends `route_quote_id` with the ride. Changing the mountain re-quotes.
  `from_mountain` asks for a drop-off spot the same way.
- Legal copy drops "CU Boulder student" for "college student with a .edu email".
- `expo-updates` with `runtimeVersion: { policy: 'appVersion' }`, an
  `updates.url` for the EAS project, and `channel: production` on the
  production build profile. App version goes to 1.1.0.

## School communities (added after the first draft)

Owner picked "both": every school gets an auto-joined whole-school community,
and each ski club gets its own code-only community (the existing code system;
the club's hashes and names ship in a later migration, plaintext codes go to
the owner outside the repo).

- `communities` gains `school_id text null references schools` (unique when not
  null). A school community has `code_hash null` and `code null` (make
  `code_hash` nullable; keep it unique), `listed false`, and no admins at
  first (the Lift2Lift team can make someone admin in the dashboard).
- When a user's email is confirmed (`auth.users.email_confirmed_at` goes from
  null to set, or an insert arrives already confirmed), they join their
  school's community as a member. When a confirmed email changes to another
  school, they leave the old school's community and join the new one. Unknown
  `.edu` = no school community. The migration backfills existing confirmed
  users.
- Code RPCs (`join_community`, `setup_community`, `reset_community_code`) never
  match or act on a school community. Leaving a school community is allowed;
  they aren't re-added until their email changes.
- Everything else (members-only rides, events, photos, admin tools) works as for
  any community. `my_communities()` and `community_page()` gain `school_id`
  (additive), so the app can show "Everyone with a confirmed <school> email" in
  place of the code/invite section, and hide code actions.
- Seeded: a CU Boulder community (name "CU Boulder", linked to 'cu-boulder').
  Other schools' rows come with the research data later.

## Left to the builder

Exact UI layout of the search, error wording, Mapbox request parameters,
whether `place-search` caches, test structure.

## App notes

Written by the app builder. Nothing here blocks the app; these are what the app
assumes or would like from the database side.

- **`ride_board` columns.** The app selects `one_way_miles` and `drop_off` from
  `ride_board` (to show the drop-off on ride cards). Please add both to the
  view. If the view doesn't have them, the app falls back to the old column
  list, so nothing breaks, but drop-offs won't show on the board.
- **`ride_for_edit` and `my_trips`.** The app reads `one_way_miles` and
  `drop_off` from both (they return JSON, so it's additive). Without
  `one_way_miles` from `ride_for_edit`, the edit form treats every ride like an
  old one and asks the driver to pick the pickup again before saving.
- **Edit without a new quote.** On update the app sends `route_quote_id` only
  when it has a fresh quote. Otherwise it leaves the column out and keeps
  `resort_id`, `trip_type`, `leave_from` / `drop_off` as they were, so the
  trigger keeps the ride's miles. The app forces a new quote itself when the
  mountain or the town end (pickup vs drop-off) changes.
- **`drop_off` on insert/update.** Always sent: the label for `from_mountain`,
  `''` for the other trip types.
- **Quote errors.** If an insert/update fails and the error message matches
  `/quote|expired|more than an hour old|pick your (pickup|drop-off) spot again/i`, the app gets a new quote and
  retries once. Please keep the word "quote" (or "expired") in the trigger's
  messages for a missing, expired, used or mismatched quote.
- **Edge function errors.** The app shows the `error` string from a non-2xx
  JSON body (`{ "error": "..." }`) for `place-search` and `route-quote`, like
  the other functions. Write them to be shown to people.
- **`place-search`.** `suggest` is called only for 2+ characters, `q` trimmed
  to 120, debounced 300 ms, with a UUID v4 `session_token` that is replaced
  after each `retrieve`. The app reads `{ place_id, label }` from `retrieve`
  (no coordinates), and shows `label` cut to 80 characters; if it's empty the
  app uses "name, address".
- **`route-quote`.** The app sends `pickup_spot_id` or `place_id`, never
  coordinates, and waits 600 ms after the last change of mountain, trip end or
  place before quoting (rate limit: 60 an hour). A 404 for a `place_id` clears
  the searched address and shows the function's message ("Search for that place
  again."). The returned `label` becomes `leave_from` / `drop_off`.
- **Editing and trip type.** The app keeps a ride's miles when the trip type
  changes within the same town end (`round_trip` and `to_mountain`), matching
  the server.
- **`my_school()`.** The app accepts either a JSON object or a one-row set, and
  falls back to `name` when `short_name` is null.
- **Other people's school badge.** `my_school()` only covers the signed-in
  person, so on someone else's profile the badge says "College student". If
  `profile_page` returns `school_short_name`, the app shows "<short name>
  student" instead (optional field, already read).
- **School communities.** The app hides the invite code, "Send invite", "Make a
  new code" and the "Show in Popular" toggle for any community with a
  `school_id`, and shows "Everyone with a confirmed <school> email is in this
  community." Leaving still works. Suggest `set_community_listed` also refuses
  school communities so a listed school community can't take join requests
  from other schools.

## Backend notes

What the backend (`supabase/migrations/20261129000022_schools_and_route_miles.sql`, `place-search`,
`route-quote`) does where the contract above left room or where it differs slightly:

- **Trip-type changes on a ride with miles.** Only a change of the town end raises (to or from
  `from_mountain`). `to_mountain` ↔ `round_trip` keeps the same pickup miles; the cap follows the new
  trip type (one way = miles × rate, round trip = 2 × miles × rate).
- **Town spot locked too.** On a ride with miles, changing the town-end text without a new quote
  (`leave_from` for pickup trips, `drop_off` for `from_mountain`) raises the same "Pick your … spot
  again so we can work out the miles." The mountain-end text (`leave_from` on a ride down, `return_meet`,
  `drop_off` on a ride up) stays free text.
- **The quote's label wins.** With `route_quote_id`, the trigger overwrites `leave_from` (pickup) or
  `drop_off` (drop-off) with the quote's label, whatever the app sent.
- **Error wording** (all errcode P0001): "We couldn't find that route." (missing or someone else's),
  "That route is more than an hour old.", "That route goes to a different mountain.", "That route is for
  the other end of the trip.", each followed by "Pick your pickup spot again so we can work out the
  miles." (or "drop-off spot"). Over the cap: the existing "Colorado caps gas money for …" message.
  A refused post or edit leaves the quote unused, so the app can retry with it.
- **RPC shapes.** `my_school()` returns a jsonb object or null; `my_pickup_spots()` returns a jsonb array.
  `ride_for_edit()` also returns `gas_cap`, `one_way_miles` and `drop_off`; `ride_board` and
  `my_trips()` gain `one_way_miles` and `drop_off`. `profile_page()` gains `school_short_name` (from the
  owner's email domain, null for an unknown .edu; the email is never returned).
- **New helpers.** `ride_gas_cap(resort, depart_at, trip_type, miles)` (public, like `trip_gas_cap`),
  `mileage_cents(depart_at)`, `school_for_email(email)` (database only). `trip_gas_cap` and
  `gas_cap_dollars` are unchanged for the old build. A quoted one-way cap is floor(miles × rate); the
  legacy one-way cap stays floor(round-trip cap / 2).
- **Seed.** CU Boulder spots: the three campus spots, The Hill and Table Mesa Park-n-Ride. General
  spots: "Golden – Mines campus" and "Denver – Union Station". Move the Golden one to Mines (set its
  `school_id`) when the Mines school row lands. `colorado.edu` stays in `allowed_email_domains`
  (redundant now, harmless).
- **School communities.** `reset_community_code()`, `set_community_listed()` and `request_to_join()`
  refuse a school community; `join_community()` / `setup_community()` never match one;
  `popular_communities()` never lists one. When a school community's last admin leaves, nobody is
  promoted (it goes back to having no admins). Joining runs in an after-insert/update trigger on
  `auth.users` that fires after `on_auth_user_created`, so the profile exists. Changing to another
  address at the same school re-adds someone who had left.
- **Server-side places (after review).** `place-search` `retrieve` no longer returns coordinates. It
  saves the place in `searched_places (id, user_id, label ≤ 80, lat, lon, created_at, expires_at = +60
  min)` (Colorado bbox checks, no client access) and returns `{ place_id, label }`; a place outside
  Colorado gets 400 "Pick a place in Colorado.". `route-quote` takes `{ resort_id, trip_end,
  pickup_spot_id }` or `{ resort_id, trip_end, place_id }` only (exactly one of the two; the
  `{ lat, lon, label }` body is gone). A place must be the caller's and unexpired, else 404 "Search for
  that place again."; the same `place_id` can be quoted again for another mountain or trip end.
- **Purging.** `purge_stale_locations()` (security definer, service role only) deletes `route_quotes`,
  `searched_places` and `edge_calls` rows older than a day, for everyone. Both functions call it on
  every request and `send-ride-reminders` (cron, every minute) calls it too. A new quote deletes that
  person's other unused quotes, so each person has at most one.
- **Rate limits.** `edge_calls (user_id, fn, at)` (service role only), recorded before Mapbox is
  called: `place-search` at most 200 calls per person per hour (429 "Too many searches. Try again in a
  bit."), `route-quote` at most 60 (429). This replaces the earlier unused-quote count.
- **`place-search`.** `suggest` needs `q` of 2–200 characters and a `session_token` of 8–64 letters,
  digits or dashes (a UUID works). `retrieve`'s `label` is the place name plus its locality when that
  fits in 80 characters. No caching.
- **`route-quote`.** Errors: 400 bad input or a point outside Colorado, 404 unknown pickup spot or
  missing/expired place, 422 no driving route, 429 over the hourly limit, 500 limit or database
  failure, 502 Mapbox failure, 503 no `MAPBOX_TOKEN`. Minimum 0.1 miles. `one_way_miles` is returned as
  a number.
