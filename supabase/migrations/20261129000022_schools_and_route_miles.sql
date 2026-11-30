-- Any .edu, schools, pickup spots, per-ride gas-cap miles and school communities.
-- Spec: docs/superpowers/specs/2026-11-29-schools-and-route-miles-design.md
--
-- 1. Sign-up is open to any well-formed .edu address (and its subdomains). Look-alikes such as
--    colorado.edu.evil.com are still rejected. allowed_email_domains now only holds extra non-.edu
--    domains (the local test domain).
-- 2. schools / school_email_domains map an email domain to a school. my_school() returns the signed-in
--    person's school, or null for a .edu we don't know yet.
-- 3. pickup_spots: per-school spots plus general Front Range spots (school_id null), with coordinates.
--    my_pickup_spots() lists the person's school spots first, then the general ones.
-- 4. route_quotes: the route-quote edge function asks Mapbox for the driving miles between a pickup (or
--    drop-off) point and the mountain and stores them here for an hour. A ride sends the quote's id in
--    rides.route_quote_id; a trigger copies the miles and the spot's name onto the ride, then deletes the
--    quote, so rides never keep coordinates. Nobody can read or write quotes from the app.
--    A searched address is kept server-side in searched_places (the app only gets its id), so the
--    coordinates and label behind a quote never come from the app. purge_stale_locations() deletes
--    quotes, searched places and edge_calls (per-person rate limits) older than a day, for everyone.
-- 5. The gas cap uses the ride's own miles when it has them (C.R.S. 43-1-127: no more than the driver's
--    cost). Rides without miles (posted by the App Store build already in people's hands) keep the old
--    cap from resorts.round_trip_miles. Remove that fallback once that build is gone.
-- 6. Every school gets a whole-school community: people join it when their email is confirmed, move when
--    their email changes to another school, and the code functions never touch it.
--
-- More schools: add rows to schools, school_email_domains, pickup_spots and communities (school_id set,
-- code_hash null, listed false) in a new migration. Plain inserts, like the CU Boulder rows below.

------------------------------------------------------------------------------
-- 1. Schools
------------------------------------------------------------------------------
create table public.schools (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 40),
  name text not null check (char_length(trim(name)) between 2 and 120),
  short_name text not null check (char_length(trim(short_name)) between 2 and 40),
  sort int not null default 0
);

-- A domain matches exactly or as a parent: cs.colorado.edu belongs to colorado.edu.
create table public.school_email_domains (
  domain text primary key
    check (domain = lower(domain) and domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'),
  school_id text not null references public.schools (id) on delete cascade
);

create index school_email_domains_school_idx on public.school_email_domains (school_id);

alter table public.schools enable row level security;
alter table public.school_email_domains enable row level security;
create policy "Anyone can read schools" on public.schools for select to anon, authenticated using (true);
create policy "Anyone can read school email domains" on public.school_email_domains for select to anon, authenticated using (true);
revoke all on public.schools from anon, authenticated;
revoke all on public.school_email_domains from anon, authenticated;
grant select on public.schools to anon, authenticated;
grant select on public.school_email_domains to anon, authenticated;

------------------------------------------------------------------------------
-- 2. Pickup spots. school_id null = a general spot everyone sees.
------------------------------------------------------------------------------
create table public.pickup_spots (
  id uuid primary key default gen_random_uuid(),
  school_id text references public.schools (id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  -- Colorado's bounding box: route-quote only quotes points inside it.
  lat double precision not null check (lat between 36.99 and 41.01),
  lon double precision not null check (lon between -109.07 and -102.03),
  sort int not null default 0
);

create unique index pickup_spots_label_idx on public.pickup_spots (coalesce(school_id, ''), label);

alter table public.pickup_spots enable row level security;
create policy "Signed-in users can read pickup spots" on public.pickup_spots for select to authenticated using (true);
revoke all on public.pickup_spots from anon, authenticated;
grant select on public.pickup_spots to authenticated;

------------------------------------------------------------------------------
-- 3. Route quotes: written only by the route-quote edge function (service role).
------------------------------------------------------------------------------
create table public.route_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  resort_id text not null references public.resorts (id) on delete cascade,
  trip_end text not null check (trip_end in ('pickup', 'drop_off')),
  label text not null check (char_length(trim(label)) between 1 and 80),
  lat double precision not null check (lat between 36.99 and 41.01),
  lon double precision not null check (lon between -109.07 and -102.03),
  one_way_miles numeric(6, 1) not null check (one_way_miles > 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 minutes'
);

create index route_quotes_user_idx on public.route_quotes (user_id, created_at);

alter table public.route_quotes enable row level security;
-- No policies: the app can't read or write quotes at all. The service role bypasses RLS.
revoke all on public.route_quotes from anon, authenticated;

-- A place found with address search (place-search retrieve), kept on the server so route-quote never
-- takes coordinates or a label from the app. The app only gets the id and the label back.
create table public.searched_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  lat double precision not null check (lat between 36.99 and 41.01),
  lon double precision not null check (lon between -109.07 and -102.03),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 minutes'
);

create index searched_places_user_idx on public.searched_places (user_id, created_at);
create index searched_places_created_idx on public.searched_places (created_at);
create index route_quotes_created_idx on public.route_quotes (created_at);

alter table public.searched_places enable row level security;
revoke all on public.searched_places from anon, authenticated;

-- One row per call to a metered edge function (place-search, route-quote), for per-person hourly limits.
create table public.edge_calls (
  user_id uuid not null references public.profiles (id) on delete cascade,
  fn text not null check (fn in ('place-search', 'route-quote')),
  at timestamptz not null default now()
);

create index edge_calls_user_idx on public.edge_calls (user_id, fn, at);
create index edge_calls_at_idx on public.edge_calls (at);

alter table public.edge_calls enable row level security;
revoke all on public.edge_calls from anon, authenticated;

-- Deletes location data and call logs older than a day, for everyone. The edge functions call it on
-- every request and send-ride-reminders every minute, so nobody's coordinates outlive a day even if
-- they never come back.
create function public.purge_stale_locations()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.route_quotes where created_at < now() - interval '1 day';
  delete from public.searched_places where created_at < now() - interval '1 day';
  delete from public.edge_calls where at < now() - interval '1 day';
$$;

revoke execute on function public.purge_stale_locations() from public, anon, authenticated;
grant execute on function public.purge_stale_locations() to service_role;

------------------------------------------------------------------------------
-- 4. CU Boulder, its spots and the general Front Range spots
------------------------------------------------------------------------------
insert into public.schools (id, name, short_name, sort) values
  ('cu-boulder', 'University of Colorado Boulder', 'CU Boulder', 10);

insert into public.school_email_domains (domain, school_id) values
  ('colorado.edu', 'cu-boulder');

insert into public.pickup_spots (school_id, label, lat, lon, sort) values
  ('cu-boulder', 'CU Boulder – Kittredge lot', 40.00281, -105.26407, 10),
  ('cu-boulder', 'CU Boulder – Folsom Field', 40.00920, -105.26690, 20),
  ('cu-boulder', 'CU Boulder – Williams Village', 39.99915, -105.25264, 30),
  ('cu-boulder', 'Boulder – The Hill (13th & College)', 40.00760, -105.27650, 40),
  ('cu-boulder', 'Boulder – Table Mesa Park-n-Ride', 39.98700, -105.23350, 50),
  -- General spots. The Golden one can move to the Mines school (update its school_id) when Mines is added.
  (null, 'Golden – Mines campus', 39.75100, -105.22260, 10),
  (null, 'Denver – Union Station', 39.75310, -105.00020, 20);

------------------------------------------------------------------------------
-- 5. Any .edu email
------------------------------------------------------------------------------
-- True for a single @ and a domain that is a well-formed .edu name (labels of a-z, 0-9 and inner
-- hyphens, at least one label before edu), or that equals or sits under a row in allowed_email_domains.
-- Compared literally (no LIKE), so an underscore or percent in a domain is never a wildcard.
create or replace function public.is_school_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
    and (
      d.domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+edu$'
      or exists (
        select 1 from public.allowed_email_domains a
        where d.domain = a.domain or right(d.domain, char_length(a.domain) + 1) = '.' || a.domain
      )
    ), false)
  from (select lower(split_part(p_email, '@', 2)) as domain) d;
