-- 기수 전환: what the next generation needs, prepared beforehand and carried out step by step.
--
--   recruitments (9) ..> transitions (9) --> transition_members   who joins: name, department
--                                       \-> transition_sessions  the season's sessions: kind, day
--                                                  ^
--   session_kinds --> session_kind_days ..(draft)../   on which weekdays a program meets
--
--   members --> active_ob_members    who stays as 활동 OB when their time as 시니어 ends
--                     \..> settled_grade --> members.grade
--
-- What it does:
--   * the plan is only a plan: transition.run makes it the record (the generation, its members,
--     the sessions), one step at a time, each step kept whole or not at all. What was carried
--     out says so itself (done_at), so that a run that was cut off goes on where it stopped;
--   * rights and grades still change by their own days (handover_day, season_start_day) and not
--     by the button. On that day whoever is in active_ob_members becomes 활동 OB, not OB;
--   * transition.get says how each step stands from the record, whoever entered it and where.
--
-- Who may read and write the tables: the server alone, and through ops.transition_* 회장단 and
-- the root, since the names of who was accepted are in them before they are announced.

create table public.session_kind_days (
  kind text not null references public.session_kinds (code) on update cascade on delete cascade,
  -- In the vacation seasons (winter and summer), or in the two terms.
  in_vacation boolean not null,
  -- 1 Monday to 7 Sunday.
  weekday smallint not null check (weekday between 1 and 7),
  primary key (kind, in_vacation, weekday)
);
comment on table public.session_kind_days is
  'The weekdays a program meets on, for the draft of a season. The same as MEETINGS of the site, which its tests compare.';
-- Senior Momentum alone meets on another day in the terms.
insert into public.session_kind_days (kind, in_vacation, weekday) values
  ('deepintodeep', true, 2), ('deepintodeep', true, 4), ('deepintodeep', false, 2), ('deepintodeep', false, 4),
  ('juniormomentum', true, 2), ('juniormomentum', false, 2),
  ('momentum', true, 4), ('momentum', false, 2),
  ('seminar', true, 4), ('seminar', false, 4);

