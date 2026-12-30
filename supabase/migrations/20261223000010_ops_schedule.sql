-- A program's schedule (일정표) through the ops schema: which numbered session is
-- on which day and who presents, read as one table and written as one table.
--
--   session_kinds ──< program_runs (kind × season) ──< program_run_tracks >── tags
--                          └──< activity_sessions (number, held_on, note)
--                                  └──< session_talks (track_tag_id, sort_order)
--                                          └──< session_talk_speakers >── members
--
-- No table is added: a schedule is not a record of its own but these rows seen
-- together, so the program's page, its cards, the calendar and every command
-- read the same ones. A talk is made empty for each presenter, who fills it in
-- on the site.
--
--   schedule.get (sessions:read)    a run's schedule, a row per session (and track)
--   schedule.set (sessions:write)   writes such rows: adds or moves the sessions,
--                                   gives them their presenters, names the tracks
--   talks.move   (sessions:write)   takes a talk to another session, or swaps two
--
-- What schedule.get answers in `rows`, schedule.set takes in `rows`. Presenters are
-- merged, not rewritten: whoever stays keeps their talk with its title and slides,
-- a talk follows its presenter to the session they are moved to, and only an empty
-- talk is deleted. Each write is one change batch, which history.undo takes back.
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent executes
-- the three operations granted at the end of this file; the helpers are granted to
-- no one. Schedules are a public area (sessions), so 기술학술부장 may write them.

-- ---------------------------------------------------------------------------
-- Helpers. Not granted to anyone; the operations call them as their owner.

-- A name as ops.resolve_member_ref reads it back: "이찬", or "이찬(7기)" where the
-- roster has namesakes; a person not on the roster keeps their plain name.
create function ops.person_ref(p_member uuid, p_name text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select m.name || case when exists (
        select 1 from public.members o where o.name = m.name and o.id <> m.id)
      then '(' || g.name || ')' else '' end
    from public.members m join public.generations g on g.id = m.generation_id
    where m.id = p_member), p_name)
$$;

-- A program's run and its season's name; the kind must be a numbered program.
create function ops.schedule_kind(p_args jsonb)
returns public.session_kinds
language plpgsql
stable
set search_path = ''
as $$
declare
  v_kind public.session_kinds;
begin
  select * into v_kind from public.session_kinds k where k.code = ops.resolve_kind(ops.arg_text(p_args, 'kind'));
  if v_kind.code is null or v_kind.runs_in is null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'kind에 회차가 있는 프로그램을 알려 주세요: %s.',
      (select string_agg(k.label, ', ' order by k.sort_order)
       from public.session_kinds k where k.runs_in is not null)));
  end if;
  return v_kind;
end;
$$;

-- The stored run of a program in a season, or null. The season is the run's, or
-- one its sessions were held in (a July Seminar belongs to the run of 26-2).
-- Without a season, the newest run with sessions, the one the program's page
-- opens on.
create function ops.find_run(p_kind text, p_season text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_season public.seasons;
begin
  if p_season is null then
    return (select r.id from public.program_runs r join public.seasons se on se.id = r.season_id
            where r.kind = p_kind and exists (select 1 from public.activity_sessions s where s.run_id = r.id)
            order by se.starts_on desc limit 1);
  end if;
  v_season := ops.resolve_season(p_season);
  return coalesce(
    (select r.id from public.program_runs r where r.kind = p_kind and r.season_id = v_season.id),
    (select s.run_id from public.activity_sessions s
     where s.kind = p_kind and s.season_id = v_season.id order by s.held_on limit 1));
end;
$$;

-- A run's schedule: a row per session, or per session and track where the run
-- names tracks, in order. The same shape schedule.set takes; empty fields are left out.
create function ops.schedule_rows(p_run uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with slots as (
    select s.id, s.number, s.held_on, s.note, t.track_tag_id,
           coalesce(tg.abbreviation, tg.name) as track, rt.sort_order as track_order,
           array_agg(ops.person_ref(sp.member_id, sp.name) order by t.sort_order, t.id, sp.sort_order)
             filter (where sp.member_id is not null) as speakers,
           array_agg(sp.name order by t.sort_order, t.id, sp.sort_order)
             filter (where sp.id is not null and sp.member_id is null) as guests
    from public.activity_sessions s
    left join public.session_talks t on t.session_id = s.id
    left join public.session_talk_speakers sp on sp.talk_id = t.id
    left join public.tags tg on tg.id = t.track_tag_id
    left join public.program_run_tracks rt on rt.run_id = s.run_id and rt.tag_id = t.track_tag_id
    where s.run_id = p_run
    group by s.id, t.track_tag_id, tg.abbreviation, tg.name, rt.sort_order)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'number', number, 'date', held_on, 'note', note, 'track', track,
           'speakers', coalesce(to_jsonb(speakers), '[]'::jsonb), 'guests', to_jsonb(guests)))
         order by held_on, number, track_order, track), '[]'::jsonb)
  from slots
