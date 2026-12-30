-- access.* and roots.transfer: giving a member rights apart from a position, and
-- handing the root over.
--
--   generations ──< member_access_grants >── members      (this table)
--   access.roots → members → member_accounts              (a root must be able to sign in)
--
-- A member's level came from their position in the newest generation, or from
-- access.roots. A grant gives the president's or the tech officer's level to
-- someone without the position. Like a position it belongs to a generation and
-- counts only while that is the newest, so nobody keeps rights past the handover
-- unnoticed. public.member_access_level stays the one place that decides.
--
-- Who may read: access:read (root, president, tech). Who may write: access:write
-- (root, president), as with positions; the tech officer may not, or they could
-- raise themselves. The root is never a grant: roots.transfer asks for
-- roots:write, which ops.actor_can gives to root alone, and is no batch of the
-- change history, from which the officers undo. The table is closed to API roles.

create table public.member_access_grants (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  generation_id uuid not null references public.generations (id) on delete cascade,
  level text not null check (level in ('president', 'tech')),
  created_at timestamptz not null default now(),
  unique (member_id, generation_id)
);
create index member_access_grants_generation_idx on public.member_access_grants (generation_id);
comment on table public.member_access_grants is
  'Rights given to a member apart from a position, for one generation.';
alter table public.member_access_grants enable row level security;
revoke all on public.member_access_grants from anon, authenticated;
grant select, insert, update, delete on public.member_access_grants to service_role;
select public.admin_track('member_access_grants');

create or replace function public.member_access_level(p_member uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  with newest as (
    select g.id from public.generations g
    where g.number = (select max(number) from public.generations)
  ), held as (
    select case when p.title in ('회장', '부회장') then 'president'
                when p.title = '기술학술부장' then 'tech' end as level
    from public.member_positions p join newest on newest.id = p.generation_id
    where p.member_id = p_member
    union all
    select a.level
    from public.member_access_grants a join newest on newest.id = a.generation_id
    where a.member_id = p_member
  )
  select case
    when not exists (select 1 from public.members m where m.id = p_member) then null
    when exists (select 1 from access.roots r where r.member_id = p_member) then 'root'
    when exists (select 1 from held where level = 'president') then 'president'
    when exists (select 1 from held where level = 'tech') then 'tech'
    else 'member'
  end;
$$;

-- Read, but not changed, by the tech officer.
create or replace function ops.roster_areas()
returns text[]
language sql
immutable
set search_path to ''
as $$ select array['members', 'positions', 'generations', 'access', 'roots'] $$;

-- Everyone with more than a member's rights, and where each has them from.
create function ops.access_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_newest public.generations;
begin
  perform ops.require(p_actor, 'access:read');
  perform ops.args(p_args, variadic array[]::text[]);
  select g.* into v_newest from public.generations g order by g.number desc nulls last limit 1;
  return (
    select jsonb_build_object('generation', v_newest.name, 'count', count(*),
      'members', coalesce(jsonb_agg(x.row order by array_position(array['root', 'president', 'tech'], x.level), x.name), '[]'))
    from (
      select m.name, public.member_access_level(m.id) as level,
        ops.member_brief(m.id) || jsonb_build_object(
          'level', public.member_access_level(m.id),
          'root', exists (select 1 from access.roots r where r.member_id = m.id),
          'titles', (select coalesce(jsonb_agg(p.title order by array_position(ops.position_titles(), p.title)), '[]')
            from public.member_positions p where p.member_id = m.id and p.generation_id = v_newest.id),
          'granted', (select a.level from public.member_access_grants a
            where a.member_id = m.id and a.generation_id = v_newest.id)) as row
      from public.members m
      where m.id in (select r.member_id from access.roots r
        union select p.member_id from public.member_positions p where p.generation_id = v_newest.id
        union select a.member_id from public.member_access_grants a where a.generation_id = v_newest.id)
    ) x);
end;
$$;

create function ops.access_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_name text;
  v_level text;
  v_before text;
  v_newest public.generations;
  own_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'access:write');
  args := ops.args(p_args, 'member', 'level', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level = 'root' then
    perform ops.fail('OPS_INVALID_ARGS', '루트 권한은 루트만 roots_transfer로 이전할 수 있습니다.');
  end if;
  if v_level is null or v_level not in ('president', 'tech', 'none') then
    perform ops.fail('OPS_INVALID_ARGS', 'level에 president, tech, none 중 하나를 지정해 주세요. none은 직책에 따른 권한만 유지합니다.');
  end if;
  select m.name into v_name from public.members m where m.id = v_member;
  select g.* into v_newest from public.generations g order by g.number desc nulls last limit 1;
  select a.level into v_before from public.member_access_grants a
  where a.member_id = v_member and a.generation_id = v_newest.id;

  if coalesce(v_before, 'none') <> v_level then
    perform ops.begin_write(p_actor, format('access.set: %s %s', v_name, v_level));
    if v_level = 'none' then
      delete from public.member_access_grants a
      where a.member_id = v_member and a.generation_id = v_newest.id;
    else
      insert into public.member_access_grants (member_id, generation_id, level)
      values (v_member, v_newest.id, v_level)
      on conflict (member_id, generation_id) do update set level = excluded.level;
    end if;
  end if;

  result := jsonb_build_object(
    'member', ops.member_brief(v_member),
    'generation', v_newest.name,
    'before', coalesce(v_before, 'none'),
    'after', v_level,
    -- With their position, or as root, they may have more than this gives.
    'level', public.member_access_level(v_member));
  if public.member_access_level(p_actor) is distinct from own_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', own_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

-- Gives the caller's own root to another member in one step, so there are as many
-- roots after it as before. The new root can hand it back the same way.
create function ops.roots_transfer(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_name text;
  result jsonb;
begin
  perform ops.require(p_actor, 'roots:write');
  args := ops.args(p_args, 'member', 'dry_run');
  if ops.arg_text(args, 'member') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'member에 루트 권한을 이전받을 학회원을 지정해 주세요.');
  end if;
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  select m.name into v_name from public.members m where m.id = v_member;
  if exists (select 1 from access.roots r where r.member_id = v_member) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s님은 이미 루트입니다.', v_name));
  end if;
  if not exists (select 1 from public.member_accounts a where a.member_id = v_member) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s님은 연결된 로그인 계정이 없습니다. 회원 등록을 마친 학회원에게만 이전할 수 있습니다.', v_name));
  end if;

  delete from access.roots r where r.member_id = p_actor;
  insert into access.roots (member_id) values (v_member);
  result := jsonb_build_object(
    'from', ops.member_brief(p_actor),
    'to', ops.member_brief(v_member),
    -- What the caller is from now on: their position's level, or a member's.
    'your_level', public.member_access_level(p_actor),
    'tables', '[]'::jsonb);
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = (result || jsonb_build_object('dry_run', true))::text;
  end if;
  return result || jsonb_build_object('dry_run', false);
end;
$$;

revoke all on function ops.access_list(uuid, jsonb), ops.access_set(uuid, jsonb),
  ops.roots_transfer(uuid, jsonb) from public;
grant execute on function ops.access_list(uuid, jsonb), ops.access_set(uuid, jsonb),
  ops.roots_transfer(uuid, jsonb) to aiku_agent;
