-- Any .edu, schools, pickup spots, route quotes, per-ride gas-cap miles and school communities.
\set ON_ERROR_STOP on

-- ===== Any .edu email =====
do $$
begin
  assert public.is_school_email('a@mines.edu'), 'any .edu';
  assert public.is_school_email('A.B@Mines.EDU'), 'case does not matter';
  assert public.is_school_email('a@cs.colorado.edu'), 'department subdomain';
  assert public.is_school_email('a@mail.my-school.edu'), 'hyphen inside a label';
  assert public.is_school_email('demo@lift2lift.test'), 'test domain row still works';
  assert public.is_school_email('demo@sub.lift2lift.test'), 'test domain subdomain';
  assert not public.is_school_email('a@colorado.edu.evil.com'), 'look-alike suffix';
  assert not public.is_school_email('a@colorado.edu.com'), '.edu.com';
  assert not public.is_school_email('a@edu'), 'bare edu';
  assert not public.is_school_email('a@.edu'), 'empty label';
  assert not public.is_school_email('a@foo..edu'), 'double dot';
  assert not public.is_school_email('a@-bad.edu'), 'leading hyphen';
  assert not public.is_school_email('a@bad-.edu'), 'trailing hyphen';
  assert not public.is_school_email('a@bad_name.edu'), 'underscore';
  assert not public.is_school_email('a@b@colorado.edu'), 'two @';
  assert not public.is_school_email('a@colorado.edu '), 'trailing space';
  assert not public.is_school_email('a@gmail.com'), 'gmail';
  assert not public.is_school_email('a@notlift2lift.test'), 'test domain look-alike';
  assert not public.is_school_email('a@lift2lift.test.evil.com'), 'test domain suffix';
  assert not public.is_school_email('colorado.edu'), 'no @';
  assert not coalesce(public.is_school_email(null), false), 'null';
end $$;

do $$ begin
  begin
    insert into auth.users (id, email) values ('5c000000-0000-4000-8000-0000000000ff', 'x@colorado.edu.evil.com');
    raise exception 'FAIL: look-alike accepted';
  exception when raise_exception then
    assert sqlerrm = 'Lift2Lift is for college students. Sign up with your school email (it ends in .edu).', sqlerrm;
  end;
end $$;

-- Sam (CU, confirmed), Cy (a CU department subdomain, not confirmed yet), Mia (a .edu we don't know,
-- confirmed) and Tess (test domain, confirmed).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('5c000000-0000-4000-8000-000000000001', 'sam@colorado.edu', now(), '{"full_name":"Sam School"}'),
  ('5c000000-0000-4000-8000-000000000002', 'cy@cs.colorado.edu', null, '{"full_name":"Cy Sub"}'),
  ('5c000000-0000-4000-8000-000000000003', 'mia@nowhere-state.edu', now(), '{"full_name":"Mia Nowhere"}'),
  ('5c000000-0000-4000-8000-000000000004', 'tess@lift2lift.test', now(), '{"full_name":"Tess Test"}');
insert into public.driver_verifications (user_id, status) values
  ('5c000000-0000-4000-8000-000000000001', 'submitted'), ('5c000000-0000-4000-8000-000000000003', 'submitted'),
  ('5c000000-0000-4000-8000-000000000004', 'submitted');
select public.test_make_ready(id) from (values
  ('5c000000-0000-4000-8000-000000000001'::uuid), ('5c000000-0000-4000-8000-000000000003'),
  ('5c000000-0000-4000-8000-000000000004')) v(id);

-- ===== my_school =====
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
do $$ begin
  assert public.my_school() = '{"id":"cu-boulder","name":"University of Colorado Boulder","short_name":"CU Boulder"}'::jsonb,
    public.my_school()::text;
end $$;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000002', false);
do $$ begin
  assert public.my_school()->>'id' = 'cu-boulder', 'subdomain maps to its school';
end $$;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000003', false);
do $$ begin
  assert public.my_school() is null, 'unknown .edu has no school';
end $$;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000004', false);
do $$ begin
  assert public.my_school() is null, 'test domain has no school';
  -- Profile pages show the owner's school (never the email).
  assert public.profile_page('5c000000-0000-4000-8000-000000000001')->>'school_short_name' = 'CU Boulder', 'profile school';
  assert public.profile_page('5c000000-0000-4000-8000-000000000002')->>'school_short_name' = 'CU Boulder', 'profile school (subdomain)';
  assert public.profile_page('5c000000-0000-4000-8000-000000000003') ? 'school_short_name'
     and public.profile_page('5c000000-0000-4000-8000-000000000003')->>'school_short_name' is null, 'unknown .edu: null';
  assert public.profile_page('5c000000-0000-4000-8000-000000000001')::text not like '%colorado.edu%', 'no email on the profile page';
