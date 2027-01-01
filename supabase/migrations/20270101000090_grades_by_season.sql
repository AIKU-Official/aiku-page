-- Grades change on the day a season starts, and a right goes to the term it is meant for.
--
--   seasons --> generation_on(day) --> settled_grade --> members.grade --> member_access (외부 for an OB)
--                                          ^
--        generations added, an OT moved, a grade given, and every hour (pg_cron)
--
-- What it changes:
--   * who is 주니어, 시니어 and OB followed the newest generation on the roster, from the moment
--     it was added, while attendance, points and the warnings followed the seasons. Now one
--     rule, settled_grade, says it for all of them, by the newest generation of the day: a
--     generation may be added before its OT and changes nobody until then, and the day comes
--     whether or not it has been added;
--   * nobody has to be there on that day: settle_grades_by_clock runs every hour in the
--     database and is kept in the change history when it changed somebody;
--   * a grade given by hand that the rule would undo is pinned, now 주니어 in the generation
--     before the newest too;
--   * access.set gives a right in the terms the member holds a position in, and not always in
--     that of the generation in office, by which the next generation's officers lost it on
--     their handover_day. Whoever is left without one for that day is warned about.
--
-- No table is added. Who may call the functions: nobody from outside but through ops.

-- ---------------------------------------------------------------------------
-- The rule
-- ---------------------------------------------------------------------------