create table public.active_ob_members (
  member_id uuid primary key references public.members (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.active_ob_members is
  'Who becomes 활동 OB and not OB on the day their time as 시니어 ends. Chosen before that day, kept after it.';

create table public.transitions (
  generation_number integer primary key check (generation_number >= 0),
  -- Who stays as 활동 OB was settled, be it that nobody does.
  active_ob_decided_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.transitions is
  'The preparation of one generation, named by its number since its row in generations is made by the run.';

create table public.transition_members (
  id uuid primary key default gen_random_uuid(),
  generation_number integer not null references public.transitions (generation_number) on delete cascade,
  name text not null,
  department text not null default '',
  sort_order integer not null default 0,
  -- When they were put on the roster.
  done_at timestamptz,
  unique (generation_number, name)
);

create table public.transition_sessions (
  id uuid primary key default gen_random_uuid(),
  generation_number integer not null references public.transitions (generation_number) on delete cascade,
  kind text not null references public.session_kinds (code) on update cascade on delete cascade,
  held_on date not null,
  -- When it was put in the calendar.
  done_at timestamptz,
  unique (generation_number, kind, held_on)
);
create index transition_sessions_kind_idx on public.transition_sessions (kind);

do $$
declare
  t text;
begin
  foreach t in array array['session_kind_days', 'active_ob_members', 'transitions', 'transition_members', 'transition_sessions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    perform public.admin_track(t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- The one rule of the grades, with who stays
-- ---------------------------------------------------------------------------

drop function public.settled_grade(text, integer);
-- The grade somebody has who is so many generations behind the newest: 시니어 from one, OB
-- from two, or 활동 OB for who stays. A grade is never taken back.
create function public.settled_grade(p_grade text, p_age integer, p_stays boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_grade not in ('junior', 'senior') then p_grade
    when p_age >= 2 then case when p_stays then 'active_ob' else 'ob' end
    when p_age = 1 then 'senior' else p_grade end
$$;
revoke execute on function public.settled_grade(text, integer, boolean) from public, anon, authenticated;
grant execute on function public.settled_grade(text, integer, boolean) to service_role;

create function public.stays_active(p_member uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.active_ob_members a where a.member_id = p_member)
$$;
revoke execute on function public.stays_active(uuid) from public, anon, authenticated;
grant execute on function public.stays_active(uuid) to service_role;


create or replace function public.settle_grades()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_newest integer := public.generation_on((now() at time zone 'Asia/Seoul')::date);
  v_changed integer;
begin
  update public.members m set grade = public.settled_grade(m.grade, v_newest - g.number, public.stays_active(m.id))
  from public.generations g
  where g.id = m.generation_id and not m.grade_pinned
    and m.grade <> public.settled_grade(m.grade, v_newest - g.number, public.stays_active(m.id));
  get diagnostics v_changed = row_count;
  return v_changed;
end;
$$;

create or replace function public.members_settle_grade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.grade_pinned and new.grade in ('junior', 'senior')
     and current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    new.grade := public.settled_grade(new.grade, public.generation_on((now() at time zone 'Asia/Seoul')::date)
      - (select g.number from public.generations g where g.id = new.generation_id), public.stays_active(new.id));
  end if;
  return new;
end;
$$;

-- On a day of the past or of the future too.
create or replace function public.grade_on(p_member members, p_day date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when s.starts_on > p_day then null
    when newest.on_day = newest.today
      or (newest.on_day > newest.today and (p_member.grade_pinned or p_member.grade in ('active_ob', 'ob')))
      then p_member.grade
    when mine.number = newest.on_day then 'junior'
    when mine.number = newest.on_day - 1 then 'senior'
    when public.stays_active(p_member.id) then 'active_ob'
    else 'ob' end
  from public.generations mine
  left join public.seasons s on s.id = mine.season_id
  cross join (select public.generation_on(p_day) as on_day,
    public.generation_on((now() at time zone 'Asia/Seoul')::date) as today) as newest
  where mine.id = p_member.generation_id
$$;

create or replace function ops.members_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  chosen uuid[];
  v_grade text;
  v_pinned boolean;
  v_department text;
  v_name text;
  v_generation public.generations;
  taken text;
  v_before jsonb;
  v_newest integer := public.generation_on(ops.today());
  changes jsonb;
  unchanged jsonb;
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, variadic ops.member_selector_keys()
    || array['set_grade', 'set_grade_pinned', 'set_department', 'set_name', 'set_generation', 'dry_run']);
  v_grade := ops.resolve_grade(ops.arg_text(args, 'set_grade'));
  v_pinned := ops.arg_bool(args, 'set_grade_pinned');
  if args ? 'set_department' and jsonb_typeof(args -> 'set_department') <> 'null' then
    v_department := coalesce(ops.arg_text(args, 'set_department'), '');
  end if;
  if ops.arg_text(args, 'set_name') is not null then
    v_name := ops.check_member_name(ops.arg_text(args, 'set_name'));
  end if;
  if ops.arg_int(args, 'set_generation') is not null then
    v_generation := ops.resolve_generation(ops.arg_int(args, 'set_generation'));
  end if;
  if v_grade is null and v_pinned is null and v_department is null and v_name is null
     and v_generation.id is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '변경할 값을 지정해 주세요: set_grade, set_grade_pinned, set_department, set_name, set_generation.');
  end if;

  chosen := ops.select_members(args);
  if v_name is not null and cardinality(chosen) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'set_name은 한 명을 선택할 때만 사용할 수 있습니다. 현재 %s명이 선택되었습니다. members에 한 명만 입력해 주세요.',
      cardinality(chosen)));
  end if;

  -- After the change no two members may share a name within a generation.
  if v_name is not null or v_generation.id is not null then
    with after_change as (
      select m.id,
        case when m.id = any (chosen) then coalesce(v_name, m.name) else m.name end as name,
        case when m.id = any (chosen) then coalesce(v_generation.id, m.generation_id)
          else m.generation_id end as generation_id
      from public.members m
    )
    select string_agg(distinct a.name || ' (' || g.name || ')', ', ') into taken
    from after_change a
    join after_change b on b.name = a.name and b.generation_id = a.generation_id and b.id <> a.id
    join public.generations g on g.id = a.generation_id
    where a.id = any (chosen);
    if taken is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '변경하면 같은 기수에 같은 이름이 둘이 됩니다: %s. 이름이나 기수를 다르게 지정해 주세요.', taken));
    end if;
  end if;
  -- Nor may two people of one project, talk, award or team of organizers.
  if v_name is not null then
    select string_agg(x.record, ', ') into taken
    from (
      select '프로젝트 「' || p.title || '」' as record
      from public.project_members mine
      join public.project_members other on other.project_id = mine.project_id and other.name = v_name and other.id <> mine.id
      join public.projects p on p.id = mine.project_id
      where mine.member_id = chosen[1]
      union all
      select '발표 「' || ops.talk_label(mine.talk_id) || '」'
      from public.session_talk_speakers mine
      join public.session_talk_speakers other on other.talk_id = mine.talk_id and other.name = v_name and other.id <> mine.id
      where mine.member_id = chosen[1]
      union all
      select a.name || ' 수상'
      from public.aikuthon_award_members mine
      join public.aikuthon_award_members other on other.award_id = mine.award_id and other.name = v_name and other.id <> mine.id
      join public.aikuthon_awards w on w.id = mine.award_id
      join public.aikuthons a on a.id = w.aikuthon_id
      where mine.member_id = chosen[1]
      union all
      select a.name || ' 운영진'
      from public.aikuthon_organizers mine
      join public.aikuthon_organizers other on other.aikuthon_id = mine.aikuthon_id and other.name = v_name and other.id <> mine.id
      join public.aikuthons a on a.id = mine.aikuthon_id
      where mine.member_id = chosen[1]
    ) x;
    if taken is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '변경하면 같은 기록에 같은 이름이 둘이 됩니다: %s. 이름을 다르게 지정해 주세요.', taken));
    end if;
  end if;

  select jsonb_object_agg(id, ops.member_state(id)) into v_before from unnest(chosen) as id;

  perform ops.watch(p_actor, chosen);
  perform ops.begin_write(p_actor, format('members.update: %s명 (%s)', cardinality(chosen),
    concat_ws(', ',
      'grade=' || v_grade,
      'grade_pinned=' || v_pinned,
      'department=' || v_department,
      'name=' || v_name,
      'generation=' || v_generation.name)));
  update public.members m set
    grade = n.grade,
    grade_pinned = n.grade_pinned,
    department = n.department,
    name = n.name,
    generation_id = n.generation_id
  from (
    select x.id,
      coalesce(v_grade, x.grade) as grade,
      -- A grade is pinned by itself only where settled_grade would undo it, and stays pinned
      -- where it is given again; anywhere else it goes on with its generation.
      coalesce(v_pinned, case when v_grade is null then x.grade_pinned
        else (x.grade_pinned and x.grade = v_grade)
          or coalesce(public.settled_grade(v_grade, v_newest - g.number, false) <> v_grade, false) end) as grade_pinned,
      coalesce(v_department, x.department) as department,
      coalesce(v_name, x.name) as name,
      g.id as generation_id
    from public.members x
    left join public.generations g on g.id = coalesce(v_generation.id, x.generation_id)
    where x.id = any (chosen)
  ) n
  where m.id = n.id
    and (m.grade, m.grade_pinned, m.department, m.name, m.generation_id)
      is distinct from (n.grade, n.grade_pinned, n.department, n.name, n.generation_id);

  -- Each member's changed fields, before and after (settled_grade may have had a say).
  with states as (
    select t.id, t.ord, v_before -> t.id::text as old_state, ops.member_state(t.id) as new_state
    from unnest(chosen) with ordinality as t(id, ord)
  ),
  diffs as (
    select s.id, s.ord, s.old_state, s.new_state,
      (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(s.new_state) as k
       where s.old_state -> k is distinct from s.new_state -> k) as keys
    from states s
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id,
        'name', d.new_state ->> 'name',
        'before', (select jsonb_object_agg(k, d.old_state -> k) from unnest(d.keys) as k),
        'after', (select jsonb_object_agg(k, d.new_state -> k) from unnest(d.keys) as k))
      order by d.ord) filter (where cardinality(d.keys) > 0), '[]'::jsonb),
    coalesce(jsonb_agg(d.new_state order by d.ord) filter (where cardinality(d.keys) = 0), '[]'::jsonb)
    into changes, unchanged
  from diffs d;

  return ops.finish_write(args, jsonb_build_object(
    'count', jsonb_array_length(changes),
    'changed', changes,
    'unchanged', unchanged));
end;
$$;