$$;

create or replace function public.enforce_school_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or not public.is_school_email(new.email) then
    raise exception 'Lift2Lift is for college students. Sign up with your school email (it ends in .edu).' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- The school an email belongs to (longest matching domain wins), or null.
create function public.school_for_email(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.school_id
  from public.school_email_domains d
  cross join (select lower(split_part(coalesce(p_email, ''), '@', 2)) as domain) e
  where e.domain = d.domain or right(e.domain, char_length(d.domain) + 1) = '.' || d.domain
  order by char_length(d.domain) desc
  limit 1;
$$;

revoke execute on function public.school_for_email(text) from public, anon, authenticated;

-- { id, name, short_name } for the signed-in person's school, or null (unknown .edu, test domain).
create function public.my_school()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'short_name', s.short_name)
  from auth.users u
  join public.schools s on s.id = public.school_for_email(u.email)
  where u.id = auth.uid();
$$;

-- [{ id, label, school_id }]: the person's school spots first, then the general ones. No coordinates.
create function public.my_pickup_spots()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select public.school_for_email((select u.email from auth.users u where u.id = auth.uid())) as school_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'label', p.label, 'school_id', p.school_id)
                            order by (p.school_id is null), p.sort, p.label), '[]'::jsonb)
  from public.pickup_spots p, me
  where auth.uid() is not null
    and (p.school_id is null or p.school_id = me.school_id);
$$;

revoke execute on function public.my_school() from public, anon;
grant execute on function public.my_school() to authenticated;
revoke execute on function public.my_pickup_spots() from public, anon;
grant execute on function public.my_pickup_spots() to authenticated;

------------------------------------------------------------------------------
-- 6. Rides: miles, drop-off and the write-only quote id
------------------------------------------------------------------------------
alter table public.rides
  add column one_way_miles numeric(6, 1) check (one_way_miles is null or one_way_miles > 0),
  add column drop_off text not null default '' check (char_length(drop_off) <= 80),
  -- Only ever set on the way in: the quote trigger always clears it, and this check proves it.
  add column route_quote_id uuid check (route_quote_id is null);

grant select (one_way_miles, drop_off) on public.rides to authenticated;
grant insert (drop_off, route_quote_id) on public.rides to authenticated;
grant update (drop_off, route_quote_id) on public.rides to authenticated;

