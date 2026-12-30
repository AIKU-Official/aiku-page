-- Calendar and attendance writes through the ops schema: an officer adds, moves
-- and removes calendar entries and marks attendance in one command over many
-- rows, as SQL does ("26-2 세미나 3, 4회 홍길동, 김철수 결석").
--
--   session_kinds (runs_in: a numbered program, or null: an event, notice …)
--     └──< activity_sessions (kind, held_on, run_id, number, title "N회", note)
--            │   season and run are derived by the activity_sessions_derive trigger
--            ├──< attendance (session × member, status)          personal area
--            └──< session_talks ──< session_reviews, session_talk_files
--
--   ops.select_sessions(args) → uuid[]   one set of sessions, as SQL's WHERE:
--     session (an id), or season + kind + number / numbers ("3, 4", "5-8")
--   × ops.select_members(args) → uuid[]  (20261222000010_ops_writes.sql)
--   × status                             attendance's own check constraint
--
-- Operations: sessions.add, sessions.update, sessions.remove (sessions:write),
-- attendance.set, attendance.clear (attendance:write), session_kinds.list
-- (sessions:read). Each command is one change batch, so history.undo takes it
-- back whole, cascaded rows included.
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent
-- executes the operations granted at the end of this file and nothing else;
-- the helpers are granted to no one. Sessions are a public area: tech-level
-- officers (기술학술부장) may change the calendar, but removing a session that
-- holds attendance or reviews also needs attendance:write or reviews:write,
-- because those rows go with it. Attendance is a personal area: only root and
-- president levels mark it (20261221000030_access_levels.sql).

-- ---------------------------------------------------------------------------
-- A fix to public.program_run_for (20261113000008_structure.sql): for a day in
-- a season not stored yet it made the season inside the query that read it,
-- which cannot see the new row, and so went on with no season. It now makes
-- the season first and reads it after. Same arguments, grants and behaviour
-- otherwise.

create or replace function public.program_run_for(p_kind text, p_day date)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  runs text;
  day_id uuid;
  day_season public.seasons;
  run_term text;
  run_season uuid;
  found uuid;
begin
  select runs_in into runs from public.session_kinds where code = p_kind;
  if runs is null then
    return null;
  end if;
  day_id := public.season_for_date(p_day, true);
  select * into day_season from public.seasons where id = day_id;
  -- The half-year: winter with the 1st term, summer with the 2nd.
  run_term := case
    when runs = 'term' then case when day_season.term in ('winter', '1') then '1' else '2' end
    else case when day_season.term in ('winter', '1') then '겨울' else '여름' end
  end;
  select id into run_season from public.seasons
    where year = day_season.year and term = case run_term when '겨울' then 'winter' when '여름' then 'summer' else run_term end;
  if run_season is null then
    insert into public.seasons (name) values (lpad((day_season.year % 100)::text, 2, '0') || '-' || run_term)
      returning id into run_season;
  end if;
  select id into found from public.program_runs where kind = p_kind and season_id = run_season;
  if found is null then
    insert into public.program_runs (kind, season_id) values (p_kind, run_season) returning id into found;
  end if;
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers.

-- The statuses attendance accepts, read from its check constraint, in its order.
create function ops.attendance_statuses()
returns text[]
language sql
stable
set search_path = ''
as $$
  select array_agg(m[1] order by ord)
  from pg_catalog.pg_constraint c,
    regexp_matches(pg_catalog.pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') with ordinality as t(m, ord)
  where c.conrelid = 'public.attendance'::regclass and c.conname = 'attendance_status_valid'
$$;

-- Each status's Korean name. Mirrors ATTENDANCE_LABELS in
-- src/lib/activity/calendar.ts; change both together.
create function ops.attendance_status_labels()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'present', '출석',
    'excused_late', '인정 지각',
    'late', '무단지각',
    'absent', '무단결석',
    'excused_absent', '인정결석')
$$;

