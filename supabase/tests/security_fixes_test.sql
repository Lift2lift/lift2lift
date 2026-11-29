-- The November 2026 audit fixes: cancelled rides are final, drivers can't erase reviews, blocking hides
-- schedules, and anon can't run the code hash.
\set ON_ERROR_STOP on

-- Dee drives, Rae rides, Bo gets blocked by Rae.
insert into auth.users (id, email, raw_user_meta_data) values
  ('5ec00000-0000-4000-8000-000000000001', 'dee.sec@lift2lift.test', '{"full_name":"Dee Secure"}'),
  ('5ec00000-0000-4000-8000-000000000002', 'rae.sec@lift2lift.test', '{"full_name":"Rae Secure"}'),
  ('5ec00000-0000-4000-8000-000000000003', 'bo.sec@lift2lift.test', '{"full_name":"Bo Secure"}');
insert into public.driver_verifications (user_id, status) values ('5ec00000-0000-4000-8000-000000000001', 'submitted');
select public.test_make_ready('5ec00000-0000-4000-8000-000000000001');
select public.test_make_ready('5ec00000-0000-4000-8000-000000000002');
select public.test_make_ready('5ec00000-0000-4000-8000-000000000003');

create temp table day27 as select (date_trunc('day', now() at time zone 'America/Denver') + interval '27 days') as d;
grant select on day27 to authenticated;
create temp table sec (name text primary key, id uuid);
grant select, insert on sec to authenticated;

-- ===== Dee posts a ride, Rae books it, Dee confirms =====
set role authenticated;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
do $$
declare d timestamp := (select d from day27); v_id uuid;
begin
  insert into public.rides (resort_id, trip_type, depart_at, return_at, return_meet, leave_from, seats_total, gas_per_rider, contact)
  values ('copper', 'round_trip', (d + interval '7 hours') at time zone 'America/Denver', (d + interval '16 hours') at time zone 'America/Denver',
          'Center Village', 'Kittredge', 3, 10, '303-555-0199')
  returning id into v_id;
  insert into sec values ('ride', v_id);
end $$;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
select public.claim_seat((select id from sec where name = 'ride'), 'both', true);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
select public.respond_seat_request((select id from sec where name = 'ride'), '5ec00000-0000-4000-8000-000000000002', true);

-- ===== 1. Cancelling is final and changes nothing else =====
do $$
declare v_id uuid := (select id from sec where name = 'ride'); n int;
begin
  -- Cancel and change the terms in one go: refused.
  begin
    update public.rides set cancelled_at = now(), resort_id = 'silverton', gas_per_rider = 20 where id = v_id;
    raise exception 'FAIL: cancelled and changed the mountain at once';
  exception when raise_exception then assert sqlerrm = 'Cancel the ride on its own, without other changes.', sqlerrm;
  end;
  begin
    update public.rides set cancelled_at = now(), trip_type = 'to_mountain' where id = v_id;
    raise exception 'FAIL: cancelled and changed the trip type at once';
  exception when raise_exception then assert sqlerrm = 'Cancel the ride on its own, without other changes.', sqlerrm;
  end;

  -- A booked ride can't be deleted (it would drop Rae without a word).
  delete from public.rides where id = v_id;
  get diagnostics n = row_count;
  assert n = 0, 'deleted a booked ride';

  -- A plain cancel works, and the time is the server's, not the one sent.
  update public.rides set cancelled_at = now() + interval '10 years' where id = v_id;
  assert (select cancelled_at from public.rides where id = v_id) <= now(), 'cancel time is now()';

  -- No coming back, and no edits.
  begin
    update public.rides set cancelled_at = null where id = v_id;
    raise exception 'FAIL: un-cancelled a ride';
  exception when raise_exception then assert sqlerrm like 'This ride was cancelled, so it can''t come back.%', sqlerrm;
  end;
  begin
    update public.rides set resort_id = 'silverton' where id = v_id;
    raise exception 'FAIL: edited a cancelled ride';
  exception when raise_exception then assert sqlerrm like 'This ride was cancelled, so it can''t be changed.%', sqlerrm;
  end;
  assert (select resort_id from public.rides where id = v_id) = 'copper', 'mountain unchanged';
end $$;
reset role;

-- Unlinking an event (on delete set null, release_event_rides) still works on a cancelled ride.
do $$
declare v_id uuid := (select id from sec where name = 'ride');
begin
  update public.rides set community_id = community_id, event_id = null where id = v_id;
end $$;

-- ===== 2. Finished rides keep their reviews =====
-- A ride from 2 days ago with Rae on it (inserted with the rules off, like reviews_test).
alter table public.rides disable trigger rides_enforce_rules;
alter table public.rides disable trigger rides_require_verified_driver;
insert into public.rides (id, driver_id, resort_id, trip_type, depart_at, ride_date, leave_from, seats_total, gas_per_rider, contact)
values ('5ec0000a-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-000000000001', 'eldora', 'to_mountain',
        now() - interval '2 days', (now() - interval '2 days')::date, 'Kittredge', 3, 10, '303');
alter table public.rides enable trigger rides_enforce_rules;
alter table public.rides enable trigger rides_require_verified_driver;
insert into public.ride_seats (ride_id, rider_id) values ('5ec0000a-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-000000000002');

set role authenticated;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
select public.submit_review('5ec0000a-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-000000000001', 2, 2, '');

select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
do $$
declare v_past uuid := '5ec0000a-0000-4000-8000-000000000001'; n int;
begin
  delete from public.rides where id = v_past;
  get diagnostics n = row_count;
  assert n = 0, 'driver deleted a finished ride';

  delete from public.ride_seats where ride_id = v_past and rider_id = '5ec00000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  assert n = 0, 'driver removed a rider after the ride';

  begin
    update public.rides set cancelled_at = now() where id = v_past;
    raise exception 'FAIL: cancelled a finished ride';
  exception when raise_exception then assert sqlerrm = 'This ride already left, so it can''t be cancelled.', sqlerrm;
  end;
