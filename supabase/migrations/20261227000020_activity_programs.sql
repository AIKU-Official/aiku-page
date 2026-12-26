-- AIKU's activities under their official names, program over kind.
--
--   activity_programs ──< session_kinds ──< activity_sessions ──< attendance >── members
--     DeepIntoDeep          DeepIntoDeep                                          │
--     Momentum              Junior Momentum, Senior Momentum                      │
--     Seminar               Seminar                                               │
--     Networking Day        OT, MT, HYSKAI, 연사 초청, Homecoming Day, …          │
--     AIKUTHON              JUNIORTHON, AIKUTHON, 협업 대회                       │
--     Conference            Conference                                            │
--   seasons ──< generations (season_id: the season they joined in) ──────────────<┘
--
-- 필수 행사 (event) and 교류 (exchange) held all of the society's events in one, with
-- conference deadlines among them. Each event now has its own kind, a kind belongs to
-- a program, and what is only a date goes to 공지 or 학사일정. A Networking Day that is
-- none of the named ones is of the kind networkingday (event's rows, renamed). The
-- other names a kind goes by are its aliases, which commands still read.
--
-- Attendance is asked at what every member must come to: the numbered programs, OT,
-- MT, HYSKAI, 연사 초청 and the AIKUTHONs. Who is asked is judged by the grade they had
-- on the day (grade_on), from the season each generation joined in, so an old sheet
-- does not list who joined later or was in another grade.
--
-- aikuthons.kind gains juniorthon, an AIKUTHON for 주니어.
--
-- Who may read and write: activity_programs is public to read, like session_kinds, and
-- written only by the admin canvas. generations.season_id is as public as generations.

-- A. Programs and kinds ----------------------------------------------------------

create table public.activity_programs (
  code text primary key constraint activity_programs_code_format check (code ~ '^[a-z]+$'),
  name text not null constraint activity_programs_name_present check (btrim(name) <> ''),
  sort_order integer not null default 0
);
comment on table public.activity_programs is
  'AIKU''s activities by their official names; the kinds of session under each are session_kinds.';
insert into public.activity_programs (code, name, sort_order) values
  ('deepintodeep', 'DeepIntoDeep', 1),
  ('momentum', 'Momentum', 2),
  ('seminar', 'Seminar', 3),
  ('networkingday', 'Networking Day', 4),
  ('aikuthon', 'AIKUTHON', 5),
  ('conference', 'Conference', 6);
alter table public.activity_programs enable row level security;
create policy activity_programs_public_read on public.activity_programs for select using (true);
revoke all on public.activity_programs from anon, authenticated;
grant select on public.activity_programs to anon, authenticated;
select public.admin_track('activity_programs');

alter table public.session_kinds
  add column program text references public.activity_programs (code) on update cascade on delete restrict,
  add column aliases text[] not null default '{}';
create index session_kinds_program_idx on public.session_kinds (program);
comment on column public.session_kinds.program is
  'The activity it belongs to; null for what is only on the calendar (학사일정, 공휴일, 공지) and 뒤풀이.';
comment on column public.session_kinds.aliases is
  'Other names commands read it by, such as the ones it had before.';

update public.session_kinds set code = 'networkingday' where code = 'event';
update public.session_kinds set sort_order = sort_order + 8 where sort_order > 5;
insert into public.session_kinds (code, label, program, takes_attendance, sort_order, aliases) values
  ('ot', 'OT', 'networkingday', true, 6, '{}'),
  ('mt', 'MT', 'networkingday', true, 7, '{}'),
  ('hyskai', 'HYSKAI', 'networkingday', true, 8, '{HAYAKU}'),
  ('invitedtalk', '연사 초청', 'networkingday', true, 9, '{"Invited Talk","연사 특강"}'),
  ('homecoming', 'Homecoming Day', 'networkingday', false, 10, '{Homecoming}'),
  ('juniorthon', 'JUNIORTHON', 'aikuthon', true, 11, '{주니어톤}'),
  ('aikuthon', 'AIKUTHON', 'aikuthon', true, 12, '{아이쿠톤}'),
  ('jointcontest', '협업 대회', 'aikuthon', true, 13, '{"연합 대회"}');
update public.session_kinds k set label = x.label, program = x.program, aliases = x.aliases::text[]
from (values
  ('deepintodeep', 'DeepIntoDeep', 'deepintodeep', '{D2D}'),
  ('juniormomentum', 'Junior Momentum', 'momentum', '{"주니어 모멘텀"}'),
  ('momentum', 'Senior Momentum', 'momentum', '{"시니어 모멘텀",모멘텀,seniormomentum}'),
  ('seminar', 'Seminar', 'seminar', '{세미나}'),
  ('networkingday', 'Networking Day', 'networkingday', '{event,"필수 행사",exchange,교류}'),
  ('conference', 'Conference', 'conference', '{컨퍼런스}'),
  ('afterparty', '뒤풀이', null, '{"필수 뒤풀이"}')
) as x (code, label, program, aliases)
where k.code = x.code;

-- B. What is on the calendar -------------------------------------------------------

-- Each row by what it was called, on its day; a title says neither the season, which
-- stands beside it, nor the kind twice.
update public.activity_sessions s set kind = x.kind, title = coalesce(x.title, s.title)
from (values
  ('2023-02-03', '23-1 Networking Day 1', 'networkingday', 'Networking Day'),
  ('2023-02-27', '네이버 DEVIEW CAMPUS 방문', 'networkingday', null),
  ('2023-05-04', '23-1 Networking Day 2', 'networkingday', 'Networking Day'),
  ('2023-05-20', 'HAI X AIKU Conference', 'networkingday', null),
  ('2023-07-21', '23-2 Networking Day 1', 'networkingday', 'Networking Day'),
  ('2023-08-30', '네이버 D2 PARTNERS DAY', 'networkingday', null),
  ('2023-09-08', '정기 고연전', 'academic', null),
  ('2023-09-08', '2기 주니어 승급식', 'networkingday', null),
  ('2023-09-23', '제1회 HAYAKU 합동 컨퍼런스', 'hyskai', '제1회 HAYAKU'),
  ('2023-11-02', '23-2 Networking Day 2(연사 특강)', 'invitedtalk', '연사 초청'),
  ('2024-01-06', '24-1 Networking Day 1', 'networkingday', 'Networking Day'),
  ('2024-01-20', '제2회 HAYAKU 합동 컨퍼런스', 'hyskai', '제2회 HAYAKU'),
  ('2024-05-02', '24-1 Networking Day 2 (연사 초청 특강)', 'invitedtalk', '연사 초청'),
  ('2024-07-19', '24-2 Networking Day 1', 'networkingday', 'Networking Day'),
  ('2024-10-01', 'ICLR Submission Deadline', 'notice', null),
  ('2024-10-05', '제3회 HAYAKU 합동 컨퍼런스', 'hyskai', '제3회 HAYAKU'),
  ('2024-11-08', 'InTHon', 'notice', null),
  ('2024-11-15', 'CVPR Submission Deadline', 'notice', null),
  ('2024-11-28', '24-2 Networking Day 2', 'networkingday', 'Networking Day'),
  ('2025-01-10', '25-1 Networking Day 1', 'networkingday', 'Networking Day'),
  ('2025-02-15', 'ACL Submission Deadline', 'notice', null),
  ('2025-03-08', 'ICCV Submission Deadline', 'notice', null),
  ('2025-03-22', '제4회 HAYAKU 합동 컨퍼런스', 'hyskai', '제4회 HAYAKU'),
  ('2025-03-27', '25-1 Networking Day 2', 'networkingday', 'Networking Day'),
  ('2025-05-01', 'CoRL Submission Deadline', 'notice', null),
  ('2025-05-16', 'NeurlPS Submission Deadline', 'notice', 'NeurIPS Submission Deadline'),
  ('2025-05-31', '제 1회 Homecoming Day', 'homecoming', '제1회 Homecoming Day'),
  ('2025-07-11', '25-2 Networking Day 1(MT)', 'mt', 'MT'),
  ('2025-09-27', '제 5회 HAYAKU with Brain 합동 컨퍼런스', 'hyskai', '제5회 HAYAKU'),
  ('2025-12-26', '7기 리크루팅 서류 접수 마감', 'notice', null),
  ('2026-01-16', '26-1 NETWORKING DAY (MT)', 'mt', 'MT'),
  ('2026-05-30', '제 2회 Homecoming Day', 'homecoming', '제2회 Homecoming Day'),
  ('2026-05-30', '제 2회 AIKU HomeComing Day', 'homecoming', '제2회 Homecoming Day'),
  ('2026-06-25', '26-1 AIKU Conference', 'conference', '26-1 Conference'),
  ('2026-07-09', '26-2 OT', 'ot', '8기 OT'),
  ('2026-07-09', 'OT 뒷풀이', 'afterparty', 'OT 뒤풀이'),
  ('2026-07-17', '26-2 MT', 'mt', 'MT'),
  ('2026-08-28', '제13회 AIKUTHON', 'juniorthon', null),
  ('2026-10-10', '제7회 HAYAKU', 'hyskai', 'HYSKAI (구 제7회 HAYAKU)'),
  ('2026-11-21', 'HAIKUTHON', 'jointcontest', null),
  ('2027-01-12', '9기 OT', 'ot', null),
  ('2027-01-23', '27-1 Networking Day (MT)', 'mt', 'MT')
) as x (day, was, kind, title)
where s.held_on = x.day::date and s.title = x.was;

-- 교류 is Networking Day's; any row left goes there, and the kind goes.
update public.activity_sessions set kind = 'networkingday' where kind = 'exchange';
delete from public.session_kinds where code = 'exchange';

-- 필수 행사's points, for each kind it became; a Networking Day of no named kind asks nobody.
insert into public.point_rules (code, label, points, session_kind, attendance_status, sort_order)
select k.code || '_' || r.attendance_status,
  k.label || case r.attendance_status when 'late' then ' 무단지각' else ' 무단결석' end,
  r.points, k.code, r.attendance_status, 100 + 2 * k.sort_order + (r.attendance_status = 'late')::integer
from public.point_rules r
join public.session_kinds k on k.takes_attendance
  and k.code in ('ot', 'mt', 'hyskai', 'invitedtalk', 'juniorthon', 'aikuthon', 'jointcontest')
where r.session_kind = 'networkingday';
delete from public.point_rules where session_kind = 'networkingday';
update public.point_rules set sort_order = sort_order + 100
where session_kind is null or session_kind = 'afterparty';
update public.point_rules r
set label = k.label || case r.attendance_status when 'late' then ' 무단지각' else ' 무단결석' end
from public.session_kinds k where k.code = r.session_kind;
update public.point_rules set label = replace(label, 'D2D', 'DeepIntoDeep') where label like '%D2D%';
update public.point_rules r set sort_order = o.n * 10
from (select code, row_number() over (order by sort_order) as n from public.point_rules) o
where o.code = r.code;

update public.session_kinds set takes_attendance = false where code = 'networkingday';

alter table public.aikuthons drop constraint aikuthons_kind_valid;
alter table public.aikuthons add constraint aikuthons_kind_valid
  check (kind in ('edition', 'juniorthon', 'joint'));
-- Usually the odd editions; of those, the ones whose winners were all 주니어 then, and
-- the 4th, whose own description says it was the juniors' assessment.
update public.aikuthons set kind = 'juniorthon' where edition in (3, 4, 9, 11, 13);

-- When each generation joined: one every break since 1기 in 23-겨울. 0기 were there before.
alter table public.generations
  add column season_id uuid references public.seasons (id) on delete restrict;
create index generations_season_id_idx on public.generations (season_id);
comment on column public.generations.season_id is
  'The season they joined in; null when it is not known, which counts as from the start.';
update public.generations g set season_id = s.id
from public.seasons s
where g.number between 1 and 8
  and s.year = 2023 + (g.number - 1) / 2
  and s.term = case when g.number % 2 = 1 then 'winter' else 'summer' end;

-- A new generation joins in the break after the one before it, unless a season is given.
create function public.generations_derive_season()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  before date;
begin
  if new.season_id is null then
    select s.starts_on into before
    from public.generations g join public.seasons s on s.id = g.season_id
    where g.number = new.number - 1;
    if before is not null then
      new.season_id := public.season_for_date((before + interval '6 months')::date, true);
    end if;
  end if;
  return new;
end;
$$;
create trigger generations_derive_season before insert on public.generations
  for each row execute function public.generations_derive_season();

create function ops.resolve_program(p_ref text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_code text;
begin
  if p_ref is null or btrim(p_ref) = '' then
    return null;
  end if;
  select p.code into v_code from public.activity_programs p
  where lower(btrim(p_ref)) in (lower(p.code), lower(p.name));
  if v_code is null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 프로그램입니다: %s. 받는 값: %s.', p_ref,
      (select string_agg(p.code, ', ' order by p.sort_order) from public.activity_programs p)));
  end if;
  return v_code;
