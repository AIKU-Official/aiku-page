-- When rights pass from one generation's officers to the next: on the day the next
-- generation's first season starts, not when its row is added. And the heads of the
-- other departments, for the organisation chart.
--
--   seasons → generations ──< member_positions >── members          (four more titles)
--   recruitments ──< recruitment_officers >── members               (the same titles)
--   generation number ──< member_access_grants >── members          (was generations.id)
--
-- One notion decides whose officers have the rights, public.generation_in_office():
-- the highest generation whose first season has begun, on the roster or, before its
-- members have joined, being recruited. So adding a generation early ends nobody's
-- rights, and on the first day of its season the former officers' rights end by
-- themselves. Until that generation is on the roster its recruiting still runs, and
-- the former officers keep the recruiting level. A grant (access.set) belongs to the
-- generation in office, which may have no row yet, so it is kept by its number.
--
-- 기획부장, 재정총무부장, 대외협력부장 and 홍보전략부장 are positions without rights:
-- member_access_level reads 회장, 부회장 and 기술학술부장 only.
--
-- Who may read: every title everyone, as Members shows them; the next generation's
-- (recruitment_officers) positions:read (root, president, tech). Who may write: positions:write, access:write (root, president).

alter table public.member_positions drop constraint member_positions_title_valid;
alter table public.member_positions add constraint member_positions_title_valid
  check (title in ('회장', '부회장', '기획부장', '재정총무부장', '대외협력부장', '홍보전략부장', '기술학술부장'));
alter table public.recruitment_officers drop constraint recruitment_officers_title_check;
alter table public.recruitment_officers add constraint recruitment_officers_title_check
  check (title in ('회장', '부회장', '기획부장', '재정총무부장', '대외협력부장', '홍보전략부장', '기술학술부장'));

create or replace function ops.position_title_codes()
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select jsonb_build_object('president', '회장', 'vice_president', '부회장', 'planning', '기획부장',
    'finance', '재정총무부장', 'external', '대외협력부장', 'publicity', '홍보전략부장', 'tech', '기술학술부장')
$$;

alter table public.member_access_grants add column generation_number integer;
update public.member_access_grants a set generation_number = g.number
from public.generations g where g.id = a.generation_id;
alter table public.member_access_grants
  alter column generation_number set not null,
  drop column generation_id,
  add constraint member_access_grants_member_generation_key unique (member_id, generation_number);
comment on table public.member_access_grants is
  'Rights given to a member apart from a position, while a generation is in office.';

-- Every generation, with the first day of its first season: those on the roster
-- (seated), and the one being recruited, six months after the newest, as
-- generations_derive_season will have it. A generation of no known season has begun.
create function public.generation_terms()
returns table (number integer, starts_on date, seated boolean, begun boolean)
language sql
stable
security definer
set search_path to ''
as $$
  with today as (
    select (now() at time zone 'Asia/Seoul')::date as day
  ), seated as (
    select g.number, s.starts_on
    from public.generations g left join public.seasons s on s.id = g.season_id
    where g.number is not null
  ), recruited as (
    select n.number + 1 as number, (n.starts_on + interval '6 months')::date as starts_on
    from seated n
    where n.number = (select max(x.number) from seated x)
      and exists (select 1 from public.recruitments r where r.generation_number = n.number + 1)
  )
  select s.number, s.starts_on, true, coalesce(s.starts_on <= today.day, true) from seated s, today
  union all
  select r.number, r.starts_on, false, coalesce(r.starts_on <= today.day, false) from recruited r, today
$$;

create function public.generation_in_office()
returns integer
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(max(t.number) filter (where t.begun), max(t.number)) from public.generation_terms() t
$$;

-- Who holds which position, wherever the generation's officers are kept.
create function public.generation_officers()
returns table (generation_number integer, member_id uuid, title text)
language sql
stable
security definer
set search_path to ''
as $$
  select g.number, p.member_id, p.title
  from public.member_positions p join public.generations g on g.id = p.generation_id
  union all
  select r.generation_number, o.member_id, o.title
  from public.recruitment_officers o join public.recruitments r on r.id = o.recruitment_id