-- Adding a generation says apart who stays as 활동 OB.
create or replace function ops.generations_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_number integer;
  newest_before integer := (select max(g.number) from public.generations g);
  office_before integer := public.generation_in_office();
  active_before uuid[];
  juniors_before uuid[];
  v_generation public.generations;
  v_handover date;
  v_start date;
  promoted uuid[];
  retired uuid[];
  staying uuid[];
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
  if v_number > newest_before + 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '최신 기수는 %s기입니다. %s기를 먼저 생성해 주세요.', newest_before, newest_before + 1));
  end if;

  select array_agg(m.id), array_agg(m.id) filter (where m.grade = 'junior') into active_before, juniors_before
  from public.members m where not ops.is_ob(m.grade);

  perform ops.begin_write(p_actor, format('generations.add: %s기', v_number));
  insert into public.generations (name) values (v_number || '기') returning * into v_generation;

  if not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기는 리크루팅 회차가 없고 첫 시즌이 시작되어, 생성하는 즉시 현재 기수에 배정된 권한이 종료되고 새 임원을 지정할 수 없게 됩니다. 루트에게 %s기 생성과 새 임원 지정을 함께 요청해 주세요.',
      v_number, v_number));
  end if;

  select t.handover_day into v_handover from public.generation_terms() t where t.number = v_number;
  new_officers := ops.generation_positions(v_number);
  -- Whose rights end by this: of a generation without a round, whose season has begun.
  if public.generation_in_office() is distinct from office_before then
    select coalesce(jsonb_agg(ops.member_brief(a.member_id) || jsonb_build_object('level', a.level)
        order by array_position(public.access_levels(), a.level)), '[]')
      into past_officers
    from public.member_access a
    where a.generation_number = office_before;
  end if;

  -- Whose grade changes when its season starts, today if it has.
  v_start := greatest((select s.starts_on from public.seasons s where s.id = v_generation.season_id), ops.today());
  select array_agg(m.id order by g.number, m.sort_order) filter (where public.grade_on(m, v_start) = 'ob'),
    array_agg(m.id order by g.number, m.sort_order) filter (where public.grade_on(m, v_start) = 'active_ob')
    into retired, staying
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before);
  select array_agg(m.id order by m.sort_order) into promoted
  from public.members m where m.id = any (juniors_before) and public.grade_on(m, v_start) = 'senior';

  return ops.finish_write(args, jsonb_build_object(
    'generation', jsonb_build_object('id', v_generation.id, 'name', v_generation.name,
      'number', v_generation.number,
      'season', (select s.name from public.seasons s where s.id = v_generation.season_id),
      'season_start_day', (select s.starts_on from public.seasons s where s.id = v_generation.season_id),
      'handover_day', v_handover),
    'newest', v_number > coalesce(newest_before, -1),
    'in_office', v_number = public.generation_in_office(),
    'promoted_to_senior', ops.members_json(coalesce(promoted, '{}')),
    'retired_to_ob', ops.members_json(coalesce(retired, '{}')),
    'staying_active_ob', ops.members_json(coalesce(staying, '{}')),
    'access_ended', past_officers,
    'officers', new_officers,
    'next', case when v_number > coalesce(newest_before, -1) and new_officers = '[]'::jsonb then format(
      '%s기 임원을 positions_set으로 지정해 주세요.%s', v_number,
      case when v_handover > ops.today()
        then format(' 이전 기수에 배정된 권한은 %s기의 권한 전환일인 %s에 종료됩니다.', v_number, v_handover)
        else '' end) end));
end;
$$;

-- Somebody named for the next generation who would be OB by the day its season starts.
create or replace function ops.member_conflicts(p_members uuid[])
returns table (member_id uuid, said text)
language sql
stable
set search_path = ''
as $$
  with office as materialized (
    select public.generation_in_office() as number, public.generation_on(ops.today()) as newest,
      array(select public.open_terms()) as open
  ), held as materialized (
    -- The positions of the generation in office and of the next one.
    select o.member_id, o.generation_number as number, o.title
    from public.member_positions o, office
    where o.member_id = any (p_members) and o.generation_number >= office.number
  ), subject as materialized (
    select m.id, m.grade, ops.term_label('grade', m.grade) as grade_name, g.number,
      l.level, ops.term_label('access', l.level) as level_name,
      office.newest - g.number as age, due.title, due.level as due
    from public.members m
    join public.generations g on g.id = m.generation_id
    join public.member_levels(p_members) l on l.member_id = m.id
    cross join office
    -- The position whose right they are due today.
    left join lateral (select ops.position_label(h.title, h.number) as title, ops.title_level(h.title) as level from held h
      where h.member_id = m.id and h.number = any (office.open) and ops.title_level(h.title) is not null
      order by array_position(public.access_levels(), ops.title_level(h.title)), h.number,
        array_position(ops.position_titles(), h.title) limit 1) due on true
  )
  -- The right: that of the position, else of the grade. The root's is above them all.
  select s.id, format('%s 권한은 현재 직책(%s)에 맞지 않습니다. 맞는 권한은 %s입니다.',
      s.level_name, s.title, ops.term_label('access', s.due))
    from subject s where s.level <> 'root' and s.level <> s.due
  union all
  select s.id, case s.level when 'presidency' then '회장단 권한은 현재 기수의 회장과 부회장, 공동 권한 기간에는 차기 기수의 회장과 부회장에게도 맞는 권한입니다.'
      else '기술학술부장 권한은 현재 기수의 기술학술부장, 공동 권한 기간에는 차기 기수의 기술학술부장에게도 맞는 권한입니다.' end
    from subject s where s.due is null and s.level in ('presidency', 'tech')
  union all
  select s.id, format('%s 권한은 OB 등급에 맞지 않습니다. 맞는 권한은 외부입니다.', s.level_name)
    from subject s where s.due is null and s.grade = 'ob' and s.level not in ('root', 'external')
  union all
  select s.id, format('외부 권한은 %s 등급에 맞지 않습니다. 맞는 권한은 일반입니다.', s.grade_name)
    from subject s where s.due is null and s.grade <> 'ob' and s.level = 'external'
  union all
  -- A right that ends on the handover day though its member goes on in office.
  select s.id, format('%s 직책에 맞는 권한이 %s기에 배정되지 않아 %s기의 권한 전환일부터 적용되지 않습니다.',
      ops.position_label(h.title, h.number), h.number, h.number)
    from subject s join held h on h.member_id = s.id cross join office
    where s.level <> 'root' and s.level = coalesce(s.due, s.level)
      and h.number > office.number and ops.title_level(h.title) is not null
      and not exists (select 1 from public.member_access a where a.member_id = s.id and a.generation_number = h.number)
  union all
  -- The grade: the newest generation of today is 주니어, the one before it 시니어, the rest OB.
  select s.id, format('%s 등급은 %s기에 맞지 않습니다. %s기는 현재 %s입니다.', s.grade_name, s.number, s.number,
      case s.age when 0 then '주니어' when 1 then '시니어' else 'OB' end)
    from subject s where s.age >= 0
      and not s.grade = any (case s.age when 0 then array['junior'] when 1 then array['senior'] else array['active_ob', 'ob'] end)
  union all
  -- The position.
  select s.id, format('OB 등급은 %s기 %s 직책에 맞지 않습니다.', h.number, h.title)
    from subject s join held h on h.member_id = s.id where s.grade = 'ob'
  union all
  select s.id, format('시즌 시작일에 OB가 되어 %s 직책에 맞지 않습니다. 활동 OB로 지정하면 유지됩니다.', ops.position_label(h.title, h.number))
    from subject s join held h on h.member_id = s.id join public.members m on m.id = s.id
    join lateral (select d.day from public.official_days_of(h.number) d where d.code = 'season_start_day') start on true
    where s.grade <> 'ob' and start.day > ops.today() and not m.grade_pinned
      and public.settled_grade(m.grade, h.number - s.number, public.stays_active(m.id)) = 'ob'
  union all
  select h.member_id, format('%s기 직책이 둘 이상입니다: %s.', h.number,
      string_agg(h.title, ', ' order by array_position(ops.position_titles(), h.title)))
    from held h group by h.member_id, h.number having count(*) > 1