-- IRS cents per mile for the year of the trip (the latest year on file for future years).
create function public.mileage_cents(p_depart_at timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select m.cents_per_mile
  from public.mileage_rates m
  order by (m.year <= extract(year from p_depart_at at time zone 'America/Denver')) desc, m.year desc
  limit 1;
$$;

/**
 * Legal gas cap for a ride, in whole dollars. With miles from a route quote: one way is miles × rate,
 * a round trip twice that. Without (old app build): the Boulder-based trip_gas_cap, unchanged.
 */
create function public.ride_gas_cap(p_resort_id text, p_depart_at timestamptz, p_trip_type text, p_one_way_miles numeric)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_one_way_miles is null then public.trip_gas_cap(p_resort_id, p_depart_at, p_trip_type)
    else floor((case when p_trip_type = 'round_trip' then 2 else 1 end) * p_one_way_miles
               * public.mileage_cents(p_depart_at) / 100)::int
  end;
$$;

grant execute on function public.mileage_cents(timestamptz) to anon, authenticated;
grant execute on function public.ride_gas_cap(text, timestamptz, text, numeric) to anon, authenticated;

-- Which end of the trip is in town: the pickup on the way up (and round trips), the drop-off on the way down.
create function public.ride_town_end(p_trip_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_trip_type = 'from_mountain' then 'drop_off' else 'pickup' end;
$$;

-- Runs before every other rides trigger (before-triggers fire in name order; "rides_apply..." sorts first),
-- so the cancel lock and the ride rules see the miles and the spot name from the quote.
create function public.apply_route_quote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.route_quotes;
  v_end text := public.ride_town_end(new.trip_type);
  v_again text := case when public.ride_town_end(new.trip_type) = 'pickup'
                       then 'Pick your pickup spot again so we can work out the miles.'
                       else 'Pick your drop-off spot again so we can work out the miles.' end;
begin
  if new.route_quote_id is not null then
    select * into q from public.route_quotes where id = new.route_quote_id for update;
    -- Someone else's quote looks the same as a missing one.
    if not found or q.user_id is distinct from new.driver_id then
      raise exception 'We couldn''t find that route. %', v_again using errcode = 'P0001';
    end if;
    if q.expires_at <= now() then
      raise exception 'That route is more than an hour old. %', v_again using errcode = 'P0001';
    end if;
    if q.resort_id is distinct from new.resort_id then
      raise exception 'That route goes to a different mountain. %', v_again using errcode = 'P0001';
    end if;
    if q.trip_end is distinct from v_end then
      raise exception 'That route is for the other end of the trip. %', v_again using errcode = 'P0001';
    end if;

    new.one_way_miles := q.one_way_miles;
    if v_end = 'pickup' then
      new.leave_from := q.label;
    else
      new.drop_off := q.label;
    end if;
    delete from public.route_quotes where id = q.id;
    new.route_quote_id := null;
    return new;
  end if;

  -- A ride with route miles keeps them only while the route stays the same: same mountain, same town
  -- end of the trip, same town spot.
  if tg_op = 'UPDATE' and old.one_way_miles is not null then
    if new.resort_id is distinct from old.resort_id
       or public.ride_town_end(new.trip_type) is distinct from public.ride_town_end(old.trip_type)
       or (v_end = 'pickup' and new.leave_from is distinct from old.leave_from)
       or (v_end = 'drop_off' and new.drop_off is distinct from old.drop_off) then
      raise exception '%', v_again using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.apply_route_quote() from public, anon, authenticated;

create trigger rides_apply_route_quote
  before insert or update on public.rides
  for each row execute function public.apply_route_quote();

-- The cancel lock compares these: the new columns are part of a ride's terms too.
create or replace function public.ride_terms(r public.rides)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'resort_id', r.resort_id, 'depart_at', r.depart_at, 'leave_from', r.leave_from,
    'seats_total', r.seats_total, 'gas_per_rider', r.gas_per_rider, 'gear', r.gear, 'notes', r.notes,
    'contact', r.contact, 'trip_type', r.trip_type, 'return_at', r.return_at, 'return_meet', r.return_meet,
    'drop_off', r.drop_off, 'one_way_miles', r.one_way_miles);
$$;

------------------------------------------------------------------------------
-- 7. The ride rules, the board, the edit form, Your Rides and the change lines
--    (each the latest earlier definition with only the marked changes)
------------------------------------------------------------------------------
-- Latest: 20261117000017_ride_events.sql. Change: the cap comes from ride_gas_cap (the ride's own miles
-- when it has them).
create or replace function public.enforce_ride_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap int;
  v_name text;
  v_taken int;
  v_label text;
  v_booked boolean := false;
begin
  -- Unlinking a ride from its event changes nothing else, so it skips every check.
  if tg_op = 'UPDATE' and new.event_id is null and old.event_id is not null
     and to_jsonb(new) - 'event_id' = to_jsonb(old) - 'event_id' then
    return new;
  end if;
  -- Round trips default to coming back 8 hours later (the app always sends a time).
  if new.trip_type = 'round_trip' and new.return_at is null then
    new.return_at := new.depart_at + interval '8 hours';
  elsif new.trip_type <> 'round_trip' then
    new.return_at := null;
    new.return_meet := '';
  end if;

  new.ride_date := (new.depart_at at time zone 'America/Denver')::date;

  if tg_op = 'INSERT' or new.depart_at is distinct from old.depart_at then
    if new.depart_at < now() + interval '2 hours' then
      raise exception 'Rides have to leave at least 2 hours from now so riders can book ahead.' using errcode = 'P0001';
    end if;
  end if;

  if new.cancelled_at is not null then
    return new; -- cancelling is always allowed
  end if;

  if tg_op = 'UPDATE' then
    v_booked := exists (select 1 from public.ride_seats where ride_id = new.id);

    -- Finished rides stay as they were.
    if coalesce(old.return_at, old.depart_at) < now() then
      raise exception 'This ride is over, so it can''t be edited.' using errcode = 'P0001';
    end if;

    -- A new time for the ride back still has to give people time to get there.
    if new.return_at is distinct from old.return_at and new.return_at is not null
       and new.return_at < now() + interval '30 minutes' then
      raise exception 'The ride back has to leave at least 30 minutes from now.' using errcode = 'P0001';
    end if;

    -- Once someone's booked, the mountain and the day are what they signed up
    -- for, and gas money can only go down.
    if v_booked and new.resort_id is distinct from old.resort_id then
      raise exception 'Riders already booked this trip, so the mountain can''t change. Cancel it and post a new ride instead.' using errcode = 'P0001';
    end if;
    if v_booked and new.ride_date is distinct from old.ride_date then
      raise exception 'Riders are booked for %, so the ride can''t move to another day. You can still change the time.',
        to_char(old.ride_date, 'FMDay, Mon FMDD') using errcode = 'P0001';
    end if;
    if v_booked and new.gas_per_rider > old.gas_per_rider then
      raise exception 'Riders already agreed to $% for gas. You can lower it, but not raise it.', old.gas_per_rider using errcode = 'P0001';
    end if;
  end if;

  -- Trip type can't change once someone has a seat.
  if tg_op = 'UPDATE' and new.trip_type is distinct from old.trip_type
     and exists (select 1 from public.ride_seats where ride_id = new.id) then
    raise exception 'Riders already booked this trip, so it can''t switch between one way and round trip.' using errcode = 'P0001';
  end if;

  -- Gas cap: a full car can't add up to more than the legal maximum.
  v_cap := public.ride_gas_cap(new.resort_id, new.depart_at, new.trip_type, new.one_way_miles);
  if new.gas_per_rider * new.seats_total > v_cap then
    select name into v_name from public.resorts where id = new.resort_id;
    v_label := case when new.trip_type = 'round_trip' then 'a round trip to' else 'a one-way trip to' end;
    raise exception 'Colorado caps gas money for % % at $% total. With % seat%, ask at most $% per rider.',
      v_label, v_name, v_cap, new.seats_total, case when new.seats_total = 1 then '' else 's' end, floor(v_cap / new.seats_total)
      using errcode = 'P0001';
  end if;

  -- Can't drop below the seats already claimed on either leg.
  if tg_op = 'UPDATE' then
    select greatest(
      count(*) filter (where 'to' = any (public.seat_legs(new.trip_type, s.legs))),
      count(*) filter (where 'from' = any (public.seat_legs(new.trip_type, s.legs))))
    into v_taken from public.ride_seats s where s.ride_id = new.id;
    if new.seats_total < v_taken then
      raise exception '% riders already have seats. Remove someone before lowering the seat count.', v_taken using errcode = 'P0001';
    end if;
  end if;

  -- One trip per driver per day, and no riding the same day.
  perform pg_advisory_xact_lock(hashtextextended(new.driver_id::text, 43127));

  if exists (
    select 1 from public.rides r
    where r.driver_id = new.driver_id and r.ride_date = new.ride_date
      and r.cancelled_at is null and r.id <> new.id
  ) then
    raise exception 'You already have a ride posted that day. Colorado allows one trip per driver per day.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.ride_seats s
    join public.rides r on r.id = s.ride_id
    where s.rider_id = new.driver_id and r.ride_date = new.ride_date
      and r.cancelled_at is null and r.id <> new.id
  ) then
    raise exception 'You have a seat in someone else''s car that day. It''s one ride per person per day, so bail on that seat first.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- Latest: 20261117000017_ride_events.sql. Changes: gas_cap from the ride's miles when set (same name and
-- type, so the App Store build keeps reading it), and two new columns at the end: one_way_miles, drop_off.
create or replace view public.ride_board with (security_invoker = on) as
select
  r.id,
  r.driver_id,
  p.full_name as driver_name,
  r.resort_id,
  r.depart_at,
  r.leave_from,
  r.seats_total,
  r.gas_per_rider,
  r.gear,
  r.notes,
  r.created_at,
  greatest(coalesce(s.taken_to, 0), coalesce(s.taken_from, 0)) as seats_taken,
  coalesce(s.rider_ids, '{}'::uuid[]) as rider_ids,
  coalesce(s.rider_names, '{}'::text[]) as rider_names,
  r.ride_date,
  public.ride_gas_cap(r.resort_id, r.depart_at, r.trip_type, r.one_way_miles) as gas_cap,
  public.is_verified_driver(r.driver_id) as driver_verified,
  p.avatar_path as driver_avatar_path,
  p.gender as driver_gender,
  coalesce(s.rider_avatar_paths, '{}'::text[]) as rider_avatar_paths,
  coalesce(s.rider_genders, '{}'::text[]) as rider_genders,
  rt.driving_avg as driver_driving_avg,
  rt.experience_avg as driver_experience_avg,
  coalesce(rt.review_count, 0) as driver_review_count,
  r.trip_type,
  r.return_at,
  r.return_meet,
  coalesce(s.taken_to, 0) as seats_taken_to,
  coalesce(s.taken_from, 0) as seats_taken_from,
  coalesce(s.rider_legs, '{}'::text[]) as rider_legs,
  r.community_id,
  c.name as community_name,
  coalesce(s.pending, 0) as seats_pending,
  s.my_status as my_seat_status,
  s.my_legs as my_seat_legs,
  r.event_id,
  ev.title as event_title,
  r.one_way_miles,
  r.drop_off
