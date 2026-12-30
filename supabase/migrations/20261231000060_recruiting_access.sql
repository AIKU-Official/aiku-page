-- 리크루팅: who runs the recruiting of the next generation, and the page for it.
--
--   recruitments ──< recruitment_officers >── members     (this table)
--   generations  ──< member_access_grants >── members     (its level gains 'recruiting')
--
-- While generation n is active and n+1 is being recruited, both generations'
-- 회장, 부회장 and 기술학술부장 work on it. The next generation has no row in
-- generations yet (it comes when its members join, and would end the present
-- officers' rights), so its officers are kept with its recruiting round. Adding the
-- generation moves them to member_positions, where they are its officers from then
-- on. A new level, 'recruiting', below tech: a member's rights and the recruiting
-- rounds. The next officers have it, and access.set gives it to anyone else.
--
-- Who may read: positions:read and access:read (root, president, tech), and
-- recruitments.list (recruiting:read) for the recruiting level and up. Who may write:
-- positions:write and access:write (root, president). The table is closed to API
-- roles, so the next officers are not public before their generation is.

create table public.recruitment_officers (
  id uuid primary key default gen_random_uuid(),
  recruitment_id uuid not null references public.recruitments (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  title text not null check (title in ('회장', '부회장', '기술학술부장')),
  created_at timestamptz not null default now(),
  unique (recruitment_id, member_id, title)
);
create index recruitment_officers_member_idx on public.recruitment_officers (member_id);
comment on table public.recruitment_officers is
  'The officers of the generation being recruited, until that generation is added.';
alter table public.recruitment_officers enable row level security;
revoke all on public.recruitment_officers from anon, authenticated;
grant select, insert, update, delete on public.recruitment_officers to service_role;
select public.admin_track('recruitment_officers');

alter table public.member_access_grants drop constraint member_access_grants_level_check;
alter table public.member_access_grants add constraint member_access_grants_level_check
  check (level in ('president', 'tech', 'recruiting'));

create or replace function public.member_access_level(p_member uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  with newest as (
    select g.id, g.number from public.generations g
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
    union all
    select 'recruiting'
    from public.recruitment_officers o
    join public.recruitments r on r.id = o.recruitment_id
    join newest on newest.number + 1 = r.generation_number
    where o.member_id = p_member
  )
  select case
    when not exists (select 1 from public.members m where m.id = p_member) then null
    when exists (select 1 from access.roots r where r.member_id = p_member) then 'root'
    when exists (select 1 from held where level = 'president') then 'president'
    when exists (select 1 from held where level = 'tech') then 'tech'
    when exists (select 1 from held where level = 'recruiting') then 'recruiting'
    else 'member'
  end;
$$;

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
    else area = 'me' or (action = 'read' and area = any (ops.public_areas()))
      or (level = 'recruiting' and area in ('recruitments', 'recruiting'))
  end;
end;
$$;

-- The next generation's officers take their positions as it is added. After
-- zz_admin_log, so that undoing the batch takes the positions back before the
-- generation they belong to.
create function public.generations_seat_officers()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.member_positions (member_id, generation_id, title)
  select o.member_id, new.id, o.title
  from public.recruitment_officers o
  join public.recruitments r on r.id = o.recruitment_id
  where r.generation_number = new.number
  on conflict do nothing;
  delete from public.recruitment_officers o
  using public.recruitments r
  where r.id = o.recruitment_id and r.generation_number = new.number;
  return null;
end;
$$;
revoke all on function public.generations_seat_officers() from public, anon, authenticated;
create trigger zzz_seat_officers after insert on public.generations
  for each row execute function public.generations_seat_officers();

-- The round of the generation after the newest, when p_number is that one; null otherwise.
create function ops.upcoming_round(p_number integer)
returns public.recruitments
language sql
stable
set search_path to ''
as $$
  select r from public.recruitments r
  where r.generation_number = p_number
    and p_number = (select max(g.number) + 1 from public.generations g)
$$;

create function ops.round_officers(p_round uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', o.title, 'member', ops.member_brief(o.member_id))
      order by array_position(ops.position_titles(), o.title), m.name), '[]'::jsonb)
  from public.recruitment_officers o
  join public.members m on m.id = o.member_id
  where o.recruitment_id = p_round
$$;

create or replace function ops.positions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_round public.recruitments;
  v_generation public.generations;
begin
  perform ops.require(p_actor, 'positions:read');
  args := ops.args(p_args, 'generation');
  v_round := ops.upcoming_round(ops.arg_int(args, 'generation'));
  if v_round.id is not null then
    return jsonb_build_object(
      'generation', v_round.generation_number || '기',
      'newest', false,
      'upcoming', true,
      'titles', to_jsonb(ops.position_titles()),
      'positions', ops.round_officers(v_round.id));
  end if;
  v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
  return jsonb_build_object(
    'generation', v_generation.name,
    'newest', v_generation.number = (select max(g.number) from public.generations g),
    'upcoming', false,
    'titles', to_jsonb(ops.position_titles()),
    'positions', ops.generation_positions(v_generation.id));
end;
$$;

create or replace function ops.positions_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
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
  keep := coalesce(ops.arg_bool(args, 'keep_others'), false);
  -- The generation being recruited keeps its officers with its round.
  v_round := ops.upcoming_round(ops.arg_int(args, 'generation'));
  if v_round.id is null then
    v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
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
  end if;

  result := jsonb_build_object(
    'generation', v_name,
    'upcoming', v_round.id is not null,
    'title', v_title,
    'member', ops.member_brief(v_member),
    'already_held', held,
    'replaced', ops.members_json(coalesce(replaced, '{}')),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

create or replace function ops.positions_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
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
  v_round := ops.upcoming_round(ops.arg_int(args, 'generation'));
  if v_round.id is null then
    v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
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
$$;

-- Everyone with more than a member's rights, and where each has them from: for
-- access.list, and for recruitments.list, all of whom may open the recruiting page.
create function ops.access_json()
returns jsonb
language sql
stable
set search_path to ''
as $$
  with newest as (
    select g.id, g.name, g.number from public.generations g order by g.number desc nulls last limit 1
  ), upcoming as (
    select r.id, r.generation_number from public.recruitments r
    join newest on r.generation_number = newest.number + 1
  ), holders as (
    select r.member_id from access.roots r
    union select p.member_id from public.member_positions p join newest on newest.id = p.generation_id
    union select a.member_id from public.member_access_grants a join newest on newest.id = a.generation_id
    union select o.member_id from public.recruitment_officers o join upcoming on upcoming.id = o.recruitment_id
  ), listed as (
    select m.name, public.member_access_level(m.id) as level,
      ops.member_brief(m.id) || jsonb_build_object(
        'level', public.member_access_level(m.id),
        'root', exists (select 1 from access.roots r where r.member_id = m.id),
        'titles', (select coalesce(jsonb_agg(p.title order by array_position(ops.position_titles(), p.title)), '[]')
          from public.member_positions p join newest on newest.id = p.generation_id where p.member_id = m.id),
        'next_titles', (select coalesce(jsonb_agg(o.title order by array_position(ops.position_titles(), o.title)), '[]')
          from public.recruitment_officers o join upcoming on upcoming.id = o.recruitment_id where o.member_id = m.id),
        'granted', (select a.level from public.member_access_grants a join newest on newest.id = a.generation_id
          where a.member_id = m.id)) as row
    from public.members m join holders on holders.member_id = m.id
  )
  select jsonb_build_object(
    'generation', (select name from newest),
    'next_generation', (select generation_number || '기' from upcoming),
    'count', (select count(*) from listed),
    'members', (select coalesce(jsonb_agg(l.row
      order by array_position(array['root', 'president', 'tech', 'recruiting'], l.level), l.name), '[]') from listed l))
$$;

create or replace function ops.access_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform ops.require(p_actor, 'access:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return ops.access_json();
end;
$$;

-- Several members at once, always by name: rights are never given to a filter.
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
  v_newest public.generations;
  own_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'access:write');
  args := ops.args(p_args, 'members', 'level', 'dry_run');
  if ops.arg_list(args, 'members') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'members에 권한을 배정할 학회원의 이름을 지정해 주세요.');
  end if;
  v_members := ops.select_members(jsonb_build_object('members', args -> 'members'));
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level = 'root' then
    perform ops.fail('OPS_INVALID_ARGS', '루트 권한은 루트만 roots_transfer로 이전할 수 있습니다.');
  end if;
  if v_level is null or v_level not in ('president', 'tech', 'recruiting', 'none') then
    perform ops.fail('OPS_INVALID_ARGS',
      'level에 president, tech, recruiting, none 중 하나를 지정해 주세요. none은 직책에 따른 권한만 유지합니다.');
  end if;
  select g.* into v_newest from public.generations g order by g.number desc nulls last limit 1;
  select jsonb_object_agg(m.id, coalesce(a.level, 'none')) into v_before
  from unnest(v_members) as m (id)
  left join public.member_access_grants a on a.member_id = m.id and a.generation_id = v_newest.id;

  if exists (select 1 from jsonb_each_text(v_before) b where b.value <> v_level) then
    perform ops.begin_write(p_actor, format('access.set: %s %s',
      (select string_agg(m.name, ', ' order by m.name) from public.members m where m.id = any (v_members)), v_level));
    if v_level = 'none' then
      delete from public.member_access_grants a
      where a.member_id = any (v_members) and a.generation_id = v_newest.id;
    else
      insert into public.member_access_grants (member_id, generation_id, level)
      select m.id, v_newest.id, v_level from unnest(v_members) as m (id)
      on conflict (member_id, generation_id) do update set level = excluded.level
      where member_access_grants.level <> excluded.level;
    end if;
  end if;

  result := jsonb_build_object(
    'generation', v_newest.name,
    'granted', v_level,
    'count', cardinality(v_members),
    -- With their position, or as root, someone may have more than this gives (level).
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

-- Every round, newest first, and who may work on them: what the 리크루팅 page shows.
create function ops.recruitments_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform ops.require(p_actor, 'recruiting:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object(
    'today', ops.today(),
    'rounds', (select coalesce(jsonb_agg(ops.recruitment_json(r.id) order by r.generation_number desc), '[]')
      from public.recruitments r),
    'access', ops.access_json());
end;
$$;

create or replace function ops.recruitments_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  removed jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  removed := ops.recruitment_json(v_row.id) || jsonb_build_object('officers', ops.round_officers(v_row.id));
  -- The officers go with their round, and only those who may name them may end that.
  if removed -> 'officers' <> '[]'::jsonb and not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기 직책이 지정된 리크루팅 회차는 회장단만 삭제할 수 있습니다.', v_row.generation_number));
  end if;
  perform ops.begin_write(p_actor, format('recruitments.remove: %s기 리크루팅', v_row.generation_number));
  delete from public.recruitments r where r.id = v_row.id;
  return ops.finish_write(args, jsonb_build_object('removed', removed));
end;
$$;

-- What generations.add says next, now that officers named beforehand take their
-- positions by themselves; and 리크루팅 for 모집, as the site calls it.
do $migration$
declare
  phrases constant text[][] := array[
    ['ops.generations_add(uuid,jsonb)',
     '''next'', case when past_officers is not null then format(',
     '''officers'', ops.generation_positions(v_generation.id),
    ''next'', case when past_officers is not null
      and ops.generation_positions(v_generation.id) = ''[]''::jsonb then format('],
    ['ops.recruitments_add(uuid,jsonb)', '모집하는 기수 번호', '리크루팅 대상 기수 번호'],
    ['ops.recruitments_add(uuid,jsonb)', '9기 모집이면', '9기 리크루팅이면'],
    ['ops.recruitments_add(uuid,jsonb)', '모집 회차', '리크루팅 회차'],
    ['ops.recruitments_add(uuid,jsonb)', '%s기 모집''', '%s기 리크루팅'''],
    ['ops.recruitments_update(uuid,jsonb)', '%s기 모집''', '%s기 리크루팅'''],
    ['ops.resolve_recruitment(integer)', '모집하는 기수 번호', '리크루팅 대상 기수 번호'],
    ['ops.resolve_recruitment(integer)', '9기 모집이면', '9기 리크루팅이면'],
    ['ops.resolve_recruitment(integer)', '모집 회차', '리크루팅 회차']];
  definition text;
  i integer;
begin
  for i in 1 .. array_length(phrases, 1) loop
    definition := pg_get_functiondef(phrases[i][1]::regprocedure);
    if position(phrases[i][2] in definition) = 0 then
      raise exception '% does not say %', phrases[i][1], phrases[i][2];
    end if;
    execute replace(definition, phrases[i][2], phrases[i][3]);
  end loop;
end;
$migration$;

revoke all on function ops.upcoming_round(integer), ops.round_officers(uuid), ops.access_json(),
  ops.recruitments_list(uuid, jsonb) from public;
grant execute on function ops.recruitments_list(uuid, jsonb) to aiku_agent;