end;
$$;

-- C. Functions ------------------------------------------------------------------

-- A kind by its code, its name, or a name it went by (session_kinds.aliases).
CREATE OR REPLACE FUNCTION ops.resolve_kind(p_ref text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $$
declare
  v_code text;
begin
  if p_ref is null or btrim(p_ref) = '' then
    return null;
  end if;
  select k.code into v_code from public.session_kinds k
  where lower(k.code) = lower(btrim(p_ref)) or lower(k.label) = lower(btrim(p_ref))
    or lower(btrim(p_ref)) in (select lower(a) from unnest(k.aliases) as a);
  if v_code is null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 일정 종류입니다: %s. 받는 값: %s.', p_ref,
      (select string_agg(k.code, ', ' order by k.sort_order)
       from public.session_kinds k)));
  end if;
  return v_code;
end;
$$;

-- "26-2 Seminar 12회", and an event by its own name when that says what it is.
CREATE OR REPLACE FUNCTION ops.session_brief(p_session uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', s.id,
    'label', coalesce(rs.name, se.name) || ' ' ||
      case when k.runs_in is null and position(lower(k.label) in lower(s.title)) > 0 then s.title
        else k.label || ' ' || s.title end,
    'kind', s.kind,
    'kind_label', k.label,
    'program', k.program,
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

CREATE OR REPLACE FUNCTION ops.session_kinds_list(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
          'has_tracks', k.has_tracks)
        order by k.sort_order), '[]')
      from public.session_kinds k
      left join public.activity_programs p on p.code = k.program),
    'attendance_statuses', (
      select jsonb_agg(jsonb_build_object('code', code,
          'label', ops.attendance_status_labels() ->> code) order by ord)
      from unnest(ops.attendance_statuses()) with ordinality as t(code, ord)));