$$;

-- One session as a line, "2027-01-14 | CV: 홍길동, 김철수 | NLP: 김영희", to say what a
-- write changed.
create function ops.schedule_line(p_session uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select s.held_on || coalesce(' (' || s.note || ')', '') || ' | ' || coalesce((
      select string_agg(coalesce(c.track || ': ', '') || c.names, ' | ' order by c.track_order, c.track)
      from (select coalesce(tg.abbreviation, tg.name) as track, rt.sort_order as track_order,
                   string_agg(ops.person_ref(sp.member_id, sp.name), ', ' order by t.sort_order, t.id, sp.sort_order) as names
            from public.session_talks t
            join public.session_talk_speakers sp on sp.talk_id = t.id
            left join public.tags tg on tg.id = t.track_tag_id
            left join public.program_run_tracks rt on rt.run_id = s.run_id and rt.tag_id = t.track_tag_id
            where t.session_id = s.id
            group by tg.abbreviation, tg.name, rt.sort_order) c), '발표자 없음')
  from public.activity_sessions s where s.id = p_session
$$;

-- Every session of a run by number, as a line: {"9": "2026-09-17 | 홍길동, 김철수"}.
create function ops.schedule_lines(p_run uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(s.number::text, ops.schedule_line(s.id)), '{}'::jsonb)
  from public.activity_sessions s where s.run_id = p_run
$$;

/*
 * The rows of schedule.set, as a list of objects whichever way they were given:
 *   a list    [{"number": 1, "date": "2027-01-14", "track": "CV", "speakers": ["이찬"]}]
 *   a table   "1회 2027-01-14 | CV: 홍길동, 김철수 | NLP: 김영희; 2회 | CV: 박민수"
 * In a table, lines end with ";" or a line break and cells are split by "|": the
 * first is the number and, if given, the day; the others are presenters, after
 * "track:" where the run has tracks. An empty cell ("2회 |") takes the presenters away.
 */
create function ops.schedule_args(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  value jsonb := p_args -> 'rows';
  line text;
  cells text[];
  head text[];
  part text[];
  names text;
  entry jsonb;
  v_rows jsonb := '[]';
  i integer;
begin
  if value is null or value = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(value) = 'array' then
    for entry in select * from jsonb_array_elements(value) loop
      if jsonb_typeof(entry) <> 'object' then
        perform ops.fail('OPS_INVALID_ARGS', 'rows의 줄은 {"number": 1, "date": "2027-03-04", "speakers": ["이찬"]}처럼 주세요.');
      end if;
      v_rows := v_rows || jsonb_build_array(ops.args(entry, 'number', 'date', 'note', 'track', 'speakers', 'guests'));
    end loop;
  elsif jsonb_typeof(value) = 'string' then
    foreach line in array regexp_split_to_array(value #>> '{}', '[;\n\r]+') loop
      continue when btrim(line) = '';
      cells := string_to_array(line, '|');
      head := regexp_match(cells[1], '^\s*([0-9]{1,4})\s*회?\s*\(?\s*([0-9]{4}-[0-9]{2}-[0-9]{2})?\s*\)?\s*$');
      if head is null then
        perform ops.fail('OPS_INVALID_ARGS', format(
          '이 줄을 읽지 못했습니다: %s. "1회 2027-03-04 | 이찬, 김용주"처럼 회차, 날짜, 발표자 순으로 적어 주세요.', btrim(line)));
      end if;
      entry := jsonb_strip_nulls(jsonb_build_object('number', head[1]::integer, 'date', head[2]));
      if cardinality(cells) = 1 then
        v_rows := v_rows || jsonb_build_array(entry);
        continue;
      end if;
      names := null;
      for i in 2 .. cardinality(cells) loop
        part := regexp_match(cells[i], '^\s*([^:,]+?)\s*:(.*)$');
        if part is null then
          names := concat_ws(',', names, cells[i]);
        else
          v_rows := v_rows || jsonb_build_array(entry || jsonb_build_object('track', part[1], 'speakers', btrim(part[2])));
        end if;
      end loop;
      -- An empty cell beside tracks (a closing "|") says nothing.
      if names is not null and (btrim(names, ', ') <> '' or cells[2] !~ ':') then
        v_rows := v_rows || jsonb_build_array(entry || jsonb_build_object('speakers', btrim(names)));
      end if;
    end loop;
  else
    perform ops.fail('OPS_INVALID_ARGS', 'rows에는 줄 목록이나 표로 적은 글을 넣어 주세요.');
  end if;
  if jsonb_array_length(v_rows) = 0 then
    perform ops.fail('OPS_INVALID_ARGS', 'rows가 비어 있습니다. 회차마다 한 줄씩 적어 주세요.');
  end if;
  return v_rows;
end;
$$;

-- What makes a talk more than a presenter's empty place: "제목", "발표자료", "리뷰";
-- null for an empty one.
create function ops.talk_contents(p_talk uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(concat_ws(', ',
    case when t.title <> '' then '제목' end,
    case when cardinality(t.keywords) > 0 then '키워드' end,
    case when exists (select 1 from public.session_talk_files f where f.talk_id = t.id) then '발표자료' end,
    case when exists (select 1 from public.session_reviews r where r.talk_id = t.id) then '리뷰' end), '')
  from public.session_talks t where t.id = p_talk
$$;

-- "9회 홍길동" for messages.
create function ops.talk_label(p_talk uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select s.title || ' ' || coalesce((
    select string_agg(ops.person_ref(sp.member_id, sp.name), ', ' order by sp.sort_order)
    from public.session_talk_speakers sp where sp.talk_id = t.id), '발표')
  from public.session_talks t join public.activity_sessions s on s.id = t.session_id
  where t.id = p_talk
$$;

-- The first free place after a session's talks. Two talks never share a place
-- (session_talks_unique_order), and history.undo replays a command row by row, so
-- a command that reorders talks steps each one through a free place.
create function ops.next_talk_place(p_session uuid)
returns integer
language sql
volatile
set search_path = ''
as $$
  select coalesce(max(t.sort_order), -1) + 1 from public.session_talks t where t.session_id = p_session
$$;

-- A presenter's talk in a run, in the session of that number when given. Refuses
-- none and, naming the sessions, more than one.
create function ops.presenter_talk(p_run uuid, p_ref text, p_number integer, p_number_key text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_member uuid := ops.member_or_null(p_ref);
  v_talks uuid[];
begin
  select array_agg(t.id order by s.held_on, t.sort_order) into v_talks
  from public.session_talks t
  join public.activity_sessions s on s.id = t.session_id
  where s.run_id = p_run and (p_number is null or s.number = p_number)
    and exists (select 1 from public.session_talk_speakers sp where sp.talk_id = t.id
      and (sp.member_id = v_member or (v_member is null and sp.name = btrim(p_ref))));
  if v_talks is null then
    -- A name nobody or several have is said as such, rather than as "no talk".
    if v_member is null and not exists (select 1 from public.session_talk_speakers sp where sp.name = btrim(p_ref)) then
      perform ops.resolve_member_ref(p_ref, null);
    end if;
    perform ops.fail('OPS_NOT_FOUND', format('%s에 %s 발표가 없습니다. schedule_get으로 일정표를 확인해 보세요.',
      coalesce(p_number || '회', '이 시즌'), p_ref));
  end if;
  if cardinality(v_talks) > 1 then
    perform ops.fail('OPS_AMBIGUOUS', format('%s 발표가 여럿입니다: %s. %s로 회차를 알려 주세요.', p_ref,
      (select string_agg(ops.talk_label(id), ' / ' order by o) from unnest(v_talks) with ordinality as u(id, o)),
      p_number_key));
  end if;
  return v_talks[1];
end;
$$;

-- ---------------------------------------------------------------------------
-- Operations.

/*
 * schedule.get (sessions:read): a program's schedule in a season (by default its
 * newest run, the one its page opens on): `rows` as schedule.set takes them, the
 * run's tracks, and `without_talk`, the active members of each grade who present
 * nowhere in it, for working out who is still to be given a day.
 */
create function ops.schedule_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_run uuid;
begin
  perform ops.require(p_actor, 'sessions:read');
  args := ops.args(p_args, 'season', 'kind');
  v_kind := ops.schedule_kind(args);
  v_run := ops.find_run(v_kind.code, ops.arg_text(args, 'season'));
  return jsonb_build_object(
    'season', coalesce(
      (select se.name from public.program_runs r join public.seasons se on se.id = r.season_id where r.id = v_run),
      case when args ? 'season' then (ops.resolve_season(ops.arg_text(args, 'season'))).name end),
    'kind', v_kind.code,
    'kind_label', v_kind.label,
    'tracks', (select coalesce(jsonb_agg(coalesce(t.abbreviation, t.name) order by rt.sort_order, t.name), '[]')
               from public.program_run_tracks rt join public.tags t on t.id = rt.tag_id where rt.run_id = v_run),
    'count', (select count(*) from public.activity_sessions s where s.run_id = v_run),
    'rows', ops.schedule_rows(v_run),
    'without_talk', (
      select coalesce(jsonb_object_agg(g.grade, g.names), '{}')
      from (select m.grade, jsonb_agg(ops.person_ref(m.id, m.name) order by m.name) as names
            from public.members m
            where m.grade in ('junior', 'senior', 'active_ob')
              and not exists (
                select 1 from public.session_talk_speakers sp
                join public.session_talks t on t.id = sp.talk_id
                join public.activity_sessions s on s.id = t.session_id
                where sp.member_id = m.id and s.run_id = v_run)
            group by m.grade) g));
end;
$$;

/*
 * schedule.set (sessions:write): writes rows of a program's schedule in a season.
 * Each row names a session by `number`:
 *   date        its day; a number the season lacks is added on it
 *   note        a remark on it ("" clears it)
 *   speakers    who presents, in order: roster members; with guests, plain names.
 *   guests      Together they become the session's presenters ([] for none), one
 *               talk each; left out, the presenters stay as they are.
 *   track       the track they present in, where the run names tracks; the
 *               session's other tracks stay as they are
 * `tracks` names the run's tracks, in order, by field tag. Rows not given stay.
 */
create function ops.schedule_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_rows jsonb;
  v_name text;
  v_first date;
  v_run uuid;
  v_season text;
  before jsonb;
  after jsonb;
  v_tags uuid[];
  tracked boolean;
  stray text;
  -- One entry per number, then per row.
  entry record;
  v_row jsonb;
  v_date date;
  v_session public.activity_sessions;
  v_track uuid;
  -- The session × track places whose presenters are given.
  s_session uuid[] := '{}';
  s_track uuid[] := '{}';
  -- Who is wanted there: a presenter's key is their member id, or their name.
  w_session uuid[] := '{}';
  w_track uuid[] := '{}';
  w_member uuid[] := '{}';
  w_name text[] := '{}';
  w_key text[] := '{}';
  w_place integer[] := '{}';
  w_talk uuid[] := '{}';
  person record;
  v_guests text[] := '{}';
  v_talk record;
  hits integer[];
  target integer;
  v_contents text;
  leftover uuid[] := '{}';
  v_id uuid;
  -- The talks out of order, and where each goes.
  m_talk uuid[];
  m_place integer[];
  v_changes jsonb;
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, 'season', 'kind', 'tracks', 'rows', 'dry_run');
  v_kind := ops.schedule_kind(args);
  v_rows := ops.schedule_args(args);
  if v_rows is null and not args ? 'tracks' then
    perform ops.fail('OPS_INVALID_ARGS', 'rows(회차별 날짜와 발표자)나 tracks(트랙 목록)를 주세요.');
  end if;
  select parts.name into v_name from public.season_name_parts(coalesce(ops.arg_text(args, 'season'), '')) parts;
  if v_name is null then
    perform ops.fail('OPS_INVALID_ARGS', 'season에 어느 시즌의 일정표인지 알려 주세요. 예: 27-1, 27-겨울.');
  end if;
  select min(ops.arg_date(r, 'date')) into v_first from jsonb_array_elements(coalesce(v_rows, '[]')) as r;

  perform ops.begin_write(p_actor, 'schedule.set');

  -- The run: stored, or made (with its season) as the calendar would make it.
  if exists (select 1 from public.seasons se where se.name = v_name) then
    v_run := coalesce(ops.find_run(v_kind.code, v_name),
      public.program_run_for(v_kind.code, (select se.starts_on from public.seasons se where se.name = v_name)));
  elsif v_first is not null then
    v_run := public.program_run_for(v_kind.code, v_first);
  else
    perform ops.fail('OPS_NOT_FOUND', format(
      '%s 시즌이 아직 없습니다. rows에 날짜를 함께 주거나 seasons_add로 시즌을 먼저 추가해 주세요.', v_name));
  end if;
  select se.name into v_season from public.program_runs r join public.seasons se on se.id = r.season_id where r.id = v_run;
  if not exists (select 1 from public.seasons se where se.name = v_name) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s은(는) %s %s의 날짜입니다. season과 날짜를 확인해 주세요.', v_first, v_season, v_kind.label));
  end if;
  update public.admin_change_batches b set summary = left(format('schedule.set: %s %s 일정표%s', v_season, v_kind.label,
      coalesce((select ' ' || string_agg(n || '회', ', ' order by n)
        from (select distinct ops.arg_int(r, 'number') as n from jsonb_array_elements(v_rows) as r) d), '')), 500)
  where b.id = nullif(current_setting('aiku.admin_batch', true), '')::uuid;
  before := ops.schedule_lines(v_run);

  -- Tracks: the list replaces the run's.
  if args ? 'tracks' then
    if not v_kind.has_tracks then
      perform ops.fail('OPS_INVALID_ARGS', format('%s에는 트랙이 없습니다. tracks를 빼 주세요.', v_kind.label));
    end if;
    select array_agg(d.id order by d.o) into v_tags
    from (select (ops.resolve_tag(ref)).id as id, min(o) as o
          from unnest(ops.arg_list(args, 'tracks')) with ordinality as u(ref, o) group by 1) d;
    v_tags := coalesce(v_tags, '{}');
    delete from public.program_run_tracks rt where rt.run_id = v_run and rt.tag_id <> all (v_tags);
    insert into public.program_run_tracks (run_id, tag_id, sort_order)
    select v_run, u.id, u.o from unnest(v_tags) with ordinality as u(id, o)
    on conflict (run_id, tag_id) do update set sort_order = excluded.sort_order
      where program_run_tracks.sort_order <> excluded.sort_order;
  end if;
  tracked := exists (select 1 from public.program_run_tracks rt where rt.run_id = v_run);

  -- Sessions: each number once, added or moved.
  for entry in
    select ops.arg_int(r.value, 'number') as number, jsonb_agg(r.value order by r.ordinality) as rows
    from jsonb_array_elements(coalesce(v_rows, '[]')) with ordinality as r
    group by 1 order by 1
  loop
    if entry.number is null or entry.number < 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'rows의 줄마다 number(회차)를 1 이상으로 주세요.');
    end if;
    if (select count(distinct r ->> 'date') > 1 or count(distinct r ->> 'note') > 1
        from jsonb_array_elements(entry.rows) as r) then
      perform ops.fail('OPS_INVALID_ARGS', format('%s회의 날짜나 메모가 줄마다 다릅니다.', entry.number));
    end if;
    select max(ops.arg_date(r, 'date')) into v_date from jsonb_array_elements(entry.rows) as r;
    if v_date is not null and public.program_run_for(v_kind.code, v_date) <> v_run then
      perform ops.fail('OPS_INVALID_ARGS', format('%s회의 날짜 %s은(는) %s %s에 들지 않습니다. 시즌마다 나눠서 넣어 주세요.',
        entry.number, v_date, v_season, v_kind.label));
    end if;
    begin
      select * into strict v_session from public.activity_sessions s where s.run_id = v_run and s.number = entry.number;
    exception
      when no_data_found then
        if v_date is null then
          perform ops.fail('OPS_NOT_FOUND', format(
            '%s %s에 %s회가 없습니다. 새로 만들려면 그 줄에 날짜를 함께 주세요.', v_season, v_kind.label, entry.number));
        end if;
        insert into public.activity_sessions (kind, title, held_on, number, run_id)
        values (v_kind.code, entry.number || '회', v_date, entry.number, v_run) returning * into v_session;
      when too_many_rows then
        perform ops.fail('OPS_AMBIGUOUS', format('%s회가 여럿입니다. sessions_list에서 id를 찾아 먼저 정리해 주세요.', entry.number));
    end;
    update public.activity_sessions s set
      held_on = coalesce(v_date, s.held_on),
      ends_on = s.ends_on + (coalesce(v_date, s.held_on) - s.held_on),
      note = case when n.given then n.note else s.note end
    from (select bool_or(r ? 'note') as given, max(ops.arg_text(r, 'note')) as note
          from jsonb_array_elements(entry.rows) as r) n
    where s.id = v_session.id
      and (s.held_on <> coalesce(v_date, s.held_on) or (n.given and s.note is distinct from n.note));

    -- Its presenters, where the rows give them.
    for v_row in select * from jsonb_array_elements(entry.rows) loop
      if not v_row ?| array['speakers', 'guests'] then
        if v_row ? 'track' then
          perform ops.fail('OPS_INVALID_ARGS', format('%s회 %s의 발표자를 speakers로 주세요. 비우려면 []를 줍니다.',
            entry.number, v_row ->> 'track'));
        end if;
        continue;
      end if;
      if tracked and ops.arg_text(v_row, 'track') is null
          and ops.arg_list(v_row, 'speakers') is null and ops.arg_list(v_row, 'guests') is null then
        -- No one, in no track: the whole session is emptied.
        if jsonb_array_length(entry.rows) > 1 then
          perform ops.fail('OPS_INVALID_ARGS', format('%s회의 줄마다 track을 주세요.', entry.number));
        end if;
        s_session := s_session || array(select v_session.id from public.program_run_tracks rt where rt.run_id = v_run order by rt.tag_id);
        s_track := s_track || array(select rt.tag_id from public.program_run_tracks rt where rt.run_id = v_run order by rt.tag_id);
        continue;
      end if;
      v_track := ops.resolve_track(v_session, ops.arg_text(v_row, 'track'));
      if exists (select 1 from unnest(s_session, s_track) as x(s, t)
                 where x.s = v_session.id and x.t is not distinct from v_track) then
        perform ops.fail('OPS_INVALID_ARGS', format('%s회의 같은 자리가 두 줄에 있습니다. 한 줄로 합쳐 주세요.', entry.number));
      end if;
      s_session := array_append(s_session, v_session.id);
      s_track := array_append(s_track, v_track);
      -- One at a time: each has a talk of their own, so two namesakes may both present.
      for person in
        select p.person, p.person_name, p.on_roster, u.place
        from (select array[ref] as members, null::text[] as guests, o as place
              from unnest(ops.arg_list(v_row, 'speakers')) with ordinality as m(ref, o)
              union all
              select null, array[ref], 1000 + o
              from unnest(ops.arg_list(v_row, 'guests')) with ordinality as g(ref, o)) u
        cross join lateral ops.resolve_people(u.members, u.guests) p
        order by u.place
      loop
        continue when exists (select 1 from generate_subscripts(w_key, 1) as i
          where w_session[i] = v_session.id and w_track[i] is not distinct from v_track
            and w_key[i] = coalesce(person.person::text, person.person_name));
        w_session := array_append(w_session, v_session.id);
        w_track := array_append(w_track, v_track);
        w_member := array_append(w_member, person.person);
        w_name := array_append(w_name, person.person_name);
        w_key := array_append(w_key, coalesce(person.person::text, person.person_name));
        w_place := array_append(w_place, person.place);
        w_talk := array_append(w_talk, null::uuid);
        if person.on_roster then
          v_guests := array_append(v_guests, person.person_name);
        end if;
      end loop;
    end loop;
  end loop;

  -- The talks now in those places: kept for whoever stays.
  for v_talk in
    select t.id, t.session_id, t.track_tag_id, array(
             select coalesce(sp.member_id::text, sp.name) from public.session_talk_speakers sp
             where sp.talk_id = t.id order by sp.sort_order) as keys
    from public.session_talks t
    join public.activity_sessions s on s.id = t.session_id
    where exists (select 1 from unnest(s_session, s_track) as x(s, t2)
                  where x.s = t.session_id and x.t2 is not distinct from t.track_tag_id)
    order by s.held_on, t.sort_order, t.id
  loop
    select array_agg(i) into hits from generate_subscripts(w_key, 1) as i
    where w_session[i] = v_talk.session_id and w_track[i] is not distinct from v_talk.track_tag_id
      and w_talk[i] is null and w_key[i] = any (v_talk.keys);
    if hits is null then
      leftover := array_append(leftover, v_talk.id);
    elsif cardinality(hits) < cardinality(v_talk.keys) then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s은(는) 여럿이 함께 하는 발표입니다. 모두 적거나, talks_update로 발표자를 먼저 바꿔 주세요.', ops.talk_label(v_talk.id)));
    else
      foreach target in array hits loop
        w_talk[target] := v_talk.id;
      end loop;
    end if;
  end loop;

  -- A talk whose presenter is wanted elsewhere goes with them; an empty one no one
  -- needs is deleted, and one with something in it is not lost without a word.
  foreach v_id in array leftover loop
    v_contents := ops.talk_contents(v_id);
    select array(select coalesce(sp.member_id::text, sp.name) from public.session_talk_speakers sp
                 where sp.talk_id = v_id order by sp.sort_order) as keys into v_talk;
    select min(i) into target from generate_subscripts(w_key, 1) as i
    where w_talk[i] is null and w_key[i] = v_talk.keys[1];
    hits := null;
    if target is not null then
      select array_agg(i) into hits from generate_subscripts(w_key, 1) as i
      where w_talk[i] is null and w_session[i] = w_session[target]
        and w_track[i] is not distinct from w_track[target] and w_key[i] = any (v_talk.keys);
    end if;
    if cardinality(hits) = cardinality(v_talk.keys) then
      if exists (select 1 from public.session_reviews r where r.talk_id = v_id) then
        perform ops.fail('OPS_INVALID_ARGS', format('%s 발표에는 이미 리뷰가 있어 다른 회차로 옮길 수 없습니다.', ops.talk_label(v_id)));
      end if;
      update public.session_talks t set session_id = w_session[target], track_tag_id = w_track[target],
        sort_order = ops.next_talk_place(w_session[target]) where t.id = v_id;
      foreach target in array hits loop
        w_talk[target] := v_id;
      end loop;
    elsif v_contents is null then
      delete from public.session_talks t where t.id = v_id;
    else
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s 발표에 %s이(가) 있어 빼지 않았습니다. 다른 회차로 옮기려면 talks_move를, 지우려면 talks_remove를 쓰세요.',
        ops.talk_label(v_id), v_contents));
    end if;
  end loop;

  -- An empty talk for each presenter still without one.
  for target in select i from generate_subscripts(w_key, 1) as i where w_talk[i] is null order by i loop
    insert into public.session_talks (session_id, track_tag_id, sort_order)
    values (w_session[target], w_track[target], ops.next_talk_place(w_session[target])) returning id into v_id;
    insert into public.session_talk_speakers (talk_id, member_id, name, sort_order)
    values (v_id, w_member[target], w_name[target], 0);
    w_talk[target] := v_id;
  end loop;

  -- Talks in the order given, track after track: those out of place step aside, then in.
  select array_agg(o.id order by o.place), array_agg(o.place order by o.place) into m_talk, m_place
  from (select x.id, x.sort_order, row_number() over (partition by x.session_id
                 order by rt.sort_order nulls first, w.place, x.sort_order, x.id)::integer - 1 as place
        from public.session_talks x
        left join public.program_run_tracks rt on rt.run_id = v_run and rt.tag_id = x.track_tag_id
        left join (select u.talk, min(u.place) as place from unnest(w_talk, w_place) as u(talk, place) group by u.talk) w
          on w.talk = x.id
        where x.session_id = any (s_session)) o
  where o.sort_order <> o.place;
  foreach v_id in array coalesce(m_talk, '{}') loop
    update public.session_talks t set sort_order = ops.next_talk_place(t.session_id) where t.id = v_id;
  end loop;
  for target in select i from generate_subscripts(m_talk, 1) as i order by i loop
    update public.session_talks t set sort_order = m_place[target] where t.id = m_talk[target];
  end loop;

  -- Talks and tracks agree (check_run_tracks would refuse them at the end), said in Korean.
  select string_agg(ops.talk_label(t.id), ' / ' order by s.held_on, t.sort_order) into stray
  from public.session_talks t join public.activity_sessions s on s.id = t.session_id
  where s.run_id = v_run and (case when tracked
    then not exists (select 1 from public.program_run_tracks rt where rt.run_id = v_run and rt.tag_id = t.track_tag_id)
    else t.track_tag_id is not null end);
  if stray is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '이 트랙 목록에 맞지 않는 발표가 있습니다: %s. 그 회차의 줄에 track을 함께 주거나, talks_update로 트랙을 먼저 옮겨 주세요.', stray));
  end if;

  after := ops.schedule_lines(v_run);
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'session', k || '회', 'from', before ->> k, 'to', after ->> k)) order by k::integer), '[]') into v_changes
  from jsonb_object_keys(after) as k
  where (before ->> k) is distinct from (after ->> k);
  return ops.finish_write(args, jsonb_build_object(
    'season', v_season,
    'kind', v_kind.code,
    'kind_label', v_kind.label,
    'tracks', (select coalesce(jsonb_agg(coalesce(t.abbreviation, t.name) order by rt.sort_order, t.name), '[]')
               from public.program_run_tracks rt join public.tags t on t.id = rt.tag_id where rt.run_id = v_run),
    'count', jsonb_array_length(v_changes),
    'changes', v_changes)
    || ops.guest_warnings(v_guests));