$$;

-- A member's titles in the generation in office, highest first.
create function public.member_titles(p_member uuid)
returns text[]
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(array_agg(o.title order by array_position(ops.position_titles(), o.title)), '{}')
  from public.generation_officers() o
  where o.member_id = p_member and o.generation_number = public.generation_in_office()
$$;
revoke all on function public.generation_terms(), public.generation_in_office(),
  public.generation_officers(), public.member_titles(uuid) from public, anon, authenticated;
grant execute on function public.generation_terms(), public.generation_in_office(),
  public.generation_officers(), public.member_titles(uuid) to service_role;

create or replace function public.member_access_level(p_member uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  with office as materialized (
    select t.number, t.seated from public.generation_terms() t
    where t.number = public.generation_in_office()
  ), held as (
    select case
      when o.generation_number = office.number then
        case when o.title = '기술학술부장' then 'tech' else 'president' end
      else 'recruiting' end as level
    from public.generation_officers() o, office
    where o.member_id = p_member and o.title in ('회장', '부회장', '기술학술부장')
      and (o.generation_number in (office.number, office.number + 1)
        or (o.generation_number = office.number - 1 and not office.seated))
    union all
    select case when a.generation_number = office.number then a.level else 'recruiting' end
    from public.member_access_grants a, office
    where a.member_id = p_member
      and (a.generation_number = office.number
        or (a.generation_number = office.number - 1 and not office.seated))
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

create or replace function ops.positions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_office integer := public.generation_in_office();
  v_number integer;
  v_round public.recruitments;
  v_generation public.generations;
begin
  perform ops.require(p_actor, 'positions:read');
  args := ops.args(p_args, 'generation');
  v_number := coalesce(ops.arg_int(args, 'generation'), v_office);
  v_round := ops.upcoming_round(v_number);
  if v_round.id is null then
    v_generation := ops.resolve_generation(v_number);
  end if;
  return jsonb_build_object(
    'generation', coalesce(v_generation.name, v_round.generation_number || '기'),
    'in_office', v_number is not distinct from v_office,
    -- Kept with the recruiting round until the generation is on the roster.
    'upcoming', v_round.id is not null,
    -- From this day its officers have their rights.
    'starts_on', (select t.starts_on from public.generation_terms() t where t.number = v_number),
    -- The one after the generation in office, once it is known.
    'next_generation', (select t.number || '기' from public.generation_terms() t where t.number = v_office + 1),
    -- The newest on the roster, by which the older ones become OB.
    'newest_number', (select max(g.number) from public.generations g),
    'titles', to_jsonb(ops.position_titles()),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
end;
$$;

create or replace function ops.access_json()
returns jsonb
language sql
stable
set search_path to ''
as $$
  with office as materialized (
    select public.generation_in_office() as number
  ), listed as materialized (
    select m.id, m.name, public.member_access_level(m.id) as level
    from public.members m
    where m.id in (select r.member_id from access.roots r
      union select o.member_id from public.generation_officers() o, office where o.generation_number >= office.number - 1
      union select a.member_id from public.member_access_grants a, office where a.generation_number >= office.number - 1)
  ), titled as (
    select o.member_id, o.generation_number,
      jsonb_agg(o.title order by array_position(ops.position_titles(), o.title)) as titles
    from public.generation_officers() o group by 1, 2
  )
  select jsonb_build_object(
    'generation', (select number || '기' from office),
    'next_generation', (select t.number || '기' from public.generation_terms() t, office where t.number = office.number + 1),
    -- The day the rights pass to the next generation's officers.
    'handover_on', (select t.starts_on from public.generation_terms() t, office where t.number = office.number + 1),
    'count', (select count(*) from listed l where l.level <> 'member'),
    'members', (select coalesce(jsonb_agg(ops.member_brief(l.id) || jsonb_build_object(
          'level', l.level,
          'root', exists (select 1 from access.roots r where r.member_id = l.id),
          'titles', coalesce((select t.titles from titled t where t.member_id = l.id and t.generation_number = office.number), '[]'),
          'next_titles', coalesce((select t.titles from titled t where t.member_id = l.id and t.generation_number = office.number + 1), '[]'),
          'previous_titles', coalesce((select t.titles from titled t where t.member_id = l.id and t.generation_number = office.number - 1), '[]'),
          'granted', (select a.level from public.member_access_grants a
            where a.member_id = l.id and a.generation_number = office.number))
        order by array_position(array['root', 'president', 'tech', 'recruiting'], l.level), l.name), '[]')
      from listed l, office where l.level <> 'member'))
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
  select jsonb_object_agg(m.id, coalesce(a.level, 'none')) into v_before
  from unnest(v_members) as m (id)
  left join public.member_access_grants a on a.member_id = m.id and a.generation_number = v_number;

  if exists (select 1 from jsonb_each_text(v_before) b where b.value <> v_level) then
    perform ops.begin_write(p_actor, format('access.set: %s %s',
      (select string_agg(m.name, ', ' order by m.name) from public.members m where m.id = any (v_members)), v_level));
    if v_level = 'none' then
      delete from public.member_access_grants a
      where a.member_id = any (v_members) and a.generation_number = v_number;
    else
      insert into public.member_access_grants (member_id, generation_number, level)
      select m.id, v_number, v_level from unnest(v_members) as m (id)
      on conflict (member_id, generation_number) do update set level = excluded.level
      where member_access_grants.level <> excluded.level;
    end if;
  end if;

  result := jsonb_build_object(
    'generation', v_number || '기',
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

-- The rounds only: who may work on them is access.list's to say.
create or replace function ops.recruitments_list(p_actor uuid, p_args jsonb)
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
      from public.recruitments r));
end;
$$;

create or replace function ops.generations_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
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
      '%s기는 시즌이 이미 시작되어, 생성하는 즉시 현재 임원의 권한이 종료되고 새 임원을 지정할 수 없게 됩니다. root 회원에게 %s기 생성과 새 임원 지정을 함께 요청해 주세요.',
      v_number, v_number));
  end if;

  select t.starts_on into v_starts from public.generation_terms() t where t.number = v_number;
  new_officers := ops.generation_positions(v_generation.id);
  -- Whose rights end by this, its season having begun.
  if public.generation_in_office() is distinct from office_before then
    select coalesce(jsonb_agg(ops.member_brief(o.member_id) || jsonb_build_object('title', o.title)
        order by array_position(ops.position_titles(), o.title)), '[]')
      into past_officers
    from public.generation_officers() o
    where o.generation_number = office_before and o.title in ('회장', '부회장', '기술학술부장');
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
    'officers_no_longer_current', past_officers,
    'officers', new_officers,
    'next', case when v_number > coalesce(newest_before, -1) and new_officers = '[]'::jsonb then format(
      '%s기 임원을 positions_set으로 지정해 주세요.%s', v_number,
      case when v_starts > ops.today()
        then format(' 이전 기수 임원의 권한은 %s기의 첫 시즌이 시작되는 %s에 종료됩니다.', v_number, v_starts)
        else '' end) end));
end;
$$;

-- The generation in office, not the newest row, where no generation is named; and
-- the roster's title, of which a member may now hold several.
do $migration$
declare
  phrases constant text[][] := array[
    ['ops.positions_set(uuid,jsonb)', 'ops.arg_int(args, ''generation'')',
     'coalesce(ops.arg_int(args, ''generation''), public.generation_in_office())'],
    ['ops.positions_remove(uuid,jsonb)', 'ops.arg_int(args, ''generation'')',
     'coalesce(ops.arg_int(args, ''generation''), public.generation_in_office())'],
    ['ops.members_roster(uuid,jsonb)', '(select p.title from public.member_positions p
       join public.generations pg on pg.id = p.generation_id
       where p.member_id = m.id
         and pg.number = (select max(x.number) from public.generations x)
       limit 1)', '(public.member_titles(m.id))[1]']];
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
