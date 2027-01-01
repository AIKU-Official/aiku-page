-- One calendar. What is on a day is kept in activity_sessions and nowhere beside it, and
-- everything that shows or changes days asks the same place.
--
--   activity_sessions --\
--                        >--> calendar_entries (view) --> the Dashboard, the calendar
--   aikuthons ----------/                                 subscription, calendar.list
--   session_kind_days ..(draft)..> activity_sessions <-- transition.sessions_set
--
-- What it does:
--   * calendar_entries is every entry of the calendar: the sessions, events, holidays, dates of
--     the university and notices, and of an AIKUTHON its days and those applications are taken;
--   * transition.sessions_set puts a program's sessions in the calendar at once, for the whole
--     half-year, and numbers them by their days. It was a plan kept apart (transition_sessions),
--     which nobody saw until the run; that table, empty in production, is dropped;
--   * the run is of the generation and its members alone.
--
-- Who may read and write: calendar_entries is for the site's server and ops, as its tables are;
-- calendar.list asks for sessions:read and transition.sessions_set for transition:write.

-- ---------------------------------------------------------------------------
-- Everything on a day
-- ---------------------------------------------------------------------------

create view public.calendar_entries with (security_invoker = true) as
  -- A 뒤풀이 is a remark on its session and not an entry.
  select s.id, 'session'::text as source, s.kind, k.label as kind_label, k.program, s.number, s.title, s.note,
    s.held_on as starts_on, s.ends_on, coalesce(run_season.name, day_season.name) as season
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  join public.seasons day_season on day_season.id = s.season_id
  left join public.program_runs r on r.id = s.run_id
  left join public.seasons run_season on run_season.id = r.season_id
  where s.kind <> 'afterparty'
  union all
  -- The days applications to an AIKUTHON are taken: a notice.
  select a.id, 'application', k.code, k.label, 'aikuthon', null, a.name || ' 참가 신청', null,
    a.apply_start_day, case when a.apply_close_day > a.apply_start_day then a.apply_close_day end, se.name
  from public.aikuthons a
  join public.seasons se on se.id = a.season_id
  join public.session_kinds k on k.code = 'notice'
  where a.apply_start_day is not null and a.apply_close_day is not null
  union all
  -- One that attendance was taken for is a session that day already.
  select a.id, 'aikuthon', k.code, k.label, 'aikuthon', null, a.name, null,
    a.starts_on, case when a.ends_on > a.starts_on then a.ends_on end, se.name
  from public.aikuthons a
  join public.seasons se on se.id = a.season_id
  join public.session_kinds k on k.code = case a.kind when 'juniorthon' then 'juniorthon' when 'joint' then 'jointcontest' else 'aikuthon' end
  where not exists (select 1 from public.activity_sessions s join public.session_kinds sk on sk.code = s.kind
    where sk.program = 'aikuthon' and s.held_on = a.starts_on);
comment on view public.calendar_entries is
  'Everything on AIKU''s calendar: the sessions and events, and the AIKUTHONs with the days applications are taken.';
revoke all on public.calendar_entries from public, anon, authenticated, service_role;
grant select on public.calendar_entries to service_role;

create function ops.calendar_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_from date;
  v_to date;
begin
  perform ops.require(p_actor, 'sessions:read');
  args := ops.args(p_args, 'from', 'to');
  v_from := coalesce(ops.arg_date(args, 'from'), ops.today());
  v_to := coalesce(ops.arg_date(args, 'to'), (v_from + interval '1 month')::date);
  if v_to < v_from then
    perform ops.fail('OPS_INVALID_ARGS', '종료일(to)은 시작일(from)보다 앞설 수 없습니다.');
  end if;
  return jsonb_build_object('from', v_from, 'to', v_to, 'entries', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'source', e.source, 'kind', e.kind, 'kind_label', e.kind_label,
        'program', e.program, 'title', e.title, 'note', e.note, 'from', e.starts_on, 'to', coalesce(e.ends_on, e.starts_on),
        'season', e.season) order by e.starts_on, e.kind_label, e.title)
    from public.calendar_entries e
    where e.starts_on <= v_to and coalesce(e.ends_on, e.starts_on) >= v_from), '[]'));