end;
$$;

/*
 * talks.move (sessions:write): takes a talk to another session of its run (`to`,
 * a number), or swaps it with another's (`swap_with`, a presenter), title, slides
 * and all. The talk is given by id (`talk`), or by season, kind and its presenter
 * (`speaker`), with `number` when they present more than once; for a swap `to`
 * says which of the other's talks. A talk that has reviews has been given, and stays.
 */
create function ops.talks_move(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_run uuid;
  v_to integer;
  v_talk public.session_talks;
  v_other public.session_talks;
  v_target uuid;
  before jsonb;
  after jsonb;
  reviewed text;
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, 'talk', 'season', 'kind', 'number', 'speaker', 'to', 'swap_with', 'dry_run');
  v_to := ops.arg_int(args, 'to');
  if v_to is null and ops.arg_text(args, 'swap_with') is null then
    perform ops.fail('OPS_INVALID_ARGS', '옮길 회차(to)나 순서를 맞바꿀 발표자(swap_with)를 알려 주세요.');
  end if;
  if args ? 'talk' then
    if args ?| array['season', 'kind', 'number', 'speaker'] then
      perform ops.fail('OPS_INVALID_ARGS', 'talk(id)으로 고를 때는 season, kind, number, speaker를 함께 쓰지 않습니다.');
    end if;
    select * into v_talk from public.session_talks t where t.id = ops.arg_uuid(args, 'talk');
    if v_talk.id is null then
      perform ops.fail('OPS_NOT_FOUND', '그 id의 발표가 없습니다. talks_list로 확인해 보세요.');
    end if;
    select s.run_id into v_run from public.activity_sessions s where s.id = v_talk.session_id;
  else
    v_kind := ops.schedule_kind(args);
    if ops.arg_text(args, 'speaker') is null then
      perform ops.fail('OPS_INVALID_ARGS', '누구의 발표를 옮길지 speaker(발표자)나 talk(발표 id)로 알려 주세요.');
    end if;
    v_run := ops.find_run(v_kind.code, ops.arg_text(args, 'season'));
    select * into v_talk from public.session_talks t
    where t.id = ops.presenter_talk(v_run, ops.arg_text(args, 'speaker'), ops.arg_int(args, 'number'), 'number');
  end if;
  if args ? 'swap_with' then
    select * into v_other from public.session_talks t
    where t.id = ops.presenter_talk(v_run, ops.arg_text(args, 'swap_with'), v_to, 'to');
    if v_other.id = v_talk.id then
      perform ops.fail('OPS_INVALID_ARGS', '같은 발표끼리는 맞바꿀 수 없습니다.');
    end if;
    v_target := v_other.session_id;
  else
    select s.id into v_target from public.activity_sessions s where s.run_id = v_run and s.number = v_to;
    if v_target is null then
      perform ops.fail('OPS_NOT_FOUND', format('이 시즌에 %s회가 없습니다. schedule_get으로 일정표를 확인해 보세요.', v_to));
    end if;
    if v_target = v_talk.session_id then
      perform ops.fail('OPS_INVALID_ARGS', format('%s 발표는 이미 %s회에 있습니다.', ops.talk_label(v_talk.id), v_to));
    end if;
  end if;
  select string_agg(ops.talk_label(u.talk), ' / ') into reviewed
  from unnest(array[v_talk.id, v_other.id]) as u(talk)
  where exists (select 1 from public.session_reviews r where r.talk_id = u.talk);
  if reviewed is not null and v_target <> v_talk.session_id then
    perform ops.fail('OPS_INVALID_ARGS', format('이미 리뷰가 있어 다른 회차로 옮길 수 없는 발표입니다: %s.', reviewed));
  end if;

  perform ops.begin_write(p_actor, format('talks.move: %s → %s', ops.talk_label(v_talk.id),
    case when v_other.id is not null then ops.talk_label(v_other.id) || '와 맞바꿈' else v_to || '회' end));
  before := ops.schedule_lines(v_run);
  update public.session_talks t set session_id = v_target, sort_order = ops.next_talk_place(v_target)
  where t.id = v_talk.id;
  if v_other.id is not null then
    update public.session_talks t set session_id = v_talk.session_id, sort_order = v_talk.sort_order where t.id = v_other.id;
    update public.session_talks t set sort_order = v_other.sort_order where t.id = v_talk.id;
  end if;
  after := ops.schedule_lines(v_run);

  return ops.finish_write(args, jsonb_build_object(
    'season', (select se.name from public.program_runs r join public.seasons se on se.id = r.season_id where r.id = v_run),
    'kind_label', (select k.label from public.program_runs r join public.session_kinds k on k.code = r.kind where r.id = v_run),
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('session', k || '회', 'from', before ->> k, 'to', after ->> k)
                  order by k::integer), '[]')
                from jsonb_object_keys(after) as k where (before ->> k) is distinct from (after ->> k)),
    'talks', (select jsonb_agg(ops.talk_json(id)) from unnest(array_remove(array[v_talk.id, v_other.id], null)) as id)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants.

revoke all on function ops.person_ref(uuid, text) from public;
revoke all on function ops.schedule_kind(jsonb) from public;
revoke all on function ops.find_run(text, text) from public;
revoke all on function ops.schedule_rows(uuid) from public;
revoke all on function ops.schedule_line(uuid) from public;
revoke all on function ops.schedule_lines(uuid) from public;
revoke all on function ops.schedule_args(jsonb) from public;
revoke all on function ops.talk_contents(uuid) from public;
revoke all on function ops.talk_label(uuid) from public;
revoke all on function ops.next_talk_place(uuid) from public;
revoke all on function ops.presenter_talk(uuid, text, integer, text) from public;
revoke all on function ops.schedule_get(uuid, jsonb) from public;
revoke all on function ops.schedule_set(uuid, jsonb) from public;
revoke all on function ops.talks_move(uuid, jsonb) from public;
grant execute on function ops.schedule_get(uuid, jsonb) to aiku_agent;
grant execute on function ops.schedule_set(uuid, jsonb) to aiku_agent;
grant execute on function ops.talks_move(uuid, jsonb) to aiku_agent;