from public.rides r
join public.profiles p on p.id = r.driver_id
left join public.communities c on c.id = r.community_id
left join public.community_events ev on ev.id = r.event_id
left join lateral (
  select
    count(*) filter (where 'to' = any (public.seat_legs(r.trip_type, rs.legs)))::integer as taken_to,
    count(*) filter (where 'from' = any (public.seat_legs(r.trip_type, rs.legs)))::integer as taken_from,
    count(*) filter (where rs.status = 'pending')::integer as pending,
    array_agg(rs.rider_id order by rs.created_at) filter (where rs.status = 'confirmed') as rider_ids,
    array_agg(rp.full_name order by rs.created_at) filter (where rs.status = 'confirmed') as rider_names,
    array_agg(rp.avatar_path order by rs.created_at) filter (where rs.status = 'confirmed') as rider_avatar_paths,
    array_agg(rp.gender order by rs.created_at) filter (where rs.status = 'confirmed') as rider_genders,
    array_agg(rs.legs order by rs.created_at) filter (where rs.status = 'confirmed') as rider_legs,
    max(rs.status) filter (where rs.rider_id = (select auth.uid())) as my_status,
    max(rs.legs) filter (where rs.rider_id = (select auth.uid())) as my_legs
  from public.ride_seats rs
  join public.profiles rp on rp.id = rs.rider_id
  where rs.ride_id = r.id
    -- A request past its deadline is about to be cleared; don't let it hold a seat.
    and (rs.status = 'confirmed' or public.seat_request_deadline(r.trip_type, r.depart_at, r.return_at, rs.legs) > now())
) s on true
left join lateral (
  select round(avg(rv.driving_rating), 2) as driving_avg,
         round(avg(rv.experience_rating), 2) as experience_avg,
         count(*)::integer as review_count
  from public.reviews rv
  where rv.reviewee_id = r.driver_id and rv.reviewee_role = 'driver'
) rt on true
where r.cancelled_at is null and coalesce(r.return_at, r.depart_at) > now() - interval '2 hours';