-- A status by its code or its Korean name, with or without spaces and 무단:
-- 출석, 지각 (무단지각), 인정 지각, 결석 (무단결석), 인정결석.
create function ops.resolve_attendance_status(p_ref text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := lower(regexp_replace(coalesce(p_ref, ''), '[\s_]+', '', 'g'));
  allowed text[] := ops.attendance_statuses();
  labels jsonb := ops.attendance_status_labels();
  found text;
begin
  if ref = '' then
    perform ops.fail('OPS_INVALID_ARGS', 'status에 출결을 알려 주세요: 출석, 지각, 인정 지각, 결석, 인정결석.');
  end if;
  select code into found from unnest(allowed) as code
  where replace(code, '_', '') = ref
     or regexp_replace(labels ->> code, '\s+', '', 'g') = ref
     or regexp_replace(labels ->> code, '\s+|^무단', '', 'g') = ref;
  if found is null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 출결입니다: %s. 받는 값: %s.', p_ref,
      (select string_agg(coalesce(labels ->> code, code) || ' (' || code || ')', ', ' order by ord)
       from unnest(allowed) with ordinality as t(code, ord))));
  end if;
  return found;
end;
$$;

-- A list of session numbers: 3, "3, 4", "5-8", "5~8회".
create function ops.arg_numbers(p_args jsonb, p_key text)
returns integer[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  items text[] := ops.arg_list(p_args, p_key);
  item text;
  parts text[];
  low integer;
  high integer;
  numbers integer[] := '{}';
begin
  if items is null then
    return null;
  end if;
  foreach item in array items loop
    parts := regexp_match(item, '^([0-9]{1,4})\s*회?\s*(?:[-~]\s*([0-9]{1,4})\s*회?)?$');
    if parts is null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s에는 회차를 3, 4 또는 5-8처럼 넣어 주세요: %s.', p_key, item));
    end if;
    low := parts[1]::integer;
    high := coalesce(parts[2]::integer, low);
    if low < 1 or high < low or high - low > 100 then
      perform ops.fail('OPS_INVALID_ARGS', format('%s의 회차 범위가 맞지 않습니다: %s.', p_key, item));
    end if;
    numbers := numbers || array(select generate_series(low, high));
  end loop;
  return (select array_agg(distinct n order by n) from unnest(numbers) as n);
end;
$$;

-- The session selector's argument names, for ops.args.
create function ops.session_selector_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['session', 'season', 'kind', 'number', 'numbers'] $$;

/*
 * The sessions a command is about, as a WHERE clause would pick them:
 *   session   one session's id (from sessions_list); alone
 *   kind      a numbered program (세미나, DeepIntoDeep, 주니어/시니어 모멘텀)
 *   number    one number, or numbers: a list and ranges ("3, 4", "5-8")
 *   season    the season the program ran in (defaults to today's); a session
 *             held in the season, or in the program's run of that season, counts
 * Unnumbered entries (events, notices …) are chosen by id only. Refuses an empty
 * choice and numbers that do not exist, naming them.
 */
create function ops.select_sessions(p_args jsonb)
returns uuid[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_id uuid := ops.arg_uuid(p_args, 'session');
  v_kind public.session_kinds;
  v_numbers integer[];
  v_season public.seasons;
  missing text;
  chosen uuid[];
begin
  if v_id is not null then
    if p_args ?| array['season', 'kind', 'number', 'numbers'] then
      perform ops.fail('OPS_INVALID_ARGS',
        'session(id)으로 고를 때는 season, kind, number를 함께 쓰지 않습니다. 둘 중 하나로 골라 주세요.');
    end if;
    if not exists (select 1 from public.activity_sessions s where s.id = v_id) then
      perform ops.fail('OPS_NOT_FOUND', '그 id의 일정이 없습니다. sessions_list로 확인해 보세요.');
    end if;
    return array[v_id];
  end if;
  if p_args ? 'number' and p_args ? 'numbers' then
    perform ops.fail('OPS_INVALID_ARGS', 'number와 numbers 중 하나만 주세요.');
  end if;
  v_numbers := coalesce(ops.arg_numbers(p_args, 'numbers'), ops.arg_numbers(p_args, 'number'));
  select * into v_kind from public.session_kinds k where k.code = ops.resolve_kind(ops.arg_text(p_args, 'kind'));
  if v_kind.code is null or v_numbers is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '어느 일정인지 알려 주세요: session(id), 또는 season, kind와 number(여럿이면 numbers). 예: 26-2 세미나 3, 4회.');
  end if;
  if v_kind.runs_in is null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s은(는) 회차가 없는 일정입니다. sessions_list에서 id를 찾아 session으로 알려 주세요.', v_kind.label));
  end if;
  v_season := ops.resolve_season(ops.arg_text(p_args, 'season'));

  select string_agg(n || '회', ', ' order by n) into missing
  from unnest(v_numbers) as n
  where not exists (
    select 1 from public.activity_sessions s
    left join public.program_runs r on r.id = s.run_id
    where s.kind = v_kind.code and s.number = n
      and (s.season_id = v_season.id or r.season_id = v_season.id));
  if missing is not null then
    perform ops.fail('OPS_NOT_FOUND', format('%s %s에 없는 회차입니다: %s. sessions_list로 확인해 보세요.',
      v_season.name, v_kind.label, missing));
  end if;

  select array_agg(s.id order by s.held_on, s.number) into chosen
  from public.activity_sessions s
  left join public.program_runs r on r.id = s.run_id
  where s.kind = v_kind.code and s.number = any (v_numbers)
    and (s.season_id = v_season.id or r.season_id = v_season.id);
  if cardinality(chosen) > cardinality(v_numbers) then
    perform ops.fail('OPS_AMBIGUOUS',
      '같은 회차가 여럿입니다. sessions_list에서 id를 골라 session으로 알려 주세요.');
  end if;
  return chosen;
end;
$$;

-- One session as the answers show it; `label` reads "26-2 세미나 3회".
create function ops.session_brief(p_session uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', s.id,
    'label', coalesce(rs.name, se.name) || ' ' || k.label || ' ' || s.title,
    'kind', s.kind,
    'kind_label', k.label,
    'title', s.title,
    'number', s.number,
    'held_on', s.held_on,
    'ends_on', s.ends_on,
    'note', s.note,
    'season', se.name,
    'run_season', rs.name))
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  join public.seasons se on se.id = s.season_id
  left join public.program_runs r on r.id = s.run_id
  left join public.seasons rs on rs.id = r.season_id
  where s.id = p_session
