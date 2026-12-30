-- One right for each member, and every access decided by it alone.
--
--   members ──< member_access (level, generation_number)        was member_access_grants
--   access.roots >── members                                    the root, as before
--
-- Six rights, by which the site, the aiku command and the MCP server decide everything:
--
--   external    외부      the public site and their own account and profile, nothing else
--   general     일반      the members' side: Dashboard, projects, the commands
--   recruiting  리크루팅  general, and the recruiting rounds
--   tech        기학부장  all but the members' personal records, and the roster only to read
--   president   회장단    all but the root's own matters
--   root        루트      everything
--
-- external and general stay until they are changed: each member has one of the two
-- (generation_number null), first by their grade (명예 OB external, everyone else
-- general) and again when they become 명예 OB or stop being one. recruiting, tech and
-- president are for one generation's term: they count while it is in office, are the
-- recruiting right before that (the next generation) and until the next one has joined
-- (the former), and end by themselves at the handover.
--
-- A position gives nothing by itself any more. Naming someone 회장, 부회장 or
-- 기술학술부장 (positions.set) also gives them the right that goes with it for that
-- generation, which access.set changes like any other. The grade still says of whom
-- attendance is asked and how points count, never what may be opened.
--
-- Who may read: the site's server, access:read (root, president, tech), and each member
-- their own level (own_access_level). Who may write: access:write (root, president).

-- The same rows under a name that says what they are now; the history follows.
alter table public.member_access_grants rename to member_access;
alter table public.member_access rename constraint member_access_grants_pkey to member_access_pkey;
alter table public.member_access rename constraint member_access_grants_member_id_fkey to member_access_member_id_fkey;
update public.admin_change_log set table_name = 'member_access' where table_name = 'member_access_grants';
alter table public.member_access
  drop constraint member_access_grants_level_check,
  drop constraint member_access_grants_member_generation_key,
  alter column generation_number drop not null,
  add constraint member_access_level_check
    check (level in ('external', 'general', 'recruiting', 'tech', 'president')),
  add constraint member_access_term_check
    check ((generation_number is null) = (level in ('external', 'general'))),
  add constraint member_access_member_generation_key unique nulls not distinct (member_id, generation_number);
comment on table public.member_access is
  'What each member may do: external or general until changed, and a higher right for one generation''s term.';

-- Highest first.
create function public.access_levels()
returns text[]
language sql
immutable
set search_path to ''
as $$ select array['root', 'president', 'tech', 'recruiting', 'general', 'external'] $$;

-- The right that goes with a position, given when someone is named to it; null for none.
create function ops.title_level(p_title text)
returns text
language sql
immutable
set search_path to ''
as $$
  select case when p_title in ('회장', '부회장') then 'president' when p_title = '기술학술부장' then 'tech' end
$$;

-- Everyone keeps what they had: those with a position the right that went with it.
insert into public.member_access (member_id, level)
select m.id, case when m.grade = 'ob' then 'external' else 'general' end from public.members m;
insert into public.member_access (member_id, generation_number, level)
select distinct on (o.member_id, o.generation_number) o.member_id, o.generation_number, ops.title_level(o.title)
from public.generation_officers() o
where ops.title_level(o.title) is not null and o.generation_number >= public.generation_in_office() - 1
order by o.member_id, o.generation_number, array_position(public.access_levels(), ops.title_level(o.title))
on conflict (member_id, generation_number) do update set level = excluded.level
where array_position(public.access_levels(), excluded.level)
  < array_position(public.access_levels(), member_access.level);

-- The right each of these members has now: the root's, else the highest of what is theirs.
create function public.member_levels(p_members uuid[])
returns table (member_id uuid, level text)
language sql
stable
security definer
set search_path to ''
as $$
  with office as materialized (
    select t.number, t.seated from public.generation_terms() t
    where t.number = public.generation_in_office()
  ), held as (
    select a.member_id, case when a.generation_number is null or a.generation_number = office.number then a.level
      else 'recruiting' end as level
    from public.member_access a left join office on true
    where a.member_id = any (p_members)
      and (a.generation_number is null
        or a.generation_number in (office.number, office.number + 1)
        or (a.generation_number = office.number - 1 and not office.seated))
    union all
    select r.member_id, 'root' from access.roots r where r.member_id = any (p_members)
  )
  select m.id, coalesce((array_agg(h.level order by array_position(public.access_levels(), h.level)))[1], 'external')
  from public.members m left join held h on h.member_id = m.id
  where m.id = any (p_members)
  group by m.id