-- Latest: 20261117000017_ride_events.sql. Adds drop_off, one_way_miles and the ride's gas_cap.
create or replace function public.ride_for_edit(p_ride_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'resort_id', r.resort_id, 'trip_type', r.trip_type, 'depart_at', r.depart_at, 'return_at', r.return_at,
    'return_meet', r.return_meet, 'leave_from', r.leave_from, 'seats_total', r.seats_total, 'gas_per_rider', r.gas_per_rider,
    'gear', r.gear, 'notes', r.notes, 'contact', r.contact, 'ride_date', r.ride_date, 'community_id', r.community_id, 'event_id', r.event_id,
    'drop_off', r.drop_off, 'one_way_miles', r.one_way_miles,
    'gas_cap', public.ride_gas_cap(r.resort_id, r.depart_at, r.trip_type, r.one_way_miles),
    'riders', (select count(*) from public.ride_seats s where s.ride_id = r.id),
    'seats_taken_to', (select count(*) from public.ride_seats s where s.ride_id = r.id and 'to' = any (public.seat_legs(r.trip_type, s.legs))),
    'seats_taken_from', (select count(*) from public.ride_seats s where s.ride_id = r.id and 'from' = any (public.seat_legs(r.trip_type, s.legs)))
  )
  from public.rides r
  where r.id = p_ride_id and r.driver_id = auth.uid() and r.cancelled_at is null;
$$;

-- Latest: 20261116000015_ride_requests.sql. Adds drop_off and one_way_miles to each trip.
create or replace function public.my_trips()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select r.*,
           case when r.driver_id = auth.uid() then 'driver' else 'passenger' end as my_role,
           s.legs as my_legs,
           s.status as my_status,
           case when s.status = 'pending' then public.seat_request_deadline(r.trip_type, r.depart_at, r.return_at, s.legs) end as my_expires_at
    from public.rides r
    left join public.ride_seats s on s.ride_id = r.id and s.rider_id = auth.uid()
    where r.cancelled_at is null
      and coalesce(r.return_at, r.depart_at) > now() - interval '3 hours'
      and (
        r.driver_id = auth.uid()
        or s.status = 'confirmed'
        or (s.status = 'pending' and public.seat_request_deadline(r.trip_type, r.depart_at, r.return_at, s.legs) > now())
      )
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'role', m.my_role,
    'my_legs', m.my_legs,
    'my_status', m.my_status,
    'expires_at', m.my_expires_at,
    'resort_id', m.resort_id,
    'trip_type', m.trip_type,
    'depart_at', m.depart_at,
    'return_at', m.return_at,
    'leave_from', m.leave_from,
    'return_meet', m.return_meet,
    'drop_off', m.drop_off,
    'one_way_miles', m.one_way_miles,
    'seats_total', m.seats_total,
    'gas_per_rider', m.gas_per_rider,
    'contact', case when m.my_role = 'driver' or m.my_status = 'confirmed' then m.contact else '' end,
    'driver', (select jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar_path', p.avatar_path, 'gender', p.gender)
               from public.profiles p where p.id = m.driver_id),
    'passengers', case when m.my_role = 'driver' or m.my_status = 'confirmed' then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar_path', p.avatar_path, 'gender', p.gender, 'legs', s.legs)
                       order by s.created_at)
      from public.ride_seats s join public.profiles p on p.id = s.rider_id
      where s.ride_id = m.id and s.status = 'confirmed'), '[]'::jsonb) else '[]'::jsonb end,
    'requests', case when m.my_role = 'driver' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.full_name, 'avatar_path', p.avatar_path, 'gender', p.gender, 'legs', s.legs,
               'requested_at', s.created_at,
               'expires_at', public.seat_request_deadline(m.trip_type, m.depart_at, m.return_at, s.legs),
               'rating', (select round(avg(rv.experience_rating), 1) from public.reviews rv
                          where rv.reviewee_id = p.id and rv.reviewee_role = 'passenger'),
               'review_count', (select count(*) from public.reviews rv where rv.reviewee_id = p.id and rv.reviewee_role = 'passenger'))
             order by s.created_at)
      from public.ride_seats s join public.profiles p on p.id = s.rider_id
      where s.ride_id = m.id and s.status = 'pending'
        and public.seat_request_deadline(m.trip_type, m.depart_at, m.return_at, s.legs) > now()), '[]'::jsonb) else '[]'::jsonb end,
    'checkins', case when m.my_role = 'driver' or m.my_status = 'confirmed' then coalesce((
      select jsonb_agg(jsonb_build_object('leg', c.leg, 'rider_id', c.rider_id, 'rider_confirmed_at', c.rider_confirmed_at,
                                          'driver_status', c.driver_status))
      from public.ride_checkins c where c.ride_id = m.id), '[]'::jsonb) else '[]'::jsonb end
  ) order by m.depart_at), '[]'::jsonb)
  from mine m;
$$;

-- Latest: 20261117000017_ride_events.sql. Adds a "drop-off at ..." line when the drop-off changes.
create or replace function public.announce_ride_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text;
  v_parts text[] := '{}';
  v_body text;
  fmt constant text := 'FMHH12:MI AM';