$$;

-- The sessions, each as ops.session_brief, by date.
create function ops.sessions_json(p_sessions uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(ops.session_brief(s.id) order by s.held_on, s.number), '[]'::jsonb)
  from public.activity_sessions s
  where s.id = any (p_sessions)
$$;

-- Refuses sessions whose kind takes no attendance, naming them.
create function ops.require_attendance_kind(p_sessions uuid[])
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  refused text;
begin
  select string_agg(ops.session_brief(s.id) ->> 'label', ', ') into refused
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  where s.id = any (p_sessions) and not k.takes_attendance;
  if refused is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('출결을 받지 않는 일정입니다: %s.', refused));
  end if;
end;
$$;

revoke all on function ops.attendance_statuses() from public;
revoke all on function ops.attendance_status_labels() from public;
revoke all on function ops.resolve_attendance_status(text) from public;
revoke all on function ops.arg_numbers(jsonb, text) from public;
revoke all on function ops.session_selector_keys() from public;
revoke all on function ops.select_sessions(jsonb) from public;
revoke all on function ops.session_brief(uuid) from public;
revoke all on function ops.sessions_json(uuid[]) from public;
revoke all on function ops.require_attendance_kind(uuid[]) from public;

-- ---------------------------------------------------------------------------
-- Operations.