end;
$$;

CREATE OR REPLACE FUNCTION ops.sessions_list(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  season public.seasons;
  v_kind text;
  v_program text;
  v_number integer;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'sessions:read');
  args := ops.args(p_args, 'season', 'program', 'kind', 'number');
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
  v_program := ops.resolve_program(ops.arg_text(args, 'program'));
  v_number := ops.arg_int(args, 'number');
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'held_on', s.held_on, 'ends_on', s.ends_on, 'kind', s.kind,
      'kind_label', k.label, 'program', k.program, 'title', s.title, 'number', s.number, 'note', s.note,
      'attendance', case when k.takes_attendance then (
        select coalesce(jsonb_object_agg(c.status, c.n), '{}')
        from (select a.status, count(*) as n from public.attendance a
              where a.session_id = s.id group by a.status) c) end)
      order by s.held_on, k.sort_order), '[]')
    into v_rows
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  where s.season_id = season.id
    and (v_kind is null or s.kind = v_kind)
    and (v_program is null or k.program = v_program)
    and (v_number is null or s.number = v_number);
  return jsonb_build_object('season', season.name, 'sessions', v_rows);
end;
$$;

-- An event may be given another kind (new_kind); a numbered session is of its program for good.
CREATE OR REPLACE FUNCTION ops.sessions_update(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  chosen uuid[];
  v_date date;
  v_shift integer;
  v_ends date;
  v_title text;
  v_number integer;
  v_note text;
  v_new public.session_kinds;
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
    || array['date', 'shift_days', 'ends_on', 'title', 'new_number', 'new_kind', 'note', 'dry_run']);
  v_date := ops.arg_date(args, 'date');
  v_shift := ops.arg_int(args, 'shift_days');
  v_ends := ops.arg_date(args, 'ends_on');
  v_title := ops.arg_text(args, 'title');
  v_number := ops.arg_int(args, 'new_number');
  v_note := ops.arg_text(args, 'note');
  if not (args ?| array['date', 'shift_days', 'ends_on', 'title', 'new_number', 'new_kind', 'note']) then
    perform ops.fail('OPS_INVALID_ARGS',
      '무엇을 바꿀지 알려 주세요: date, shift_days, ends_on, title, new_number, new_kind, note.');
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
  if args ? 'new_kind' then
    select * into v_new from public.session_kinds k where k.code = ops.resolve_kind(ops.arg_text(args, 'new_kind'));
    if v_new.code is null then
      perform ops.fail('OPS_INVALID_ARGS', 'new_kind는 비울 수 없습니다. session_kinds_list로 볼 수 있습니다.');
    end if;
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
    if v_new.code is not null and v_new.code <> v_kind.code then
      if v_kind.runs_in is not null or v_new.runs_in is not null then
        perform ops.fail('OPS_INVALID_ARGS',
          '회차가 있는 프로그램은 new_kind로 바꿀 수 없습니다. sessions_remove로 지우고 sessions_add로 새로 추가해 주세요.');
      end if;
      if not v_new.takes_attendance and exists (
          select 1 from public.attendance a where a.session_id = v_session.id) then
        perform ops.fail('OPS_INVALID_ARGS', format(
          '출결 기록이 있는 일정입니다. %s은(는) 출결을 받지 않으니 attendance_clear로 먼저 지워 주세요.', v_new.label));
      end if;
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
      kind = coalesce(v_new.code, s.kind),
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
      ('kind', to_jsonb(v_session.kind), to_jsonb(after.kind)),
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

