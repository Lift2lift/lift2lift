-- Local development only: two demo accounts, a few sample rides, and a club with three events.
-- `supabase db reset` runs this after the migrations. Never run it in production.
--
--   driver@lift2lift.test / password123   (posts rides; driver verification approved)
--   rider@lift2lift.test  / password123   (claims seats)

do $$
declare
  v_driver uuid := '11111111-1111-4111-8111-111111111111';
  v_rider  uuid := '22222222-2222-4222-8222-222222222222';
  v_user   record;
  v_club   uuid;
  v_event  uuid;
begin
  -- Local-only test domain so the demo accounts pass the school email rule (they aren't .edu).
  insert into public.allowed_email_domains (domain) values ('lift2lift.test') on conflict do nothing;

  for v_user in
    select * from (values
      (v_driver, 'driver@lift2lift.test', 'Demo Driver'),
      (v_rider,  'rider@lift2lift.test',  'Demo Rider')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_user.id, 'authenticated', 'authenticated',
      v_user.email, extensions.crypt('password123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('full_name', v_user.full_name), now(), now(), '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), v_user.id, v_user.id::text,
      jsonb_build_object('sub', v_user.id::text, 'email', v_user.email, 'email_verified', true),
      'email', now(), now(), now()
    );
  end loop;

  -- Both demo accounts have finished profiles and a verified ID. The demo
  -- driver's insurance was "reviewed" so they can host.
  insert into public.driver_verifications (user_id, status, identity_status, identity_verified_at, submitted_at, reviewed_at, insurance_status, insurer, insurance_expires)
  values (v_driver, 'approved', 'verified', now(), now(), now(), 'verified', 'Demo Insurance', current_date + 365),
         (v_rider, 'incomplete', 'verified', now(), null, null, 'none', null, null);

  update public.profiles set
    gender = 'woman', discipline = 'ski', home_resort_id = 'abasin', school_year = 'Junior · Environmental Studies',
    hometown = 'Durango, CO', instagram = 'lift2lift.demo',
    bio = 'Sample profile. Early starts, good snacks, and I always know where the parking is.',
    interests = '{skiing,backcountry,powder,coffee,photography}',
    prompts = '{"go_to_run": "Pallavicini when it''s filled in", "aux": "Khruangbin and old Phish", "apres_spot": "The 6th Alley Bar", "off_mountain": "Climbing at Movement or on Flagstaff"}',
    profile_completed_at = now()
  where id = v_driver;

  update public.profiles set
    gender = 'man', discipline = 'snowboard', home_resort_id = 'eldora', school_year = 'Sophomore · Computer Science',
    hometown = 'Minneapolis, MN', bio = 'Sample profile. Happy to split gas and bring coffee.',
    interests = '{snowboarding,park,music,gaming}', profile_completed_at = now()
  where id = v_rider;

  -- Placeholder photo paths (no image files locally; the app shows initials).
  update public.profiles set avatar_path = id::text || '/demo.jpg' where id in (v_driver, v_rider);

  -- Sample rides, dated relative to today (Mountain Time) so they always show as upcoming.
  insert into public.rides (driver_id, resort_id, depart_at, leave_from, seats_total, gas_per_rider, gear, notes, contact) values
    (v_driver, 'abasin',  (date_trunc('day', now() at time zone 'America/Denver') + interval '2 days 6 hours 30 minutes') at time zone 'America/Denver', 'CU Boulder – Kittredge lot', 3, 15, 'Skis and boards fit', 'Sample ride. AWD with snow tires, back by 4.', '(303) 555-0142'),
    (v_driver, 'copper',  (date_trunc('day', now() at time zone 'America/Denver') + interval '3 days 7 hours') at time zone 'America/Denver',            'Boulder – Table Mesa Park-n-Ride', 2, 20, 'Roof box / rack', 'Sample ride. Leaving early to beat I-70.', '@demo.driver'),
    (v_driver, 'eldora',  (date_trunc('day', now() at time zone 'America/Denver') + interval '1 day 15 hours') at time zone 'America/Denver',            'Boulder – The Hill (13th & College)', 4, 5, 'Boards only', 'Sample ride. Night skiing, quick lap after class.', '(303) 555-0142');

  -- The demo rider already has a seat on the first ride.
  insert into public.ride_seats (ride_id, rider_id)
  select id, v_rider from public.rides where resort_id = 'abasin' and driver_id = v_driver;

  -- Both demo accounts are in CU Freeride (driver is its admin), with three sample events.
  select id into v_club from public.communities where name = 'CU Freeride';
  update public.communities set set_up_at = coalesce(set_up_at, now()), listed = false where id = v_club;
  insert into public.community_members (community_id, user_id, role) values
    (v_club, v_driver, 'admin'),
    (v_club, v_rider, 'member');

  insert into public.community_events (community_id, title, location, resort_id, starts_at, ends_at, source, created_by)
  values (v_club, 'Copper dawn patrol', 'Center Village', 'copper',
          (((now() at time zone 'America/Denver')::date + 4) + time '08:30') at time zone 'America/Denver',
          (((now() at time zone 'America/Denver')::date + 4) + time '09:30') at time zone 'America/Denver', 'manual', v_driver)
  returning id into v_event;

  insert into public.community_events (community_id, title, location, starts_at, ends_at, source, created_by) values
    (v_club, 'Wax night', 'Rec Center, room 110',
     (((now() at time zone 'America/Denver')::date + 7) + time '19:00') at time zone 'America/Denver',
     (((now() at time zone 'America/Denver')::date + 7) + time '21:00') at time zone 'America/Denver', 'manual', v_driver);

  insert into public.community_events (community_id, title, location, resort_id, starts_at, ends_at, source, created_by) values
    (v_club, 'Cabin weekend', 'Peak 7 cabin', 'breck',
     (((now() at time zone 'America/Denver')::date + 17) + time '16:00') at time zone 'America/Denver',
     (((now() at time zone 'America/Denver')::date + 19) + time '14:00') at time zone 'America/Denver', 'manual', v_driver);

  insert into public.community_event_rsvps (event_id, user_id) values (v_event, v_driver), (v_event, v_rider);
end;
$$;