end $$;
reset role;

-- ===== Pickup spots =====
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
do $$
declare s jsonb := public.my_pickup_spots();
begin
  assert jsonb_array_length(s) = 10, s::text;
  assert s->0 = jsonb_build_object('id', s->0->'id', 'label', 'CU Boulder – Kittredge lot', 'school_id', 'cu-boulder'),
    'school spots first, no coordinates';
  assert (select array_agg(e->>'label' order by i) from jsonb_array_elements(s) with ordinality t(e, i))
    = array['CU Boulder – Kittredge lot', 'CU Boulder – Folsom Field', 'CU Boulder – Williams Village',
            'Boulder – The Hill (13th & College)', 'Boulder – Table Mesa Park-n-Ride', 'CU Boulder – UMC',
            'Denver – Union Station', 'Golden – Jeffco Gov''t Center Station',
            'Fort Collins – Downtown Transit Center', 'Colorado Springs – Downtown Terminal'], 'order';
  assert (s->6->>'school_id') is null and (s->9->>'school_id') is null and (s->5->>'school_id') = 'cu-boulder', 'general spots last';
  assert (select count(*) from public.pickup_spots) = 33, 'signed-in users read the table';
  begin
    insert into public.pickup_spots (label, lat, lon) values ('Mine', 40, -105);
    raise exception 'FAIL: wrote a pickup spot';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000003', false);
do $$
declare s jsonb := public.my_pickup_spots();
begin
  assert jsonb_array_length(s) = 4, 'no school: general spots only';
  assert s->0->>'label' = 'Denver – Union Station' and s->3->>'label' = 'Colorado Springs – Downtown Terminal', s::text;
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform 1 from public.pickup_spots;
    raise exception 'FAIL: anon read pickup spots';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.my_pickup_spots();
    raise exception 'FAIL: anon ran my_pickup_spots';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.my_school();
    raise exception 'FAIL: anon ran my_school';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.schools) >= 1, 'anon reads schools';
end $$;
reset role;

-- ===== Route quotes: no client access =====
create temp table qt (name text primary key, id uuid);
grant select on qt to authenticated;

-- Written here as the edge function would (service role).
with q as (
  insert into public.route_quotes (user_id, resort_id, trip_end, label, lat, lon, one_way_miles)
  values ('5c000000-0000-4000-8000-000000000001', 'breck', 'pickup', 'CU Boulder – Kittredge lot', 39.9995, -105.2597, 100.0)
  returning id)
insert into qt select 'sam_breck', id from q;

-- Route quotes, searched places and edge call logs: no client access at all.
do $$
declare
  r text;
  t text;
begin
  foreach r in array array['authenticated', 'anon'] loop
    foreach t in array array['route_quotes', 'searched_places', 'edge_calls'] loop
      execute format('set local role %I', r);
      perform set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', true);
      begin
        execute format('select 1 from public.%I', t);
        raise exception 'FAIL: % read %', r, t;
      exception when insufficient_privilege then null;
      end;
      begin
        execute format('insert into public.%I (user_id) values (%L)', t, '5c000000-0000-4000-8000-000000000001');
        raise exception 'FAIL: % wrote %', r, t;
      exception when insufficient_privilege then null;
      end;
      begin
        execute format('update public.%I set user_id = user_id', t);
        raise exception 'FAIL: % changed %', r, t;
      exception when insufficient_privilege then null;
      end;
      begin
        execute format('delete from public.%I', t);
        raise exception 'FAIL: % deleted %', r, t;
      exception when insufficient_privilege then null;
      end;
      reset role;
    end loop;
    begin
      execute format('set local role %I', r);
      perform public.purge_stale_locations();
      raise exception 'FAIL: % ran purge_stale_locations', r;
    exception when insufficient_privilege then reset role;
    end;
    reset role;
  end loop;
  assert has_function_privilege('service_role', 'public.purge_stale_locations()', 'execute'), 'service role purges';
end $$;

-- Day 30 from now, Mountain Time.
create temp table day30 as select (date_trunc('day', now() at time zone 'America/Denver') + interval '30 days') as d;
grant select on day30 to authenticated;

-- ===== A ride with a quote: miles and label copied, quote deleted, cap from the miles =====
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
do $$
declare
  d timestamp := (select d from day30);
  v_depart timestamptz := (d + interval '7 hours') at time zone 'America/Denver';
  v_cap int := floor(2 * 100.0 * public.mileage_cents((d + interval '7 hours') at time zone 'America/Denver') / 100);
  v_id uuid;