end;
$$;

-- ---------------------------------------------------------------------------
-- The sessions of the half-year, in the calendar at once
-- ---------------------------------------------------------------------------

-- Every day its weekdays give, whether or not there are sessions already.
create or replace function ops.transition_draft(p_number integer, p_kind text)
returns date[]
language sql
stable
set search_path = ''
as $$
  with half as (
    select true as in_vacation, season.starts_on + 1 as first_day, season.ends_on as last_day
    from ops.transition_season(p_number) season
    union all
    select false, term.starts_on,
      coalesce((select min(s.held_on) - 1 from public.activity_sessions s
        where s.kind = 'academic' and s.title like '%기말고사%' and s.held_on between term.starts_on and term.ends_on),
        least(term.starts_on + 16 * 7 - 1, term.ends_on))
    from ops.transition_term(p_number) term
  )
  select coalesce(array_agg(day.day::date order by day.day), '{}')
  from half
  cross join lateral generate_series(half.first_day, half.last_day, interval '1 day') as day (day)
  join public.session_kind_days d on d.kind = p_kind and d.in_vacation = half.in_vacation and d.weekday = extract(isodow from day.day)
  where not exists (select 1 from public.activity_sessions s
      where (s.kind = 'holiday' or (s.kind = 'academic' and s.title like '%고사%'))
        and day.day::date between s.held_on and coalesce(s.ends_on, s.held_on))
$$;