CREATE OR REPLACE FUNCTION ops.aikuthon_values(p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $$
declare
  v jsonb := '{}'::jsonb;
  k text;
begin
  if p_args ? 'edition' then
    if ops.arg_int(p_args, 'edition') < 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'edition(회차)은 1 이상으로 주세요.');
    end if;
    v := v || jsonb_build_object('edition', ops.arg_int(p_args, 'edition'));
  end if;
  if p_args ? 'kind' then
    v := v || jsonb_build_object('kind', ops.arg_choice(p_args, 'kind',
      '{"edition": "edition", "정기": "edition", "juniorthon": "juniorthon", "joint": "joint", "연합": "joint", "협업": "joint"}'));
  end if;
  if p_args ? 'format' then
    v := v || jsonb_build_object('format', ops.arg_choice(p_args, 'format',
      '{"datathon": "datathon", "데이터톤": "datathon", "hackathon": "hackathon", "해커톤": "hackathon"}'));
  end if;
  if p_args ? 'mode' then
    v := v || jsonb_build_object('mode', ops.arg_choice(p_args, 'mode',
      '{"offline": "offline", "오프라인": "offline", "online": "online", "온라인": "online"}'));
  end if;
  if p_args ? 'date_precision' then
    v := v || jsonb_build_object('date_precision', ops.arg_choice(p_args, 'date_precision',
      '{"day": "day", "일": "day", "month": "month", "월": "month"}'));
  end if;
  foreach k in array array['kind', 'format', 'mode', 'date_precision'] loop
    if v ? k and v ->> k is null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 비울 수 없습니다.', k));
    end if;
  end loop;
  if p_args ? 'name' then
    if ops.arg_text(p_args, 'name') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'name(대회 이름)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('name', ops.arg_text(p_args, 'name'));
  end if;
  if p_args ? 'starts_on' then
    if ops.arg_date(p_args, 'starts_on') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'starts_on(시작일)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('starts_on', ops.arg_date(p_args, 'starts_on'));
  end if;
  if p_args ? 'ends_on' then
    v := v || jsonb_build_object('ends_on', ops.arg_date(p_args, 'ends_on'));
  end if;
  if p_args ? 'overnight' then
    v := v || jsonb_build_object('overnight', ops.arg_bool(p_args, 'overnight'));
  end if;
  foreach k in array array['team_size_min', 'team_size_max'] loop
    if p_args ? k then
      if ops.arg_int(p_args, k) < 1 then
        perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 1 이상으로 주세요.', k));
      end if;
      v := v || jsonb_build_object(k, ops.arg_int(p_args, k));
    end if;
  end loop;
  foreach k in array array['venue', 'platform', 'task_title', 'task_description', 'metric'] loop
    if p_args ? k then
      v := v || jsonb_build_object(k, coalesce(ops.arg_text(p_args, k), ''));
    end if;
  end loop;
  if p_args ? 'competition_url' then
    v := v || jsonb_build_object('competition_url', ops.arg_url(p_args, 'competition_url', false));
  end if;
  return v;