begin
  -- Breck from Boulder is 168 mi round trip ($121 at 72.5¢); this quote says 100 mi each way.
  assert public.trip_gas_cap('breck', v_depart, 'round_trip') = 121, 'legacy Breck cap';
  assert v_cap = 145, v_cap::text;
  -- Client can't set the miles itself.
  begin
    insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact, one_way_miles)
    values ('breck', 'round_trip', v_depart, 'x', 2, 10, '303', 500);
    raise exception 'FAIL: client set one_way_miles';
  exception when insufficient_privilege then null;
  end;
  insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact, route_quote_id)
  values ('breck', 'round_trip', v_depart, 'typed by the app', 2, 70, '303', (select id from qt where name = 'sam_breck'))
  returning id into v_id;
  assert (select one_way_miles from public.rides where id = v_id) = 100.0, 'miles copied';
  assert (select leave_from from public.rides where id = v_id) = 'CU Boulder – Kittredge lot', 'pickup label copied';
  assert (select gas_cap from public.ride_board where id = v_id) = 145, 'board cap from quote miles';
  assert (select one_way_miles from public.ride_board where id = v_id) = 100.0, 'board shows miles';
  assert (select drop_off from public.ride_board where id = v_id) = '', 'board shows drop_off';
  assert (public.ride_for_edit(v_id)->>'gas_cap')::int = 145, 'edit form cap';
  assert (public.ride_for_edit(v_id)->>'one_way_miles')::numeric = 100.0, 'edit form miles';
  assert (public.my_trips()->0->>'one_way_miles')::numeric = 100.0, 'Your Rides miles';
  assert (public.my_trips()->0->>'drop_off') = '', 'Your Rides drop_off';
  -- The quote id is write-only.
  begin
    perform route_quote_id from public.rides where id = v_id;
    raise exception 'FAIL: route_quote_id readable';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin
  assert not exists (select 1 from public.route_quotes where id = (select id from qt where name = 'sam_breck')), 'quote deleted after use';
  assert (select route_quote_id is null from public.rides where driver_id = '5c000000-0000-4000-8000-000000000001'), 'ride keeps no quote id';
end $$;

-- ===== Bad quotes =====
with q as (
  insert into public.route_quotes (user_id, resort_id, trip_end, label, lat, lon, one_way_miles, expires_at) values
    ('5c000000-0000-4000-8000-000000000001', 'breck', 'pickup', 'Sam''s spot', 39.9995, -105.2597, 80.0, now() + interval '1 hour'),
    ('5c000000-0000-4000-8000-000000000004', 'breck', 'pickup', 'Old spot', 39.75, -105.0, 80.0, now() - interval '1 minute'),
    ('5c000000-0000-4000-8000-000000000004', 'vail', 'pickup', 'Vail spot', 39.75, -105.0, 80.0, now() + interval '1 hour'),
    ('5c000000-0000-4000-8000-000000000004', 'breck', 'drop_off', 'Drop spot', 39.75, -105.0, 80.0, now() + interval '1 hour'),
    ('5c000000-0000-4000-8000-000000000004', 'breck', 'pickup', 'Pickup spot', 39.75, -105.0, 80.0, now() + interval '1 hour')
  returning id, label)
insert into qt select case label when 'Sam''s spot' then 'sams' when 'Old spot' then 'expired' when 'Vail spot' then 'vail'
                                 when 'Drop spot' then 'drop' else 'pickup' end, id from q;

set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000004', false);
do $$
declare
  d timestamp := (select d from day30);
  v_depart timestamptz := (d + interval '8 hours') at time zone 'America/Denver';
  c record;
begin
  for c in select * from (values
    ('sams', 'to_mountain', 'We couldn''t find that route. Pick your pickup spot again so we can work out the miles.'),
    ('expired', 'to_mountain', 'That route is more than an hour old. Pick your pickup spot again%'),
    ('vail', 'to_mountain', 'That route goes to a different mountain.%'),
    ('drop', 'to_mountain', 'That route is for the other end of the trip. Pick your pickup spot again%'),
    ('drop', 'round_trip', 'That route is for the other end of the trip.%'),
    ('pickup', 'from_mountain', 'That route is for the other end of the trip. Pick your drop-off spot again%'),
    ('missing', 'to_mountain', 'We couldn''t find that route.%')) v(quote, trip, msg)
  loop
    begin
      insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact, route_quote_id)
      values ('breck', c.trip, v_depart, 'Somewhere', 1, 0, '303',
              coalesce((select id from qt where name = c.quote), gen_random_uuid()));
      raise exception 'FAIL: % quote accepted on %', c.quote, c.trip;
    exception when raise_exception then
      assert sqlerrm like c.msg, c.quote || ': ' || sqlerrm;
    end;
  end loop;