$$;

-- One member's; null for an id that is not on the roster.
create or replace function public.member_access_level(p_member uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$ select l.level from public.member_levels(array[p_member]) l $$;

-- What the signed-in account may do, for the browser: it shows the menus by it. The
-- server and the database check again.
create function public.own_access_level()
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select public.member_access_level(a.member_id) from public.member_accounts a where a.user_id = (select auth.uid())
$$;

-- A new member has the right of their grade, and has it again when they become 명예 OB
-- or stop being one. Named to run after the change is logged, so that undoing goes back
-- in order.
create function public.members_give_access()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) = 'on'
     or (tg_op = 'UPDATE' and (old.grade = 'ob') = (new.grade = 'ob')) then
    return null;
  end if;
  insert into public.member_access (member_id, level)
  values (new.id, case when new.grade = 'ob' then 'external' else 'general' end)
  on conflict (member_id, generation_number) do update set level = excluded.level
  where member_access.level <> excluded.level;
  return null;
end;
$$;
create trigger zz_give_access after insert or update on public.members
  for each row execute function public.members_give_access();

-- With a round goes what was given to the generation it recruits, unless that has joined.
create function public.recruitments_drop_access()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    delete from public.member_access a
    where a.generation_number = old.generation_number
      and not exists (select 1 from public.generations g where g.number = old.generation_number);
  end if;
  return null;
end;
$$;
create trigger recruitments_drop_access after delete on public.recruitments
  for each row execute function public.recruitments_drop_access();

revoke all on function public.access_levels(), public.member_levels(uuid[]), public.own_access_level(), public.members_give_access(),
  public.recruitments_drop_access() from public, anon, authenticated;
revoke all on function ops.title_level(text) from public;
grant execute on function public.access_levels(), public.member_levels(uuid[]) to service_role;
grant execute on function public.own_access_level() to authenticated, service_role;

create or replace function ops.actor_can(p_actor uuid, p_capability text)
returns boolean
language plpgsql
stable
set search_path to ''
as $$
declare
  level text := public.member_access_level(p_actor);
  area text := split_part(coalesce(p_capability, ''), ':', 1);
  action text := split_part(coalesce(p_capability, ''), ':', 2);
begin
  if level is null or coalesce(p_capability, '') !~ '^[a-z][a-z0-9_]*:(read|write)$' then
    return false;
  end if;
  return case level
    when 'root' then true
    when 'president' then area <> 'roots' or action = 'read'
    when 'tech' then area <> 'roots'
      and not (area = any (ops.personal_areas()))
      and (action = 'read' or not (area = any (ops.roster_areas())))
    when 'external' then false
    else area = 'me' or (action = 'read' and area = any (ops.public_areas()))
      or (level = 'recruiting' and area in ('recruitments', 'recruiting'))
  end;
end;
$$;