end $$;
reset role;

do $$
begin
  assert (select count(*) from public.reviews where ride_id = '5ec0000a-0000-4000-8000-000000000001') = 1, 'review kept';
  assert exists (select 1 from public.ride_seats where ride_id = '5ec0000a-0000-4000-8000-000000000001'
                 and rider_id = '5ec00000-0000-4000-8000-000000000002'), 'seat kept';
end $$;

-- A driver can still delete an empty ride before it leaves, and still remove a rider before it leaves.
set role authenticated;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
do $$
declare d timestamp := (select d from day27) + interval '1 day'; v_id uuid; n int;
begin
  insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact)
  values ('eldora', 'to_mountain', (d + interval '7 hours') at time zone 'America/Denver', 'Kittredge', 3, 5, '303-555-0199')
  returning id into v_id;
  insert into sec values ('ride2', v_id);
end $$;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
select public.claim_seat((select id from sec where name = 'ride2'), 'to', true);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
do $$
declare v_id uuid := (select id from sec where name = 'ride2'); n int;
begin
  delete from public.ride_seats where ride_id = v_id and rider_id = '5ec00000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  assert n = 1, 'driver removes a rider before the ride';
  delete from public.rides where id = v_id;
  get diagnostics n = row_count;
  assert n = 1, 'driver deletes an empty future ride';
end $$;
reset role;

-- ===== 3. Blocking hides schedules =====
-- Dee posts a new ride (day 29), Rae books it, then Rae blocks Bo.
set role authenticated;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
do $$
declare d timestamp := (select d from day27) + interval '2 days'; v_id uuid;
begin
  insert into public.rides (resort_id, trip_type, depart_at, leave_from, seats_total, gas_per_rider, contact)
  values ('loveland', 'to_mountain', (d + interval '7 hours') at time zone 'America/Denver', 'Kittredge', 3, 5, '303-555-0199')
  returning id into v_id;
  insert into sec values ('ride3', v_id);
end $$;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
select public.claim_seat((select id from sec where name = 'ride3'), 'to', true);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
select public.respond_seat_request((select id from sec where name = 'ride3'), '5ec00000-0000-4000-8000-000000000002', true);

-- Before the block, Bo sees Rae and Rae's seat.
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000003', false);
do $$
begin
  assert public.profile_page('5ec00000-0000-4000-8000-000000000002') is not null, 'Bo sees Rae before the block';
  assert exists (select 1 from public.ride_seats where rider_id = '5ec00000-0000-4000-8000-000000000002'), 'Bo sees Rae''s seat before';
end $$;

select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
select public.block_user('5ec00000-0000-4000-8000-000000000003');

-- Bo, blocked, sees nothing of Rae: no profile, no profile page, no seats.
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000003', false);
do $$
begin
  assert public.profile_page('5ec00000-0000-4000-8000-000000000002') is null, 'blocked: profile page';
  assert not exists (select 1 from public.profiles where id = '5ec00000-0000-4000-8000-000000000002'), 'blocked: profile row';
  assert not exists (select 1 from public.ride_seats where rider_id = '5ec00000-0000-4000-8000-000000000002'), 'blocked: seats';
  assert not exists (select 1 from public.ride_board where '5ec00000-0000-4000-8000-000000000002' = any (rider_ids)), 'blocked: board faces';
  -- Dee's ride itself is still on the board for Bo (Dee didn't block anyone).
  assert exists (select 1 from public.rides where id = (select id from sec where name = 'ride3')), 'Dee''s ride still visible';
  assert public.profile_page('5ec00000-0000-4000-8000-000000000003') is not null, 'own profile page';
end $$;

-- The block works both ways: Rae doesn't see Bo either.
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
do $$
begin
  assert public.profile_page('5ec00000-0000-4000-8000-000000000003') is null, 'blocker: profile page';
  assert not exists (select 1 from public.profiles where id = '5ec00000-0000-4000-8000-000000000003'), 'blocker: profile row';
  -- Rae still sees their own seat.
  assert exists (select 1 from public.ride_seats where rider_id = auth.uid()), 'own seat';
end $$;

-- Dee, the driver, still sees Rae's seat on the ride.
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000001', false);
do $$
begin
  assert exists (select 1 from public.ride_seats where ride_id = (select id from sec where name = 'ride3')
                 and rider_id = '5ec00000-0000-4000-8000-000000000002'), 'driver sees the seat';
end $$;
reset role;

-- A blocked driver's rides disappear, unless you're on one.
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000003', false);
select public.block_user('5ec00000-0000-4000-8000-000000000001');
set role authenticated;
do $$
begin
  assert not exists (select 1 from public.rides where driver_id = '5ec00000-0000-4000-8000-000000000001'), 'blocked driver''s rides hidden';
  assert not exists (select 1 from public.ride_board where driver_id = '5ec00000-0000-4000-8000-000000000001'), 'blocked driver off the board';
  assert not public.can_see_ride((select id from sec where name = 'ride3')), 'can_see_ride agrees';
end $$;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-000000000002', false);
do $$
begin
  assert exists (select 1 from public.rides where id = (select id from sec where name = 'ride3')), 'Rae still sees the ride they''re on';
end $$;
reset role;

-- ===== 4. Only the database runs the code hash =====
do $$
begin
  assert not has_function_privilege('anon', 'public.community_code_hash(text)', 'execute'), 'anon can hash';
  assert not has_function_privilege('authenticated', 'public.community_code_hash(text)', 'execute'), 'authenticated can hash';
end $$;

select 'security_fixes_test passed' as result;