begin
  -- Unlinking a ride from its event changes nothing else, so it skips every check.
  if tg_op = 'UPDATE' and new.event_id is null and old.event_id is not null
     and to_jsonb(new) - 'event_id' = to_jsonb(old) - 'event_id' then
    return null;
  end if;
  if not exists (select 1 from public.ride_seats where ride_id = new.id) then
    return null;
  end if;

  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'Your driver') into v_first
  from public.profiles where id = new.driver_id;

  if new.cancelled_at is not null and old.cancelled_at is null then
    v_body := v_first || ' cancelled this ride.';
  elsif new.cancelled_at is null then
    if new.depart_at is distinct from old.depart_at then
      v_parts := array_append(v_parts,
        (case when new.trip_type = 'from_mountain' then 'leaves the mountain at ' else 'leaves at ' end) ||
        to_char(new.depart_at at time zone 'America/Denver', fmt) ||
        ' (was ' || to_char(old.depart_at at time zone 'America/Denver', fmt) || ')');
    end if;
    if new.return_at is distinct from old.return_at and new.return_at is not null then
      v_parts := array_append(v_parts, 'heads back at ' || to_char(new.return_at at time zone 'America/Denver', fmt) ||
        coalesce(' (was ' || to_char(old.return_at at time zone 'America/Denver', fmt) || ')', ''));
    end if;
    if new.leave_from is distinct from old.leave_from then
      v_parts := array_append(v_parts, 'meet at ' || new.leave_from);
    end if;
    if new.drop_off is distinct from old.drop_off and new.drop_off <> '' then
      v_parts := array_append(v_parts, 'drop-off at ' || new.drop_off);
    end if;
    if new.return_meet is distinct from old.return_meet and new.return_meet <> '' then
      v_parts := array_append(v_parts, 'the ride back meets at ' || new.return_meet);
    end if;
    if new.gas_per_rider is distinct from old.gas_per_rider then
      v_parts := array_append(v_parts, case when new.gas_per_rider = 0 then 'the ride is now free'
        else 'gas is now $' || new.gas_per_rider || ' (was $' || old.gas_per_rider || ')' end);
    end if;
    if new.seats_total is distinct from old.seats_total then
      v_parts := array_append(v_parts, new.seats_total || ' seat' || case when new.seats_total = 1 then '' else 's' end || ' total');
    end if;
    if new.gear is distinct from old.gear then
      v_parts := array_append(v_parts, 'gear: ' || new.gear);
    end if;
    if new.contact is distinct from old.contact then
      v_parts := array_append(v_parts, 'new contact: ' || new.contact);
    end if;
    if new.notes is distinct from old.notes then
      v_parts := array_append(v_parts, 'updated the notes');
    end if;
    if cardinality(v_parts) > 0 then
      v_body := v_first || ' changed the ride: ' || array_to_string(v_parts, ', ') || '.';
    end if;
  end if;

  if v_body is not null then
    insert into public.ride_messages (ride_id, sender_id, body, kind)
    values (new.id, new.driver_id, left(v_body, 1000), 'update');
  end if;

  -- New times: send that leg's reminders again on the new schedule.
  if new.depart_at is distinct from old.depart_at then
    delete from public.ride_notifications_sent
    where ride_id = new.id and leg = case when new.trip_type = 'from_mountain' then 'from' else 'to' end;
  end if;
  if new.return_at is distinct from old.return_at then
    delete from public.ride_notifications_sent where ride_id = new.id and leg = 'from';
  end if;
  return null;
end;
$$;


------------------------------------------------------------------------------
-- 8. School communities
------------------------------------------------------------------------------
-- A school community has no code (code_hash and code null), isn't listed in Popular and starts with no
-- admins (the team can make someone admin in the dashboard). Club communities keep their codes.
alter table public.communities alter column code_hash drop not null;
alter table public.communities add column school_id text unique references public.schools (id);
alter table public.communities
  add constraint communities_code_or_school check ((school_id is null) = (code_hash is not null)),
  add constraint communities_school_has_no_code check (school_id is null or code is null);

grant select (school_id) on public.communities to authenticated;

insert into public.communities (name, description, school_id, listed, set_up_at) values
  ('CU Boulder', 'Everyone with a confirmed CU Boulder email.', 'cu-boulder', false, now());

-- Join your school's community when your email is confirmed; move when a confirmed email changes to
-- another school. Leaving is allowed: you're only added again when your email changes.
-- Runs after on_auth_user_created (after-triggers fire in name order: "..._created" before "..._school..."),
-- so the profiles row that community_members points at already exists.
create function public.sync_school_community()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new text := case when new.email_confirmed_at is not null then public.school_for_email(new.email) end;
  v_old text;
begin
  if not exists (select 1 from public.profiles where id = new.id) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    v_old := case when old.email_confirmed_at is not null then public.school_for_email(old.email) end;
    if v_old is not distinct from v_new and new.email is not distinct from old.email then
      return null; -- nothing that matters changed (or an unconfirmed address)
    end if;
    if v_old is not null and v_old is distinct from v_new then
      delete from public.community_members m
      using public.communities c
      where c.id = m.community_id and c.school_id = v_old and m.user_id = new.id;
    end if;
  end if;

  if v_new is not null then
    insert into public.community_members (community_id, user_id, role)
    select c.id, new.id, 'member' from public.communities c where c.school_id = v_new
    on conflict do nothing;
  end if;
  return null;
end;
$$;

revoke execute on function public.sync_school_community() from public, anon, authenticated;

create trigger on_auth_user_school_community
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function public.sync_school_community();

-- Everyone already confirmed joins their school's community.
insert into public.community_members (community_id, user_id, role)
select c.id, u.id, 'member'
from auth.users u
join public.profiles p on p.id = u.id
join public.communities c on c.school_id = public.school_for_email(u.email)
where u.email_confirmed_at is not null
on conflict do nothing;