-- Numbers a run's sessions by their days, 1회 the first. The numbers are unique at every
-- step, so those that change stand aside first.
create function ops.number_by_day(p_run uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_order jsonb;
begin
  select jsonb_object_agg(x.id, x.number) into v_order
  from (select s.id, s.number as old, row_number() over (order by s.held_on, s.number) as number
    from public.activity_sessions s where s.run_id = p_run) x
  where x.old <> x.number;
  if v_order is null then return; end if;
  update public.activity_sessions s set number = 20000 + (v_order ->> s.id::text)::integer where v_order ? s.id::text;
  update public.activity_sessions s set number = (v_order ->> s.id::text)::integer where v_order ? s.id::text;
end;
$$;

-- A run without tracks starts with those of the last one that had them.
create function ops.keep_tracks(p_run uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.program_run_tracks (run_id, tag_id, sort_order)
  select p_run, t.tag_id, t.sort_order from public.program_run_tracks t
  where not exists (select 1 from public.program_run_tracks x where x.run_id = p_run)
    and t.run_id = (select r.id from public.program_runs r join public.seasons se on se.id = r.season_id
      join public.program_runs own on own.id = p_run join public.seasons own_season on own_season.id = own.season_id
      where r.kind = own.kind and se.starts_on < own_season.starts_on
        and exists (select 1 from public.program_run_tracks x where x.run_id = r.id)
      order by se.starts_on desc limit 1)
$$;

create or replace function ops.transition_sessions_set(p_actor uuid, p_args jsonb)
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
  v_term record;
  v_stray text;
  v_draft boolean;
  v_from date;
  v_count integer;
  v_gone uuid[];
  v_runs uuid[];
  v_run uuid;
  v_talks integer;
  v_marks integer;
begin
  perform ops.require(p_actor, 'transition:write');
  args := ops.args(p_args, 'kind', 'dates', 'draft', 'from', 'count', 'dry_run');
  v_draft := coalesce(ops.arg_bool(args, 'draft'), false);
  v_from := ops.arg_date(args, 'from');
  v_count := ops.arg_int(args, 'count');
  if not v_draft and (v_from is not null or v_count is not null) then
    perform ops.fail('OPS_INVALID_ARGS', '시작일(from)과 횟수(count)는 초안 적용(draft)과 함께 지정해 주세요.');
  end if;
  if v_count < 1 then
    perform ops.fail('OPS_INVALID_ARGS', '횟수(count)는 1 이상이어야 합니다.');
  end if;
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
  select * into v_term from ops.transition_term(v_number);

  perform ops.begin_write(p_actor, format('transition.sessions_set: %s, %s %s', v_season.name, v_term.name,
    (select string_agg(k.label, ', ' order by k.sort_order) from public.session_kinds k where k.code = any (v_kinds))));

  foreach v_kind in array v_kinds loop
    v_dates := case when v_draft then ops.transition_draft(v_number, v_kind)
      else array(select distinct ops.arg_date(jsonb_build_object('dates', d), 'dates') from unnest(ops.arg_list(args, 'dates')) as d) end;
    -- So many of the draft's days, from the one given on.
    if v_from is not null or v_count is not null then
      v_dates := array(select d from unnest(v_dates) as d where v_from is null or d >= v_from order by d limit v_count);
      if cardinality(v_dates) < coalesce(v_count, 1) then
        perform ops.fail('OPS_INVALID_ARGS', format('%s의 정기 요일은 %s%s일입니다.',
          (select k.label from public.session_kinds k where k.code = v_kind), coalesce(v_from || ' 이후 ', ''), cardinality(v_dates)));
      end if;
    end if;
    select string_agg(d::text, ', ' order by d) into v_stray from unnest(v_dates) as d
    where d not between v_season.starts_on and v_term.ends_on;
    if v_stray is not null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s, %s 시즌(%s ~ %s)에 포함되지 않는 날짜입니다: %s.',
        v_season.name, v_term.name, v_season.starts_on, v_term.ends_on, v_stray));
    end if;
    -- A session keeps what it has as long as its day stays; one whose day goes, goes with it.
    select array_agg(s.id order by s.held_on), array_agg(distinct s.run_id) into v_gone, v_runs from public.activity_sessions s
    where s.kind = v_kind and s.held_on between v_season.starts_on and v_term.ends_on and s.held_on <> all (v_dates);
    if v_gone is not null then
      select count(*) into v_talks from public.session_talks t where t.session_id = any (v_gone);
      select count(distinct a.session_id) into v_marks from public.attendance a where a.session_id = any (v_gone);
      if v_talks > 0 or v_marks > 0 then
        perform ops.warn(format('%s: 삭제되는 %s회에 등록된 %s이 함께 삭제됩니다.',
          (select k.label from public.session_kinds k where k.code = v_kind), cardinality(v_gone),
          concat_ws('과 ', case when v_marks > 0 then '출결 기록 ' || v_marks || '회분' end, case when v_talks > 0 then '발표 ' || v_talks || '건' end)));
      end if;
      delete from public.activity_sessions s where s.id = any (v_gone);
    end if;
    -- New ones come after the rest until all are numbered by their days.
    for v_run in select distinct public.program_run_for(v_kind, d) from unnest(v_dates) as d loop
      insert into public.activity_sessions (kind, title, held_on, number, run_id)
      select v_kind, n.number || '회', n.d, n.number, v_run
      from (select d, 10000 + row_number() over (order by d) as number from unnest(v_dates) as d
        where public.program_run_for(v_kind, d) = v_run
          and not exists (select 1 from public.activity_sessions s where s.kind = v_kind and s.held_on = d)) n;
      v_runs := array_append(v_runs, v_run);
      perform ops.keep_tracks(v_run);
    end loop;
    perform ops.number_by_day(r) from (select distinct unnest(v_runs) as r) x;
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기', 'season', v_season.name, 'term', v_term.name,
    'sessions', (select jsonb_agg(jsonb_build_object('kind', k.code, 'label', k.label,
        'dates', coalesce((select jsonb_agg(s.held_on order by s.held_on) from public.activity_sessions s
          where s.kind = k.code and s.held_on between v_season.starts_on and v_term.ends_on), '[]')) order by k.sort_order)
      from public.session_kinds k where k.code = any (v_kinds))));