$$;

-- The names who was accepted are personal: 기술학술부장 neither reads nor changes a transition.
create or replace function ops.personal_areas()
returns text[]
language sql
immutable
set search_path = ''
as $$
 select array['points', 'attendance', 'profiles', 'accounts', 'student_ids', 'signup_requests', 'history', 'overview', 'transition'] 
$$;
-- A round that is deleted takes its generation's preparation with it.
create or replace function public.drop_ended_term()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer := (to_jsonb(old) ->> case tg_table_name when 'generations' then 'number' else 'generation_number' end)::integer;
begin
  if current_setting('aiku.admin_reverting', true) = 'on'
     or exists (select 1 from public.generations g where g.number = v_number)
     or exists (select 1 from public.recruitments r where r.generation_number = v_number) then
    return null;
  end if;
  delete from public.member_positions p where p.generation_number = v_number;
  delete from public.member_access a where a.generation_number = v_number;
  delete from public.transitions t where t.generation_number = v_number;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- What a transition is about
-- ---------------------------------------------------------------------------

-- The generation being prepared: the one of the newest round, until the next round is
-- registered; null while the newest generation was not recruited here.
create function ops.transition_number()
returns integer
language sql
stable
set search_path = ''
as $$
  select max(r.generation_number)::integer from public.recruitments r
  where r.generation_number >= (select max(g.number) from public.generations g)
$$;

-- As above, for a write.
create function ops.transition_open()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_number integer := ops.transition_number();
begin
  if v_number is null then
    perform ops.fail('OPS_NOT_FOUND', '전환을 준비할 차기 기수가 없습니다. recruitments_add로 리크루팅 회차를 먼저 등록해 주세요.');
  end if;
  return v_number;
end;
$$;

-- Its plan, held so that two people do not write it at once.
create function ops.transition_hold(p_number integer)
returns public.transitions
language plpgsql
set search_path = ''
as $$
declare
  v_plan public.transitions;
begin
  insert into public.transitions (generation_number) values (p_number) on conflict do nothing;
  select * into v_plan from public.transitions t where t.generation_number = p_number for update;
  return v_plan;
end;
$$;

-- The season it begins with, stored or not yet.
create function ops.transition_season(p_number integer, out name text, out starts_on date, out ends_on date)
language sql
stable
set search_path = ''
as $$
  with season as (
    select s.year::integer as year, s.term
    from public.generations g join public.seasons s on s.id = g.season_id
    where g.number = p_number
    union all
    select b.year, b.term
    from public.generations g join public.seasons s on s.id = g.season_id
    cross join lateral public.next_break(s.year, s.term) b
    where g.number = p_number - 1
      and not exists (select 1 from public.generations n where n.number = p_number)
  )
  select parts.name, d.starts_on, d.ends_on
  from season
  cross join lateral public.season_days(season.year, season.term) d
  cross join lateral public.season_name_parts(to_char(season.year % 100, 'FM00') || '-' || season.term) parts
$$;

-- Who becomes OB on the day its season starts, unless they stay as 활동 OB.
create function ops.transition_leaving(p_number integer)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select m.id
  from public.members m
  join public.generations g on g.id = m.generation_id
  where g.number <= p_number - 2 and m.grade in ('junior', 'senior') and not m.grade_pinned
  order by g.number desc, m.sort_order
$$;

-- The days a program would meet on in that season, after the OT and without the holidays
-- in the calendar.
create function ops.transition_draft(p_number integer, p_kind text)
returns date[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(day.day::date order by day.day), '{}')
  from ops.transition_season(p_number) season
  cross join lateral generate_series(season.starts_on + 1, season.ends_on, interval '1 day') as day (day)
  join public.session_kind_days d on d.kind = p_kind and d.in_vacation and d.weekday = extract(isodow from day.day)
  where not exists (select 1 from public.activity_sessions s
    where s.kind = 'holiday' and day.day::date between s.held_on and coalesce(s.ends_on, s.held_on))
$$;

-- What of the plan is not carried out yet, in order.
create function ops.transition_pending(p_number integer)
returns table (step text, label text, place integer)
language sql
stable
set search_path = ''
as $$
  select 'generation', p_number || '기 생성', 0
  where not exists (select 1 from public.generations g where g.number = p_number)
  union all
  select 'members', '신입 회원 등록', 1
  where exists (select 1 from public.transition_members t where t.generation_number = p_number and t.done_at is null)
  union all
  select k.code, k.label || ' 일정 등록', 10 + k.sort_order
  from public.session_kinds k
  where exists (select 1 from public.transition_sessions t
    where t.generation_number = p_number and t.kind = k.code and t.done_at is null)
  order by 3
$$;

create function ops.day_label(p_day date)
returns text
language sql
immutable
set search_path = ''
as $$ select to_char(p_day, 'FMMM"월 "FMDD"일"') $$;