-- Code functions never match or act on a school community.
-- Latest: 20261114000013_communities.sql. Change: the lookup skips school communities.
create or replace function public.join_community(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_c public.communities;
  v_role text;
begin
  if v_uid is null then
    raise exception 'Sign in to join a community.' using errcode = '28000';
  end if;
  if char_length(v_norm) <> 9 then
    raise exception 'Community codes are 9 characters.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.community_code_attempts where user_id = v_uid and at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many wrong codes. Wait an hour and try again.' using errcode = 'P0001';
  end if;

  select * into v_c from public.communities where code_hash = public.community_code_hash(v_norm) and school_id is null for update;
  if not found then
    insert into public.community_code_attempts (user_id) values (v_uid);
    return jsonb_build_object('status', 'not_found');
  end if;

  if exists (select 1 from public.community_members where community_id = v_c.id and user_id = v_uid) then
    return jsonb_build_object('status', 'already', 'id', v_c.id, 'name', v_c.name);
  end if;

  if v_c.name is null then
    return jsonb_build_object('status', 'needs_setup');
  end if;

  -- No admin yet (a named code nobody has used, or everyone left): the first person in runs it.
  v_role := case when exists (select 1 from public.community_members where community_id = v_c.id and role = 'admin')
                 then 'member' else 'admin' end;
  insert into public.community_members (community_id, user_id, role) values (v_c.id, v_uid, v_role);
  update public.communities set code = coalesce(code, v_norm), set_up_at = coalesce(set_up_at, now()) where id = v_c.id;

  return jsonb_build_object('status', 'joined', 'id', v_c.id, 'name', v_c.name, 'role', v_role);
end;
$$;

-- Latest: 20261114000013_communities.sql. Change: the lookup skips school communities.
create or replace function public.setup_community(p_code text, p_name text, p_description text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_desc text := trim(coalesce(p_description, ''));
  v_c public.communities;
begin
  if v_uid is null then
    raise exception 'Sign in to set up a community.' using errcode = '28000';
  end if;
  if (select count(*) from public.community_code_attempts where user_id = v_uid and at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many wrong codes. Wait an hour and try again.' using errcode = 'P0001';
  end if;
  select * into v_c from public.communities where code_hash = public.community_code_hash(v_norm) and school_id is null for update;
  if not found then
    insert into public.community_code_attempts (user_id) values (v_uid);
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_c.name is not null then
    raise exception 'This community is already set up. Enter the code to join it.' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 2 and 40 then
    raise exception 'Give the community a name between 2 and 40 characters.' using errcode = 'P0001';
  end if;
  if char_length(v_desc) > 280 then
    raise exception 'Keep the description under 280 characters.' using errcode = 'P0001';
  end if;
  if public.has_blocked_term(v_name) or public.has_blocked_term(v_desc) then
    raise exception 'That includes language that isn''t allowed on Lift2Lift. Please reword it.' using errcode = 'P0001';
  end if;

  update public.communities set name = v_name, description = v_desc, code = v_norm, set_up_at = now() where id = v_c.id;
  insert into public.community_members (community_id, user_id, role) values (v_c.id, v_uid, 'admin');
  return jsonb_build_object('status', 'joined', 'id', v_c.id, 'name', v_name, 'role', 'admin');
end;
$$;

-- Latest: 20261114000013_communities.sql. Change: a school community has no code to reset.
create or replace function public.reset_community_code(p_community_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not public.is_community_admin(p_community_id) then
    raise exception 'Only the community''s admins can change the code.' using errcode = '42501';
  end if;
  if exists (select 1 from public.communities where id = p_community_id and school_id is not null) then
    raise exception 'Everyone with a confirmed school email joins this community on their own, so it has no code.' using errcode = 'P0001';
  end if;
  v_code := public.new_community_code();
  update public.communities set code_hash = public.community_code_hash(v_code), code = v_code where id = p_community_id;
  return v_code;
end;
$$;

-- Latest: 20261114000013_communities.sql. Change: a school community never hands admin to a random
-- member when its last admin leaves; it goes back to having no admins.
create or replace function public.keep_a_community_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin'
     and not exists (select 1 from public.communities where id = old.community_id and school_id is not null)
     and not exists (select 1 from public.community_members where community_id = old.community_id and role = 'admin') then
    update public.community_members set role = 'admin'
    where (community_id, user_id) = (
      select community_id, user_id from public.community_members
      where community_id = old.community_id
      order by joined_at, user_id
      limit 1
    );
  end if;
  return null;
end;
$$;

-- Latest: 20261114000014_community_requests.sql. Change: no requests to a school community.
create or replace function public.request_to_join(p_community_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.communities;
  v_req public.community_join_requests;
begin
  if v_uid is null then
    raise exception 'Sign in to ask to join.' using errcode = '28000';
  end if;
  select * into v_c from public.communities where id = p_community_id;
  if not found or v_c.name is null or not v_c.listed or v_c.school_id is not null
     or not exists (select 1 from public.community_members where community_id = v_c.id and role = 'admin') then
    raise exception 'This community isn''t taking requests. Ask a member for an invite.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.community_members where community_id = v_c.id and user_id = v_uid) then
    return 'member';
  end if;

  select * into v_req from public.community_join_requests where community_id = v_c.id and user_id = v_uid for update;
  if found and v_req.status = 'pending' then
    return 'requested';
  end if;
  if found and v_req.status = 'declined' and v_req.decided_at > now() - interval '7 days' then
    raise exception 'Your last request wasn''t approved. You can ask again after %.',
      to_char((v_req.decided_at + interval '7 days') at time zone 'America/Denver', 'FMDay, Mon FMDD') using errcode = 'P0001';
  end if;
  if (select count(*) from public.community_join_requests where user_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That''s a lot of requests for one day. Try again tomorrow.' using errcode = 'P0001';
  end if;

  insert into public.community_join_requests (community_id, user_id) values (v_c.id, v_uid)
  on conflict (community_id, user_id) do update set status = 'pending', created_at = now(), decided_at = null;
  return 'requested';
end;
$$;

-- Latest: 20261118000020_community_photos.sql. Adds school_id.
create or replace function public.my_communities()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'description', c.description,
    'photo_path', c.photo_path,
    'school_id', c.school_id,
    'code', case when m.role = 'admin' then c.code end,
    'role', m.role,
    'listed', c.listed,
    'member_count', (select count(*) from public.community_members x where x.community_id = c.id),
    'upcoming_rides', (select count(*) from public.rides r
                       where r.community_id = c.id and r.cancelled_at is null and coalesce(r.return_at, r.depart_at) > now()),
    'pending_requests', case when m.role = 'admin'
                          then (select count(*) from public.community_join_requests q where q.community_id = c.id and q.status = 'pending')
                          else 0 end,
    'next_event', (select jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'all_day', e.all_day)
                   from public.community_events e
                   where e.community_id = c.id and e.cancelled_at is null
                     and not public.event_is_over(e.starts_at, e.ends_at, e.all_day)
                   order by e.starts_at, e.id
                   limit 1)
  ) order by c.name), '[]'::jsonb)
  from public.community_members m
  join public.communities c on c.id = m.community_id
  where m.user_id = auth.uid();
$$;

-- Latest: 20261118000020_community_photos.sql. Adds school_id.
create or replace function public.community_page(p_community_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
  v_admin boolean := public.is_community_admin(p_community_id);
begin
  if not public.is_community_member(p_community_id) then
    raise exception 'You''re not in this community. Ask a member for its code.' using errcode = 'P0001';
  end if;
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'description', c.description,
    'photo_path', c.photo_path,
    'school_id', c.school_id,
    'code', case when v_admin then c.code end,
    'listed', c.listed,
    'my_role', (select role from public.community_members where community_id = c.id and user_id = auth.uid()),
    'member_count', (select count(*) from public.community_members x where x.community_id = c.id),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'avatar_path', p.avatar_path,
                                          'gender', p.gender, 'role', m.role, 'joined_at', m.joined_at)
                       order by (m.role = 'admin') desc, m.joined_at)
      from public.community_members m
      join public.profiles p on p.id = m.user_id
      where m.community_id = c.id
        and (p.id = auth.uid() or not public.is_blocked_between(auth.uid(), p.id))
    ), '[]'::jsonb),
    'requests', case when v_admin then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'avatar_path', p.avatar_path,
                                          'gender', p.gender, 'requested_at', q.created_at)
                       order by q.created_at)
      from public.community_join_requests q
      join public.profiles p on p.id = q.user_id
      where q.community_id = c.id and q.status = 'pending'
        and not public.is_blocked_between(auth.uid(), p.id)
    ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_out
  from public.communities c
  where c.id = p_community_id;
  return v_out;