end $$;
reset role;

do $$ begin
  assert exists (select 1 from public.route_quotes where id = (select id from qt where name = 'sams')), 'a rejected quote is not used up';
end $$;

-- ===== One way: cap is miles × rate; over it raises the Colorado error =====
with q as (
  insert into public.route_quotes (user_id, resort_id, trip_end, label, lat, lon, one_way_miles)
  values ('5c000000-0000-4000-8000-000000000003', 'breck', 'pickup', 'Golden – Mines campus', 39.751, -105.2226, 30.0)
  returning id)
insert into qt select 'mia_breck', id from q;

set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000003', false);
do $$
declare
  d timestamp := (select d from day30);
  v_depart timestamptz := (d + interval '7 hours') at time zone 'America/Denver';
begin
  -- 30 mi × 72.5¢ = $21.75 → $21. 2 seats × $15 = $30 is over.
  begin
    insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact, route_quote_id)
    values ('breck', 'to_mountain', v_depart, '', 2, 15, '303', (select id from qt where name = 'mia_breck'));
    raise exception 'FAIL: over the one-way cap';
  exception when raise_exception then
    assert sqlerrm like 'Colorado caps gas money for a one-way trip to Breckenridge at $21 total. With 2 seats, ask at most $10 per rider.', sqlerrm;
  end;
  -- The quote survives the failed post, so the same one works at a legal price.
  insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact, route_quote_id)
  values ('breck', 'to_mountain', v_depart, '', 2, 10, '303', (select id from qt where name = 'mia_breck'));
  assert (select gas_cap from public.ride_board where driver_id = auth.uid()) = 21, 'one-way cap from miles';
  assert (select leave_from from public.ride_board where driver_id = auth.uid()) = 'Golden – Mines campus', 'label';
end $$;
reset role;

-- ===== Down from the mountain: the drop-off quote sets drop_off, leave_from stays the mountain spot =====
with q as (
  insert into public.route_quotes (user_id, resort_id, trip_end, label, lat, lon, one_way_miles)
  values ('5c000000-0000-4000-8000-000000000004', 'breck', 'drop_off', 'Denver – Union Station', 39.7531, -105.0002, 90.0)
  returning id)
insert into qt select 'tess_down', id from q;

set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000004', false);
do $$
declare
  d timestamp := (select d from day30);
  v_id uuid;
begin
  insert into public.rides (resort_id, trip_type, depart_at, leave_from, drop_off, seats_total, gas_per_rider, contact, route_quote_id)
  values ('breck', 'from_mountain', (d + interval '15 hours') at time zone 'America/Denver', 'Breck Gondola lot', 'typed', 3, 21, '303',
          (select id from qt where name = 'tess_down'))
  returning id into v_id;
  assert (select drop_off from public.rides where id = v_id) = 'Denver – Union Station', 'drop-off label';
  assert (select leave_from from public.rides where id = v_id) = 'Breck Gondola lot', 'mountain spot kept';
  -- 90 mi × 72.5¢ = $65.25 → $65.
  assert (select gas_cap from public.ride_board where id = v_id) = 65, 'from_mountain cap';
  -- Changing the drop-off by hand would leave miles that don't match it.
  begin
    update public.rides set drop_off = 'Boulder' where id = v_id;
    raise exception 'FAIL: drop-off changed without a quote';
  exception when raise_exception then
    assert sqlerrm = 'Pick your drop-off spot again so we can work out the miles.', sqlerrm;
  end;
  -- The mountain end is free text.
  update public.rides set leave_from = 'Peak 9 base' where id = v_id;
  delete from public.rides where id = v_id;
end $$;

-- ===== Old app build: no quote, Boulder miles as before =====
do $$
declare
  d timestamp := (select d from day30) + interval '1 day';
  v_id uuid;
