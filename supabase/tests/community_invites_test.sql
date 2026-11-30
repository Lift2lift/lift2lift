-- Invite links: the preview never joins, counts wrong codes, and the members list pages, searches and filters.
\set ON_ERROR_STOP on

insert into public.communities (code_hash, name) values (public.community_code_hash('INVITECL2'), 'Invite Club');
insert into public.communities (code_hash) values (public.community_code_hash('BRANDNEW2'));

insert into auth.users (id, email, raw_user_meta_data) values
  ('a8111111-1111-4111-8111-111111111111', 'ida.invite@lift2lift.test', '{"full_name":"Ida Admin"}'),
  ('b8111111-1111-4111-8111-111111111111', 'max.invite@lift2lift.test', '{"full_name":"Max Member"}'),
  ('c8111111-1111-4111-8111-111111111111', 'mia.invite@lift2lift.test', '{"full_name":"Mia 100% Member"}'),
  ('d8111111-1111-4111-8111-111111111111', 'oz.invite@lift2lift.test', '{"full_name":"Oz Outsider"}');
select public.test_make_ready('a8111111-1111-4111-8111-111111111111');
select public.test_make_ready('b8111111-1111-4111-8111-111111111111');
select public.test_make_ready('c8111111-1111-4111-8111-111111111111');
select public.test_make_ready('d8111111-1111-4111-8111-111111111111');

create temp table ic (id uuid);
grant select on ic to authenticated;
insert into ic values ((select id from public.communities where name = 'Invite Club'));

-- Signed out: no preview.
set role anon;
do $$
begin
  begin
    perform public.community_invite_preview('INVITECL2');
    raise exception 'anon previewed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;

-- The preview shows the community without joining it. Dashes, spaces and lower case are fine.
select set_config('request.jwt.claim.sub', 'a8111111-1111-4111-8111-111111111111', false);
do $$
declare
  v_id uuid := (select id from ic);
  v jsonb;
begin
  v := public.community_invite_preview('inv-ite cl2');
  assert v ->> 'status' = 'ok', 'preview finds the community';
  assert (v ->> 'id')::uuid = v_id, 'preview id';
  assert v ->> 'name' = 'Invite Club', 'preview name';
  assert (v ->> 'member_count')::int = 0, 'nobody in yet';
  assert (v ->> 'already')::boolean = false, 'not a member yet';
  assert not public.is_community_member(v_id), 'preview did not join';
  assert v ? 'code' = false, 'preview never returns the code';

  -- A brand-new code needs setting up; the preview doesn't claim it.
  assert public.community_invite_preview('BRANDNEW2') ->> 'status' = 'needs_setup', 'new code needs setup';

  -- The wrong length is refused outright.
  begin
    perform public.community_invite_preview('SHORT');
    raise exception 'short code accepted';
  exception when raise_exception then
    if sqlerrm = 'short code accepted' then raise; end if;
  end;
end $$;

-- Ida joins (admin), then Max and Mia (members).
select public.join_community('INVITECL2');
select set_config('request.jwt.claim.sub', 'b8111111-1111-4111-8111-111111111111', false);
select public.join_community('INVITECL2');
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-111111111111', false);
select public.join_community('INVITECL2');

do $$
declare v jsonb;
begin
  v := public.community_invite_preview('INVITECL2');
  assert (v ->> 'already')::boolean, 'member sees already';
  assert (v ->> 'member_count')::int = 3, 'three members';
end $$;

-- The members list: admins first, paging, search (wildcards literal) and the role filter.
do $$
declare
  v_id uuid := (select id from ic);
  v jsonb;
begin
  v := public.community_member_list(v_id);
  assert (v ->> 'total')::int = 3, 'total counts everyone';
  assert v -> 'members' -> 0 ->> 'full_name' = 'Ida Admin', 'admin first';
  assert jsonb_array_length(v -> 'members') = 3, 'all on one page';

  v := public.community_member_list(v_id, '', null, 2, 0);
  assert jsonb_array_length(v -> 'members') = 2 and (v ->> 'total')::int = 3, 'first page of two, total still three';
  v := public.community_member_list(v_id, '', null, 2, 2);
  assert jsonb_array_length(v -> 'members') = 1, 'second page has the rest';

  v := public.community_member_list(v_id, 'member');
  assert (v ->> 'total')::int = 2, 'search matches part of a name, any case';
  v := public.community_member_list(v_id, '%');
  assert (v ->> 'total')::int = 1 and v -> 'members' -> 0 ->> 'full_name' = 'Mia 100% Member', 'percent is literal';
  v := public.community_member_list(v_id, '_');
  assert (v ->> 'total')::int = 0, 'underscore is literal';

  v := public.community_member_list(v_id, '', 'admin');
  assert (v ->> 'total')::int = 1 and v -> 'members' -> 0 ->> 'role' = 'admin', 'admins filter';
  v := public.community_member_list(v_id, '', 'member');
  assert (v ->> 'total')::int = 2, 'members filter';
  begin
    perform public.community_member_list(v_id, '', 'owner');
    raise exception 'bad role accepted';
  exception when raise_exception then
    if sqlerrm = 'bad role accepted' then raise; end if;
  end;

  -- The page can skip the members list, and always counts admins.
  v := public.community_page(v_id, false);
  assert jsonb_array_length(v -> 'members') = 0, 'page without members';
  assert (v ->> 'admin_count')::int = 1 and (v ->> 'member_count')::int = 3, 'page counts';
  assert jsonb_array_length(public.community_page(v_id) -> 'members') = 3, 'older apps still get everyone';
end $$;

-- An outsider can't list members, and wrong codes from links count toward the hourly limit.
select set_config('request.jwt.claim.sub', 'd8111111-1111-4111-8111-111111111111', false);
do $$
declare v_id uuid := (select id from ic);
begin
  begin
    perform public.community_member_list(v_id);
    raise exception 'outsider listed members';
  exception when raise_exception then
    if sqlerrm = 'outsider listed members' then raise; end if;
  end;

  for i in 1..10 loop
    assert public.community_invite_preview('WRONGCD' || lpad(i::text, 2, '0')) ->> 'status' = 'not_found', 'wrong code';
  end loop;
  begin
    perform public.community_invite_preview('INVITECL2');
    raise exception 'limit not applied';
  exception when raise_exception then
    if sqlerrm = 'limit not applied' then raise; end if;
    assert sqlerrm like 'Too many wrong codes%', 'limit message';
  end;
  -- The same limit stops joining too.
  begin
    perform public.join_community('INVITECL2');
    raise exception 'join limit not applied';
  exception when raise_exception then
    if sqlerrm = 'join limit not applied' then raise; end if;
  end;
end $$;

reset role;