-- session_kinds.list (sessions:read): the kinds of calendar entry, which are
-- numbered programs, which take attendance, and the attendance statuses.
create function ops.session_kinds_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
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
          'numbered', k.runs_in is not null,
          'runs_in', k.runs_in,
          'takes_attendance', k.takes_attendance,
          'has_talks', k.has_talks,
          'has_tracks', k.has_tracks)
        order by k.sort_order), '[]')
      from public.session_kinds k),
    'attendance_statuses', (
      select jsonb_agg(jsonb_build_object('code', code,
          'label', ops.attendance_status_labels() ->> code) order by ord)
      from unnest(ops.attendance_statuses()) with ordinality as t(code, ord)));
end;
$$;

/*
 * sessions.add (sessions:write): adds entries of one kind on several dates at
 * once: `dates` (a list), or `from` and `weeks` for one a week. A numbered
 * program (세미나, DeepIntoDeep, 모멘텀) takes `start_number` and numbers the
 * dates in order from it ("N회"); its season and run come from the dates, as
 * the activity_sessions_derive trigger decides them, and all the dates must
 * fall in one run. Any other kind takes a `title`. `ends_on` (one date only)
 * makes a multi-day entry; `note` goes on every entry.
 */
create function ops.sessions_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_dates date[];
  v_from date;
  v_weeks integer;
  v_start integer;
  v_title text;
  v_note text;
  v_ends date;
  v_runs uuid[];
  v_run uuid;
  last_number integer;
  taken text;
  made uuid[];
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, 'kind', 'dates', 'from', 'weeks', 'start_number', 'title', 'ends_on',
    'note', 'dry_run');
  select * into v_kind from public.session_kinds k where k.code = ops.resolve_kind(ops.arg_text(args, 'kind'));
  if v_kind.code is null then
    perform ops.fail('OPS_INVALID_ARGS', 'kind에 일정 종류를 알려 주세요. session_kinds_list로 볼 수 있습니다.');
  end if;
  v_from := ops.arg_date(args, 'from');
  v_weeks := ops.arg_int(args, 'weeks');
  v_start := ops.arg_int(args, 'start_number');
  v_title := ops.arg_text(args, 'title');
  v_note := ops.arg_text(args, 'note');
  v_ends := ops.arg_date(args, 'ends_on');

  if args ? 'dates' then
    if v_from is not null or v_weeks is not null then
      perform ops.fail('OPS_INVALID_ARGS', 'dates와 from·weeks 중 한 가지로만 날짜를 주세요.');
    end if;
    select array_agg(d order by d) into v_dates
    from (select ops.arg_date(jsonb_build_object('dates', item), 'dates') as d
          from unnest(ops.arg_list(args, 'dates')) as item) x;
    if (select count(distinct d) from unnest(v_dates) as d) <> cardinality(v_dates) then
      perform ops.fail('OPS_INVALID_ARGS', 'dates에 같은 날짜가 두 번 있습니다.');
    end if;
  elsif v_from is not null and v_weeks is not null then
    if v_weeks not between 1 and 52 then
      perform ops.fail('OPS_INVALID_ARGS', 'weeks는 1에서 52 사이로 주세요.');
    end if;
    select array_agg(v_from + 7 * i order by i) into v_dates from generate_series(0, v_weeks - 1) as i;
  end if;
  if v_dates is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '날짜를 알려 주세요: dates(날짜 목록), 또는 매주라면 from(첫 날짜)과 weeks(몇 주).');
  end if;
  if v_ends is not null then
    if cardinality(v_dates) > 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'ends_on은 날짜를 하나만 줄 때 씁니다.');
    end if;
    if v_ends <= v_dates[1] then
      perform ops.fail('OPS_INVALID_ARGS', 'ends_on은 시작일보다 뒤여야 합니다. 하루짜리면 빼 주세요.');
    end if;
  end if;

  if v_kind.runs_in is not null then
    if v_title is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s의 제목은 회차("12회")로 정해집니다. title 대신 start_number를 주고, 덧붙일 말은 note에 적어 주세요.',
        v_kind.label));
    end if;
  else
    if v_start is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s은(는) 회차가 없는 일정입니다. start_number 대신 title을 주세요.', v_kind.label));
    end if;
    if v_title is null then
      perform ops.fail('OPS_INVALID_ARGS', format('title에 %s의 이름을 적어 주세요. 예: 개강총회.', v_kind.label));
    end if;
  end if;

  perform ops.begin_write(p_actor, format('sessions.add: %s %s건 (%s%s)', v_kind.label,
    cardinality(v_dates), v_dates[1],
    case when cardinality(v_dates) > 1 then ' ~ ' || v_dates[cardinality(v_dates)] else '' end));

  if v_kind.runs_in is not null then
    -- The run each date belongs to, made as the trigger would make it (and
    -- logged in this batch, so undo removes a run this command started).
    select array_agg(distinct public.program_run_for(v_kind.code, d)) into v_runs from unnest(v_dates) as d;
    if cardinality(v_runs) > 1 then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '날짜가 %s의 여러 시즌(%s)에 걸쳐 있습니다. 시즌마다 나눠서 추가해 주세요.', v_kind.label,
        (select string_agg(se.name, ', ' order by se.sort_order desc)
         from public.program_runs r join public.seasons se on se.id = r.season_id
         where r.id = any (v_runs))));
    end if;
    v_run := v_runs[1];
    select max(s.number) into last_number from public.activity_sessions s where s.run_id = v_run;
    if v_start is null or v_start < 1 then
      perform ops.fail('OPS_INVALID_ARGS', format(
        'start_number에 첫 회차를 알려 주세요. %s %s은(는) %s, 다음은 %s회입니다.',
        (select se.name from public.program_runs r join public.seasons se on se.id = r.season_id
         where r.id = v_run),
        v_kind.label,
        case when last_number is null then '아직 회차가 없고' else last_number || '회까지 있고' end,
        coalesce(last_number, 0) + 1));
    end if;
    select string_agg(s.number || '회', ', ' order by s.number) into taken
    from public.activity_sessions s
    where s.run_id = v_run and s.number between v_start and v_start + cardinality(v_dates) - 1;
    if taken is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '이미 있는 회차입니다: %s. 다음 회차는 %s회입니다. 기존 회차를 고치려면 sessions_update를 쓰세요.',
        taken, coalesce(last_number, 0) + 1));
    end if;
    with added as (
      insert into public.activity_sessions (kind, title, held_on, ends_on, number, note, run_id)
      select v_kind.code, (v_start + t.ord - 1) || '회', t.d, v_ends, v_start + t.ord - 1, v_note, v_run
      from unnest(v_dates) with ordinality as t(d, ord)
      returning id)
    select array_agg(id) into made from added;
  else
    with added as (
      insert into public.activity_sessions (kind, title, held_on, ends_on, note)
      select v_kind.code, v_title, d, v_ends, v_note
      from unnest(v_dates) as d
      returning id)
    select array_agg(id) into made from added;
  end if;

  return ops.finish_write(args, jsonb_build_object(
    'kind', v_kind.code,
    'kind_label', v_kind.label,
    'count', cardinality(made),
    'sessions', ops.sessions_json(made)));