begin
  begin
    insert into public.rides (resort_id, trip_type, depart_at, return_at, leave_from, seats_total, gas_per_rider, contact)
    values ('breck', 'round_trip', (d + interval '7 hours') at time zone 'America/Denver',
            (d + interval '16 hours') at time zone 'America/Denver', 'CU Boulder – Kittredge lot', 2, 61, '303');
    raise exception 'FAIL: legacy over cap';
  exception when raise_exception then
    assert sqlerrm like 'Colorado caps gas money for a round trip to Breckenridge at $121 total.%', sqlerrm;
  end;
  insert into public.rides (resort_id, trip_type, depart_at, return_at, leave_from, seats_total, gas_per_rider, contact)
  values ('breck', 'round_trip', (d + interval '7 hours') at time zone 'America/Denver',
          (d + interval '16 hours') at time zone 'America/Denver', 'CU Boulder – Kittredge lot', 2, 60, '303')
  returning id into v_id;
  assert (select one_way_miles is null from public.rides where id = v_id), 'no miles';
  assert (select gas_cap from public.ride_board where id = v_id) = 121, 'legacy board cap';
  assert (public.ride_for_edit(v_id)->>'gas_cap')::int = 121, 'legacy edit cap';
  -- Legacy rides can still change mountain and spot freely (the cap follows the new mountain).
  update public.rides set resort_id = 'keystone', leave_from = 'Folsom', gas_per_rider = 50 where id = v_id;
  assert (select gas_cap from public.ride_board where id = v_id) = public.trip_gas_cap('keystone', (d + interval '7 hours') at time zone 'America/Denver', 'round_trip'), 'legacy cap follows mountain';
end $$;
reset role;

-- ===== Changing a quoted ride =====
with q as (
  insert into public.route_quotes (user_id, resort_id, trip_end, label, lat, lon, one_way_miles) values
    ('5c000000-0000-4000-8000-000000000001', 'vail', 'pickup', 'CU Boulder – Folsom Field', 40.0092, -105.2669, 110.0),
    ('5c000000-0000-4000-8000-000000000001', 'vail', 'pickup', 'CU Boulder – Williams Village', 39.9873, -105.2476, 109.0)
  returning id, label)
insert into qt select case when label like '%Folsom%' then 'sam_vail' else 'sam_vail2' end, id from q;

set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
do $$
declare v_id uuid := (select id from public.rides where driver_id = auth.uid());
begin
  begin
    update public.rides set resort_id = 'vail' where id = v_id;
    raise exception 'FAIL: mountain changed without a quote';
  exception when raise_exception then
    assert sqlerrm = 'Pick your pickup spot again so we can work out the miles.', sqlerrm;
  end;
  begin
    update public.rides set leave_from = 'Somewhere closer' where id = v_id;
    raise exception 'FAIL: pickup changed without a quote';
  exception when raise_exception then
    assert sqlerrm = 'Pick your pickup spot again so we can work out the miles.', sqlerrm;
  end;
  begin
    update public.rides set trip_type = 'from_mountain' where id = v_id;
    raise exception 'FAIL: switched to the other end without a quote';
  exception when raise_exception then
    assert sqlerrm = 'Pick your drop-off spot again so we can work out the miles.', sqlerrm;
  end;
  -- Same pickup, one way instead of round trip: same miles, half the cap ($72). $70 × 2 is over now.
  begin
    update public.rides set trip_type = 'to_mountain' where id = v_id;
    raise exception 'FAIL: one-way cap not applied';
  exception when raise_exception then
    assert sqlerrm like 'Colorado caps gas money for a one-way trip to Breckenridge at $72 total.%', sqlerrm;
  end;
  update public.rides set trip_type = 'to_mountain', gas_per_rider = 30 where id = v_id;
  assert (select gas_cap from public.ride_board where id = v_id) = 72, 'one-way cap from the same miles';
  -- Other edits are fine.
  update public.rides set notes = 'Bring snacks', gas_per_rider = 25 where id = v_id;
  -- A new quote moves the ride to Vail with the new miles and label.
  update public.rides set resort_id = 'vail', route_quote_id = (select id from qt where name = 'sam_vail') where id = v_id;
  assert (select resort_id = 'vail' and one_way_miles = 110.0 and leave_from = 'CU Boulder – Folsom Field'
          from public.rides where id = v_id), 'requoted';
  -- 110 mi × 72.5¢ = $79.75 → $79.
  assert (select gas_cap from public.ride_board where id = v_id) = 79, 'requoted cap';
  -- Cancelling and requoting at once is refused, and the quote is kept.
  begin
    update public.rides set cancelled_at = now(), route_quote_id = (select id from qt where name = 'sam_vail2') where id = v_id;
    raise exception 'FAIL: cancel and requote at once';
  exception when raise_exception then
    assert sqlerrm like 'Cancel the ride on its own%', sqlerrm;
  end;
end $$;
reset role;