-- The whole of it: the days, every step with how it stands, and the plan. Each step is read
-- from the record, so what was entered on another page or with a command counts as well.
create function ops.transition_json(p_number integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_plan public.transitions;
  v_season record;
  v_days jsonb;
  v_final date;
  v_handover date;
  v_begun boolean;
  v_exists boolean := exists (select 1 from public.generations g where g.number = p_number);
  v_members integer;
  v_planned integer;
  v_vacant text;
  v_leaving uuid[] := array(select ops.transition_leaving(p_number));
  v_stay integer;
  v_kinds jsonb;
  v_unplanned text;
  v_strays integer;
  v_pending text[] := array(select p.step from ops.transition_pending(p_number) p order by p.place);
  v_blocked text[];
  v_seniors integer;
  v_steps jsonb;
begin
  select * into v_plan from public.transitions t where t.generation_number = p_number;
  select * into v_season from ops.transition_season(p_number);
  select jsonb_object_agg(d.code, (select o.day from public.official_days_of(p_number) o where o.code = d.code))
    into v_days from public.official_days d;
  v_final := (v_days ->> 'recruiting_final_day')::date;
  v_handover := (v_days ->> 'handover_day')::date;
  v_begun := v_season.starts_on <= ops.today();

  select string_agg(k.title, ', ' order by k.sort_order) into v_vacant
  from public.positions k
  where k.officer and not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = k.title);
  select count(*) into v_members from public.members m join public.generations g on g.id = m.generation_id where g.number = p_number;
  select count(*) into v_planned from public.transition_members t where t.generation_number = p_number and t.done_at is null;
  select count(*) into v_stay from public.active_ob_members a where a.member_id = any (v_leaving);
  select count(*) into v_seniors
  from public.members m join public.generations g on g.id = m.generation_id
  where g.number = p_number - 1 and m.grade = 'junior' and not m.grade_pinned;

  -- Each program of the season: its plan, its draft, and what the calendar has of it.
  select jsonb_agg(jsonb_build_object(
      'kind', k.code, 'label', k.label,
      'dates', coalesce((select jsonb_agg(t.held_on order by t.held_on) from public.transition_sessions t
        where t.generation_number = p_number and t.kind = k.code), '[]'),
      'draft', to_jsonb(ops.transition_draft(p_number, k.code)),
      'registered', (select count(*) from public.activity_sessions s
        where s.kind = k.code and s.held_on between v_season.starts_on and v_season.ends_on),
      'carried_out', exists (select 1 from public.transition_sessions t
        where t.generation_number = p_number and t.kind = k.code and t.done_at is not null)) order by k.sort_order)
    into v_kinds
  from public.session_kinds k where k.runs_in is not null;
  select string_agg(k ->> 'label', ', ') into v_unplanned from jsonb_array_elements(v_kinds) k
  where k -> 'dates' = '[]'::jsonb and (k ->> 'registered')::integer = 0;
  select count(*) into v_strays from public.transition_sessions t
  where t.generation_number = p_number and t.done_at is null and t.held_on not between v_season.starts_on and v_season.ends_on;

  v_blocked := array_remove(array[
    case when v_final is null then '최종합격자 발표일이 지정되지 않았습니다.'
      when ops.today() < v_final then format('최종합격자 발표일인 %s부터 실행할 수 있습니다.', ops.day_label(v_final)) end,
    case when not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = '회장')
      then p_number || '기 회장이 지정되지 않았습니다.' end,
    case when v_planned = 0 and v_members = 0 then '신입 회원 명단이 입력되지 않았습니다.' end,
    case when not exists (select 1 from jsonb_array_elements(v_kinds) k
        where k -> 'dates' <> '[]'::jsonb or (k ->> 'registered')::integer > 0)
      then '정기 활동 일정이 입력되지 않았습니다.' end,
    case when v_strays > 0 then format('%s 시즌의 기간을 벗어난 정기 활동 날짜가 %s건 있습니다.', v_season.name, v_strays) end], null);

  select jsonb_agg(jsonb_build_object('code', s.code, 'phase', s.phase, 'label', s.label,
      'state', s.state, 'detail', s.detail, 'day', s.day) order by s.place)
    into v_steps
  from (
    select 1 as place, 'officers' as code, 'prepare' as phase, '임원 지정' as label,
      case when v_vacant is null then 'done' else 'todo' end as state,
      coalesce('미지정: ' || v_vacant, '회장, 부회장과 모든 부장이 지정되었습니다.') as detail, null::date as day
    union all
    select 2, 'active_ob', 'prepare', '활동 OB 지정',
      case when v_plan.active_ob_decided_at is not null or v_leaving = '{}' then 'done' else 'todo' end,
      case when v_leaving = '{}' then case when v_begun then '등급 변경이 완료되었습니다.' else 'OB로 변경되는 시니어가 없습니다.' end
        when v_plan.active_ob_decided_at is null then format('시니어 %s명 중 활동 OB로 지정할 회원을 선택해 주세요.', cardinality(v_leaving))
        else format('활동 OB %s명, OB %s명', v_stay, cardinality(v_leaving) - v_stay) end, null
    union all
    select 3, 'new_members', 'prepare', '신입 회원 명단',
      case when v_planned > 0 or v_members > 0 then 'done' else 'todo' end,
      case when v_planned > 0 then format('%s명 입력', v_planned)
        when v_members > 0 then format('%s명 등록됨', v_members) else '합격자 명단을 입력해 주세요.' end, null
    union all
    select 4, 'sessions', 'prepare', '정기 활동 일정',
      case when v_unplanned is null and v_strays = 0 then 'done' else 'todo' end,
      case when v_strays > 0 then format('시즌 기간을 벗어난 날짜 %s건', v_strays)
        when v_unplanned is not null then '미입력: ' || v_unplanned
        else (select string_agg(format('%s %s회', k ->> 'label',
            greatest(jsonb_array_length(k -> 'dates'), (k ->> 'registered')::integer)), ', ') from jsonb_array_elements(v_kinds) k) end, null
    union all
    select 10, 'generation', 'run', p_number || '기 생성', case when v_exists then 'done' else 'todo' end,
      format('%s 시즌에 가입한 기수로 등록합니다.', v_season.name), null
    union all
    select 11, 'members', 'run', '신입 회원 등록', case when v_planned > 0 or v_members = 0 then 'todo' else 'done' end,
      case when v_planned > 0 then v_planned || '명' when v_members > 0 then v_members || '명' else '명단 미입력' end, null
    union all
    select 20 + ord, k ->> 'kind', 'run', (k ->> 'label') || ' 일정 등록',
      case when k ->> 'kind' = any (v_pending) or (k ->> 'registered')::integer = 0 and not (k ->> 'carried_out')::boolean then 'todo' else 'done' end,
      case when k -> 'dates' = '[]'::jsonb and (k ->> 'registered')::integer = 0 then '일정 미입력'
        when k ->> 'kind' = any (v_pending) then format('%s회 (%s ~ %s)', jsonb_array_length(k -> 'dates'),
          ops.day_label((k -> 'dates' ->> 0)::date), ops.day_label((k -> 'dates' ->> -1)::date))
        else format('%s회', k ->> 'registered') end, null
    from jsonb_array_elements(v_kinds) with ordinality as x (k, ord)
    union all
    select 40, 'rights', 'day', '권한 이전', case when v_handover <= ops.today() then 'done' else 'waiting' end,
      case when v_handover is null then '최종합격자 발표일을 지정하면 정해집니다.'
        when v_handover <= ops.today() then p_number || '기에 배정된 권한만 적용됩니다.'
        else format('%s기의 권한이 종료되고 %s기에 배정된 권한만 적용됩니다.', p_number - 1, p_number) end, v_handover
    union all
    select 41, 'grades', 'day', '등급 변경', case when v_begun then 'done' else 'waiting' end,
      case when v_begun then '주니어와 시니어, OB의 등급이 변경되었습니다.'
        else format('시니어 %s명, 활동 OB %s명, OB %s명으로 변경됩니다.', v_seniors, v_stay, cardinality(v_leaving) - v_stay) end, v_season.starts_on
    union all
    select 42, 'points', 'day', '활동 점수 집계', case when v_begun then 'done' else 'waiting' end,
      format('%s 시즌의 활동 점수를 집계합니다.', v_season.name), v_season.starts_on
    where coalesce((select se.counts_points from public.seasons se where se.name = v_season.name), true)
  ) s;

  return jsonb_build_object(
    'generation', p_number || '기', 'generation_number', p_number, 'season', v_season.name,
    'season_ends_on', v_season.ends_on, 'today', ops.today(), 'days', v_days,
    'steps', v_steps,
    'run', jsonb_build_object(
      'state', case when v_plan.started_at is not null and v_pending = '{}' then 'done'
        when v_exists and v_pending = '{}' and v_blocked = '{}' then 'done'
        when v_blocked <> '{}' then 'waiting'
        when v_plan.started_at is not null then 'started' else 'ready' end,
      'pending', to_jsonb(v_pending), 'blocked_by', to_jsonb(v_blocked),
      'started_at', v_plan.started_at, 'finished_at', v_plan.finished_at),
    'active_ob', jsonb_build_object('candidates', coalesce((
      select jsonb_agg(ops.member_brief(u.id) || jsonb_build_object(
          'stays', public.stays_active(u.id),
          'position', (select ops.position_label(p.title, p.generation_number) from public.member_positions p
            join public.positions k on k.title = p.title
            where p.member_id = u.id and p.generation_number = p_number order by k.sort_order limit 1)) order by u.ord)
      from unnest(v_leaving) with ordinality as u (id, ord)), '[]')),
    'new_members', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'department', t.department,
        'carried_out', t.done_at is not null) order by t.sort_order)
      from public.transition_members t where t.generation_number = p_number), '[]'),
    'sessions', v_kinds);
