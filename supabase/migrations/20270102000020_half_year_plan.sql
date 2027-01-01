-- A change of generations prepares the whole half-year, and when and for whom a program is
-- held is kept in one place.
--
--   session_kinds (asks) --> session_kind_days (weekday, hours) ..(draft)..> transition_sessions
--          \..> kind_asks --> attendance sheet, TODO, statistics
--   transitions --> transition_members (+ grade)
--
-- What it does:
--   * the plan of a generation's sessions covers its first break and the term after it, which
--     are one run of each program, numbered through (program_run_for). What was left out may be
--     planned and carried out later;
--   * a new member may be accepted as 시니어, and is put on the roster as such;
--   * whose attendance a kind asks for is a column of session_kinds, not a list in a function;
--   * the hours a program meets at are beside its weekdays, read by the public pages and changed
--     with schedule.meetings_set, in place of a copy in the site's code.
--
-- Who may read and write: session_kinds and session_kind_days anyone may read and those with
-- sessions:write change through ops; the plan is, as before, 회장단's and the root's alone.

-- ---------------------------------------------------------------------------
-- Who a kind of session is for
-- ---------------------------------------------------------------------------

alter table public.session_kinds add column asks text[] not null default '{junior,senior}'
  constraint session_kinds_asks_valid check (asks <@ array['junior', 'senior']);
comment on column public.session_kinds.asks is 'The grades whose attendance is asked for.';
update public.session_kinds set asks = '{junior}' where code in ('deepintodeep', 'juniormomentum', 'juniorthon');
update public.session_kinds set asks = '{senior}' where code = 'momentum';

create or replace function public.kind_asks(p_kind text, p_grade text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.session_kinds k where k.code = p_kind and p_grade = any (k.asks))
$$;


create or replace function ops.session_kinds_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
begin
  perform ops.require(p_actor, 'sessions:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object(
    'kinds', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'code', k.code,
          'label', k.label,
          'program', k.program,
          'program_name', p.name,
          'numbered', k.runs_in is not null,
          'runs_in', k.runs_in,
          'takes_attendance', k.takes_attendance,
          'has_talks', k.has_talks,
          'has_tracks', k.has_tracks,
          'asks', k.asks)
        order by k.sort_order), '[]')
      from public.session_kinds k
      left join public.activity_programs p on p.code = k.program),
    'attendance_statuses', (
      select jsonb_agg(jsonb_build_object('code', code,
          'label', ops.attendance_status_labels() ->> code) order by ord)
      from unnest(ops.attendance_statuses()) with ordinality as t(code, ord)));
end;
$$;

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
    -- Who was accepted as 시니어 is that from their first day; that is known while nobody is newer.
    when mine.number = newest.on_day then case
      when exists (select 1 from public.generations g where g.number > mine.number) then 'junior' else p_member.grade end
    when mine.number = newest.on_day - 1 then 'senior'
    when public.stays_active(p_member.id) then 'active_ob'
    else 'ob' end
  from public.generations mine
  left join public.seasons s on s.id = mine.season_id
  cross join (select public.generation_on(p_day) as on_day,
    public.generation_on((now() at time zone 'Asia/Seoul')::date) as today) as newest
  where mine.id = p_member.generation_id
$$;

-- ---------------------------------------------------------------------------
-- When a program meets
-- ---------------------------------------------------------------------------

-- DeepIntoDeep is held in the breaks alone.
delete from public.session_kind_days where kind = 'deepintodeep' and not in_vacation;
alter table public.session_kind_days add column starts_at time, add column ends_at time;
update public.session_kind_days d set starts_at = h.starts_at, ends_at = h.ends_at
from (values ('deepintodeep', true, time '16:00', time '18:00'),
             ('juniormomentum', true, '19:00', '20:00'), ('juniormomentum', false, '19:00', '20:00'),
             ('momentum', true, '17:00', '18:00'), ('momentum', false, '19:00', '20:00'),
             ('seminar', true, '19:00', '21:00'), ('seminar', false, '19:00', '21:00')) as h (kind, in_vacation, starts_at, ends_at)
where d.kind = h.kind and d.in_vacation = h.in_vacation;
alter table public.session_kind_days alter column starts_at set not null, alter column ends_at set not null,
  add constraint session_kind_days_hours check (starts_at < ends_at);
comment on table public.session_kind_days is
  'When a program meets in the breaks and in the terms: shown on the public pages, and the draft of a season.';