do $$ begin
  assert not exists (select 1 from public.route_quotes where id = (select id from qt where name = 'sam_vail')), 'used quote deleted';
  assert exists (select 1 from public.route_quotes where id = (select id from qt where name = 'sam_vail2')), 'refused quote kept';
end $$;

-- ===== School communities =====
create temp table sc as select id from public.communities where school_id = 'cu-boulder';
grant select on sc to authenticated;

do $$
declare v_cu uuid := (select id from sc);
begin
  assert v_cu is not null, 'CU Boulder community shipped';
  assert (select name = 'CU Boulder' and code_hash is null and code is null and not listed from public.communities where id = v_cu), 'no code, unlisted';
  assert not exists (select 1 from public.community_members where community_id = v_cu and role = 'admin'), 'no admins';
  -- Confirmed on sign-up: in. The profile existed first (community_members needs it).
  assert exists (select 1 from public.community_members where community_id = v_cu and user_id = '5c000000-0000-4000-8000-000000000001'
                 and role = 'member'), 'Sam joined on sign-up';
  assert not exists (select 1 from public.community_members where community_id = v_cu and user_id = '5c000000-0000-4000-8000-000000000002'), 'unconfirmed Cy not in yet';
  assert not exists (select 1 from public.community_members m join public.communities c on c.id = m.community_id
                     where c.school_id is not null and m.user_id in ('5c000000-0000-4000-8000-000000000003', '5c000000-0000-4000-8000-000000000004')),
    'unknown .edu and test domain: no school community';
  -- A school community needs no code, and a club needs one.
  begin
    insert into public.communities (name, school_id, code_hash) values ('Bad', 'cu-boulder', 'x');
    raise exception 'FAIL: school community with a code';
  exception when check_violation or unique_violation then null;
  end;
  begin
    insert into public.communities (name) values ('No code club');
    raise exception 'FAIL: club without a code';
  exception when check_violation then null;
  end;
end $$;

-- Cy confirms the email: joins.
update auth.users set email_confirmed_at = now() where id = '5c000000-0000-4000-8000-000000000002';
do $$ begin
  assert exists (select 1 from public.community_members where community_id = (select id from sc)
                 and user_id = '5c000000-0000-4000-8000-000000000002'), 'Cy joined on confirm';
end $$;

-- Members see the community, with school_id, like any other; outsiders don't.
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
do $$
declare v_cu uuid := (select id from sc);
begin
  assert exists (select 1 from jsonb_array_elements(public.my_communities()) e
                 where (e->>'id')::uuid = v_cu and e->>'school_id' = 'cu-boulder' and e->>'code' is null), 'my_communities school_id';
  assert public.community_page(v_cu)->>'school_id' = 'cu-boulder', 'community_page school_id';
  assert (public.community_page(v_cu)->>'member_count')::int = 2, 'two members';
  -- No code to join by, no code to reset, no asking to join.
  begin
    perform public.request_to_join(v_cu);
    raise exception 'FAIL: request to a school community';
  exception when raise_exception then
    assert sqlerrm like 'This community isn''t taking requests.%', sqlerrm;
  end;
end $$;
reset role;

-- Even with an admin and listed, a school community never shows in Popular, takes no requests and has no code.
update public.communities set listed = true where id = (select id from sc);
update public.community_members set role = 'admin'
 where community_id = (select id from sc) and user_id = '5c000000-0000-4000-8000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000003', false);
do $$ begin
  assert not exists (select 1 from jsonb_array_elements(public.popular_communities(50)) e where (e->>'id')::uuid = (select id from sc)),
    'school community not in Popular';
  begin
    perform public.request_to_join((select id from sc));
    raise exception 'FAIL: request to a listed school community';
  exception when raise_exception then null;
  end;
  -- An empty code hashes to something, but never to a school community's null hash.
  assert public.join_community('AAAAAAAAA')->>'status' = 'not_found', 'join finds nothing';
  assert (public.setup_community('AAAAAAAAA', 'Hijack'))->>'status' = 'not_found', 'setup finds nothing';
end $$;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
do $$ begin
  begin
    perform public.set_community_listed((select id from sc), true);
    raise exception 'FAIL: listed a school community';
  exception when raise_exception then
    assert sqlerrm = 'School communities stay out of Popular communities.', sqlerrm;
  end;
  begin
    perform public.reset_community_code((select id from sc));
    raise exception 'FAIL: reset a school community code';
  exception when raise_exception then
    assert sqlerrm like 'Everyone with a confirmed school email joins this community on their own%', sqlerrm;
  end;
  -- Members-only rides work as for any community: Mia (not a member) can't see this one.
  insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact, community_id)
  values ('eldora', 'to_mountain', ((select d from day30) + interval '3 days 7 hours') at time zone 'America/Denver', 'Folsom', 1, 0, '303', (select id from sc));