end;
$$;

/*
 * sessions.update (sessions:write): changes the chosen sessions (the session
 * selector). Several at once: `note` ("" clears it) and `shift_days` (moves each
 * by that many days, e.g. 7 to put them off a week). One session only: `date`,
 * `ends_on` ("" clears it), `title` (unnumbered entries) and `new_number`
 * (numbered programs). A numbered session keeps its run: a new date must stay
 * in the same run.
 */
create function ops.sessions_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  chosen uuid[];
  v_date date;
  v_shift integer;
  v_ends date;
  v_title text;
  v_number integer;
  v_note text;
  v_session public.activity_sessions;
  v_kind public.session_kinds;
  new_date date;
  new_ends date;
  after public.activity_sessions;
  changes jsonb;
  results jsonb := '[]';
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, variadic ops.session_selector_keys()
    || array['date', 'shift_days', 'ends_on', 'title', 'new_number', 'note', 'dry_run']);
  v_date := ops.arg_date(args, 'date');
  v_shift := ops.arg_int(args, 'shift_days');
  v_ends := ops.arg_date(args, 'ends_on');
  v_title := ops.arg_text(args, 'title');
  v_number := ops.arg_int(args, 'new_number');
  v_note := ops.arg_text(args, 'note');
  if not (args ?| array['date', 'shift_days', 'ends_on', 'title', 'new_number', 'note']) then
    perform ops.fail('OPS_INVALID_ARGS',
      '무엇을 바꿀지 알려 주세요: date, shift_days, ends_on, title, new_number, note.');
  end if;
  if v_date is not null and v_shift is not null then
    perform ops.fail('OPS_INVALID_ARGS', 'date와 shift_days 중 하나만 주세요.');
  end if;
  if args ? 'title' and v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', 'title은 비울 수 없습니다.');
  end if;
  if v_number is not null and v_number < 1 then
    perform ops.fail('OPS_INVALID_ARGS', 'new_number는 1 이상으로 주세요.');
  end if;
  chosen := ops.select_sessions(args);
  if cardinality(chosen) > 1 and (v_date is not null or args ? 'ends_on' or v_title is not null
      or v_number is not null) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '일정 %s개를 골랐습니다. date, ends_on, title, new_number는 일정 하나에만 씁니다. 여럿을 옮기려면 shift_days를 쓰세요.',
      cardinality(chosen)));
  end if;

  perform ops.begin_write(p_actor, format('sessions.update: %s',
    (select string_agg(ops.session_brief(id) ->> 'label', ', ') from unnest(chosen) as id)));

  for v_session in
    select * from public.activity_sessions s where s.id = any (chosen) order by s.held_on, s.number
  loop
    select * into v_kind from public.session_kinds k where k.code = v_session.kind;
    if v_title is not null and v_kind.runs_in is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s의 제목은 회차로 정해집니다. 회차를 바꾸려면 new_number를, 덧붙일 말은 note를 쓰세요.', v_kind.label));
    end if;
    if v_number is not null and v_kind.runs_in is null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 회차가 없는 일정입니다.', v_kind.label));
    end if;
    if v_number is not null and exists (select 1 from public.activity_sessions s
        where s.run_id = v_session.run_id and s.number = v_number and s.id <> v_session.id) then
      perform ops.fail('OPS_INVALID_ARGS', format('%s회는 이미 있습니다. 먼저 그 회차를 옮기거나 지워 주세요.', v_number));
    end if;

    new_date := coalesce(v_date, v_session.held_on + coalesce(v_shift, 0));
    new_ends := case when args ? 'ends_on' then v_ends
                     else v_session.ends_on + (new_date - v_session.held_on) end;
    if new_ends is not null and new_ends <= new_date then
      perform ops.fail('OPS_INVALID_ARGS', 'ends_on은 시작일보다 뒤여야 합니다. 하루짜리면 ends_on을 ""로 비워 주세요.');
    end if;
    if v_session.run_id is not null and new_date <> v_session.held_on
        and public.program_run_for(v_session.kind, new_date) <> v_session.run_id then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s을(를) %s로 옮기면 다른 시즌의 %s이 됩니다. sessions_remove로 지우고 그 시즌에 sessions_add로 새로 추가해 주세요.',
        ops.session_brief(v_session.id) ->> 'label', new_date, v_kind.label));
    end if;

    update public.activity_sessions s set
      held_on = new_date,
      ends_on = new_ends,
      title = coalesce(v_title, s.title),
      number = coalesce(v_number, s.number),
      note = case when args ? 'note' then v_note else s.note end
    where s.id = v_session.id
    returning * into after;

    select coalesce(jsonb_object_agg(f.key, jsonb_build_object('from', f.before, 'to', f.after)), '{}')
      into changes
    from (values
      ('held_on', to_jsonb(v_session.held_on), to_jsonb(after.held_on)),
      ('ends_on', to_jsonb(v_session.ends_on), to_jsonb(after.ends_on)),
      ('title', to_jsonb(v_session.title), to_jsonb(after.title)),
      ('number', to_jsonb(v_session.number), to_jsonb(after.number)),
      ('note', to_jsonb(v_session.note), to_jsonb(after.note)),
      ('season', to_jsonb((select se.name from public.seasons se where se.id = v_session.season_id)),
                 to_jsonb((select se.name from public.seasons se where se.id = after.season_id)))
    ) as f(key, before, after)
    where f.before is distinct from f.after;
    results := results || jsonb_build_array(jsonb_build_object(
      'session', ops.session_brief(v_session.id), 'changes', changes));
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'sessions', results));
end;
$$;

