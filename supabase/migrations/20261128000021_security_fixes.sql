-- Security fixes from the November 2026 audit (four medium findings).
--
-- 1. Cancelled rides are final. A driver could cancel a booked ride while also changing its mountain, day,
--    gas or trip type (cancelling skipped every edit rule), then set cancelled_at back to null. Riders kept
--    their seats on new terms with no "ride changed" line. Now a cancel changes nothing else, and a
--    cancelled ride can't be edited or un-cancelled.
-- 2. Drivers can't erase or block reviews. Deleting a past ride cascaded away its reviews, removing a
--    rider after the ride took away their right to review, and cancelling a finished ride made
--    submit_review refuse. Now rides can only be cancelled or have riders removed before they leave, and
--    only deleted before they leave with nobody booked.
-- 3. Blocking hides schedules. A blocked person could still read the blocker's profile page (with upcoming
--    rides as driver), their rides and their seats on other rides (meet-up place and time). Now profiles,
--    rides, seats and profile_page hide people blocked either way, except on a ride you drive or ride.
-- 4. community_code_hash (bcrypt, cost 12) was executable by anon, so anyone with the public anon key could
--    burn database CPU. Only the definer functions that join and set codes call it.

------------------------------------------------------------------------------
-- 1 + 2. Cancelling
------------------------------------------------------------------------------

-- The columns a driver can edit. community_id and event_id are left out: on delete set null and the event
-- unlinking in release_event_rides update them on cancelled rides, and their own triggers guard them.
create function public.ride_terms(r public.rides)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'resort_id', r.resort_id, 'depart_at', r.depart_at, 'leave_from', r.leave_from,
    'seats_total', r.seats_total, 'gas_per_rider', r.gas_per_rider, 'gear', r.gear, 'notes', r.notes,
    'contact', r.contact, 'trip_type', r.trip_type, 'return_at', r.return_at, 'return_meet', r.return_meet);
$$;

revoke execute on function public.ride_terms(public.rides) from public, anon, authenticated;

create function public.enforce_ride_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.cancelled_at is not null then
    if new.cancelled_at is null then
      raise exception 'This ride was cancelled, so it can''t come back. Post a new ride instead.' using errcode = 'P0001';
    end if;
    if public.ride_terms(new) is distinct from public.ride_terms(old) then
      raise exception 'This ride was cancelled, so it can''t be changed. Post a new ride instead.' using errcode = 'P0001';
    end if;
    new.cancelled_at := old.cancelled_at;
    return new;
  end if;

  if new.cancelled_at is not null then
    if public.ride_terms(new) is distinct from public.ride_terms(old) then
      raise exception 'Cancel the ride on its own, without other changes.' using errcode = 'P0001';
    end if;
    if old.depart_at <= now() then
      raise exception 'This ride already left, so it can''t be cancelled.' using errcode = 'P0001';
    end if;
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;

-- Before-triggers fire in name order: this one sees the update as sent, before rides_enforce_rules
-- fills in return_at and ride_date.
create trigger rides_cancel_lock
  before update on public.rides
  for each row execute function public.enforce_ride_cancel();

-- Deleting a ride also deletes its seats, reviews, check-ins and chat without telling anyone, so only
-- before it leaves and while nobody has a seat. Otherwise cancel it (the app only ever cancels).
drop policy "Drivers delete their own rides" on public.rides;
create policy "Drivers delete their own empty rides before they leave"
  on public.rides for delete to authenticated
  using (
    driver_id = (select auth.uid())
    and depart_at > now()
    and not exists (select 1 from public.ride_seats s where s.ride_id = rides.id)
  );

-- A rider can always leave. A driver can only remove riders before the ride leaves, so nobody loses
-- their review by being taken off afterwards.
drop policy "Riders leave, drivers remove riders" on public.ride_seats;
create policy "Riders leave, drivers remove riders before the ride leaves"
  on public.ride_seats for delete to authenticated
  using (
    rider_id = (select auth.uid())
    or exists (
      select 1 from public.rides r
      where r.id = ride_id and r.driver_id = (select auth.uid()) and r.depart_at > now()
    )
  );

------------------------------------------------------------------------------
-- 3. Blocking hides schedules
------------------------------------------------------------------------------

-- Driver of this ride (kept apart so the seats policy doesn't go through the rides policy).
create function public.is_ride_driver(p_ride_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.rides where id = p_ride_id and driver_id = auth.uid());
$$;

revoke execute on function public.is_ride_driver(uuid) from public, anon;
grant execute on function public.is_ride_driver(uuid) to authenticated;

drop policy "Signed-in users can read profiles" on public.profiles;
create policy "Signed-in users can read profiles, except people blocked either way"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or not public.is_blocked_between((select auth.uid()), id));

-- A blocked driver's rides disappear, unless you're already on one (Your Rides keeps working).
drop policy "Signed-in users can see open rides and their communities' rides" on public.rides;
create policy "Signed-in users can see open rides and their communities' rides"
  on public.rides for select to authenticated
  using (
    (
      community_id is null
      or driver_id = (select auth.uid())
      or public.is_community_member(community_id)
      or public.is_on_ride(id)
    )
    and (
      driver_id = (select auth.uid())
      or public.is_on_ride(id)
      or not public.is_blocked_between((select auth.uid()), driver_id)
    )
  );

-- Same rule as the rides policy, for the functions and policies that ask by id.
create or replace function public.can_see_ride(p_ride_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.rides r
    where r.id = p_ride_id
      and (
        r.community_id is null
        or r.driver_id = auth.uid()
        or public.is_community_member(r.community_id)
        or exists (select 1 from public.ride_seats s where s.ride_id = r.id and s.rider_id = auth.uid())
      )
      and (
        r.driver_id = auth.uid()
        or exists (select 1 from public.ride_seats s where s.ride_id = r.id and s.rider_id = auth.uid())
        or not public.is_blocked_between(auth.uid(), r.driver_id)
      )
  );
$$;

-- A blocked person's seats disappear too, except to the driver of that ride and the rider themself.
drop policy "Signed-in users can see seats on rides they can see" on public.ride_seats;
create policy "Signed-in users can see seats on rides they can see"
  on public.ride_seats for select to authenticated
  using (
    public.can_see_ride(ride_id)
    and (
      rider_id = (select auth.uid())
      or public.is_ride_driver(ride_id)
      or not public.is_blocked_between((select auth.uid()), rider_id)
    )
  );

-- The latest profile_page (20261116000015_ride_requests.sql), returning null for someone blocked either
-- way, the same as for someone who isn't on Lift2Lift.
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

------------------------------------------------------------------------------
-- 4. No bcrypt for the public
------------------------------------------------------------------------------

revoke execute on function public.community_code_hash(text) from public, anon, authenticated;