end $$;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000003', false);
do $$ begin
  assert not exists (select 1 from public.ride_board where community_id = (select id from sc)), 'outsider can''t see school-community ride';
end $$;
reset role;
do $$ begin
  assert (select code_hash is null and code is null from public.communities where id = (select id from sc)), 'still no code';
end $$;
-- Clean the attempts the not_found tries counted.
delete from public.community_code_attempts where user_id = '5c000000-0000-4000-8000-000000000003';
delete from public.rides where community_id = (select id from sc);

-- The last admin leaving doesn't hand the school community to a random member.
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000001', false);
select public.leave_community((select id from sc));
reset role;
do $$ begin
  assert not exists (select 1 from public.community_members where community_id = (select id from sc) and role = 'admin'), 'nobody promoted';
  assert (select count(*) from public.community_members where community_id = (select id from sc)) = 1, 'Cy still in';
end $$;
-- An admin-less school community: members leaving is fine.
set role authenticated;
select set_config('request.jwt.claim.sub', '5c000000-0000-4000-8000-000000000002', false);
select public.leave_community((select id from sc));
reset role;
do $$ begin
  assert not exists (select 1 from public.community_members where community_id = (select id from sc)), 'empty school community';
end $$;

-- Leaving sticks: other account changes and re-confirming don't re-add Sam...
update auth.users set raw_user_meta_data = '{"full_name":"Sam S"}', email_confirmed_at = now() where id = '5c000000-0000-4000-8000-000000000001';
do $$ begin
  assert not exists (select 1 from public.community_members where community_id = (select id from sc)
                     and user_id = '5c000000-0000-4000-8000-000000000001'), 'not re-added';
end $$;
-- ...a new email at the same school does.
update auth.users set email = 'sam.s@colorado.edu' where id = '5c000000-0000-4000-8000-000000000001';
do $$ begin
  assert exists (select 1 from public.community_members where community_id = (select id from sc)
                 and user_id = '5c000000-0000-4000-8000-000000000001'), 're-added on email change';
end $$;

-- Moving to another school: leave the old community, join the new one. Moving to an unknown .edu: just leave.
insert into public.schools (id, name, short_name) values ('test-u', 'Test University', 'Test U');
insert into public.school_email_domains (domain, school_id) values ('testu.edu', 'test-u');
insert into public.communities (name, school_id, listed) values ('Test U', 'test-u', false);
update auth.users set email = 'sam@testu.edu' where id = '5c000000-0000-4000-8000-000000000001';
do $$ begin
  assert not exists (select 1 from public.community_members where community_id = (select id from sc)
                     and user_id = '5c000000-0000-4000-8000-000000000001'), 'left CU community';
  assert exists (select 1 from public.community_members m join public.communities c on c.id = m.community_id
                 where c.school_id = 'test-u' and m.user_id = '5c000000-0000-4000-8000-000000000001'), 'joined Test U community';
end $$;
update auth.users set email = 'sam@unknown-school.edu' where id = '5c000000-0000-4000-8000-000000000001';
do $$ begin
  assert not exists (select 1 from public.community_members m join public.communities c on c.id = m.community_id
                     where c.school_id is not null and m.user_id = '5c000000-0000-4000-8000-000000000001'), 'left Test U, no new school';
end $$;

-- A school with no community row yet: confirming just doesn't join anything.
insert into public.schools (id, name, short_name) values ('no-club-u', 'No Club University', 'No Club U');
insert into public.school_email_domains (domain, school_id) values ('noclub.edu', 'no-club-u');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values ('5c000000-0000-4000-8000-000000000005', 'ned@noclub.edu', now(), '{"full_name":"Ned"}');
do $$ begin
  assert exists (select 1 from public.profiles where id = '5c000000-0000-4000-8000-000000000005'), 'profile made';
  assert not exists (select 1 from public.community_members where user_id = '5c000000-0000-4000-8000-000000000005'), 'no community';
end $$;