/*
 * sessions.remove (sessions:write): deletes the chosen sessions, and with them
 * their attendance, talks (with their files' records) and reviews. Run it with
 * dry_run first: the answer counts what goes with them. When attendance or
 * reviews would go, the actor must also be allowed to change those.
 */
create function ops.sessions_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  chosen uuid[];
  v_sessions jsonb;
  n_attendance integer;
  n_talks integer;
  n_files integer;
  n_reviews integer;
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, variadic ops.session_selector_keys() || array['dry_run']);
  chosen := ops.select_sessions(args);
  select count(*) into n_attendance from public.attendance a where a.session_id = any (chosen);
  select count(*) into n_talks from public.session_talks t where t.session_id = any (chosen);
  select count(*) into n_files from public.session_talk_files f
    join public.session_talks t on t.id = f.talk_id where t.session_id = any (chosen);
  select count(*) into n_reviews from public.session_reviews r where r.session_id = any (chosen);
  if n_attendance > 0 then
    perform ops.require(p_actor, 'attendance:write');
  end if;
  if n_reviews > 0 then
    perform ops.require(p_actor, 'reviews:write');
  end if;
  v_sessions := ops.sessions_json(chosen);

  perform ops.begin_write(p_actor, format('sessions.remove: %s',
    (select string_agg(s ->> 'label', ', ') from jsonb_array_elements(v_sessions) as s)));
  delete from public.activity_sessions s where s.id = any (chosen);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'sessions', v_sessions,
    'with_them', jsonb_build_object(
      'attendance', n_attendance, 'talks', n_talks, 'talk_files', n_files, 'reviews', n_reviews)));