create policy session_kind_days_public_read on public.session_kind_days for select using (true);
grant select on public.session_kind_days to anon, authenticated;

create function ops.weekdays() returns text[] language sql immutable set search_path = ''
as $$ select array['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] $$;

-- One program in the breaks (vacation) or in the terms (term).
create function ops.meeting_json(p_kind text, p_vacation boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('kind', k.code, 'label', k.label, 'period', case when p_vacation then 'vacation' else 'term' end,
    'days', coalesce(jsonb_agg((ops.weekdays())[d.weekday] order by d.weekday) filter (where d.kind is not null), '[]'),
    'from', to_char(min(d.starts_at), 'HH24:MI'), 'to', to_char(min(d.ends_at), 'HH24:MI'))
  from public.session_kinds k
  left join public.session_kind_days d on d.kind = k.code and d.in_vacation = p_vacation
  where k.code = p_kind group by k.code, k.label
$$;

create function ops.schedule_meetings_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform ops.require(p_actor, 'sessions:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object('meetings', (
    select jsonb_agg(ops.meeting_json(k.code, half.vacation) order by k.sort_order, half.vacation desc)
    from public.session_kinds k cross join (values (true), (false)) as half (vacation)
    where k.runs_in is not null));
end;
$$;

-- When one program meets in the breaks or in the terms, in place of what was said before.
-- The sessions in the calendar stay as they are.
create function ops.schedule_meetings_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_vacation boolean;
  v_days integer[];
  v_unknown text;
  v_from text;
  v_to text;
  v_before jsonb;
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, 'kind', 'period', 'days', 'from', 'to', 'dry_run');
  v_kind := ops.schedule_kind(args);
  if coalesce(ops.arg_text(args, 'period'), '') not in ('vacation', 'term') then
    perform ops.fail('OPS_INVALID_ARGS', 'period에 vacation(방학) 또는 term(학기)을 지정해 주세요.');
  end if;
  v_vacation := ops.arg_text(args, 'period') = 'vacation';
  v_before := ops.meeting_json(v_kind.code, v_vacation);
  select array_agg(distinct array_position(ops.weekdays(), lower(d))), string_agg(d, ', ') filter (where array_position(ops.weekdays(), lower(d)) is null)
    into v_days, v_unknown
  from unnest(case when args ? 'days' then ops.arg_list(args, 'days')
    else array(select jsonb_array_elements_text(v_before -> 'days')) end) as d;
  if v_unknown is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 요일입니다: %s. 받는 값: %s.', v_unknown, array_to_string(ops.weekdays(), ', ')));
  end if;
  v_from := coalesce(ops.arg_text(args, 'from'), v_before ->> 'from');
  v_to := coalesce(ops.arg_text(args, 'to'), v_before ->> 'to');
  if v_days is not null and (v_from is null or v_to is null) then
    perform ops.fail('OPS_INVALID_ARGS', '시작 시각(from)과 종료 시각(to)을 지정해 주세요. 예: 19:00, 21:00.');
  end if;
  if exists (select 1 from unnest(array[v_from, v_to]) as t where t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    perform ops.fail('OPS_INVALID_ARGS', '시각은 HH:MM 형식으로 지정해 주세요. 예: 19:00.');
  end if;
  if v_from >= v_to then
    perform ops.fail('OPS_INVALID_ARGS', format('종료 시각(to %s)이 시작 시각(from %s)보다 늦어야 합니다.', v_to, v_from));
  end if;

  perform ops.begin_write(p_actor, format('schedule.meetings_set: %s %s', v_kind.label, case when v_vacation then '방학' else '학기' end));
  delete from public.session_kind_days d
  where d.kind = v_kind.code and d.in_vacation = v_vacation and d.weekday <> all (coalesce(v_days, '{}'));
  insert into public.session_kind_days as d (kind, in_vacation, weekday, starts_at, ends_at)
  select v_kind.code, v_vacation, day, v_from::time, v_to::time from unnest(v_days) as day
  on conflict (kind, in_vacation, weekday) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at
    where (d.starts_at, d.ends_at) <> (excluded.starts_at, excluded.ends_at);
  return ops.finish_write(args, jsonb_build_object('before', v_before, 'meeting', ops.meeting_json(v_kind.code, v_vacation)));
end;
$$;


-- ---------------------------------------------------------------------------
-- The plan of the half-year
-- ---------------------------------------------------------------------------

alter table public.transition_members add column grade text not null default 'junior' check (grade in ('junior', 'senior'));

-- The term after the break a generation joins in.
create function ops.transition_term(p_number integer, out name text, out starts_on date, out ends_on date)
returns record
language sql
stable
set search_path = ''
as $$
  select following.name, d.starts_on, d.ends_on
  from ops.transition_season(p_number) season
  cross join lateral public.season_name_parts(season.name) own
  cross join lateral public.season_name_parts(to_char(own.year % 100, 'FM00') || '-' || case own.term when 'winter' then '1' else '2' end) following
  cross join lateral public.season_days(following.year, following.term) d
$$;

-- The days a program would meet on in the break, after the OT, and in the term, without the
-- holidays and the exams in the calendar. A term is sixteen weeks, or ends with its final exams
-- once those are in the calendar. A season that has sessions of the program is left alone.
create or replace function ops.transition_draft(p_number integer, p_kind text)
returns date[]
language sql
stable
set search_path = ''
as $$
  with half as (
    select true as in_vacation, season.starts_on, season.ends_on, season.starts_on + 1 as first_day, season.ends_on as last_day
    from ops.transition_season(p_number) season
    union all
    select false, term.starts_on, term.ends_on, term.starts_on,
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
    and not exists (select 1 from public.activity_sessions s
      where s.kind = p_kind and s.held_on between half.starts_on and half.ends_on)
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
  v_strays integer;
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

  -- Each program of the season: its plan, its draft, and what the calendar has of it.
  select jsonb_agg(jsonb_build_object(
      'kind', k.code, 'label', k.label,
      'dates', coalesce((select jsonb_agg(t.held_on order by t.held_on) from public.transition_sessions t
        where t.generation_number = p_number and t.kind = k.code and t.done_at is null), '[]'),
      'draft', to_jsonb(ops.transition_draft(p_number, k.code)),
      'registered', (select count(*) from public.activity_sessions s
        where s.kind = k.code and s.held_on between v_season.starts_on and v_term.ends_on),
      'registered_dates', coalesce((select jsonb_agg(s.held_on order by s.held_on) from public.activity_sessions s
        where s.kind = k.code and s.held_on between v_season.starts_on and v_term.ends_on), '[]'),
      'weekdays', jsonb_build_object('vacation', ops.meeting_json(k.code, true) -> 'days', 'term', ops.meeting_json(k.code, false) -> 'days'),
      'carried_out', exists (select 1 from public.transition_sessions t
        where t.generation_number = p_number and t.kind = k.code and t.done_at is not null)) order by k.sort_order)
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
    where not exists (select 1 from public.transition_sessions t
        where t.generation_number = p_number and t.kind = k.code and t.held_on between half.starts_on and half.ends_on)
      and not exists (select 1 from public.activity_sessions s
        where s.kind = k.code and s.held_on between half.starts_on and half.ends_on)
    group by half.name, half.starts_on) x;
  select count(*) into v_strays from public.transition_sessions t
  where t.generation_number = p_number and t.done_at is null and t.held_on not between v_season.starts_on and v_term.ends_on;

  v_blocked := array_remove(array[
    case when v_final is null then '최종합격자 발표일이 지정되지 않았습니다.'
      when ops.today() < v_final then format('최종합격자 발표일인 %s부터 실행할 수 있습니다.', ops.day_label(v_final)) end,
    case when not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = '회장')
      then p_number || '기 회장이 지정되지 않았습니다.' end,
    case when v_planned = 0 and v_members = 0 then '신입 회원 명단이 입력되지 않았습니다.' end,
    case when not exists (select 1 from jsonb_array_elements(v_kinds) k
        where k -> 'dates' <> '[]'::jsonb or (k ->> 'registered')::integer > 0)
      then '정기 활동 일정이 입력되지 않았습니다.' end,
    case when v_strays > 0 then format('%s, %s 시즌의 기간을 벗어난 정기 활동 날짜가 %s건 있습니다.', v_season.name, v_term.name, v_strays) end], null);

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
      case when v_unplanned is null and v_strays = 0 then 'done' else 'todo' end,
      case when v_strays > 0 then format('시즌 기간을 벗어난 날짜 %s건', v_strays)
        when v_unplanned is not null then '미입력: ' || v_unplanned
        else (select string_agg(format('%s %s회', k ->> 'label',
            jsonb_array_length(k -> 'dates') + (k ->> 'registered')::integer), ', ') from jsonb_array_elements(v_kinds) k) end, null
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