-- The grade somebody has who is so many generations behind the newest: 시니어 from one, OB
-- from two. 활동 OB is given by hand, and a grade is never taken back.
create function public.settled_grade(p_grade text, p_age integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_grade not in ('junior', 'senior') then p_grade
    when p_age >= 2 then 'ob' when p_age = 1 then 'senior' else p_grade end
$$;
revoke execute on function public.settled_grade(text, integer) from public, anon, authenticated;
grant execute on function public.settled_grade(text, integer) to service_role;

-- Everybody's grade as the rule has it today, but for those pinned.
create function public.settle_grades()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_newest integer := public.generation_on((now() at time zone 'Asia/Seoul')::date);
  v_changed integer;
begin
  update public.members m set grade = public.settled_grade(m.grade, v_newest - g.number)
  from public.generations g
  where g.id = m.generation_id and not m.grade_pinned
    and m.grade <> public.settled_grade(m.grade, v_newest - g.number);
  get diagnostics v_changed = row_count;
  return v_changed;
end;
$$;
revoke execute on function public.settle_grades() from public, anon, authenticated;

-- One member's, as they are added or changed.
drop trigger members_apply_ob_rule on public.members;
drop function public.members_apply_ob_rule();
create function public.members_settle_grade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.grade_pinned and new.grade in ('junior', 'senior')
     and current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    new.grade := public.settled_grade(new.grade, public.generation_on((now() at time zone 'Asia/Seoul')::date)
      - (select g.number from public.generations g where g.id = new.generation_id));
  end if;
  return new;
end;
$$;
revoke execute on function public.members_settle_grade() from public, anon, authenticated;
create trigger members_settle_grade before insert or update on public.members
  for each row execute function public.members_settle_grade();

-- A generation added after its season has started, or one whose season is changed.
drop trigger generations_promote_members on public.generations;
drop trigger generations_retire_members on public.generations;
drop function public.generations_promote_members();
drop function public.generations_retire_members();
create function public.generations_settle_grades()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    perform public.settle_grades();
  end if;
  return null;
end;
$$;
revoke execute on function public.generations_settle_grades() from public, anon, authenticated;
create trigger generations_settle_grades after insert or update of name, number, season_id on public.generations
  for each statement execute function public.generations_settle_grades();

-- An OT entered for a day that has come starts its season at once.

create or replace function public.activity_sessions_settle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return null;
  end if;
  if tg_op = 'UPDATE' and (old.kind, old.held_on) = (new.kind, new.held_on) then
    return null;
  end if;
  if exists (select 1 from public.official_days start join public.official_days base on base.code = start.follows
             where start.code = 'season_start_day'
               and base.session_kind in (case when tg_op <> 'INSERT' then old.kind end,
                                         case when tg_op <> 'DELETE' then new.kind end)) then
    perform public.settle_seasons();
    perform public.settle_grades();
  end if;
  return null;
end;
$$;

-- The day itself, on which nobody need do anything. An entry of its own in the change history,
-- without a member, and none while there is nothing to change.
create function public.settle_grades_by_clock()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_batch uuid;
  v_changed integer;
begin
  insert into public.admin_change_batches (member_id, summary) values (null, '') returning id into v_batch;
  perform set_config('aiku.admin_batch', v_batch::text, true);
  v_changed := public.settle_grades();
  perform set_config('aiku.admin_batch', '', true);
  if v_changed = 0 then
    delete from public.admin_change_batches b where b.id = v_batch;
  else
    update public.admin_change_batches b
    set summary = format('%s 시즌 시작에 따른 등급 자동 변경: %s명',
      (select s.name from public.seasons s where v_today between s.starts_on and s.ends_on), v_changed)
    where b.id = v_batch;
  end if;
end;
$$;
revoke execute on function public.settle_grades_by_clock() from public, anon, authenticated;

-- Every hour and not once a day, so that one that fails is made up for; the hour of
-- midnight in Korea is among them.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('settle-grades', '0 * * * *', 'select public.settle_grades_by_clock()');

-- The grade on any day: today's is the one kept; on another it follows from the seasons, but
-- for who is pinned or OB already, who stay so from today on.
create or replace function public.grade_on(p_member public.members, p_day date)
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
    else 'ob' end
  from public.generations mine
  left join public.seasons s on s.id = mine.season_id
  cross join (select public.generation_on(p_day) as on_day,
    public.generation_on((now() at time zone 'Asia/Seoul')::date) as today) as newest
  where mine.id = p_member.generation_id
$$;

-- ---------------------------------------------------------------------------
-- The commands
-- ---------------------------------------------------------------------------

-- The newest generation of today, by which a grade has to be pinned or not.

create or replace function ops.positions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_office integer := public.generation_in_office();
  v_number integer;
  v_upcoming boolean;
begin
  perform ops.require(p_actor, 'positions:read');
  args := ops.args(p_args, 'generation');
  v_number := coalesce(ops.arg_int(args, 'generation'), v_office);
  v_upcoming := ops.is_upcoming(v_number);
  return jsonb_build_object(
    'generation', v_number || '기',
    'in_office', v_number is not distinct from v_office,
    -- Being recruited, and not on the roster yet.
    'upcoming', v_upcoming,
    -- Its officers have their rights from the first, and alone from the second.
    'shared_rights_day', (select t.shared_rights_day from public.generation_terms() t where t.number = v_number),
    'handover_day', (select t.handover_day from public.generation_terms() t where t.number = v_number),
    -- The one after the generation in office, once it is known.
    'next_generation', (select t.number || '기' from public.generation_terms() t where t.number = v_office + 1),
    -- The newest whose season has started, by which the older ones are 시니어 and OB.
    'newest_number', public.generation_on(ops.today()),
    'titles', to_jsonb(ops.position_titles()),
    'positions', ops.generation_positions(v_number));
end;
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
          or coalesce(public.settled_grade(v_grade, v_newest - g.number) <> v_grade, false) end) as grade_pinned,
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
  select array_agg(m.id order by g.number, m.sort_order) into retired
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before) and ops.is_ob(public.grade_on(m, v_start));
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
    'access_ended', past_officers,
    'officers', new_officers,
    'next', case when v_number > coalesce(newest_before, -1) and new_officers = '[]'::jsonb then format(
      '%s기 임원을 positions_set으로 지정해 주세요.%s', v_number,
      case when v_handover > ops.today()
        then format(' 이전 기수에 배정된 권한은 %s기의 권한 전환일인 %s에 종료됩니다.', v_number, v_handover)
        else '' end) end));
end;
$$;

