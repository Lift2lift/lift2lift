# Lift2Lift

Ski carpools for Colorado college students. Drivers post open seats, riders call shotgun, and every ride shows the snow forecast for that mountain on that day.

- **Web**: Next.js 15 (App Router), rendering React Native screens through react-native-web
- **iOS**: Expo (SDK 54) with Expo Router
- **Shared**: every screen lives once in `packages/app`, written with React Native components
- **Backend**: Supabase, running locally in Docker for development (Postgres, Auth, email inbox). Hosted project: **lift2lift**
- **Forecast**: Open-Meteo, free and keyless, 7 days for 26 Colorado ski areas

```
apps/
  web/        Next.js site        → npm run web
  mobile/     Expo iOS app        → npm run ios
packages/
  app/        Shared screens, components, Supabase API layer, theme, forecast
supabase/
  config.toml            Local Supabase settings (project_id = lift2lift)
  migrations/            Database schema, security rules, seat-claiming function
  seed.sql               Demo accounts and sample rides (local only)
  templates/             Email templates with the 6-digit code
  tests/                 SQL tests for the security rules
```

## What it does

- **College students only**: every account needs a school email ending in .edu (any college, and subdomains like @cs.colorado.edu), confirmed with a 6-digit code sent to that inbox. The database rejects any other address (look-alikes such as @colorado.edu.evil.com too), including on email changes. Known schools (the `schools` table: CU Boulder, Mines, CSU, DU, Colorado College, USAFA, Western, Colorado Mesa, Fort Lewis, Colorado Mountain College and CU Denver) get their name on profiles, their own pickup spots and a whole-school community that people join when their email is confirmed; any other .edu shows as "College student".
- **Accounts**: sign up with name, email and password, confirmed by a 6-digit emailed code. Sign in, sign out, forgot password (code + new password). Sessions persist on web and iPhone.
- **Phone layout**: on iPhone (and on the web below 640px) the top bar shrinks to the wordmark and account button, and a bottom tab bar holds **Mountains** (home, mountain icon), **Rides** (your trips, car icon), **Post** in the center, Communities and Snow; your profile is the account button at the top right (`components/TabBar.tsx`, `components/TabIcons.tsx`, `lib/layout.ts`). On iPhone, switching tabs cross-fades in 150ms.
- **Opening screen**: on launch, the app shows the logo, LIFT2LIFT and "carpool to ski" for 2 seconds, then it swipes off to the left (tap to skip; it fades instead with Reduce Motion on). It plays once per launch on iPhone and once per browser tab on the web (`components/IntroSplash.tsx`).
- **Carpool notice on first launch**: right after the opening screen, the first time the app is opened on a device, Colorado's carpool notice pops up. It can't be closed until the person ticks "I have read and understand this notice" and taps **I acknowledge**. It's saved on the device; bump `ACK_KEY` in `components/CarpoolNotice.tsx` when the notice wording changes so everyone acknowledges the new text.
- **See who you're riding with**: every photo and name on a ride opens that person's profile. Every ride card on the board shows who's in the car ("In the car with Nia: Zoe, Sam"), with "up only" or "down only" on one-way seats, so you can see who you'd be riding with before you call shotgun. Your Rides lists everyone on each leg under **Who's in the car**.
- **Account menu**: the account button opens a menu that floats over the page (nothing underneath moves). It has your profile, with **Account settings** under it, **Get verified to drive** only until you're verified, and Sign out.
- **Ride board, in two steps**: the Mountains tab (`components/MountainsHome.tsx`) has a **mountain search bar** with a sort button inside it, a **calendar** button for the day, and a **ski pass** button (Any pass, Ikon, Epic, Indy, Mountain Collective, Not on a big pass; remembered on the device). Below are swipeable rows ranking every mountain: **Most popular** (most rides that day), **Most snow** (that day's forecast, or the next 7 days) and **Least traffic** (live drive time with traffic from your location; see "Live drive times" below). The sort button (Shortest ride, Soonest ride, Most rides) adds a sorted row on top. Mountains with no rides that day stay in the rows, greyed out, with their numbers. Then your next 3 rides. Picking a mountain opens its page, which is where the ride sorting is: ticket cards with departure time, pickup spot, gas money, gear space, a seat map and that day's forecast.
  - **Mountain picker**: search by name or region, and tabs for **All**, **Ikon**, **Epic**, **Indy**, **Mountain Collective** and **Other** (on none of them). Mountains with rides come first, busiest first, each with its passes, drive time, new snow, next ride, ride count and open seats. Mountains with no rides are listed after them. A link with `?pass=ikon` opens the Mountains tab filtered to that pass. **Change ▾** on a mountain's page opens the picker to switch mountains.
  - **Sorting on the mountain page (built for 100+ rides)**: the day is a **calendar dropdown** (with Today, Tomorrow and Saturday shortcuts, and each day's ride count on the calendar). A **Sort** dropdown orders rides by **departure time** (earliest or latest first), most open seats or lowest gas. "Open seats only", "↑ Rides up" and "↓ Rides down" sit under it. On "All upcoming", rides are grouped under day headings, and long lists load 20 at a time.
  - **Passes**: each mountain's page says which passes work there and any day limits (Aspen's 7 shared Ikon days, Telluride's 7 Epic days, Epic Local's 10 days at Vail and Beaver Creek). The list is in `packages/app/lib/passes.ts`, for the 2026–27 season. Update it each spring when the new passes go on sale.
- **Round trip or one way**: drivers post a **round trip** (up in the morning, a set time and meeting spot for the ride back), **one way up**, or **one way down**. One-way trips have half the legal gas cap. The mountain page filters by **↑ Rides up** and **↓ Rides down**.
- **Call shotgun**: on a round trip, pick **Round trip**, **Just the ride up** or **Just the ride down** (a one-way seat pays half the gas, rounded down). Before the seat is saved, Colorado's carpool notice pops up with what you're booking and an **Acknowledge and book** button (or Cancel). Booking only one way brings up **“Have a ride back from the mountain?”** with **Confirm one way**, **Make it a round trip** and **Find a ride back** (which opens that mountain's rides down the same day). Booking only the ride down asks “Have a ride up to the mountain?”. People can combine one ride up and a different ride down on the same day, but never two seats on the same leg. Bail on a seat any time. Drivers see who's riding, can remove riders and can cancel the ride.
- **Ride requests (the driver can veto)**: booking sends the driver a request instead of a final seat.
  - The driver gets a push: **“New ride request · Sam wants a round-trip seat to Vail on Sat, Jan 10. Confirm or deny by 4:30 AM.”** Requests show at the top of Your Rides (**A rider wants in**) with the rider's photo, passenger rating, what they asked for, and **Confirm** / **Deny**. The Rides tab shows a count, and the driver's own ride card on the board says “1 request waiting on you”.
  - The rider hears back either way: **“You're in!”** (with the meeting spot and time) or **“Request declined”**, which opens that mountain's rides for the same day. A declined rider can't ask for that ride again.
  - While waiting, the seat is held: it counts toward the car's seats and the one-ride-a-day rule, shows as a dashed seat on the card, and Your Rides lists it under **Waiting on the driver** with **Cancel request**. The ride chat, the driver's contact, reminders and check-in open up once the driver confirms. Someone with a request still hears when the ride changes or is cancelled, but without the details, which can include the driver's new contact.
  - A request nobody answers **expires 2 hours before** the first leg it covers (Colorado's booking cutoff), the seat frees up, and the rider gets **“Request expired”**.
  - Seats booked before this change stay confirmed. Logic in `supabase/migrations/20261116000015_ride_requests.sql`.
- **Your Rides**: a tab with every trip you're driving or riding, the next leg up top with a live countdown, and a **Rides you're driving** list with **Edit ride** on each.
  - **Editing a ride**: change times, meeting spots, seats, gas, gear, contact and notes. Before anyone books, the mountain, day and trip type can change too. Once riders are booked, those stay fixed, gas money can only go down, and seats can't drop below what's booked. Riders get a **“Ride updated”** push and a line in the ride chat saying what changed (“Kit changed the ride: leaves at 7:30 AM (was 7:00 AM), gas is now $8 (was $10).”). A new time resets that leg's reminders so they go out on the new schedule. Cancelling sends **“Ride cancelled”**. Editing is also on your own ride cards on the board, and **Edit ride** is at the top of the ride-day screen.
  - **2 hours before each leg** (up and down), everyone on that leg gets a push: “Leaving in 2 hours · Up to Eldora at 7:40 AM from Williams Village. Tap for the countdown and chat.”
  - **30 minutes before**, opening the app goes straight to **Your Ride** and stays there (no tab bar) until 15 minutes after departure or until check-in is done. “Can't make it?” is always available.
  - **Ride chat**: driver and riders message each other live (Supabase Realtime), with quick replies like “On my way” and “Where are you parked?”. Only people on the ride can read it.
  - **5 minutes before**, passengers get **“Confirm your ride”** and tap “I'm here, confirm my seat”; the driver gets **“Confirm your passengers”** and marks each one **Picked up** or **No-show**.
  - The same reminders and lock-in happen again for the ride down.
- **Friends**: add people from their profile or from **Friends** (search by name or Instagram). They accept or decline. Friends show on your profile (mutual friends first on other people's), requests waiting for you show at the top of your profile, and ride cards are tagged **Your friend is driving** or **Maya is riding**.
- **Communities**: clubs (CU Freeride, CU Freeski, ...) get their own private group. The **Communities** tab shows your communities as square tiles (two across, with a count of people asking to join on ones you run), then **Popular communities** you aren't in yet. **+ Join** by the title opens **Enter community code**, the 9-character code from a club's invite (dashes and spaces don't matter); it starts open for someone with no communities.
  - **Joining:** the first person to enter a brand-new code names the community and becomes its admin. For a code that already has a name (CU Freeride and CU Freeski), the first person in becomes the admin. Everyone after that joins as a member.
  - **Community rides:** in **Post a ride**, **Post to** offers *Everyone on Lift2Lift* or any community you're in, and a community page's **+ Post a ride to …** button starts with it picked. A community ride is seen and booked only by its members (plus the driver and anyone already booked), shows on the mountain boards with a **CU Freeride · members only** tag, and follows all the usual Colorado rules. Once someone's booked, who can see it can't change.
  - **Codes are for admins:** only admins see a community's code and QR code, on its Settings tab, with **Send invite** (the share sheet on iPhone, copy on the web). Members never see it.
  - **Popular communities:** set-up communities with an admin, most members first, with **Request** (like a Facebook group). It turns into **Requested** (tap to cancel), and **Joined ✓** for ones you're in. Admins see **Requests to join** on the community page (and a count on the Communities tab) and **Approve** or **Decline**. After a decline, that person can ask again in 7 days; anyone can send up to 10 requests a day. Admins can **Hide from Popular**, so people can only join with the invite code.
  - **Community page, in tabs:** **Events** (the calendar and the day's rides), **Rides** (every upcoming members-only ride under day headings, with mountain, up/down and open-seat filters), **Members** (search by name, All/Admins/Members, 50 at a time, and **Leave community**) and, for admins, **Settings**. Admins answer **Requests to join** at the top of Members and open a member's **⋯** to make them an admin or a member, or remove them. Settings has the photo (with a move-and-zoom square crop), name and description, the invite, the club calendar and **Hide from Popular**. If the last admin leaves or deletes their account, the longest-standing member takes over.
  - **QR invites:** Settings shows the club's QR code next to its code, with **Show QR code** (full size, to hold up at a meeting), **Send invite** (the link and the code) and, on the web, **Save QR image** for a poster. The QR holds `https://www.lift2lift.net/join?code=…`. Scanning opens the Join screen: the club's name, photo and size, and a **Join** button (nothing is joined until it's tapped). Someone signed out signs in or makes an account first; the code waits on that device for up to a week and the Join screen opens once they're in (`lib/invites.ts`, `components/PendingInviteGate.tsx`). **Make a new code** changes the QR too, so printed copies stop working. The Friends screen has a second QR, **Get Lift2Lift**, that opens sign-up.
  - **Opening the iPhone app from a scan (universal links):** the app claims `/join` and `/sign-up` on lift2lift.net (`ios.associatedDomains` in `apps/mobile/app.json`), and the site answers `/.well-known/apple-app-site-association` once `APPLE_TEAM_ID` (the 10-character Apple Developer Team ID) is set where the site is hosted. Until it's set, and for anyone without the app, a scan opens the website.
  - **Codes:** the first 50 ship in `supabase/migrations/20261114000013_communities.sql` as bcrypt hashes only (cost 12, about 0.2 seconds per guess), so the codes themselves aren't in this repo and can't be recovered from it by trying every code. The list of codes is kept outside the repo. Ten wrong codes in an hour locks code entry for that person for the hour.
- **Private contact**: a driver's phone number or handle is only visible to the driver and to riders whose seat the driver confirmed.
- **Community events**: a community's page opens on its events calendar. Admins add, edit and cancel events (a time, a place, optionally a mountain, one day or several). Members say they're in, see who else is going, and can find or offer a ride to an event: **Offer a ride** opens Post with the community, day and event chosen, and **For event** on Post lets a driver pick or change the event. Ride cards show the event as a tag, and the Communities tab shows each community's next event.
  - **Club calendar:** under Members, admins tap **Connect Google Calendar**, sign in with Google and pick one of their calendars (or paste an Outlook or iCloud ICS link instead). Its events show up on the club calendar and stay in sync. Lift2Lift only reads the calendar. If the admin who connected Google stops being an admin, leaves or deletes their account, the Google calendar is disconnected and its token deleted.
- **Post a ride**: tap-to-pick mountain, day (calendar, up to 60 days out, with days you already have a ride faded), time, pickup spot, seats, gas and gear, with the forecast for the chosen day.
- **Profiles**: the first time someone posts a ride or calls shotgun, a pop-up starts profile setup:
  1. **Photo**: scan their license and take a live selfie (Stripe Identity). The selfie is matched to the license photo and becomes their profile photo. People can't upload their own profile photo, so every photo is verified.
  2. **About you**: name, gender (shown as a ring around the photo: blue for men, pink for women, neutral for nonbinary or "prefer not to say"), ski or snowboard, home mountain, year and major, hometown, bio, Instagram, and four optional quick prompts.
  3. **Interests**: Instagram-style chip picker in four groups, at least 3 and up to 12.

  Profile pages follow CorePower's teacher pages: big photo, name and home mountain, Instagram link, stats, upcoming rides, About, Q&A, interests and verified badges. Tap any driver or rider on a ride card to open theirs.
- **Ratings and reviews (Airbnb-style)**: after a ride leaves, a "How was …?" card on the board asks each passenger to rate:
  - **the driver**, with two scores: **Driving** (safe, ready for conditions, on time) and **Experience** (friendly, easy to coordinate with, good company)
  - **each fellow passenger**: **Experience**

  Ratings are half stars from 0.5 to 5. Tap a star (the left half gives a half star), slide across the row, or use the arrow keys. Text is optional. Reviews open when the ride leaves, close after 14 days, are one per person per ride, and can't be edited. Profiles show averages split by **as a driver** and **as a passenger**, with filterable reviews. Ride cards show the driver's driving rating.
- **Driver verification**: the first time someone taps **Post a ride**, a pop-up sends them to **Account → Driver verification** for two steps:
  1. **ID check with a selfie** (Stripe Identity): scan the license, take a live selfie, and Stripe confirms the license is real and the face matches its photo. Lift2Lift never receives the selfie or face scan, and the server asks Stripe to delete the images right after a successful check.
  2. **Insurance card photo**, stored privately.

  Once both are done they can host right away, and riders see **“ID verified · insurance on file”**.
- **Account settings**: name, CU email status, driver verification, blocked people, terms, privacy policy, contact support, sign out, and **Delete account** (type DELETE, then confirm). Deleting removes the auth user, which cascades to every table, and the `delete-account` edge function also removes the person's photos and driver documents.
- **Safety (App Review 1.2)**: sign-up requires agreeing to the Terms and community guidelines, which have zero tolerance for abuse. Anyone can **report** a profile, a chat message or a review (`report_content`, stored in `reports` with a copy of the text) and **block** a person. Blocking hides each person from the other: rides, profile, chat, reviews, search and friends. It also ends any friendship and stops them booking the same ride. Chat messages, reviews and profile text containing a word in `blocked_terms` are rejected. Reports go to the `reports` table: set up a database webhook so a person sees each one within 24 hours (see `docs/app-store-submission.md`).
- **Privacy and cookies policy and terms**: `/privacy` and `/terms`, on the web and in the app, open signed in or out. The privacy and cookies policy is part of the terms, so `/terms` prints it in full after the terms; `/privacy` shows it on its own for the App Store and Google. No advertising, analytics or tracking cookies: the website sets no cookies of its own, and the only things kept on a device are the sign-in session and a few settings. The text lives in `packages/app/lib/legal.ts`.
- **Colorado carpool rules**: built in and enforced by the database (see below).
- **Snow**: the biggest snow days this week, plus a 7-day grid for every Colorado ski area, sortable by drive time or total snow. Tap a mountain to see rides there.

## Colorado carpool law

Lift2Lift is built to qualify as a **carpooling service internet application** under [C.R.S. 43-1-127](https://colorado.public.law/statutes/crs_43-1-127). Under that law it isn't a transportation network company (Uber/Lyft), which would need PUC licensing, background checks and medical exams for drivers. These limits are enforced in the database, so no client can get around them, and the app explains them before anyone hits an error:

| Rule (C.R.S. 43-1-127) | How Lift2Lift enforces it |
| --- | --- |
| Driver is paid no more than miles driven × the IRS business rate | Each mountain has a round-trip mileage from Boulder. `gas per rider × seats` can't exceed `round-trip miles × IRS rate` (72.5¢ in 2026). Example: Eldora is 42 mi, so the cap is $30, or $7 each with 4 seats. The post form only offers allowed amounts |
| Each rider pays an equal share | One gas price per ride, the same for every rider |
| No more than 6 passengers | `seats_total` is 1–6 |
| One trip per driver per day | One ride per **person** per day, driving or riding (Mountain Time), with a lock so two requests at once can't both get through |
| Reservations at least 2 hours ahead | Rides must leave 2+ hours after posting, and seats close 2 hours before departure |
| Disclaimer displayed conspicuously (§ 1(c)) | The exact statutory wording, shown on sign-up, on the post form, and in a pop-up before every booking that the rider has to clear with **Acknowledge and book**. The database won't create a seat without that acknowledgment and records when it happened (`ride_seats.notice_ack_at`). Wording in `packages/app/lib/rules.ts` |
| Trips 23+ miles, or to or from a ski area | Every destination is a ski area |

### Before launch

- [ ] **App Store**: follow `docs/app-store-submission.md` (support email, EAS project, demo accounts, report alerts, App Privacy answers, review notes).

- [ ] **Register with CDOT.** The law requires carpool apps to register with the Colorado Department of Transportation every year. Ask CDOT how to register.
- [ ] **Check the mileages.** `round_trip_miles` in `supabase/migrations/…_colorado_carpool_rules.sql` (and `packages/app/lib/resorts.ts`) are conservative estimates from Boulder. Confirm them with a mapping tool.
- [ ] **Confirm the disclaimer wording** in `packages/app/lib/rules.ts` against the official text of C.R.S. 43-1-127(1)(c).
- [ ] **Each January**, add the new IRS rate to the `mileage_rates` table (a new migration) and to `MILEAGE_CENTS` in `rules.ts`.
- [ ] **Talk to a lawyer** about terms of service and keeping Lift2Lift not-for-profit. CU's [Entrepreneurial Law Clinic](https://www.colorado.edu/law/academics/clinics/entrepreneurial-law-clinic) helps student startups for free.

## ID check with a selfie (Stripe Identity)

Each check costs **$1.50**, and **the first 50 are free**. Stripe runs the license scan, the live selfie and the face match on its own hosted page, so it works the same on the website and the iPhone app (no native SDK, and it works in Expo Go).

```
App ── identity-start ──▶ Stripe hosted page (license + selfie) ──▶ identity-webhook ──▶ driver_verifications
```

**Set up (about 15 minutes):**

1. Create a Stripe account and turn on **Identity** (Dashboard → Identity). Use **test mode** while building: test mode never charges, and Stripe's test page lets you pick "verified" or a failure.
2. Copy `supabase/functions/.env.example` to `supabase/functions/.env` and add your `sk_test_…` key.
3. Run the functions locally: `npx supabase functions serve --env-file supabase/functions/.env`
4. Forward Stripe events: `stripe listen --events identity.verification_session.verified,identity.verification_session.requires_input,identity.verification_session.processing,identity.verification_session.canceled --forward-to http://127.0.0.1:54321/functions/v1/identity-webhook`. Put the `whsec_…` it prints in `.env`.

**Going live:**

1. `npx supabase functions deploy identity-start identity-webhook`
2. `npx supabase secrets set --env-file supabase/functions/.env`, using live keys, your real `SITE_URL` and `ALLOWED_ORIGINS`.
3. In Stripe → Developers → Webhooks, add `https://vpkxesucfaofwazqgpni.supabase.co/functions/v1/identity-webhook` with the four `identity.verification_session.*` events, and set its signing secret as `STRIPE_IDENTITY_WEBHOOK_SECRET`.
4. Publish the biometric policy (`docs/biometric-privacy-policy.md`, a draft for a lawyer to review) on the website.

**Privacy by design:** Lift2Lift stores only the result, Stripe's reason code when a check fails, the name on the license and the consent date. With `REDACT_AFTER_CHECK=true` (the default), the webhook asks Stripe to delete the license images and selfie as soon as a check passes.

## Reviewing drivers

A verified ID plus an insurance photo lets a driver host immediately ("submitted"). To spot-check:

1. **Table editor → driver_verifications**: compare `id_first_name` / `id_last_name` (from the license) with the account name in `profiles`.
2. **Storage → driver-docs**: each driver's folder holds `insurance.*`. Check the name and policy dates.
3. Set `status` to `approved`, or to `rejected` with a `review_note` (for example "Insurance card is expired."), and set `reviewed_at` to now. A rejected driver loses the badge and can't post new rides until they upload a new photo or redo the ID check.

## Run it locally

You need Node 20+, Docker Desktop (running), and Xcode for the iOS Simulator.

```bash
npm install
npx expo install --fix --cwd apps/mobile   # lines Expo packages up with SDK 54

npm run db:start          # starts local Supabase in Docker, applies migrations + seed
```

`db:start` prints an **API URL** (`http://127.0.0.1:54321`) and an **anon key**. Put them in the two env files:

```bash
cp apps/web/.env.local.example apps/web/.env.local     # paste the anon key
cp apps/mobile/.env.example     apps/mobile/.env        # paste the anon key
```

Then:

```bash
npm run web      # http://localhost:3000
npm run ios      # opens the iOS Simulator
```

Sign in with a demo account, or create your own with any .edu address (locally, the code lands in the local inbox, so the address doesn't need to be real). The demo accounts use `@lift2lift.test`, which only the local seed allows:

| Email | Password | Has |
| --- | --- | --- |
| driver@lift2lift.test | password123 | 3 sample rides posted, driver verification approved |
| rider@lift2lift.test | password123 | a seat on the A-Basin ride |

Both demo accounts are in the CU Freeride community (the driver is its admin) with three sample events.

When you sign up locally, the confirmation code goes to the local inbox at **http://127.0.0.1:54324**, not your real email. Supabase Studio, a database browser, runs at **http://127.0.0.1:54323**.

`npm run db:reset` wipes the local database and rebuilds it from the migrations and seed.

### On a real iPhone

Install **Expo Go**, run `npm run mobile` and scan the QR code. Your phone can't reach `127.0.0.1` on your Mac, so in `apps/mobile/.env` set `EXPO_PUBLIC_SUPABASE_URL` to your Mac's Wi-Fi address (for example `http://192.168.1.20:54321`).

## Ship it

**Database → hosted lift2lift project**

```bash
npx supabase login
npm run db:link     # links to project ref vpkxesucfaofwazqgpni
npm run db:push     # applies supabase/migrations to the hosted database
```

`db push` never runs `seed.sql`, so demo accounts stay local. In the Supabase dashboard for lift2lift:

1. **Authentication → Email Templates**: paste `supabase/templates/confirmation.html` into **Confirm signup** and `recovery.html` into **Reset Password**. The app asks for the code (`{{ .Token }}`), not a link.
2. **Authentication → Emails → SMTP**: add a real email provider (Resend, Postmark). The built-in sender only allows a few emails an hour.
3. **Project Settings → API Keys**: copy the anon / publishable key into each app's env, with URL `https://vpkxesucfaofwazqgpni.supabase.co`.

**Live drive times (Least traffic row)**

The Mountains tab asks for location and calls `supabase/functions/drive-times`, which asks Mapbox's Matrix API (driving-traffic) for the drive to all 26 mountains: 26 billable elements per lookup, with 100,000 free a month. The app reuses a result for 10 minutes. The location is rounded to about 1 km and never stored.

```bash
npx supabase secrets set MAPBOX_TOKEN=pk....   # account.mapbox.com → Tokens
npx supabase functions deploy drive-times
```

**Pickup spots, address search and route miles (gas cap)**

Posting a ride picks the pickup (or, for a ride down, the drop-off) from the person's school spots and general spots (`my_pickup_spots()`), or from an address search through `supabase/functions/place-search` (Mapbox Search Box; one billed session per search). A searched place's coordinates and name stay on the server (`searched_places`, one hour); the app only gets its id. The app then calls `supabase/functions/route-quote` with the spot's or the place's id (never coordinates), which asks Mapbox Directions for the driving miles between that point and the mountain and saves a quote for an hour (a new quote replaces the person's unused one). The ride sends the quote's id, and the database copies the miles and the spot's name onto the ride, deletes the quote (so no coordinates stay with the ride) and caps gas money at those miles times the IRS rate. Each quote is one Directions request (100,000 free a month). Each person gets at most 200 `place-search` and 60 `route-quote` calls an hour (`edge_calls`). `purge_stale_locations()` deletes everyone's quotes, searched places and call logs older than a day; both functions and `send-ride-reminders` (every minute) call it. Both use the same `MAPBOX_TOKEN`:

```bash
npx supabase functions deploy place-search route-quote
```

Deploy the migration and both functions before (or with) the app build that uses them. Rides posted by older builds have no miles and keep the cap from `resorts.round_trip_miles` (miles from Boulder).

Without the token, or if someone declines location, the row falls back to typical drive times from Boulder. `expo-location` is a native module, so the iPhone app needs a new EAS build for the location prompt (it works in Expo Go as is).

**Ride reminders (push notifications)**

The reminders are sent by `supabase/functions/send-ride-reminders`, run every minute. It calls `claim_due_notifications()`, which returns each due reminder once (so a cancelled seat or ride never gets one), and sends them through Expo's push service.

```bash
npx supabase secrets set CRON_SECRET=$(openssl rand -hex 24) EXPO_ACCESS_TOKEN=...   # token from expo.dev → Access tokens
npx supabase functions deploy send-ride-reminders --no-verify-jwt
```

Then in the SQL editor (enable the **pg_cron** and **pg_net** extensions first):

```sql
select cron.schedule('send-ride-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://vpkxesucfaofwazqgpni.supabase.co/functions/v1/send-ride-reminders',
    headers := jsonb_build_object('Authorization', 'Bearer <your CRON_SECRET>')
  );
$$);
```

**Club calendars**

Club admins paste the ICS link of their Google, Outlook or iCloud calendar, and `supabase/functions/sync-community-calendars` copies its events into the club's events. It runs every 15 minutes and when an admin taps Sync now. The server fetches whatever link an admin pastes, so only calendar hosts are allowed: `calendar.google.com`, `outlook.office365.com`, `outlook.office.com`, `outlook.live.com` and `*.icloud.com`, over https only. Any other host is refused, redirects are checked the same way, and a download stops after 10 seconds or 2 MB. If a feed fails (or is too large to read in full), the events already stored stay and the admin sees one plain line. Each cron run claims up to 20 clubs with `claim_calendars_to_sync`, least recently attempted first (never-attempted links before all others), and stamps them as attempted. It stops starting new clubs after about 50 seconds; clubs it claimed but did not reach sort behind the rest next time, so every club takes its turn. Removing or changing the link deletes imported events that have not started, cancels the ones under way (their rides stay up as member rides) and leaves finished ones alone. All-day events are Denver calendar dates for everyone.

```bash
npx supabase functions deploy sync-community-calendars --no-verify-jwt   # uses the same CRON_SECRET as above
```

**Google Calendar sign-in** (`supabase/functions/google-calendar`, design in `docs/superpowers/specs/2026-11-18-google-calendar-oauth-design.md`): instead of pasting a link, an admin signs in with Google and picks a calendar. The refresh token is kept in Supabase Vault and is only ever read by the edge functions; the sync reads events through the Calendar API (recurring events expanded by Google) and stores them exactly like ICS events. Set up once:

1. In [Google Cloud console](https://console.cloud.google.com/): create a project, enable the **Google Calendar API**, and set up the **OAuth consent screen** (app name Lift2Lift, support email, the `/privacy` link). Add the scopes `.../auth/calendar.calendarlist.readonly` and `.../auth/calendar.events.readonly`.
2. **Credentials → Create OAuth client ID → Web application.** Authorized redirect URIs: `https://vpkxesucfaofwazqgpni.supabase.co/functions/v1/google-calendar`, and `http://127.0.0.1:54321/functions/v1/google-calendar` for local work.
3. Set the secrets and deploy:

```bash
npx supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REDIRECT_URI=https://vpkxesucfaofwazqgpni.supabase.co/functions/v1/google-calendar
```

```bash
npx supabase functions deploy google-calendar --no-verify-jwt
```

```bash
npx supabase functions deploy sync-community-calendars --no-verify-jwt
```

`ALLOWED_ORIGINS` (already set for the other functions) also decides which web pages Google may send people back to. Locally, put the same three values in `supabase/functions/.env` and run `npx supabase functions serve --env-file supabase/functions/.env`.

While the consent screen is in **Testing**, only the test users you list can sign in, and Google ends their access after 7 days (the card then says "Google Calendar access ended. Connect it again." with **Sign in again**). The two calendar scopes are "sensitive", so before any club can use it, submit the app for Google's verification (privacy policy, a short demo video of the sign-in; it takes days to weeks). Until then, admins can still paste the Google calendar's secret iCal link.

```sql
select cron.schedule('sync-community-calendars', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://vpkxesucfaofwazqgpni.supabase.co/functions/v1/sync-community-calendars',
    headers := jsonb_build_object('Authorization', 'Bearer <your CRON_SECRET>')
  );
$$);
```

The iPhone app asks to allow notifications the first time someone has a booked ride. Pushes need a real device and an EAS build with a push key (`eas credentials`); they don't arrive in the iOS Simulator.

**Lock-screen countdown**: a regular push shows a fixed message (“Leaving in 2 hours … at 7:40 AM”). A countdown that ticks on the lock screen is an iOS **Live Activity**, which needs a native widget extension (for example with `expo-apple-targets`) and a development build, so it won't run in Expo Go. The countdown inside the app works today. Live Activities are the next step if you want it on the lock screen too.

**Website**: deploy `apps/web` to Vercel (root directory `apps/web`) and add the two `NEXT_PUBLIC_` env vars.

**iPhone**: `npm i -g eas-cli`, then from `apps/mobile`: `eas build -p ios` and `eas submit -p ios`. This needs an Apple Developer account ($99/year).

## Database design

| Table / function | Purpose | Who can do what |
| --- | --- | --- |
| `profiles` | Name for each account, created on sign-up by a trigger | Signed-in users read; you edit your own |
| `resorts` | 26 Colorado ski areas with coordinates, drive time and round-trip miles | Anyone reads |
| `mileage_rates` | IRS business mileage rate by year | Anyone reads |
| `gas_cap_dollars(resort, depart_at)` | The legal gas cap for a trip | Anyone |
| `rides` | A posted trip. A trigger enforces the gas cap, 6 seats, 2-hour lead time and one ride per person per day | Signed-in users read (except `contact`); drivers create, edit and cancel their own |
| `ride_seats` | Who has a seat on which ride. `status` is `pending` (a request) or `confirmed` | Signed-in users read; riders leave or cancel a request, drivers remove riders |
| `claim_seat(ride, legs)` | The only way to ask for a seat (`legs`: both, to or from on round trips). Makes a pending request and queues the driver's push. Locks the ride row, so two people can't grab the last seat on a leg. Also enforces a finished profile, the 2-hour booking window, one seat per leg per day and no asking again after a denial | Signed-in users |
| `respond_seat_request(ride, rider, confirm)` | The driver confirms or denies a request; the rider gets a push either way | The ride's driver |
| `push_outbox` / `ride_seat_denials` | Request pushes waiting to go out; who a driver turned down | Nobody directly (database functions only) |
| `ride_contact(ride)` | Returns the driver's contact to the driver and seated riders only | Signed-in users |
| `ride_board` view | Upcoming rides with driver name, trip type, return time and spot, seats taken per leg, riders and their legs, gas cap and the driver's verified badge | Signed-in users |
| `rides.trip_type` / `return_at` / `return_meet` | round_trip, to_mountain or from_mountain; round trips have a return time 30 min–20 h after leaving | Drivers set; can't change trip type once seats are booked |
| `my_trips()` | Your Rides: each trip I drive or ride, with my legs, the driver, passengers and their legs, contact and check-ins | Signed-in users (own trips only) |
| `ride_messages` | Ride chat, in the Realtime publication | Only the driver and riders on that ride read and post |
| `ride_checkins` / `confirm_my_seat()` / `confirm_passenger()` | Per leg: rider says they're here, driver marks picked up or no-show. Opens 30 minutes before the leg | Riders confirm themselves; drivers mark their passengers |
| `push_tokens` / `register_push_token()` | Expo push tokens per device | Each person registers their own |
| `claim_due_notifications()` | Expires unanswered requests, then returns 2-hour and 5-minute reminders that are due, “Ride updated” / “Ride cancelled” pushes, and request pushes (new request, confirmed, declined, expired), each once | `send-ride-reminders` edge function only |
| `ride_messages.kind` | `chat`, or `update` for the line posted when the driver changes or cancels a booked ride | People can only post `chat` |
| `ride_for_edit()` / ride update rules | The edit form's data, and the rules for changing a booked ride (same mountain and day, gas only goes down, finished rides are locked) | Drivers, for their own rides |
| `friendships` | One row per pair: pending until accepted | Read your own rows; changed only through the functions below |
| `friend_request()` / `friend_respond()` / `friend_remove()` | Send (or accept theirs), accept or decline, unfriend or cancel | Signed-in users |
| `my_friends()` / `profile_friends()` / `search_people()` | Your friends and requests; a profile's friends with mutual count; find people by name or Instagram | Signed-in users |
| `allowed_email_domains` | Extra non-.edu domains that can sign up (the local test domain). `is_school_email()` accepts any well-formed .edu plus these; a trigger on `auth.users` rejects everything else | Anyone reads |
| `schools` / `school_email_domains` | Known schools (name, short name) and their email domains; a domain also matches its subdomains | Anyone reads |
| `my_school()` | The signed-in person's school `{ id, name, short_name }`, or null for a .edu we don't know | Signed-in users |
| `pickup_spots` / `my_pickup_spots()` | Pickup spots with coordinates, per school or general (`school_id` null). The function lists your school's spots, then the general ones, without coordinates | Signed-in users read |
| `route_quotes` | Driving miles from a spot to a mountain (or back), saved by `route-quote` for 60 minutes and deleted when a ride uses it; at most one unused per person | Nobody from the app (service role only) |
| `searched_places` | A place picked from address search (name and coordinates, inside Colorado), kept for an hour so `route-quote` never takes coordinates from the app | Nobody from the app (service role only) |
| `edge_calls` | One row per `place-search` / `route-quote` call, for the hourly limits | Nobody from the app (service role only) |
| `purge_stale_locations()` | Deletes route quotes, searched places and edge call logs older than a day, for everyone | Service role (the edge functions) |
| `rides.one_way_miles` / `drop_off` / `route_quote_id` | Miles from the ride's quote (sets the gas cap; null on rides from older builds, which keep the Boulder miles), the drop-off spot, and the write-only quote id. A ride with miles needs a new quote to change its mountain, its town end or its town spot | Signed-in users read the first two; drivers send a quote id |
| `ride_gas_cap(resort, depart_at, trip_type, miles)` | The legal gas cap for a ride: miles × rate one way, twice that for a round trip; without miles, `trip_gas_cap()` as before. `ride_board.gas_cap` and `ride_for_edit()` use it | Anyone |
| `place-search` / `route-quote` edge functions | Mapbox address search (returns a place id and name, never coordinates), and the route miles quote for a pickup spot or searched place | Signed-in users (200 and 60 calls an hour) |
| `communities.school_id` | A whole-school community: no code, never in Popular, no requests, no admins at first (the team can make one in the dashboard). Confirmed emails join it automatically and move when the email changes school; leaving is allowed | As any community |
| `reviews` | One per reviewer, per person, per ride: role, driving (drivers only), experience, optional text | Signed-in users read; written only through `submit_review()` |
| `submit_review()` | Checks the reviewer was a passenger, the ride has left and is under 14 days old, the reviewee was on it, and the ratings are half stars | Signed-in users |
| `reviews_to_write()` / `rating_summary()` / `reviews_for()` | Pending reviews, averages by role, recent reviews with reviewer info | Signed-in users |
| `driver_verifications` | Per driver: ID check result (from Stripe), name on license, consent date, insurance photo, overall status (incomplete, submitted, approved, rejected) | Drivers read their own; only the team and the webhook write |
| `driver-docs` storage bucket | Private insurance photos at `<user id>/insurance.*` | Each driver uploads and sees only their own |
| `driver_verification_status()` | Checks what's done, updates and returns the status | Signed-in users |
| `give_biometric_consent()` | Records consent before the selfie check | Signed-in users |
| `apply_identity_result()` / `set_identity_session()` | Save Stripe results. Ignores events from old sessions and never downgrades a finished check | Edge functions only (service role) |
| `identity-start` edge function | Starts or resumes a Stripe check (license only, live capture, matching selfie) | Signed-in users |
| `identity-webhook` edge function | Verifies Stripe's signature, saves the result, redacts images | Stripe |
| `community_google_accounts` / `google_oauth_states` | A club's Google sign-in (email, Vault id of the refresh token) and one-time sign-in states | Edge functions only (service role) |
| `google-calendar` edge function | Google sign-in for a club calendar: start, Google's redirect back, list calendars, pick one, disconnect | Club admins; Google for the redirect |

The rules are tested in `supabase/tests/`. `policies_test.sql` covers sign-up, seat limits, contact privacy and blocking edits to other people's rides. `colorado_rules_test.sql` covers gas caps, 6 seats, one ride per person per day, the 2-hour window, and cancelling to free up a day. `verification_test.sql` covers the school email rule (including look-alike domains), consent, photo privacy, face mismatch then retry, stale Stripe events, no self-approval, rejection and resubmission. `trips_test.sql` covers round-trip and one-way gas caps, booking legs (one up plus a different one down is fine, two on the same leg isn't), per-leg seat limits, chat privacy, check-in windows and permissions, and that each reminder is sent once. `friends_test.sql` covers requests, accepting by asking back, declining, unfriending, mutual friends, privacy and search (wildcards are taken literally). `ride_edits_test.sql` covers what can change once riders are booked, the chat update lines, update and cancel pushes, reminder resets and locking finished rides. `safety_test.sql` covers blocking (hidden chat, search and friends; no booking together; the blocked person can't see who blocked them), reports, the word filter (whole words only) and that deleting an account removes everything linked to it. `carpool_notice_test.sql` covers that no seat can be booked without acknowledging the Colorado carpool notice (not by default, `false` or `null`, and not by calling the rules directly) and that the seat keeps when it was acknowledged. `communities_test.sql` covers the 50 shipped codes (hashes only), joining with messy codes, setting up a new code, admin on first entry, members-only rides (hidden from the board, the rides table, seats and profiles; no posting or booking by outsiders), keeping a booked ride visible after leaving, locking who can see a ride once booked, admin tools, new codes killing the old one, the wrong-code limit, and handing admin on when the last admin leaves or deletes their account. `community_requests_test.sql` covers codes only for admins, what Popular shows (no admin-less or unset communities, never codes), asking, cancelling, approving and declining (admins only), the 7-day wait after a decline, hiding from Popular, the daily request limit, hiding blocked requesters, and joining by code clearing a request. `ride_requests_test.sql` covers requests holding seats without showing the rider in the car, no contact or chat until confirmed, only the driver answering, denials freeing the seat and blocking a second ask, the push wording and links for each step (sent once, dropped if the rider cancels first, no spam from cancel-and-ask-again), blocks stopping a confirm, ride changes reaching pending riders, and requests expiring 2 hours out. `community_events_test.sql` covers admin-only events, members-only reading, RSVPs (not for outsiders or finished events, and dropped when you leave), club-calendar events that can't be changed here, cancelling, Denver day edges and multi-day events, hiding blocked people from the going list and the next event on your communities. `community_calendars_test.sql` covers the calendar link check (look-alike hosts, ports, logins), admin-only link reading and setting, `webcal://` rewriting, service-role-only syncing, imported events updating in place (RSVPs and ride links kept or released), missing events being cancelled and returning, bad events being skipped, manual events never being touched, removing the link cancelling an imported event under way and releasing its rides, and cron claims rotating through clubs (least recently attempted first, service role only). `google_calendar_test.sql` covers one-time sign-in states (admins only, used once, 10 minutes), the token living only in Vault and never in what the card reads, picking a Google calendar replacing an ICS link and its events, sync keys ignoring a stale fetch, signing in again with the same account (token swapped, calendar kept) or another one (calendar dropped), disconnecting, and the connection going when the admin who made it steps down, deletes their account or the club is deleted. `community_photos_test.sql` covers admin-only photo uploads (only `photo-<number>.<ext>` in the community's own folder), refusing a path that wasn't uploaded, handing back the old path on replace, the photo on all three community views, outsiders reading but not deleting, and removing the photo. `schools_and_route_miles_test.sql` covers any .edu signing up (subdomains too, look-alikes and malformed domains rejected, the test domain still working), `my_school()` for known, subdomain and unknown schools, pickup spot order and visibility, the school on profile pages, quotes, searched places and call logs being unreadable and unwritable from the app (and the purge only running as the service role, deleting day-old rows for everyone and keeping fresh ones), a quoted ride getting its miles and spot name (and the quote being deleted), someone else's, expired, other-mountain and other-end quotes being refused, the round-trip and one-way caps from quote miles (and the Colorado error over them), rides without a quote keeping the Boulder cap, quoted rides needing a new quote to change mountain, town end or spot, and school communities (joining on confirm, moving on an email change, leaving sticking, no codes, Popular, requests or listing, and no admin handed to a random member). `community_invites_test.sql` covers invite previews (never joining, never returning the code, signed-in only, wrong codes counting toward the same hourly limit as joining), the paged members list (admins first, paging, name search with wildcards taken literally, the role filter, members only) and the community page with and without its members list. `security_fixes_test.sql` covers cancelled rides being final (no cancelling and editing at once, no un-cancelling, no edits after), finished rides keeping their reviews (no deleting, cancelling or removing riders after the ride leaves, no deleting a booked ride), blocking hiding profiles, profile pages, seats and a blocked driver's rides both ways (except on a ride you drive or ride), and only the database running the code hash. To run them against plain Postgres:

```bash
psql "$DB" -f supabase/tests/supabase_stub.sql $(for f in supabase/migrations/*.sql; do printf -- "-f %s " "$f"; done) \
  -f supabase/seed.sql -f supabase/tests/helpers.sql \
  -f supabase/tests/policies_test.sql -f supabase/tests/colorado_rules_test.sql -f supabase/tests/verification_test.sql \
  -f supabase/tests/reviews_test.sql -f supabase/tests/trips_test.sql \
  -f supabase/tests/friends_test.sql -f supabase/tests/ride_edits_test.sql -f supabase/tests/safety_test.sql \
  -f supabase/tests/carpool_notice_test.sql -f supabase/tests/communities_test.sql \
  -f supabase/tests/community_requests_test.sql -f supabase/tests/ride_requests_test.sql \
  -f supabase/tests/community_events_test.sql -f supabase/tests/community_calendars_test.sql \
  -f supabase/tests/google_calendar_test.sql -f supabase/tests/community_photos_test.sql \
  -f supabase/tests/community_invites_test.sql -f supabase/tests/security_fixes_test.sql -f supabase/tests/schools_and_route_miles_test.sql
```

## Options

- **More schools**: database rows, no app update. In a new migration, insert into `schools`, `school_email_domains` and `pickup_spots`, plus a `communities` row with that `school_id` (`code_hash` null, `listed` false); see `supabase/migrations/20261129000023_colorado_schools_and_clubs.sql`, and copy its backfill so people already confirmed at that school join the new community. Ski clubs there are named code-only communities (20 of them, hashes only); the plaintext codes live outside the repo with the team. Any .edu can already sign up without a row.
- **Pickup spots**: rows in `pickup_spots` (`school_id` null for a spot everyone sees), with coordinates inside Colorado.
- **Gear options**: `packages/app/lib/config.ts`.
- **Mountains**: `packages/app/lib/resorts.ts`, and the `resorts` insert in the migration (keep both in sync).