-- Whether a member may connect the aiku command and MCP clients: not with 외부, which
-- opens the public site only. A connection already made stops working with it too.
create function access.may_connect(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$ select coalesce(public.member_access_level(p_member) <> 'external', false) $$;
revoke all on function access.may_connect(uuid) from public;

-- After someone was named to a position or taken from it: the right that goes with it
-- is given for that generation, or taken back when no position of theirs brings it any
-- more. A right given apart (access.set) that is another one stays.
create function ops.follow_position(p_member uuid, p_generation integer, p_title text)
returns void
language plpgsql
set search_path to ''
as $$
declare
  v_level text := ops.title_level(p_title);
  -- The highest right their positions of that generation bring now.
  due text := (select ops.title_level(o.title) from public.generation_officers() o
    where o.member_id = p_member and o.generation_number = p_generation and ops.title_level(o.title) is not null
    order by array_position(public.access_levels(), ops.title_level(o.title)) limit 1);
begin
  -- A generation of the past has no rights to give.
  if v_level is null or p_generation < public.generation_in_office() then
    return;
  end if;
  delete from public.member_access a
  where a.member_id = p_member and a.generation_number = p_generation and a.level = v_level
    and a.level is distinct from due;
  if due is not null then
    insert into public.member_access (member_id, generation_number, level) values (p_member, p_generation, due)
    on conflict (member_id, generation_number) do update set level = excluded.level
    where array_position(public.access_levels(), excluded.level)
      < array_position(public.access_levels(), member_access.level);
  end if;
end;
$$;
revoke all on function ops.follow_position(uuid, integer, text) from public;

drop function ops.access_json();
-- Who has which right. Everyone above 일반 when nothing is asked for.
create function ops.access_json(p_level text, p_all boolean)
returns jsonb
language sql
stable
set search_path to ''
as $$
  with office as materialized (
    select public.generation_in_office() as number
  ), leveled as materialized (
    select m.id, m.name, g.number, l.level
    from public.member_levels(array(select x.id from public.members x)) l
    join public.members m on m.id = l.member_id
    join public.generations g on g.id = m.generation_id
  ), titled as materialized (
    select o.member_id, jsonb_agg(o.title order by array_position(ops.position_titles(), o.title)) as titles
    from public.generation_officers() o, office where o.generation_number = office.number group by 1
  )
  select jsonb_build_object(
    'generation', (select number || '기' from office),
    'next_generation', (select t.number || '기' from public.generation_terms() t, office where t.number = office.number + 1),
    -- The day the rights of a term pass to the next generation.
    'handover_on', (select t.starts_on from public.generation_terms() t, office where t.number = office.number + 1),
    'counts', (select jsonb_object_agg(k.level, (select count(*) from leveled l where l.level = k.level))
      from unnest(public.access_levels()) as k (level)),
    'count', (select count(*) from leveled l
      where p_all or l.level = p_level or (p_level is null and l.level not in ('general', 'external'))),
    'members', (select coalesce(jsonb_agg(ops.member_brief(l.id) || jsonb_build_object(
          'level', l.level,
          -- Theirs from handover_on, given beforehand.
          'next_level', (select a.level from public.member_access a
            where a.member_id = l.id and a.generation_number = office.number + 1),
          'titles', coalesce((select t.titles from titled t where t.member_id = l.id), '[]'))
        order by array_position(public.access_levels(), l.level), l.number desc, l.name), '[]')
      from leveled l, office
      where p_all or l.level = p_level or (p_level is null and l.level not in ('general', 'external'))))
$$;
revoke all on function ops.access_json(text, boolean) from public;

create or replace function ops.access_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_level text;
begin
  perform ops.require(p_actor, 'access:read');
  args := ops.args(p_args, 'level', 'all');
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level is not null and not (v_level = any (public.access_levels())) then
    perform ops.fail('OPS_INVALID_ARGS',
      'level에 external, general, tech, president, recruiting, root 중 하나를 지정해 주세요.');
  end if;
  if v_level is not null and coalesce(ops.arg_bool(args, 'all'), false) then
    perform ops.fail('OPS_INVALID_ARGS', 'level과 all은 함께 지정할 수 없습니다.');
  end if;
  return ops.access_json(v_level, coalesce(ops.arg_bool(args, 'all'), false));
end;
$$;

create or replace function ops.access_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_members uuid[];
  v_level text;
  v_before jsonb;
  -- The generation in office, by number: it may have no row yet.
  v_number integer := public.generation_in_office();
  own_before text := public.member_access_level(p_actor);
  standing boolean;
  result jsonb;
begin
  perform ops.require(p_actor, 'access:write');
  args := ops.args(p_args, 'members', 'level', 'dry_run');
  if ops.arg_list(args, 'members') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'members에 권한을 변경할 학회원의 이름을 지정해 주세요.');
  end if;
  v_members := ops.select_members(jsonb_build_object('members', args -> 'members'));
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level = 'root' then
    perform ops.fail('OPS_INVALID_ARGS', '루트 권한은 루트만 roots_transfer로 이전할 수 있습니다.');
  end if;
  if v_level is null or not (v_level = any (public.access_levels())) then
    perform ops.fail('OPS_INVALID_ARGS',
      'level에 external, general, tech, president, recruiting 중 하나를 지정해 주세요.');
  end if;
  standing := v_level in ('general', 'external');
  select jsonb_object_agg(m.id, public.member_access_level(m.id)) into v_before from unnest(v_members) as m (id);

  -- What is theirs from now on: 외부 and 일반 leave nothing of a term behind, the next
  -- one's included; a right of the term leaves the other two and the next term's as they are.
  if exists (select 1 from unnest(v_members) as m (id) where not exists (
        select 1 from public.member_access a where a.member_id = m.id and a.level = v_level
          and a.generation_number is not distinct from case when standing then null else v_number end))
     or (standing and exists (select 1 from public.member_access a
        where a.member_id = any (v_members) and a.generation_number >= v_number - 1)) then
    perform ops.begin_write(p_actor, format('access.set: %s %s',
      (select string_agg(m.name, ', ' order by m.name) from public.members m where m.id = any (v_members)), v_level));
    if standing then
      delete from public.member_access a
      where a.member_id = any (v_members) and a.generation_number >= v_number - 1;
    end if;
    insert into public.member_access (member_id, generation_number, level)
    select m.id, case when standing then null else v_number end, v_level from unnest(v_members) as m (id)
    on conflict (member_id, generation_number) do update set level = excluded.level
    where member_access.level <> excluded.level;
  end if;

  result := jsonb_build_object(
    'generation', v_number || '기',
    'level', v_level,
    'count', cardinality(v_members),
    -- The root keeps the root's rights whatever is set.
    'members', (select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
        'before', v_before ->> m.id::text, 'level', public.member_access_level(m.id)))
      from unnest(v_members) as m (id)));
  if public.member_access_level(p_actor) is distinct from own_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', own_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