create or replace function ops.transition_members_set(p_actor uuid, p_args jsonb)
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
  v_grade text;
  v_entry jsonb;
  v_twice text;
begin
  perform ops.require(p_actor, 'transition:write');
  args := ops.args(p_args, 'rows', 'dry_run');
  v_value := args -> 'rows';
  if jsonb_typeof(v_value) = 'string' then
    foreach v_line in array regexp_split_to_array(v_value #>> '{}', '[;\n\r]+') loop
      continue when btrim(v_line) = '';
      -- "홍길동, 컴퓨터학과, senior": the grade is last, and may be left out.
      v_grade := (regexp_match(v_line, ',\s*(junior|senior|주니어|시니어)\s*$', 'i'))[1];
      if v_grade is not null then
        v_line := regexp_replace(v_line, ',[^,]*$', '');
      end if;
      v_rows := v_rows || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', split_part(v_line, ',', 1),
        'department', substr(v_line, length(split_part(v_line, ',', 1)) + 2), 'grade', v_grade)));
    end loop;
  elsif jsonb_typeof(v_value) = 'array' then
    for v_entry in select * from jsonb_array_elements(v_value) loop
      v_rows := v_rows || jsonb_build_array(ops.args(v_entry, 'name', 'department', 'grade'));
    end loop;
  else
    perform ops.fail('OPS_INVALID_ARGS', '신입 회원 명단(rows)을 지정해 주세요. 예: 홍길동, 컴퓨터학과; 김철수, 통계학과.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', ops.check_member_name(r ->> 'name'),
      'department', btrim(coalesce(r ->> 'department', '')),
      'grade', coalesce(ops.resolve_grade(r ->> 'grade'), 'junior')) order by ord), '[]')
    into v_rows from jsonb_array_elements(v_rows) with ordinality as x (r, ord);
  select string_agg(d.name, ', ') into v_twice
  from (select r ->> 'name' as name from jsonb_array_elements(v_rows) r group by 1 having count(*) > 1) d;
  if v_twice is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('같은 이름이 두 번 입력되었습니다: %s. 한 번씩만 입력해 주세요.', v_twice));
  end if;

  if exists (select 1 from jsonb_array_elements(v_rows) r where r ->> 'grade' not in ('junior', 'senior')) then
    perform ops.fail('OPS_INVALID_ARGS', '신입 회원의 등급(grade)은 junior 또는 senior로 지정해 주세요.');
  end if;

  v_number := ops.transition_open();
  perform ops.begin_write(p_actor, format('transition.members_set: %s기 신입 회원 명단 %s명', v_number, jsonb_array_length(v_rows)));
  perform ops.transition_hold(v_number);
  if exists (select 1 from public.transition_members t where t.generation_number = v_number and t.done_at is not null) then
    perform ops.fail('OPS_INVALID_ARGS', '신입 회원 등록이 이미 완료되었습니다. 추가할 회원은 members_add로 등록해 주세요.');
  end if;
  delete from public.transition_members t where t.generation_number = v_number;
  insert into public.transition_members (generation_number, name, department, grade, sort_order)
  select v_number, r ->> 'name', r ->> 'department', r ->> 'grade', ord from jsonb_array_elements(v_rows) with ordinality as x (r, ord);

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기', 'count', jsonb_array_length(v_rows), 'rows', v_rows));
end;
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
  perform ops.transition_hold(v_number);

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
    -- What is in the calendar already is changed there.
    delete from public.transition_sessions t
    where t.generation_number = v_number and t.kind = v_kind and t.done_at is null and t.held_on <> all (v_dates);
    insert into public.transition_sessions (generation_number, kind, held_on)
    select v_number, v_kind, d from unnest(v_dates) as d on conflict do nothing;
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기', 'season', v_season.name, 'term', v_term.name,
    'sessions', (select jsonb_agg(jsonb_build_object('kind', k.code, 'label', k.label,
        'dates', coalesce((select jsonb_agg(t.held_on order by t.held_on) from public.transition_sessions t
          where t.generation_number = v_number and t.kind = k.code and t.done_at is null), '[]')) order by k.sort_order)
      from public.session_kinds k where k.code = any (v_kinds))));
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
    else
      -- The program's sessions, numbered on from those its run has already.
      v_run := public.program_run_for(v_step, (select min(t.held_on) from public.transition_sessions t
        where t.generation_number = v_number and t.kind = v_step and t.done_at is null));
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
grant execute on function ops.schedule_meetings_get(uuid, jsonb), ops.schedule_meetings_set(uuid, jsonb) to aiku_agent;