end;
$$;

CREATE OR REPLACE FUNCTION ops.aikuthon_check(p_row aikuthons)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $$
begin
  if p_row.starts_on is null then
    perform ops.fail('OPS_INVALID_ARGS', 'starts_on(시작일)을 주세요.');
  end if;
  if coalesce(p_row.kind, 'edition') = 'edition' and p_row.edition is null then
    perform ops.fail('OPS_INVALID_ARGS',
      'edition(회차)을 주세요. 회차 없는 협업 대회라면 kind를 joint로 주세요.');
  end if;
  if p_row.name is null then
    perform ops.fail('OPS_INVALID_ARGS', 'name(대회 이름)을 주세요.');
  end if;
  if p_row.edition is not null and exists (
    select 1 from public.aikuthons a
    where a.edition = p_row.edition and a.id is distinct from p_row.id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '제%s회 AIKUTHON이 이미 있습니다. 고치려면 aikuthons_update를 쓰세요.', p_row.edition));
  end if;
  if p_row.ends_on < p_row.starts_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '종료일(ends_on %s)이 시작일(starts_on %s)보다 이릅니다.', p_row.ends_on, p_row.starts_on));
  end if;
  if p_row.team_size_max < p_row.team_size_min then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '팀 인원 최대(team_size_max %s)가 최소(team_size_min %s)보다 작습니다.',
      p_row.team_size_max, p_row.team_size_min));
  end if;
  if p_row.date_precision = 'month' and extract(day from p_row.starts_on) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS',
      'date_precision이 month(달만 앎)이면 starts_on은 그달 1일로 주세요.');
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION ops.generations_add(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  v_number integer;
  newest_before integer := (select max(g.number) from public.generations g);
  active_before uuid[];
  v_generation public.generations;
  retired uuid[];
  past_officers jsonb;
begin
  perform ops.require(p_actor, 'generations:write');
  args := ops.args(p_args, 'number', 'dry_run');
  v_number := ops.arg_int(args, 'number');
  if v_number is null or v_number < 0 or v_number > 999 then
    perform ops.fail('OPS_INVALID_ARGS', '만들 기수의 번호(number)를 알려 주세요. 9기면 9.');
  end if;
  if exists (select 1 from public.generations g where g.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s기는 이미 있습니다.', v_number));
  end if;

  select array_agg(m.id) into active_before from public.members m where not ops.is_ob(m.grade);
  -- Officers who stop being current once this is the newest generation.
  if v_number > coalesce(newest_before, -1) then
    select coalesce(jsonb_agg(ops.member_brief(p.member_id) || jsonb_build_object('title', p.title)
        order by array_position(ops.position_titles(), p.title)), '[]'::jsonb)
      into past_officers
    from public.member_positions p
    join public.generations g on g.id = p.generation_id
    where g.number = newest_before;
  end if;

  perform ops.begin_write(p_actor, format('generations.add: %s기', v_number));
  insert into public.generations (name) values (v_number || '기') returning * into v_generation;

  if not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기를 만들면 지금 직책이 지난 기수의 것이 되어 새 임원을 정할 권한이 사라집니다. root 회원에게 %s기 추가와 새 임원 지정을 함께 부탁해 주세요.',
      v_number, v_number));
  end if;

  select array_agg(m.id order by g.number, m.sort_order) into retired
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before) and ops.is_ob(m.grade);

  return ops.finish_write(args, jsonb_build_object(
    'generation', jsonb_build_object('id', v_generation.id, 'name', v_generation.name,
      'number', v_generation.number,
      'season', (select s.name from public.seasons s where s.id = v_generation.season_id)),
    'newest', past_officers is not null,
    'retired_to_ob', ops.members_json(coalesce(retired, '{}')),
    'officers_no_longer_current', coalesce(past_officers, '[]'::jsonb),
    'next', case when past_officers is not null then format(
      '%s기 임원을 positions_set으로 정해 주세요. 그 전까지 지난 기수 임원은 root가 아니면 권한이 없습니다.',
      v_number) end));