end;
$$;

create function ops.transition_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_number integer;
begin
  perform ops.require(p_actor, 'transition:read');
  perform ops.args(p_args, variadic array[]::text[]);
  v_number := ops.transition_number();
  -- Nothing to prepare until the next round is registered.
  return coalesce(ops.transition_json(v_number), jsonb_build_object('generation', null, 'generation_number', null));
end;
$$;

-- ---------------------------------------------------------------------------
-- The plan
-- ---------------------------------------------------------------------------

-- Who stays as 활동 OB, the whole list at once; an empty one says that nobody does.
create function ops.transition_active_ob_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_number integer;
  v_leaving uuid[];
  v_chosen uuid[];
  v_others text;
begin
  perform ops.require(p_actor, 'transition:write');
  args := ops.args(p_args, 'members', 'dry_run');
  if not args ? 'members' then
    perform ops.fail('OPS_INVALID_ARGS', '활동 OB로 지정할 회원(members)을 지정해 주세요. 해당 회원이 없으면 []를 지정해 주세요.');
  end if;
  v_number := ops.transition_open();
  v_leaving := array(select ops.transition_leaving(v_number));
  v_chosen := array(select distinct ops.resolve_member_ref(ref, v_number - 2) from unnest(ops.arg_list(args, 'members')) as ref);
  select ops.name_list(array_agg(id)) into v_others from unnest(v_chosen) as id where id <> all (v_leaving);
  if v_others is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기의 시즌 시작일에 OB로 변경되는 시니어만 지정할 수 있습니다: %s. 이미 OB인 회원의 등급은 members_update로 변경해 주세요.', v_number, v_others));
  end if;

  perform ops.begin_write(p_actor, format('transition.active_ob_set: %s기 전환, 활동 OB %s명', v_number, cardinality(v_chosen)));
  perform ops.transition_hold(v_number);
  delete from public.active_ob_members a where a.member_id = any (v_leaving) and a.member_id <> all (v_chosen);
  insert into public.active_ob_members (member_id) select id from unnest(v_chosen) as id on conflict do nothing;
  update public.transitions t set active_ob_decided_at = coalesce(t.active_ob_decided_at, now()) where t.generation_number = v_number;
  perform ops.warn(format('%s: 활동 OB로 지정하지 않으면 시즌 시작일에 OB가 되어 %s 직책에 맞지 않습니다.',
      ops.name_list(array[p.member_id]), ops.position_label(p.title, p.generation_number)))
    from public.member_positions p
    where p.generation_number = v_number and p.member_id = any (v_leaving) and p.member_id <> all (v_chosen);

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기',
    'season_start_day', (select s.starts_on from ops.transition_season(v_number) s),
    'active_ob', ops.members_json(array(select id from unnest(v_leaving) as id where id = any (v_chosen))),
    'ob', ops.members_json(array(select id from unnest(v_leaving) as id where id <> all (v_chosen)))));
end;
$$;