end;
$$;

/*
 * attendance.set (attendance:write): gives every chosen member (the member
 * selector) the same status at every chosen session (the session selector),
 * adding or changing their marks. `status` is a code or its Korean name;
 * `reason` is kept with the mark (left as it was when omitted and the status
 * stays). OB members are outside attendance and are refused. Answers, per
 * session, whose mark changed and from what.
 */
create function ops.attendance_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_sessions uuid[];
  v_members uuid[];
  v_status text;
  v_reason text;
  has_reason boolean;
  obs text;
  result jsonb;
  n_changed integer;
begin
  perform ops.require(p_actor, 'attendance:write');
  args := ops.args(p_args, variadic ops.session_selector_keys() || ops.member_selector_keys()
    || array['status', 'reason', 'dry_run']);
  v_status := ops.resolve_attendance_status(ops.arg_text(args, 'status'));
  has_reason := args ? 'reason';
  v_reason := coalesce(ops.arg_text(args, 'reason'), '');
  v_sessions := ops.select_sessions(args);
  perform ops.require_attendance_kind(v_sessions);
  v_members := ops.select_members(args);
  select string_agg(m.name, ', ') into obs
  from public.members m where m.id = any (v_members) and ops.is_ob(m.grade);
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('OB는 출결 대상이 아닙니다: %s. 빼고 다시 해 주세요.', obs));
  end if;

  -- The answer is drawn before the write, from the marks as they were.
  with pairs as (
    select s.id as session_id, m.id as member_id, m.ord, a.status as before, a.reason as old_reason
    from unnest(v_sessions) as s(id)
    cross join unnest(v_members) with ordinality as m(id, ord)
    left join public.attendance a on a.session_id = s.id and a.member_id = m.id
  ),
  per_session as (
    select p.session_id,
      coalesce(jsonb_agg(jsonb_build_object('member', ops.member_brief(p.member_id),
          'from', p.before, 'to', v_status) order by p.ord)
        filter (where p.before is distinct from v_status
                   or (has_reason and p.old_reason is distinct from v_reason)), '[]') as changed,
      count(*) filter (where p.before is not distinct from v_status
                         and not (has_reason and p.old_reason is distinct from v_reason)) as unchanged
    from pairs p
    group by p.session_id
  )
  select jsonb_agg(jsonb_build_object('session', ops.session_brief(ps.session_id),
           'changed', ps.changed, 'unchanged', ps.unchanged)
         order by s.held_on, s.number),
    sum(jsonb_array_length(ps.changed))
    into result, n_changed
  from per_session ps
  join public.activity_sessions s on s.id = ps.session_id;

  perform ops.begin_write(p_actor, format('attendance.set: %s × %s명 → %s',
    (select string_agg(ops.session_brief(id) ->> 'label', ', ') from unnest(v_sessions) as id),
    cardinality(v_members), ops.attendance_status_labels() ->> v_status));
  insert into public.attendance (session_id, member_id, status, reason)
  select s.id, m.id, v_status, v_reason
  from unnest(v_sessions) as s(id) cross join unnest(v_members) as m(id)
  on conflict (session_id, member_id) do update set
    status = excluded.status,
    reason = case when has_reason or public.attendance.status <> excluded.status
                  then excluded.reason else public.attendance.reason end
  where public.attendance.status <> excluded.status
     or (has_reason and public.attendance.reason <> excluded.reason);

  return ops.finish_write(args, jsonb_build_object(
    'status', v_status,
    'status_label', ops.attendance_status_labels() ->> v_status,
    'changed', n_changed,
    'sessions', result));
