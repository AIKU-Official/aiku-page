-- One lowercase English form for every value a command takes.
--
--   an argument (season, title, grade, status, kind, a schedule's rows)
--     → its ops.resolve_* / public.season_name_parts → what the tables store
--
-- What is stored and shown does not change (26-여름, 회장). What is typed has a
-- lowercase English form everywhere, and the messages name only that form:
--   season  26-1, 26-summer, 26-2, 26-winter
--   title   president, vice_president, tech
--   grade   junior, senior, active_ob, ob
--   status  present, excused_late, late, absent, excused_absent
--   kind    session_kinds.code
-- The Korean words that were read before are still read.
--
-- Who may read and write: as before. No table changes; the helpers stay closed
-- to every API role and are reached only through the ops functions.

create or replace function public.season_name_parts(p_name text, out year smallint, out term text, out name text)
returns record
language plpgsql
immutable
set search_path = ''
as $$
declare
  parts text[] := regexp_match(lower(btrim(p_name)), '^(?:20)?([0-9]{2})-(1|2|여름|겨울|summer|winter|s|w)$');
begin
  if parts is null then
    return;
  end if;
  year := 2000 + parts[1]::smallint;
  term := case
    when parts[2] in ('winter', 'w', '겨울') then 'winter'
    when parts[2] in ('summer', 's', '여름') then 'summer'
    else parts[2] end;
  -- One stored form, whatever alias was typed.
  name := parts[1] || '-' || case term when 'winter' then '겨울' when 'summer' then '여름' else term end;
end;
$$;

-- The word a command takes for each stored position title.
create or replace function ops.position_title_codes()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('president', '회장', 'vice_president', '부회장', 'tech', '기술학술부장')
$$;
revoke all on function ops.position_title_codes() from public;

create or replace function ops.resolve_title(p_ref text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := lower(regexp_replace(btrim(coalesce(p_ref, '')), '\s+', '', 'g'));
  titles text[] := ops.position_titles();
  codes jsonb := ops.position_title_codes();
  accepted text;
begin
  if ref = any (titles) then
    return ref;
  end if;
  if codes ->> ref = any (titles) then
    return codes ->> ref;
  end if;
  select string_agg(c.key, ', ' order by array_position(titles, c.value)) into accepted
  from jsonb_each_text(codes) c where c.value = any (titles);
  perform ops.fail('OPS_INVALID_ARGS', case when ref = ''
    then format('title에 직책을 지정해 주세요. 받는 값: %s.', accepted)
    else format('모르는 직책입니다: %s. 받는 값: %s.', p_ref, accepted) end);
end;
$$;

-- Messages and examples name the lowercase forms. Each piece must be found,
-- so that a function changed since is noticed rather than passed over.
do $$
declare
  edit record;
  def text;
begin
  for edit in
    select * from (values
      ('ops.resolve_season(text)',
        '26-1, 26-여름, 26-2, 26-겨울처럼', '26-1, 26-summer, 26-2, 26-winter처럼'),
      ('ops.seasons_add(uuid, jsonb)',
        '26-1, 26-여름, 26-2, 26-겨울처럼', '26-1, 26-summer, 26-2, 26-winter처럼'),
      ('ops.seasons_add(uuid, jsonb)', '예: 27-겨울, 27-1.', '예: 27-winter, 27-1.'),
      ('ops.schedule_set(uuid, jsonb)', '예: 27-1, 27-겨울.', '예: 27-1, 27-winter.'),
      ('public.seasons_derive_term()',
        'Season names look like 26-1, 26-여름 (26-S), 26-2 or 26-겨울 (26-W)',
        'Season names look like 26-1, 26-summer (26-여름), 26-2 or 26-winter (26-겨울)'),
      ('ops.resolve_grade(text)',
        'junior(주니어), senior(시니어), active_ob(활동 OB), ob(OB).', 'junior, senior, active_ob, ob.'),
      ('ops.resolve_attendance_status(text)',
        $q$perform ops.fail('OPS_INVALID_ARGS', 'status에 출결을 알려 주세요: 출석, 지각, 인정 지각, 결석, 인정결석.');$q$,
        $q$perform ops.fail('OPS_INVALID_ARGS', format('status에 출결을 지정해 주세요. 받는 값: %s.', array_to_string(allowed, ', ')));$q$),
      ('ops.resolve_attendance_status(text)',
        $q$(select string_agg(coalesce(labels ->> code, code) || ' (' || code || ')', ', ' order by ord)
       from unnest(allowed) with ordinality as t(code, ord))$q$,
        $q$array_to_string(allowed, ', ')$q$),
      ('ops.resolve_kind(text)', $q$k.label || ' (' || k.code || ')'$q$, 'k.code'),
      ('ops.schedule_kind(jsonb)', 'string_agg(k.label,', 'string_agg(k.code,'),
      ('ops.schedule_args(jsonb)', '"1회 2027-03-04 | 이찬, 김용주"', '"1 2027-03-04 | 홍길동, 김철수"'),
      ('ops.schedule_args(jsonb)', '["이찬"]', '["홍길동"]'),
      ('ops.talk_session(jsonb)', 'kind 세미나,', 'kind seminar,'),
      ('ops.talks_list(uuid, jsonb)', 'kind(예: 세미나)', 'kind(예: seminar)'),
      ('ops.select_sessions(jsonb)', '예: 26-2 세미나 3, 4회.', '예: season 26-2, kind seminar, numbers 3, 4.'),
      -- A grade nobody holds just now is still a grade.
      ('ops.members_roster(uuid, jsonb)',
        $q$v_grade := ops.arg_text(args, 'grade');$q$, $q$v_grade := ops.resolve_grade(ops.arg_text(args, 'grade'));$q$),
      ('ops.members_roster(uuid, jsonb)',
        $q$  if v_grade is not null and not exists (select 1 from public.members m where m.grade = v_grade) then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 등급입니다: %s. 받는 값: %s.', v_grade,
      (select string_agg(distinct m.grade, ', ') from public.members m)));
  end if;
$q$, '')
    ) as e(fn, before, after)
  loop
    def := pg_get_functiondef(edit.fn::regprocedure);
    if strpos(def, edit.before) = 0 then
      raise exception '% has changed: %', edit.fn, edit.before;
    end if;
    execute replace(def, edit.before, edit.after);
  end loop;
end;
$$;