end;
$$;

-- ---------------------------------------------------------------------------
-- The transition, without a plan of sessions of its own
-- ---------------------------------------------------------------------------

-- What the run has left: the generation, and its members.
create or replace function ops.transition_pending(p_number integer)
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
  order by 3
$$;

create or replace function ops.transition_json(p_number integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_plan public.transitions;
  v_season record;
  v_term record;
  v_days jsonb;
  v_final date;
  v_handover date;
  v_begun boolean;
  v_exists boolean := exists (select 1 from public.generations g where g.number = p_number);
  v_members integer;
  v_planned integer;
  v_ranks text;
  v_vacant text;
  v_leaving uuid[] := array(select ops.transition_leaving(p_number));
  v_stay integer;
  v_kinds jsonb;
  v_unplanned text;
  v_pending text[] := array(select p.step from ops.transition_pending(p_number) p order by p.place);
  v_blocked text[];
  v_seniors integer;
  v_steps jsonb;
begin
  select * into v_plan from public.transitions t where t.generation_number = p_number;
  select * into v_season from ops.transition_season(p_number);
  select * into v_term from ops.transition_term(p_number);
  select jsonb_object_agg(d.code, (select o.day from public.official_days_of(p_number) o where o.code = d.code))
    into v_days from public.official_days d;
  v_final := (v_days ->> 'recruiting_final_day')::date;
  v_handover := (v_days ->> 'handover_day')::date;
  v_begun := v_season.starts_on <= ops.today();

  select string_agg(k.title, ', ' order by k.sort_order) into v_vacant
  from public.positions k
  where k.officer and not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = k.title);
  select count(*) into v_members from public.members m join public.generations g on g.id = m.generation_id where g.number = p_number;
  select count(*), case when bool_or(t.grade = 'senior') then format(' (주니어 %s명, 시니어 %s명)',
      count(*) filter (where t.grade = 'junior'), count(*) filter (where t.grade = 'senior')) else '' end
    into v_planned, v_ranks
  from public.transition_members t where t.generation_number = p_number and t.done_at is null;
  select count(*) into v_stay from public.active_ob_members a where a.member_id = any (v_leaving);
  select count(*) into v_seniors
  from public.members m join public.generations g on g.id = m.generation_id
  where g.number = p_number - 1 and m.grade = 'junior' and not m.grade_pinned;

  -- Each program of the half-year: its days in the calendar, and those its weekdays give.
  select jsonb_agg(jsonb_build_object(
      'kind', k.code, 'label', k.label,
      'dates', coalesce((select jsonb_agg(s.held_on order by s.held_on) from public.activity_sessions s
        where s.kind = k.code and s.held_on between v_season.starts_on and v_term.ends_on), '[]'),
      'draft', to_jsonb(ops.transition_draft(p_number, k.code)),
      'weekdays', jsonb_build_object('vacation', ops.meeting_json(k.code, true) -> 'days', 'term', ops.meeting_json(k.code, false) -> 'days')) order by k.sort_order)
    into v_kinds
  from public.session_kinds k where k.runs_in is not null;
  -- A program is asked for in each of the two seasons it meets in.
  select string_agg(x.name || ' ' || x.labels, ', ' order by x.starts_on) into v_unplanned
  from (
    select half.name, half.starts_on, string_agg(k.label, '·' order by k.sort_order) as labels
    from (values (v_season.name, v_season.starts_on, v_season.ends_on, true),
                 (v_term.name, v_term.starts_on, v_term.ends_on, false)) as half (name, starts_on, ends_on, in_vacation)
    join public.session_kinds k on k.runs_in is not null
      and exists (select 1 from public.session_kind_days d where d.kind = k.code and d.in_vacation = half.in_vacation)
    where not exists (select 1 from public.activity_sessions s
        where s.kind = k.code and s.held_on between half.starts_on and half.ends_on)
    group by half.name, half.starts_on) x;
  v_blocked := array_remove(array[
    case when v_final is null then '최종합격자 발표일이 지정되지 않았습니다.'
      when ops.today() < v_final then format('최종합격자 발표일인 %s부터 실행할 수 있습니다.', ops.day_label(v_final)) end,
    case when not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = '회장')
      then p_number || '기 회장이 지정되지 않았습니다.' end,
    case when v_planned = 0 and v_members = 0 then '신입 회원 명단이 입력되지 않았습니다.' end], null);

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
      case when v_planned > 0 then format('%s명 입력', v_planned) || v_ranks
        when v_members > 0 then format('%s명 등록됨', v_members) else '합격자 명단을 입력해 주세요.' end, null
    union all
    select 4, 'sessions', 'prepare', '정기 활동 일정',
      case when v_unplanned is null then 'done' else 'todo' end,
      case when v_unplanned is not null then '미입력: ' || v_unplanned
        else (select string_agg(format('%s %s회', k ->> 'label', jsonb_array_length(k -> 'dates')), ', ') from jsonb_array_elements(v_kinds) k) end, null
    union all
    select 10, 'generation', 'run', p_number || '기 생성', case when v_exists then 'done' else 'todo' end,
      format('%s 시즌에 가입한 기수로 등록합니다.', v_season.name), null
    union all
    select 11, 'members', 'run', '신입 회원 등록', case when v_planned > 0 or v_members = 0 then 'todo' else 'done' end,
      case when v_planned > 0 then v_planned || '명' when v_members > 0 then v_members || '명' else '명단 미입력' end, null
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
    'season_ends_on', v_season.ends_on,
    -- The term that follows, in the same half-year.
    'term', jsonb_build_object('season', v_term.name, 'starts_on', v_term.starts_on, 'ends_on', v_term.ends_on), 'today', ops.today(), 'days', v_days,
    -- What the draft leaves out: the public holidays and the exams in the calendar.
    'days_off', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'from', s.held_on, 'to', coalesce(s.ends_on, s.held_on)) order by s.held_on, s.title)
      from public.activity_sessions s
      where (s.kind = 'holiday' or (s.kind = 'academic' and s.title like '%고사%'))
        and s.held_on <= v_term.ends_on and coalesce(s.ends_on, s.held_on) >= v_season.starts_on), '[]'),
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
    'new_members', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'department', t.department, 'grade', t.grade,
        'carried_out', t.done_at is not null) order by t.sort_order)
      from public.transition_members t where t.generation_number = p_number), '[]'),
    'sessions', v_kinds);
end;
$$;

create or replace function ops.transition_run(p_actor uuid, p_args jsonb)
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
  v_grade text;
  v_rows jsonb;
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
        -- Some are accepted as 시니어 from the first.
        for v_grade, v_rows in
          select t.grade, jsonb_agg(t.name order by t.sort_order) from public.transition_members t
          where t.generation_number = v_number and t.name = any (v_names) group by t.grade order by min(t.sort_order)
        loop
          perform ops.members_add(p_actor, jsonb_build_object('names', v_rows, 'generation', v_number, 'grade', v_grade));
        end loop;
        update public.members m set department = t.department
        from public.transition_members t, public.generations g
        where t.generation_number = v_number and t.name = any (v_names) and t.department <> ''
          and g.number = v_number and m.generation_id = g.id and m.name = t.name;
      end if;
      update public.transition_members t set done_at = now() where t.generation_number = v_number and t.done_at is null;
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

drop table public.transition_sessions;

revoke execute on all functions in schema ops from public;
grant execute on function ops.calendar_list(uuid, jsonb) to aiku_agent;