end;
$$;

create or replace function public.kind_asks(p_kind text, p_grade text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_grade
    when 'junior' then p_kind <> 'momentum'
    when 'senior' then p_kind not in ('deepintodeep', 'juniormomentum', 'juniorthon')
  end, false)
$$;

-- The grade a member had on a day: while the newest generation was the one it is now,
-- the grade they have; before, by how far theirs was from the newest. Null before
-- they joined.
create function public.grade_on(p_member public.members, p_day date)
returns text
language sql
stable
set search_path = ''
as $$
  with g as (
    select g.id, g.number, coalesce(s.starts_on <= p_day, true) as joined
    from public.generations g left join public.seasons s on s.id = g.season_id),
  newest as (select max(number) as now, max(number) filter (where joined) as then from g)
  select case
    when not mine.joined then null
    when newest.then = newest.now then p_member.grade
    when mine.number = newest.then then 'junior'
    when mine.number = newest.then - 1 then 'senior'
    else 'ob' end
  from newest join g mine on mine.id = p_member.generation_id
$$;

create or replace function ops.attendance_sheet(p_session uuid)
returns table (member_id uuid, expected boolean, status text, reason text)
language sql
stable
set search_path = ''
as $$
  select m.id, asked.yes, a.status, a.reason
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  cross join public.members m
  cross join lateral (select k.takes_attendance
    and public.kind_asks(s.kind, public.grade_on(m, s.held_on)) as yes) as asked
  left join public.attendance a on a.session_id = s.id and a.member_id = m.id
  where s.id = p_session and (asked.yes or a.status is not null)
$$;