end;
$$;

-- Latest: 20261114000014_community_requests.sql. Change: school communities stay unlisted.
create or replace function public.set_community_listed(p_community_id uuid, p_listed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_community_admin(p_community_id) then
    raise exception 'Only the community''s admins can change this.' using errcode = '42501';
  end if;
  if exists (select 1 from public.communities where id = p_community_id and school_id is not null) then
    raise exception 'School communities stay out of Popular communities.' using errcode = 'P0001';
  end if;
  update public.communities set listed = coalesce(p_listed, true) where id = p_community_id;
end;
$$;

-- Latest: 20261128000021_security_fixes.sql. Adds school_short_name: the owner's school from their email
-- domain (null for a .edu we don't know). The email itself is never returned.
create or replace function public.profile_page(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'avatar_path', p.avatar_path,
    'gender', p.gender,
    'school_short_name', (select s.short_name from auth.users u
                          join public.schools s on s.id = public.school_for_email(u.email)
                          where u.id = p.id),
    'bio', p.bio,
    'instagram', p.instagram,
    'discipline', p.discipline,
    'home_resort_id', p.home_resort_id,
    'school_year', p.school_year,
    'hometown', p.hometown,
    'interests', to_jsonb(p.interests),
    'prompts', p.prompts,
    'member_since', p.created_at,
    'id_verified', coalesce(v.identity_status = 'verified' and v.status <> 'rejected', false),
    'driver_verified', public.is_verified_driver(p.id),
    'profile_complete', public.is_profile_ready(p.id),
    'rides_driven', (select count(*) from public.rides r where r.driver_id = p.id and r.cancelled_at is null and r.depart_at < now()),
    'rides_taken', (select count(*) from public.ride_seats s join public.rides r on r.id = s.ride_id
                    where s.rider_id = p.id and s.status = 'confirmed' and r.cancelled_at is null and r.depart_at < now()),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'resort_id', r.resort_id, 'depart_at', r.depart_at,
                                          'seats_total', r.seats_total, 'seats_taken',
                                          (select count(*) from public.ride_seats s where s.ride_id = r.id))
                       order by r.depart_at)
      from public.rides r
      where r.driver_id = p.id and r.cancelled_at is null and r.depart_at > now()
        and (r.community_id is null or public.can_see_ride(r.id))
    ), '[]'::jsonb)
  ) end
  from public.profiles p
  left join public.driver_verifications v on v.user_id = p.id
  where p.id = p_user_id
    and (p.id = auth.uid() or not public.is_blocked_between(auth.uid(), p.id));
$$;

-- Latest: 20261118000020_community_photos.sql. Change: never lists a school community.
create or replace function public.popular_communities(p_limit int default 20)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(row_json order by member_count desc, name), '[]'::jsonb)
  from (
    select c.name, mc.n as member_count,
      jsonb_build_object(
        'id', c.id, 'name', c.name, 'description', c.description, 'member_count', mc.n,
        'photo_path', c.photo_path,
        'upcoming_rides', (select count(*) from public.rides r
                           where r.community_id = c.id and r.cancelled_at is null and coalesce(r.return_at, r.depart_at) > now()),
        'my_status', case
          when exists (select 1 from public.community_members x where x.community_id = c.id and x.user_id = auth.uid()) then 'member'
          when exists (select 1 from public.community_join_requests q
                       where q.community_id = c.id and q.user_id = auth.uid() and q.status = 'pending') then 'requested'
          else 'none' end
      ) as row_json
    from public.communities c
    cross join lateral (select count(*)::int as n from public.community_members m where m.community_id = c.id) mc
    where auth.uid() is not null
      and c.name is not null
      and c.listed
      and c.school_id is null
      and exists (select 1 from public.community_members a where a.community_id = c.id and a.role = 'admin')
    order by mc.n desc, c.name
    limit greatest(1, least(coalesce(p_limit, 20), 50))
  ) t;
$$;