-- The rest are as they were but for what they ask of the rights.

CREATE OR REPLACE FUNCTION ops.require(p_actor uuid, p_capability text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if not ops.actor_can(p_actor, p_capability) then
    perform ops.fail('OPS_FORBIDDEN',
      '이 작업을 할 권한이 없습니다. 필요한 권한이 배정된 계정으로 로그인해 주세요.');
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_create_code(p_code_hash text, p_client_id text, p_member uuid, p_redirect_uri text, p_code_challenge text, p_resource text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not access.may_connect(p_member) then
    raise exception 'OAUTH_NOT_A_MEMBER' using errcode = '42501';
  end if;
  perform access.oauth_sweep();
  insert into access.oauth_codes
    (code_hash, client_id, member_id, redirect_uri, code_challenge, resource, expires_at)
  values (p_code_hash, p_client_id, p_member, p_redirect_uri, p_code_challenge, p_resource,
          now() + access.oauth_lifetime('code'));
  update access.oauth_clients set last_used_at = now() where id = p_client_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_device_decide(p_member uuid, p_user_code_hash text, p_approve boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not access.may_connect(p_member) then
    raise exception 'OAUTH_NOT_A_MEMBER' using errcode = '42501';
  end if;
  if access.oauth_guessing(p_member) then
    raise exception 'OAUTH_TOO_MANY' using errcode = '54000';
  end if;
  update access.oauth_device_codes
  set status = case when p_approve then 'approved' else 'denied' end, member_id = p_member
  where user_code_hash = p_user_code_hash and status = 'pending' and expires_at > now();
  if found then
    return true;
  end if;
  insert into access.oauth_code_attempts (member_id) values (p_member);
  return false;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_device_show(p_member uuid, p_user_code_hash text)
 RETURNS TABLE(client_name text, device_name text, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not access.may_connect(p_member) then
    raise exception 'OAUTH_NOT_A_MEMBER' using errcode = '42501';
  end if;
  if access.oauth_guessing(p_member) then
    raise exception 'OAUTH_TOO_MANY' using errcode = '54000';
  end if;
  return query
    select c.name, d.device_name, d.expires_at
    from access.oauth_device_codes d
    join access.oauth_clients c on c.id = d.client_id
    where d.user_code_hash = p_user_code_hash and d.status = 'pending' and d.expires_at > now();
  if not found then
    insert into access.oauth_code_attempts (member_id) values (p_member);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_exchange_code(p_code_hash text, p_client_id text, p_redirect_uri text, p_code_challenge text, p_resource text, p_access_hash text, p_refresh_hash text)
 RETURNS TABLE(member_id uuid, expires_in integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  code access.oauth_codes;
begin
  delete from access.oauth_codes c where c.code_hash = p_code_hash returning c.* into code;
  if code.code_hash is null
     or code.expires_at < now()
     or code.client_id <> p_client_id
     or code.redirect_uri <> p_redirect_uri
     or code.code_challenge <> p_code_challenge
     or not access.oauth_same_resource(code.resource, p_resource)
     or not access.may_connect(code.member_id) then
    return;
  end if;
  perform access.oauth_issue(code.client_id, code.member_id, null,
                             coalesce(code.resource, p_resource), p_access_hash, p_refresh_hash);
  member_id := code.member_id;
  expires_in := extract(epoch from access.oauth_lifetime('access'))::integer;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_poll_device(p_device_code_hash text, p_client_id text, p_resource text, p_access_hash text, p_refresh_hash text)
 RETURNS TABLE(status text, member_id uuid, expires_in integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  device access.oauth_device_codes;
begin
  select * into device from access.oauth_device_codes d
  where d.device_code_hash = p_device_code_hash for update;
  if device.device_code_hash is null or device.client_id <> p_client_id
     or not access.oauth_same_resource(device.resource, p_resource) then
    status := 'invalid';
  elsif device.expires_at < now() then
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    status := 'expired';
  -- A second's slack for the network; faster than that, the interval grows.
  elsif device.polled_at is not null
        and now() - device.polled_at < make_interval(secs => device.poll_interval - 1) then
    update access.oauth_device_codes d
    set poll_interval = least(d.poll_interval + 5, 60), polled_at = now()
    where d.device_code_hash = p_device_code_hash;
    status := 'slow_down';
  elsif device.status = 'pending' then
    update access.oauth_device_codes d set polled_at = now()
    where d.device_code_hash = p_device_code_hash;
    status := 'pending';
  elsif device.status = 'denied' then
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    status := 'denied';
  elsif not access.may_connect(device.member_id) then
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    status := 'denied';
  else
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    perform access.oauth_issue(device.client_id, device.member_id, device.device_name,
                               coalesce(device.resource, p_resource), p_access_hash, p_refresh_hash);
    status := 'approved';
    member_id := device.member_id;
    expires_in := extract(epoch from access.oauth_lifetime('access'))::integer;
  end if;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_refresh(p_refresh_hash text, p_client_id text, p_resource text, p_access_hash text, p_new_refresh_hash text)
 RETURNS TABLE(member_id uuid, expires_in integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  token access.oauth_tokens;
  sign_in access.oauth_grants;
begin
  select * into token from access.oauth_tokens t
  where t.token_hash = p_refresh_hash and t.kind = 'refresh' for update;
  if token.token_hash is null then
    return;
  end if;
  select * into sign_in from access.oauth_grants g where g.id = token.grant_id for update;
  if sign_in.revoked_at is not null or sign_in.client_id <> p_client_id
     or not access.oauth_same_resource(sign_in.resource, p_resource)
     or token.expires_at < now() then
    return;
  end if;
  if token.used_at is not null and token.used_at < now() - access.oauth_reuse_grace() then
    update access.oauth_grants g set revoked_at = now() where g.id = sign_in.id;
    delete from access.oauth_tokens t where t.grant_id = sign_in.id;
    return;
  end if;
  if not access.may_connect(sign_in.member_id) then
    return;
  end if;
  update access.oauth_tokens t set used_at = coalesce(t.used_at, now())
  where t.token_hash = p_refresh_hash;
  update access.oauth_grants g set refreshed_at = now() where g.id = sign_in.id;
  insert into access.oauth_tokens (token_hash, grant_id, kind, expires_at) values
    (p_access_hash, sign_in.id, 'access', now() + access.oauth_lifetime('access')),
    (p_new_refresh_hash, sign_in.id, 'refresh', now() + access.oauth_lifetime('refresh'));
  member_id := sign_in.member_id;
  expires_in := extract(epoch from access.oauth_lifetime('access'))::integer;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oauth_token_actor(p_access_hash text)
 RETURNS TABLE(member_id uuid, name text, generation text, level text, resource text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id, m.name, gen.name, public.member_access_level(m.id), g.resource
  from access.oauth_tokens t
  join access.oauth_grants g on g.id = t.grant_id
  join public.members m on m.id = g.member_id
  join public.generations gen on gen.id = m.generation_id
  where t.token_hash = p_access_hash
    and t.kind = 'access'
    and t.expires_at > now()
    and g.revoked_at is null
    and access.may_connect(m.id)
$function$;

CREATE OR REPLACE FUNCTION ops.calendar_link(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform ops.require(p_actor, 'me:read');
  perform ops.args(p_args, variadic '{}'::text[]);
  return ops.calendar_address(public.calendar_feed_key(p_actor));
end;
$function$;

CREATE OR REPLACE FUNCTION ops.calendar_renew(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  args jsonb;
  note constant text := '기존 주소로 구독한 캘린더는 더 이상 갱신되지 않습니다. 새 주소로 다시 구독해야 합니다.';
begin
  perform ops.require(p_actor, 'me:write');
  args := ops.args(p_args, 'dry_run');
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = jsonb_build_object('tables', '[]'::jsonb, 'note', note, 'dry_run', true)::text;
  end if;
  return ops.calendar_address(public.calendar_feed_renew(p_actor))
    || jsonb_build_object('tables', '[]'::jsonb, 'note', note, 'dry_run', false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.member_todos(p_member uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with today as (select (now() at time zone 'Asia/Seoul')::date as day),
  me as (
    select m.id, m.grade
    from public.members m where m.id = p_member),
  sessions as (
    select s.id, s.kind, k.label as kind_label, s.number, s.title, s.held_on, s.ends_on,
           k.members_write, k.takes_attendance,
           public.kind_asks(s.kind, me.grade) as asked
    from me cross join public.activity_sessions s join public.session_kinds k on k.code = s.kind),
  items as (
    select 1 as place, s.held_on, s.number, s.id, jsonb_build_object('type', 'slides', 'talk', t.id) as item
    from sessions s
    join public.session_talks t on t.session_id = s.id
    cross join today
    where s.members_write and coalesce(s.ends_on, s.held_on) >= today.day
      and exists (select 1 from public.session_talk_speakers p where p.talk_id = t.id and p.member_id = p_member)
      and not exists (select 1 from public.session_talk_files f where f.talk_id = t.id)
    union all
    select 2, s.held_on, s.number, s.id, jsonb_build_object('type', 'session')
    from sessions s cross join today
    where s.asked and s.takes_attendance
      and s.held_on <= today.day + 6 and coalesce(s.ends_on, s.held_on) >= today.day)
  select coalesce(jsonb_agg(i.item || jsonb_build_object('session', s.id, 'kind', s.kind,
           'kind_label', s.kind_label, 'number', s.number, 'title', s.title, 'date', s.held_on)
         order by i.place, i.held_on, i.number, i.id, i.item ->> 'talk'), '[]'::jsonb)
  from items i join sessions s on s.id = i.id
$function$;

CREATE OR REPLACE FUNCTION ops.positions_set(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_round public.recruitments;
  v_generation public.generations;
  v_name text;
  keep boolean;
  held boolean;
  replaced uuid[];
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'generation', 'keep_others', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  v_title := ops.resolve_title(ops.arg_text(args, 'title'));
  keep := coalesce(ops.arg_bool(args, 'keep_others'), v_title like '%부원');
  -- The generation being recruited keeps its officers with its round.
  v_round := ops.upcoming_round(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
  if v_round.id is null then
    v_generation := ops.resolve_generation(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
    v_name := v_generation.name;
    select coalesce(bool_or(p.member_id = v_member), false),
      array_agg(p.member_id) filter (where p.member_id <> v_member and not keep)
      into held, replaced
    from public.member_positions p
    where p.generation_id = v_generation.id and p.title = v_title;
  else
    v_name := v_round.generation_number || '기';
    select coalesce(bool_or(o.member_id = v_member), false),
      array_agg(o.member_id) filter (where o.member_id <> v_member and not keep)
      into held, replaced
    from public.recruitment_officers o
    where o.recruitment_id = v_round.id and o.title = v_title;
  end if;

  if not held or replaced is not null then
    perform ops.begin_write(p_actor, format('positions.set: %s %s %s%s',
      v_name, v_title, (select m.name from public.members m where m.id = v_member),
      case when replaced is null then ''
        else ' (' || (select string_agg(m.name, ', ') from public.members m where m.id = any (replaced)) || ' 대신)' end));
    if v_round.id is null then
      delete from public.member_positions p
      where p.generation_id = v_generation.id and p.title = v_title and p.member_id = any (replaced);
      insert into public.member_positions (member_id, generation_id, title)
      values (v_member, v_generation.id, v_title) on conflict do nothing;
    else
      delete from public.recruitment_officers o
      where o.recruitment_id = v_round.id and o.title = v_title and o.member_id = any (replaced);
      insert into public.recruitment_officers (member_id, recruitment_id, title)
      values (v_member, v_round.id, v_title) on conflict do nothing;
    end if;
    perform ops.follow_position(m.id, coalesce(v_generation.number, v_round.generation_number), v_title)
    from unnest(array[v_member] || coalesce(replaced, '{}')) as m (id);
  end if;

  result := jsonb_build_object(
    'generation', v_name,
    'upcoming', v_round.id is not null,
    'title', v_title,
    'member', ops.member_brief(v_member),
    'already_held', held,
    -- The right given with it, for that generation's term.
    'access', ops.title_level(v_title),
    'replaced', ops.members_json(coalesce(replaced, '{}')),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$function$;

CREATE OR REPLACE FUNCTION ops.positions_remove(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_round public.recruitments;
  v_generation public.generations;
  v_name text;
  removed text[];
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'generation', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  if ops.arg_text(args, 'title') is not null then
    v_title := ops.resolve_title(ops.arg_text(args, 'title'));
  end if;
  v_round := ops.upcoming_round(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
  if v_round.id is null then
    v_generation := ops.resolve_generation(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
  end if;
  v_name := coalesce(v_generation.name, v_round.generation_number || '기');
  select array_agg(x.title order by array_position(ops.position_titles(), x.title)) into removed
  from (
    select p.title from public.member_positions p
    where p.member_id = v_member and p.generation_id = v_generation.id
    union all
    select o.title from public.recruitment_officers o
    where o.member_id = v_member and o.recruitment_id = v_round.id
  ) x
  where v_title is null or x.title = v_title;
  if removed is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s은(는) %s에 %s 직책이 없습니다. positions_list로 확인해 보세요.',
      (select m.name from public.members m where m.id = v_member), v_name, coalesce(v_title, '맡은')));
  end if;

  perform ops.begin_write(p_actor, format('positions.remove: %s %s %s', v_name,
    (select m.name from public.members m where m.id = v_member), array_to_string(removed, ', ')));
  delete from public.member_positions p
  where p.member_id = v_member and p.generation_id = v_generation.id and p.title = any (removed);
  delete from public.recruitment_officers o
  where o.member_id = v_member and o.recruitment_id = v_round.id and o.title = any (removed);
  perform ops.follow_position(v_member, coalesce(v_generation.number, v_round.generation_number), t.title)
  from unnest(removed) as t (title);

  result := jsonb_build_object(
    'generation', v_name,
    'upcoming', v_round.id is not null,
    'member', ops.member_brief(v_member),
    'removed', to_jsonb(removed),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$function$;

CREATE OR REPLACE FUNCTION ops.generations_add(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  args jsonb;
  v_number integer;
  newest_before integer := (select max(g.number) from public.generations g);
  office_before integer := public.generation_in_office();
  active_before uuid[];
  v_generation public.generations;
  v_starts date;
  retired uuid[];
  past_officers jsonb := '[]';
  new_officers jsonb;
begin
  perform ops.require(p_actor, 'generations:write');
  args := ops.args(p_args, 'number', 'dry_run');
  v_number := ops.arg_int(args, 'number');
  if v_number is null or v_number < 0 or v_number > 999 then
    perform ops.fail('OPS_INVALID_ARGS', '생성할 기수의 번호(number)를 지정해 주세요. 9기면 9.');
  end if;
  if exists (select 1 from public.generations g where g.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s기는 이미 있습니다.', v_number));
  end if;

  select array_agg(m.id) into active_before from public.members m where not ops.is_ob(m.grade);

  perform ops.begin_write(p_actor, format('generations.add: %s기', v_number));
  insert into public.generations (name) values (v_number || '기') returning * into v_generation;

  if not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기는 권한 전환일이 지나, 생성하는 즉시 현재 기수에 배정된 권한이 종료되고 새 임원을 지정할 수 없게 됩니다. root 회원에게 %s기 생성과 새 임원 지정을 함께 요청해 주세요.',
      v_number, v_number));
  end if;

  select t.starts_on into v_starts from public.generation_terms() t where t.number = v_number;
  new_officers := ops.generation_positions(v_generation.id);
  -- Whose rights end by this, its season having begun.
  if public.generation_in_office() is distinct from office_before then
    select coalesce(jsonb_agg(ops.member_brief(a.member_id) || jsonb_build_object('level', a.level)
        order by array_position(public.access_levels(), a.level)), '[]')
      into past_officers
    from public.member_access a
    where a.generation_number = office_before;
  end if;

  select array_agg(m.id order by g.number, m.sort_order) into retired
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before) and ops.is_ob(m.grade);

  return ops.finish_write(args, jsonb_build_object(
    'generation', jsonb_build_object('id', v_generation.id, 'name', v_generation.name,
      'number', v_generation.number,
      'season', (select s.name from public.seasons s where s.id = v_generation.season_id),
      'starts_on', v_starts),
    'newest', v_number > coalesce(newest_before, -1),
    'in_office', v_number = public.generation_in_office(),
    'retired_to_ob', ops.members_json(coalesce(retired, '{}')),
    'access_ended', past_officers,
    'officers', new_officers,
    'next', case when v_number > coalesce(newest_before, -1) and new_officers = '[]'::jsonb then format(
      '%s기 임원을 positions_set으로 지정해 주세요.%s', v_number,
      case when v_starts > ops.today()
        then format(' 이전 기수에 배정된 권한은 %s기의 권한 전환일인 %s에 종료됩니다.', v_number, v_starts)
        else '' end) end));
end;
$function$;

CREATE OR REPLACE FUNCTION ops.members_remove(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  args jsonb;
  refs text[];
  chosen uuid[];
  refused text;
  plan jsonb;
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, 'members', 'dry_run');
  refs := ops.arg_list(args, 'members');
  if refs is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '삭제할 회원을 members에 이름이나 id로 입력해 주세요. 같은 이름이 여럿이면 "이찬(7)"처럼 기수를 붙입니다. 조건으로 여러 명을 한꺼번에 삭제하지는 않습니다.');
  end if;
  select array_agg(distinct ops.resolve_member_ref(ref, null)) into chosen from unnest(refs) as ref;
  if p_actor = any (chosen) then
    perform ops.fail('OPS_INVALID_ARGS', '자기 자신은 명단에서 삭제할 수 없습니다. 다른 임원에게 요청해 주세요.');
  end if;
  select string_agg(m.name, ', ') into refused
  from access.roots r join public.members m on m.id = r.member_id
  where r.member_id = any (chosen);
  if refused is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'root 회원은 삭제할 수 없습니다: %s. 먼저 roots_transfer로 루트 권한을 이전해야 합니다.', refused));
  end if;

  -- What goes with each member, counted before anything is deleted.
  select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
      'deleted', jsonb_build_object(
        'account', exists (select 1 from public.member_accounts a where a.member_id = m.id),
        'profile', exists (select 1 from public.member_profiles p where p.member_id = m.id),
        'positions', (select count(*) from public.member_positions p where p.member_id = m.id),
        'next_positions', (select count(*) from public.recruitment_officers o where o.member_id = m.id),
        'access', (select count(*) from public.member_access a where a.member_id = m.id and a.generation_number is not null),
        'attendance', (select count(*) from public.attendance a where a.member_id = m.id),
        'point_entries', (select count(*) from public.point_event_members e where e.member_id = m.id)),
      'kept_as_name', jsonb_build_object(
        'projects', (select count(*) from public.project_members p where p.member_id = m.id),
        'talks', (select count(*) from public.session_talk_speakers s where s.member_id = m.id),
        'news', (select count(*) from public.news_members n where n.member_id = m.id),
        'aikuthon_awards', (select count(*) from public.aikuthon_award_members a where a.member_id = m.id),
        'aikuthon_organizers', (select count(*) from public.aikuthon_organizers o where o.member_id = m.id)))
    order by g.number, m.sort_order)
    into plan
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.id = any (chosen);

  perform ops.begin_write(p_actor, format('members.remove: %s명 (%s)', cardinality(chosen),
    (select string_agg(m.name, ', ') from public.members m where m.id = any (chosen))));
  delete from public.members m where m.id = any (chosen);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'members', plan,
    'note', '계정·학번·프로필·직책·권한·출결·활동 점수·캘린더 구독 주소는 함께 삭제되고, 프로젝트·발표·소식·AIKUTHON 기록은 이름만 남습니다. history_undo로 되돌리면 로그인 연결(CLI·MCP 승인)과 캘린더 구독 주소를 제외한 나머지가 복구되며, 캘린더는 새 주소로 다시 구독해야 합니다.'));
end;
$function$;