-- The terms a right is given in: of those open today, each the member has a right or a
-- position with a right in; without any, each they hold another position in; without that
-- too, the one in office.
create function ops.right_terms(p_member uuid)
returns setof integer
language sql
stable
set search_path = ''
as $$
  with term as materialized (
    select t.number, case
        when exists (select 1 from public.member_access a where a.member_id = p_member and a.generation_number = t.number)
          or bool_or(k.level is not null) then 1
        when count(k.id) > 0 then 2
        when t.number = public.generation_in_office() then 3 end as place
    from public.open_terms() as t (number)
    left join public.member_positions p on p.member_id = p_member and p.generation_number = t.number
    left join public.positions k on k.title = p.title
    group by t.number
  )
  select term.number from term where term.place = (select min(x.place) from term x)
$$;
revoke execute on function ops.right_terms(uuid) from public;

create or replace function ops.access_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
  line text;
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
    perform ops.fail('OPS_INVALID_ARGS', format('level에 %s 중 하나를 지정해 주세요.',
      array_to_string(array_remove(public.access_levels(), 'root'), ', ')));
  end if;
  standing := v_level in ('general', 'external');
  select jsonb_object_agg(m.id, public.member_access_level(m.id)) into v_before from unnest(v_members) as m (id);

  perform ops.watch(p_actor, v_members);
  -- What this choice in particular does not change, or takes with it.
  for line in
    select ops.name_list(array_agg(x.id)) || ': ' || x.said
    from (
      select m.id, case v_before ->> m.id::text
          when 'root' then '루트 권한이 그대로 유지됩니다.'
          when v_level then case when standing or not exists (
              select 1 from ops.right_terms(m.id) as t (number)
              where not exists (select 1 from public.member_access a
                where a.member_id = m.id and a.generation_number = t.number and a.level = v_level))
            then format('이미 %s 권한입니다.', ops.term_label('access', v_level)) end end as said
      from unnest(v_members) as m (id)
      union all
      select a.member_id, format('%s기에 배정된 %s 권한이 함께 해제됩니다.', a.generation_number, ops.term_label('access', a.level))
      from public.member_access a
      where standing and a.member_id = any (v_members) and a.generation_number > v_number) x
    where x.said is not null
    group by x.said order by x.said
  loop
    perform ops.warn(line);
  end loop;

  -- What is theirs from now on: 외부 and 일반 leave nothing of a term behind, the next one's
  -- included. A right of a term is given in the terms it is meant for (ops.right_terms), in
  -- place of the one they have there.
  if exists (select 1 from unnest(v_members) as m (id)
      left join lateral ops.right_terms(m.id) as t (number) on not standing
      where not exists (select 1 from public.member_access a where a.member_id = m.id and a.level = v_level
          and a.generation_number is not distinct from t.number)
        or (standing and exists (select 1 from public.member_access a
          where a.member_id = m.id and a.generation_number >= v_number))) then
    perform ops.begin_write(p_actor, format('access.set: %s %s',
      (select string_agg(m.name, ', ' order by m.name) from public.members m where m.id = any (v_members)), v_level));
    if standing then
      delete from public.member_access a
      where a.member_id = any (v_members) and a.generation_number >= v_number;
    end if;
    insert into public.member_access (member_id, generation_number, level)
    select m.id, t.number, v_level
    from unnest(v_members) as m (id)
    left join lateral ops.right_terms(m.id) as t (number) on not standing
    on conflict (member_id, generation_number) do update set level = excluded.level
    where member_access.level <> excluded.level;
  end if;

  result := jsonb_build_object(
    'generation', v_number || '기',
    'level', v_level,
    'count', cardinality(v_members),
    -- The root keeps the root's rights whatever is set.
    'members', (select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
        'before', v_before ->> m.id::text, 'level', public.member_access_level(m.id),
        'term', case when not standing then ops.access_term(m.id) || '기' end))
      from unnest(v_members) as m (id)));
  return ops.finish_write(args, result || ops.own_access(p_actor, own_before));
end;
$$;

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
  select h.member_id, format('%s기 직책이 둘 이상입니다: %s.', h.number,
      string_agg(h.title, ', ' order by array_position(ops.position_titles(), h.title)))
    from held h group by h.member_id, h.number having count(*) > 1
$$;