-- ===== Seeded Colorado schools and ski clubs =====
do $$ begin
  assert public.school_for_email('a@mines.edu') = 'mines', 'Mines';
  assert public.school_for_email('a@rams.colostate.edu') = 'csu', 'CSU student subdomain';
  assert public.school_for_email('a@mavs.coloradomesa.edu') = 'cmu', 'CMU student subdomain';
  assert public.school_for_email('a@ucdenver.edu') = 'cu-denver', 'CU Denver';
  assert public.school_for_email('a@mines.edu.evil.com') is null, 'look-alike';
  assert (select count(*) from public.schools where id not in ('test-u', 'no-club-u')) = 11, 'eleven seeded schools';
  assert not exists (select 1 from public.schools s where s.id not in ('test-u', 'no-club-u')
                     and not exists (select 1 from public.communities c where c.school_id = s.id)),
    'every seeded school has its community';
  assert not exists (select 1 from public.schools s where s.id not in ('cu-boulder', 'test-u', 'no-club-u')
                     and not exists (select 1 from public.pickup_spots p where p.school_id = s.id)), 'every school has pickup spots';
  assert (select count(*) from public.communities where school_id is null and code is null and name in (
    'CU Snowboard Team', 'CU Ski Racing', 'Mines Ski Team', 'Mines Freeride', 'CSU Snowriders', 'CSU Alpine Ski Club',
    'CSU Nordic Ski Club', 'CSU Snowboard Team', 'DU Alpine Club', 'DU Ski Racing', 'DU Freeride', 'Freeriders Union of CC',
    'CC Freeride', 'USAFA Alpine Ski Team', 'Western Freeride Team', 'Western Alpine Ski Team', 'CMU Alpine Ski Team',
    'CMU Nordic Ski Team', 'FLC Ski & Snowboard Team', 'CMC Alpine Ski Team')) = 20, 'twenty named club codes, plaintext not stored';
  assert not exists (select 1 from public.pickup_spots where label = 'Golden – Mines campus'), 'old general Golden spot gone';
  assert not exists (select 1 from public.pickup_spots where lat not between 36.9 and 41.1 or lon not between -109.1 and -102.0),
    'every spot is in Colorado';
end $$;

-- ===== Stale location data is purged for everyone =====
delete from public.route_quotes;
delete from public.searched_places;
delete from public.edge_calls;
insert into public.route_quotes (user_id, resort_id, trip_end, label, lat, lon, one_way_miles, created_at, expires_at) values
  ('5c000000-0000-4000-8000-000000000001', 'breck', 'pickup', 'Old Sam', 40.0, -105.27, 50.0, now() - interval '25 hours', now() - interval '24 hours'),
  ('5c000000-0000-4000-8000-000000000003', 'breck', 'pickup', 'Old Mia', 39.75, -105.22, 30.0, now() - interval '3 days', now() - interval '3 days'),
  ('5c000000-0000-4000-8000-000000000004', 'breck', 'pickup', 'Fresh Tess', 39.75, -105.0, 80.0, now() - interval '2 hours', now() - interval '1 hour');
insert into public.searched_places (user_id, label, lat, lon, created_at, expires_at) values
  ('5c000000-0000-4000-8000-000000000001', 'Old place', 40.0, -105.27, now() - interval '2 days', now() - interval '2 days'),
  ('5c000000-0000-4000-8000-000000000004', 'Old place', 39.75, -105.0, now() - interval '25 hours', now() - interval '24 hours'),
  ('5c000000-0000-4000-8000-000000000003', 'Fresh place', 39.75, -105.22, now() - interval '5 minutes', now() + interval '55 minutes');
insert into public.edge_calls (user_id, fn, at) values
  ('5c000000-0000-4000-8000-000000000001', 'place-search', now() - interval '25 hours'),
  ('5c000000-0000-4000-8000-000000000003', 'route-quote', now() - interval '2 days'),
  ('5c000000-0000-4000-8000-000000000004', 'route-quote', now() - interval '10 minutes');
-- Coordinates outside Colorado can't be stored.
do $$ begin
  begin
    insert into public.searched_places (user_id, label, lat, lon) values ('5c000000-0000-4000-8000-000000000001', 'Utah', 40.6, -111.9);
    raise exception 'FAIL: place outside Colorado stored';
  exception when check_violation then null;
  end;
end $$;
set role service_role;
select public.purge_stale_locations();
reset role;
do $$ begin
  assert (select array_agg(label) from public.route_quotes) = array['Fresh Tess'], 'only the fresh quote is left';
  assert (select array_agg(label) from public.searched_places) = array['Fresh place'], 'only the fresh place is left';
  assert (select count(*) from public.edge_calls) = 1
     and exists (select 1 from public.edge_calls where user_id = '5c000000-0000-4000-8000-000000000004'), 'only the fresh call is left';
end $$;

select 'ALL SCHOOL AND ROUTE MILES TESTS PASSED' as result;