CREATE OR REPLACE FUNCTION ops.attendance_take(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  v_sessions uuid[];
  v_session uuid;
  v_ahead boolean;
  labels jsonb := ops.attendance_status_labels();
  code text;
  ref text;
  parts text[];
  v_member uuid;
  -- member id → status, and member id → reason, as the sheet is to be.
  v_marks jsonb := '{}';
  v_reasons jsonb := '{}';
  obs text;
  v_changed jsonb;
  v_totals jsonb;
  v_unmarked integer;
begin
  perform ops.require(p_actor, 'attendance:write');
  args := ops.args(p_args, variadic ops.session_selector_keys() || ops.attendance_statuses()
    || array['reasons', 'dry_run']);
  v_sessions := ops.select_sessions(args);
  if cardinality(v_sessions) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS', '출석부는 한 번에 일정 하나만 기록합니다. number로 회차 하나를 지정해 주세요.');
  end if;
  v_session := v_sessions[1];
  perform ops.require_attendance_kind(v_sessions);
  select s.held_on > (now() at time zone 'Asia/Seoul')::date into v_ahead
  from public.activity_sessions s where s.id = v_session;

  foreach code in array ops.attendance_statuses() loop
    foreach ref in array coalesce(ops.arg_list(args, code), '{}') loop
      v_member := ops.resolve_member_ref(ref, null);
      if v_marks ? v_member::text and v_marks ->> v_member::text <> code then
        perform ops.fail('OPS_INVALID_ARGS', format('한 사람을 두 상태에 넣을 수 없습니다: %s (%s, %s).',
          ops.member_brief(v_member) ->> 'name', v_marks ->> v_member::text, code));
      end if;
      v_marks := v_marks || jsonb_build_object(v_member::text, code);
    end loop;
  end loop;
  select string_agg(m.name, ', ' order by m.name) into obs
  from public.members m
  where v_marks ? m.id::text
    and not exists (select 1 from ops.attendance_sheet(v_session) sh where sh.member_id = m.id);
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('이 일정의 출결 대상이 아닙니다: %s. 빼고 다시 해 주세요.', obs));
  end if;
  if v_ahead and exists (select 1 from jsonb_each_text(v_marks) w
      where w.value not in ('excused_absent', 'excused_late')) then
    perform ops.fail('OPS_INVALID_ARGS',
      '진행 예정인 일정에는 excused_absent와 excused_late만 미리 기록할 수 있습니다.');
  end if;
  -- Without a list of who came, everyone expected and not named otherwise did, once it is the day.
  if not v_ahead and not args ? 'present' then
    select v_marks || coalesce(jsonb_object_agg(sh.member_id::text, 'present'), '{}') into v_marks
    from ops.attendance_sheet(v_session) sh
    where sh.expected and not v_marks ? sh.member_id::text;
  end if;

  foreach ref in array coalesce(ops.arg_list(args, 'reasons'), '{}') loop
    parts := regexp_match(ref, '^(.+?)\s*:\s*(.+)$');
    if parts is null then
      perform ops.fail('OPS_INVALID_ARGS', format('reasons는 "이름: 사유" 형식으로 적어 주세요: %s', ref));
    end if;
    v_member := ops.resolve_member_ref(parts[1], null);
    if coalesce(v_marks ->> v_member::text, 'present') = 'present' then
      perform ops.fail('OPS_INVALID_ARGS', format('사유는 지각이나 결석인 사람에게만 적습니다: %s.', parts[1]));
    end if;
    v_reasons := v_reasons || jsonb_build_object(v_member::text, left(parts[2], 500));
  end loop;

  -- The answer is drawn before the write, from the sheet as it was. A person left
  -- out of a full list loses their mark if they are expected; anyone else keeps it.
  with sheet as (
    select coalesce(sh.member_id, w.key::uuid) as member_id, sh.status as before, coalesce(sh.reason, '') as old_reason,
      case when w.key is null and not sh.expected then sh.status else w.value end as after,
      case when w.key is null and not sh.expected then sh.reason
           when args ? 'reasons' or sh.status is distinct from w.value then coalesce(v_reasons ->> w.key, '')
           else sh.reason end as new_reason
    from ops.attendance_sheet(v_session) sh
    full join jsonb_each_text(v_marks) w on w.key::uuid = sh.member_id
  )
  select
    coalesce(jsonb_agg(jsonb_build_object('member', ops.member_brief(sheet.member_id), 'from', sheet.before,
        'to', sheet.after, 'reason', coalesce(sheet.new_reason, '')) order by m.name)
      filter (where sheet.before is distinct from sheet.after
        or (sheet.after is not null and sheet.old_reason <> sheet.new_reason)), '[]'),
    (select jsonb_object_agg(s, (select count(*) from sheet x where x.after = s)) from unnest(ops.attendance_statuses()) as s),
    count(*) filter (where sheet.after is null)
    into v_changed, v_totals, v_unmarked
  from sheet join public.members m on m.id = sheet.member_id;

  perform ops.begin_write(p_actor, format('attendance.take: %s → %s', ops.session_brief(v_session) ->> 'label',
    (select coalesce(string_agg(format('%s %s', labels ->> s, v_totals ->> s), ', ' order by ord), '미기록')
     from unnest(ops.attendance_statuses()) with ordinality as t(s, ord) where (v_totals ->> s)::integer > 0)));
  delete from public.attendance a
  where a.session_id = v_session
    and a.member_id in (select (c -> 'member' ->> 'id')::uuid from jsonb_array_elements(v_changed) c
                        where c ->> 'to' is null);
  insert into public.attendance (session_id, member_id, status, reason)
  select v_session, (c -> 'member' ->> 'id')::uuid, c ->> 'to', c ->> 'reason'
  from jsonb_array_elements(v_changed) c where c ->> 'to' is not null
  on conflict (session_id, member_id) do update set status = excluded.status, reason = excluded.reason;

  return ops.finish_write(args, jsonb_build_object(
    'session', ops.session_brief(v_session),
    'totals', v_totals,
    'unmarked', v_unmarked,
    'changed', v_changed));
