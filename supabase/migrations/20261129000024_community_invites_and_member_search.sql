-- Invite links (QR codes) and a members list that works for big communities.
--
-- 1. community_invite_preview: what an invite link shows before the person
--    taps Join (the community's name, photo and size). It checks the code the
--    same way join_community does and counts wrong codes against the same
--    hourly limit, so it can't be used to guess codes any faster.
-- 2. community_member_list: members a page at a time, with a name search and
--    an admins/members filter, so a community with thousands of members
--    doesn't load every profile at once.
-- 3. community_page takes p_with_members (default true, so older app versions
--    keep getting the full list) and always returns admin_count.

------------------------------------------------------------------------------
-- 1. What an invite link points at
------------------------------------------------------------------------------
-- Returns {status}: 'ok' (with id, name, photo_path, member_count, already),
-- 'needs_setup' (a brand-new code) or 'not_found'. Never joins anything.
create function public.community_invite_preview(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_c public.communities;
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

  select * into v_c from public.communities where code_hash = public.community_code_hash(v_norm);
  if not found then
    insert into public.community_code_attempts (user_id) values (v_uid);
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_c.name is null then
    return jsonb_build_object('status', 'needs_setup');
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'id', v_c.id,
    'name', v_c.name,
    'photo_path', v_c.photo_path,
    'member_count', (select count(*) from public.community_members m where m.community_id = v_c.id),
    'already', exists (select 1 from public.community_members m where m.community_id = v_c.id and m.user_id = v_uid)
  );
end;
$$;

revoke execute on function public.community_invite_preview(text) from public, anon;
grant execute on function public.community_invite_preview(text) to authenticated;

------------------------------------------------------------------------------
-- 2. Members, a page at a time
------------------------------------------------------------------------------
-- Members only. p_role is 'admin', 'member' or null for everyone. The search
-- matches anywhere in the name, with % and _ taken literally. Admins come
-- first, then the longest-standing members. `total` counts every match, not
-- just this page. People you've blocked (or who blocked you) are left out,
-- as on the community page.
create function public.community_member_list(
  p_community_id uuid,
  p_search text default '',
  p_role text default null,
  p_limit int default 50,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := replace(replace(replace(trim(coalesce(p_search, '')), '\', '\\'), '%', '\%'), '_', '\_');
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_out jsonb;
begin
  if not public.is_community_member(p_community_id) then
    raise exception 'You''re not in this community. Ask a member for its code.' using errcode = 'P0001';
  end if;
  if p_role is not null and p_role not in ('admin', 'member') then
    raise exception 'Pick admins, members or everyone.' using errcode = 'P0001';
  end if;

  with matches as (
    select p.id, p.full_name, p.avatar_path, p.gender, m.role, m.joined_at
    from public.community_members m
    join public.profiles p on p.id = m.user_id
    where m.community_id = p_community_id
      and (p_role is null or m.role = p_role)
      and (v_q = '' or p.full_name ilike '%' || v_q || '%')
      and (p.id = auth.uid() or not public.is_blocked_between(auth.uid(), p.id))
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'full_name', x.full_name, 'avatar_path', x.avatar_path,
                                          'gender', x.gender, 'role', x.role, 'joined_at', x.joined_at)
                       order by (x.role = 'admin') desc, x.joined_at, x.id)
      from (
        select * from matches
        order by (role = 'admin') desc, joined_at, id
        limit v_limit offset v_offset
      ) x
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

revoke execute on function public.community_member_list(uuid, text, text, int, int) from public, anon;
grant execute on function public.community_member_list(uuid, text, text, int, int) to authenticated;

------------------------------------------------------------------------------
-- 3. The community page, with or without the full members list
------------------------------------------------------------------------------
-- Latest: 20261129000022_schools_and_route_miles.sql (which added school_id).
drop function public.community_page(uuid);

create function public.community_page(p_community_id uuid, p_with_members boolean default true)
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
    'admin_count', (select count(*) from public.community_members x where x.community_id = c.id and x.role = 'admin'),
    'members', case when coalesce(p_with_members, true) then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'avatar_path', p.avatar_path,
                                          'gender', p.gender, 'role', m.role, 'joined_at', m.joined_at)
                       order by (m.role = 'admin') desc, m.joined_at)
      from public.community_members m
      join public.profiles p on p.id = m.user_id
      where m.community_id = c.id
        and (p.id = auth.uid() or not public.is_blocked_between(auth.uid(), p.id))
    ), '[]'::jsonb) else '[]'::jsonb end,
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

revoke execute on function public.community_page(uuid, boolean) from public, anon;
grant execute on function public.community_page(uuid, boolean) to authenticated;