end;
$$;

/*
 * attendance.clear (attendance:write): removes the chosen members' marks at
 * the chosen sessions, so the sessions show no mark for them. Answers, per
 * session, whose mark went and what it was.
 */
create function ops.attendance_clear(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_sessions uuid[];
  v_members uuid[];
  result jsonb;
  n_removed integer;
begin
  perform ops.require(p_actor, 'attendance:write');
  args := ops.args(p_args, variadic ops.session_selector_keys() || ops.member_selector_keys()
    || array['dry_run']);
  v_sessions := ops.select_sessions(args);
  v_members := ops.select_members(args);

  select coalesce(jsonb_agg(jsonb_build_object('session', ops.session_brief(s.id),
           'removed', (select coalesce(jsonb_agg(jsonb_build_object('member', ops.member_brief(a.member_id),
                          'status', a.status) order by m.ord), '[]')
                       from unnest(v_members) with ordinality as m(id, ord)
                       join public.attendance a on a.session_id = s.id and a.member_id = m.id))
         order by s.held_on, s.number), '[]'),
    (select count(*) from public.attendance a
     where a.session_id = any (v_sessions) and a.member_id = any (v_members))
    into result, n_removed
  from public.activity_sessions s
  where s.id = any (v_sessions);

  perform ops.begin_write(p_actor, format('attendance.clear: %s × %s명',
    (select string_agg(ops.session_brief(id) ->> 'label', ', ') from unnest(v_sessions) as id),
    cardinality(v_members)));
  delete from public.attendance a where a.session_id = any (v_sessions) and a.member_id = any (v_members);

  return ops.finish_write(args, jsonb_build_object(
    'removed', n_removed,
    'sessions', result));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: each operation to aiku_agent, nothing to anyone else.

revoke all on function ops.session_kinds_list(uuid, jsonb) from public;
revoke all on function ops.sessions_add(uuid, jsonb) from public;
revoke all on function ops.sessions_update(uuid, jsonb) from public;
revoke all on function ops.sessions_remove(uuid, jsonb) from public;
revoke all on function ops.attendance_set(uuid, jsonb) from public;
revoke all on function ops.attendance_clear(uuid, jsonb) from public;
grant execute on function ops.session_kinds_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.sessions_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.sessions_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.sessions_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.attendance_set(uuid, jsonb) to aiku_agent;
grant execute on function ops.attendance_clear(uuid, jsonb) to aiku_agent;