-- Who joins, the whole list at once: [{"name": …, "department": …}] or lines "이름, 학과".
create function ops.transition_members_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_number integer;
  v_value jsonb;
  v_rows jsonb := '[]';
  v_line text;
  v_entry jsonb;
  v_twice text;
begin
  perform ops.require(p_actor, 'transition:write');
  args := ops.args(p_args, 'rows', 'dry_run');
  v_value := args -> 'rows';
  if jsonb_typeof(v_value) = 'string' then
    foreach v_line in array regexp_split_to_array(v_value #>> '{}', '[;\n\r]+') loop
      continue when btrim(v_line) = '';
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'name', split_part(v_line, ',', 1), 'department', substr(v_line, length(split_part(v_line, ',', 1)) + 2)));
    end loop;
  elsif jsonb_typeof(v_value) = 'array' then
    for v_entry in select * from jsonb_array_elements(v_value) loop
      v_rows := v_rows || jsonb_build_array(ops.args(v_entry, 'name', 'department'));
    end loop;
  else
    perform ops.fail('OPS_INVALID_ARGS', '신입 회원 명단(rows)을 지정해 주세요. 예: 홍길동, 컴퓨터학과; 김철수, 통계학과.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', ops.check_member_name(r ->> 'name'),
      'department', btrim(coalesce(r ->> 'department', ''))) order by ord), '[]')
    into v_rows from jsonb_array_elements(v_rows) with ordinality as x (r, ord);
  select string_agg(d.name, ', ') into v_twice
  from (select r ->> 'name' as name from jsonb_array_elements(v_rows) r group by 1 having count(*) > 1) d;
  if v_twice is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('같은 이름이 두 번 입력되었습니다: %s. 한 번씩만 입력해 주세요.', v_twice));
  end if;

  v_number := ops.transition_open();
  perform ops.begin_write(p_actor, format('transition.members_set: %s기 신입 회원 명단 %s명', v_number, jsonb_array_length(v_rows)));
  perform ops.transition_hold(v_number);
  if exists (select 1 from public.transition_members t where t.generation_number = v_number and t.done_at is not null) then
    perform ops.fail('OPS_INVALID_ARGS', '신입 회원 등록이 이미 완료되었습니다. 추가할 회원은 members_add로 등록해 주세요.');
  end if;
  delete from public.transition_members t where t.generation_number = v_number;
  insert into public.transition_members (generation_number, name, department, sort_order)
  select v_number, r ->> 'name', r ->> 'department', ord from jsonb_array_elements(v_rows) with ordinality as x (r, ord);

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기', 'count', jsonb_array_length(v_rows), 'rows', v_rows));
end;
$$;

-- The days of one program's sessions in the season, the whole list at once, or the draft of
-- one program or of all of them.
create function ops.transition_sessions_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_number integer;
  v_kinds text[];
  v_kind text;
  v_dates date[];
  v_season record;
  v_stray text;
  v_done text;
  v_draft boolean;
begin
  perform ops.require(p_actor, 'transition:write');
  args := ops.args(p_args, 'kind', 'dates', 'draft', 'dry_run');
  v_draft := coalesce(ops.arg_bool(args, 'draft'), false);
  if v_draft = (args ? 'dates') then
    perform ops.fail('OPS_INVALID_ARGS', '날짜 목록(dates)과 초안 적용(draft) 중 하나를 지정해 주세요.');
  end if;
  if args ? 'kind' or not v_draft then
    v_kinds := array[(ops.schedule_kind(args)).code];
  else
    v_kinds := array(select k.code from public.session_kinds k where k.runs_in is not null order by k.sort_order);
  end if;
  v_number := ops.transition_open();
  select * into v_season from ops.transition_season(v_number);

  perform ops.begin_write(p_actor, format('transition.sessions_set: %s %s', v_season.name,
    (select string_agg(k.label, ', ' order by k.sort_order) from public.session_kinds k where k.code = any (v_kinds))));
  perform ops.transition_hold(v_number);
  select string_agg(k.label, ', ' order by k.sort_order) into v_done from public.session_kinds k
  where k.code = any (v_kinds) and exists (select 1 from public.transition_sessions t
    where t.generation_number = v_number and t.kind = k.code and t.done_at is not null);
  if v_done is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('일정 등록이 이미 완료되었습니다: %s. 변경할 회차는 schedule_set으로 수정해 주세요.', v_done));
  end if;

  foreach v_kind in array v_kinds loop
    v_dates := case when v_draft then ops.transition_draft(v_number, v_kind)
      else array(select distinct ops.arg_date(jsonb_build_object('dates', d), 'dates') from unnest(ops.arg_list(args, 'dates')) as d) end;
    select string_agg(d::text, ', ' order by d) into v_stray from unnest(v_dates) as d
    where d not between v_season.starts_on and v_season.ends_on;
    if v_stray is not null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s 시즌(%s ~ %s)에 포함되지 않는 날짜입니다: %s.',
        v_season.name, v_season.starts_on, v_season.ends_on, v_stray));
    end if;
    delete from public.transition_sessions t
    where t.generation_number = v_number and t.kind = v_kind and t.held_on <> all (v_dates);
    insert into public.transition_sessions (generation_number, kind, held_on)
    select v_number, v_kind, d from unnest(v_dates) as d on conflict do nothing;
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기', 'season', v_season.name,
    'sessions', (select jsonb_agg(jsonb_build_object('kind', k.code, 'label', k.label,
        'dates', coalesce((select jsonb_agg(t.held_on order by t.held_on) from public.transition_sessions t
          where t.generation_number = v_number and t.kind = k.code), '[]')) order by k.sort_order)
      from public.session_kinds k where k.code = any (v_kinds))));
end;
$$;

-- ---------------------------------------------------------------------------
-- The run
-- ---------------------------------------------------------------------------