end;
$$;

CREATE OR REPLACE FUNCTION ops.attendance_get(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  member uuid;
  v_session uuid;
  season public.seasons;
  period record;
  v_kind text;
  v_number integer;
  matches uuid[];
begin
  perform ops.require(p_actor, 'attendance:read');
  args := ops.args(p_args, 'member', 'generation', 'session', 'season', 'kind', 'number');

  if ops.arg_text(args, 'member') is not null then
    member := ops.resolve_member(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
    season := ops.resolve_season(ops.arg_text(args, 'season'));
    select * into period from ops.points_period(season);
    return jsonb_build_object(
      'member', ops.member_brief(member),
      'ob', ops.is_ob((select m.grade from public.members m where m.id = member)),
      'period', period.label,
      'sessions', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'held_on', s.held_on, 'kind', s.kind, 'kind_label', k.label, 'title', s.title,
            'number', s.number, 'status', a.status, 'reason', a.reason)
          order by s.held_on, k.sort_order), '[]')
        from public.attendance a
        join public.activity_sessions s on s.id = a.session_id
        join public.session_kinds k on k.code = s.kind
        where a.member_id = member and s.season_id = any (period.season_ids)));
  end if;

  v_session := ops.arg_uuid(args, 'session');
  if v_session is null then
    v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
    v_number := ops.arg_int(args, 'number');
    if v_kind is null or v_number is null then
      perform ops.fail('OPS_INVALID_ARGS',
        'member, 또는 session(id), 또는 season, kind, number로 일정을 알려 주세요.');
    end if;
    season := ops.resolve_season(ops.arg_text(args, 'season'));
    select array_agg(s.id) into matches from public.activity_sessions s
    where s.season_id = season.id and s.kind = v_kind and s.number = v_number;
    if matches is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s 시즌에 그 일정이 없습니다. sessions_list로 확인해 보세요.', season.name));
    end if;
    if cardinality(matches) > 1 then
      perform ops.fail('OPS_AMBIGUOUS', format(
        '그 일정이 %s개입니다. sessions_list에서 id를 골라 session으로 알려 주세요.', cardinality(matches)));
    end if;
    v_session := matches[1];
  end if;
  if not exists (select 1 from public.activity_sessions s where s.id = v_session) then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 일정이 없습니다.');
  end if;

  return (
    select jsonb_build_object(
      'session', jsonb_build_object('id', s.id, 'held_on', s.held_on, 'kind', s.kind,
        'kind_label', k.label, 'title', s.title, 'number', s.number, 'season', se.name),
      'marks', (
        select coalesce(jsonb_agg(ops.member_brief(a.member_id)
            || jsonb_build_object('status', a.status, 'reason', a.reason,
              'asked', coalesce((select sh.expected from ops.attendance_sheet(s.id) sh
                                 where sh.member_id = a.member_id), false))
          order by a.status, m.name), '[]')
        from public.attendance a
        join public.members m on m.id = a.member_id
        where a.session_id = s.id),
      'taken', exists (select 1 from ops.attendance_sheet(s.id) sh where sh.expected and sh.status = 'present'),
      'unmarked', case when k.takes_attendance then (
        select coalesce(jsonb_agg(ops.member_brief(sh.member_id) order by m.name), '[]')
        from ops.attendance_sheet(s.id) sh
        join public.members m on m.id = sh.member_id
        where sh.status is null) else '[]'::jsonb end)
    from public.activity_sessions s
    join public.session_kinds k on k.code = s.kind
    join public.seasons se on se.id = s.season_id
    where s.id = v_session);
end;
$$;

revoke all on function ops.resolve_program(text) from public;
revoke all on function public.grade_on(public.members, date) from public, anon, authenticated;
revoke all on function public.generations_derive_season() from public, anon, authenticated;