-- Carries out what is left of the plan, or one step of it. Each call is kept whole or not at
-- all, and what was done stays done: a run that was cut off is called again for the rest.
create function ops.transition_run(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_number integer;
  v_plan public.transitions;
  v_state jsonb;
  v_step text;
  v_steps text[];
  v_labels text;
  v_season record;
  v_names text[];
  v_run uuid;
  v_rows jsonb;
  v_tracks jsonb;
  v_together text := coalesce(current_setting('aiku.together', true), '');
  v_done jsonb := '[]';
begin
  perform ops.require(p_actor, 'transition:write');
  args := ops.args(p_args, 'step', 'dry_run');
  v_number := ops.transition_open();
  v_step := ops.arg_text(args, 'step');
  perform ops.begin_write(p_actor, format('transition.run: %s기 전환', v_number));
  v_plan := ops.transition_hold(v_number);
  v_state := ops.transition_json(v_number);

  if v_state -> 'run' -> 'blocked_by' <> '[]'::jsonb then
    perform ops.fail('OPS_INVALID_ARGS', format('전환을 실행할 수 없습니다. %s',
      (select string_agg(b, ' ') from jsonb_array_elements_text(v_state -> 'run' -> 'blocked_by') b)));
  end if;
  select array_agg(p.step order by p.place), string_agg(p.label, ', ' order by p.place) into v_steps, v_labels
  from ops.transition_pending(v_number) p where v_step is null or p.step = v_step;
  if v_steps is null then
    perform ops.fail('OPS_INVALID_ARGS', case when v_step is null then format('%s기 전환이 이미 완료되었습니다.', v_number)
      else format('실행할 단계가 아닙니다: %s. 남은 단계: %s.', v_step, coalesce(
        (select string_agg(p.step, ', ' order by p.place) from ops.transition_pending(v_number) p), '없음')) end);
  end if;
  if v_step is not null and v_step <> 'generation' and not exists (select 1 from public.generations g where g.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s기 생성(generation)을 먼저 실행해 주세요.', v_number));
  end if;
  -- Said once, before the first step.
  if v_plan.started_at is null then
    perform ops.warn(format('준비가 완료되지 않은 항목이 있습니다. %s: %s', s ->> 'label', s ->> 'detail'))
      from jsonb_array_elements(v_state -> 'steps') s where s ->> 'phase' = 'prepare' and s ->> 'state' = 'todo';
    if v_state -> 'days' ->> 'ot_day' is null then
      perform ops.warn(format('%s OT가 일정에 등록되지 않아 시즌 시작일이 정해지지 않았습니다.', v_state ->> 'season'));
    end if;
  end if;
  update public.transitions t set started_at = coalesce(t.started_at, now()) where t.generation_number = v_number;

  select * into v_season from ops.transition_season(v_number);
  perform set_config('aiku.together', 'on', true);
  foreach v_step in array v_steps loop
    if v_step = 'generation' then
      perform ops.generations_add(p_actor, jsonb_build_object('number', v_number));
    elsif v_step = 'members' then
      -- Whoever was put on the roster by hand meanwhile is there already.
      select array_agg(t.name order by t.sort_order) into v_names
      from public.transition_members t
      where t.generation_number = v_number and t.done_at is null and not exists (
        select 1 from public.members m join public.generations g on g.id = m.generation_id
        where g.number = v_number and m.name = t.name);
      if v_names is not null then
        perform ops.members_add(p_actor, jsonb_build_object('names', to_jsonb(v_names), 'generation', v_number));
        update public.members m set department = t.department
        from public.transition_members t, public.generations g
        where t.generation_number = v_number and t.name = any (v_names) and t.department <> ''
          and g.number = v_number and m.generation_id = g.id and m.name = t.name;
      end if;
      update public.transition_members t set done_at = now() where t.generation_number = v_number and t.done_at is null;
    else
      -- The program's sessions, numbered on from those its run has already.
      v_run := public.program_run_for(v_step, (select min(t.held_on) from public.transition_sessions t
        where t.generation_number = v_number and t.kind = v_step));
      select jsonb_agg(jsonb_build_object('date', x.held_on, 'number', x.number) order by x.number) into v_rows
      from (
        select t.held_on, row_number() over (order by t.held_on)
            + coalesce((select max(s.number) from public.activity_sessions s where s.run_id = v_run), 0) as number
        from public.transition_sessions t
        where t.generation_number = v_number and t.kind = v_step and t.done_at is null
          and not exists (select 1 from public.activity_sessions s where s.run_id = v_run and s.held_on = t.held_on)) x;
      -- The tracks of the last season that had them, until somebody chooses others.
      v_tracks := null;
      if not exists (select 1 from public.program_run_tracks rt where rt.run_id = v_run) then
        select jsonb_agg(coalesce(tag.abbreviation, tag.name) order by rt.sort_order) into v_tracks
        from public.program_run_tracks rt join public.tags tag on tag.id = rt.tag_id
        where rt.run_id = (select r.id from public.program_runs r join public.seasons se on se.id = r.season_id
          where r.kind = v_step and r.id <> v_run and se.starts_on < v_season.starts_on
            and exists (select 1 from public.program_run_tracks x where x.run_id = r.id)
          order by se.starts_on desc limit 1);
      end if;
      if v_rows is not null then
        perform ops.schedule_set(p_actor, jsonb_strip_nulls(jsonb_build_object(
          'season', v_season.name, 'kind', v_step, 'rows', v_rows, 'tracks', v_tracks)));
      end if;
      update public.transition_sessions t set done_at = now()
      where t.generation_number = v_number and t.kind = v_step and t.done_at is null;
    end if;
    v_done := v_done || to_jsonb(v_step);
  end loop;
  perform set_config('aiku.together', v_together, true);

  -- One entry of the history, named for the run and not for what it was made of.
  if v_together <> 'on' then
    update public.admin_change_batches b set summary = left(format('transition.run: %s기 전환 (%s)', v_number, v_labels), 500)
    where b.id = nullif(current_setting('aiku.admin_batch', true), '')::uuid;
  end if;

  update public.transitions t set finished_at = now()
  where t.generation_number = v_number and not exists (select 1 from ops.transition_pending(v_number));
  v_state := ops.transition_json(v_number);
  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기', 'season', v_season.name,
    'steps', (select jsonb_agg(jsonb_build_object('step', s ->> 'code', 'label', s ->> 'label', 'detail', s ->> 'detail') order by ord)
      from jsonb_array_elements(v_state -> 'steps') with ordinality as x (s, ord) where s ->> 'phase' = 'run' and v_done ? (s ->> 'code')),
    'remaining', v_state -> 'run' -> 'pending',
    'finished', v_state -> 'run' -> 'pending' = '[]'::jsonb));
end;
$$;

revoke execute on all functions in schema ops from public;
grant execute on function
  ops.transition_get(uuid, jsonb), ops.transition_active_ob_set(uuid, jsonb), ops.transition_members_set(uuid, jsonb),
  ops.transition_sessions_set(uuid, jsonb), ops.transition_run(uuid, jsonb)
to aiku_agent;
