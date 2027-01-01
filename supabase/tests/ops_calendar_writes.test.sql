-- The calendar and attendance writes (20261222000030_ops_calendar_writes.sql):
-- the session selector, numbered program sessions, attendance over several
-- sessions and members, dry runs, who may do what, and undo. Run with
-- `pnpm db:test` (supabase test db) against the local stack. Everything happens
-- in one transaction that is rolled back; the fixtures are made-up people in
-- made-up generations (98기, 99기) and seasons (2098), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(61);

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so only its officers are current.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000d1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000d2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000d3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000d4', '99기', '테스트둘', 'junior'),
  ('00000000-0000-4000-8000-0000000000d5', '98기', '테스트선배', 'senior'),
  ('00000000-0000-4000-8000-0000000000d6', '98기', '테스트OB', 'ob')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

update public.members set grade_pinned = true, grade = 'ob'
where id = '00000000-0000-4000-8000-0000000000d6';

insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values
  ('00000000-0000-4000-8000-0000000000d1', '회장'),
  ('00000000-0000-4000-8000-0000000000d3', '기술학술부장')
) as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

insert into public.seasons (name) values ('2098-W'), ('2098-1'), ('2098-S'), ('2098-2');

-- The day these commands are run on: the 98-1 Seminar's 7회 is over, its 8회 is to come.
create or replace function ops.today() returns date language sql stable set search_path to ''
as $$ select '2098-04-20'::date $$;

-- A write's dry-run answer: the would-be result the database raised in DETAIL.
create function pg_temp.dry_run(p_call text)
returns jsonb
language plpgsql
as $$
declare
  detail text;
begin
  execute 'select ' || p_call;
  return null;
exception when sqlstate 'AK001' then
  get stacked diagnostics detail = pg_exception_detail;
  return detail::jsonb;
end;
$$;

-- A command as the president (테스트임원).
create function pg_temp.run(p_op text, p_args jsonb)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
begin
  execute format('select ops.%I($1, $2)', p_op)
    into result using '00000000-0000-4000-8000-0000000000d1'::uuid, p_args;
  return result;
end;
$$;

-- The 98-1 Seminar sessions, as sessions.list shows them.
create function pg_temp.seminars()
returns jsonb
language sql
as $$
  select pg_temp.run('sessions_list', '{"season":"98-1","kind":"seminar"}') -> 'sessions'
$$;

-- One member's mark at one 98-1 Seminar session, as attendance.get shows it.
create function pg_temp.mark(p_number integer, p_member text)
returns text
language sql
as $$
  select m ->> 'status'
  from jsonb_array_elements(pg_temp.run('attendance_get',
    jsonb_build_object('season', '98-1', 'kind', 'seminar', 'number', p_number)) -> 'marks') as m
  where m ->> 'name' = p_member
$$;

-- What each command answered, for the steps after it.
create temp table results (step text primary key, result jsonb);
grant all on results to aiku_agent;

-- pgTAP lives in the extensions schema; let aiku_agent run it for the rest of this
-- (rolled-back) transaction.
grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- ---------------------------------------------------------------------------
-- What the officer learns first.

select is(
  (select k ->> 'numbered' from jsonb_array_elements(pg_temp.run('session_kinds_list', '{}') -> 'kinds') as k
   where k ->> 'code' = 'seminar'),
  'true', 'session_kinds.list marks Seminar as a numbered program');
select ok(
  (pg_temp.run('session_kinds_list', '{}') -> 'attendance_statuses') @> '[{"code":"absent","label":"무단결석"}]',
  'session_kinds.list names the attendance statuses read from the check constraint');

-- ---------------------------------------------------------------------------
-- sessions.add

insert into results
select 'weekly', pg_temp.run('sessions_add',
  '{"kind":"세미나","from":"2098-03-05","weeks":8,"start_number":1}');
select is((select (result ->> 'count')::integer from results where step = 'weekly'), 8,
  'eight weekly Seminar sessions are added');
select is(
  (select jsonb_agg(s ->> 'title' order by s ->> 'held_on') from jsonb_array_elements(pg_temp.seminars()) as s),
  '["1회","2회","3회","4회","5회","6회","7회","8회"]'::jsonb,
  'they are numbered 1회 to 8회 in date order');
select is(
  (select result -> 'sessions' -> 7 ->> 'held_on' from results where step = 'weekly'),
  '2098-04-23', 'one a week from the first date');
select is(
  (select result -> 'sessions' -> 0 ->> 'label' from results where step = 'weekly'),
  '98-1 Seminar 1회', 'each session is named by season, program and number');
select ok((select (result ->> 'batch') is not null from results where step = 'weekly'),
  'the answer names the batch to undo it with');
select is(
  pg_temp.dry_run($$ pg_temp.run('sessions_add',
    '{"kind":"세미나","dates":"2099-03-05","start_number":1,"dry_run":true}') $$)
    -> 'sessions' -> 0 ->> 'label',
  '99-1 Seminar 1회', 'a session in a season not stored yet makes the season and its run');

select throws_ok($$ select pg_temp.run('sessions_add', '{"kind":"seminar","dates":["2098-05-07"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a program session without a number is refused');
select throws_ok($$ select pg_temp.run('sessions_add',
    '{"kind":"seminar","dates":["2098-05-07","2098-05-14"],"start_number":8}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a number the run already has is refused');
select throws_ok($$ select pg_temp.run('sessions_add',
    '{"kind":"seminar","dates":["2098-05-07"],"start_number":9,"title":"OT"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a program session cannot be given a title');
select throws_ok($$ select pg_temp.run('sessions_add',
    '{"kind":"seminar","dates":["2098-06-25","2098-09-03"],"start_number":9}') $$,
  '22023', 'OPS_INVALID_ARGS', 'dates in two runs of a program are refused');
select throws_ok($$ select pg_temp.run('sessions_add', '{"kind":"event","dates":"2098-03-02"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an event without a title is refused');
select throws_ok($$ select pg_temp.run('sessions_add',
    '{"kind":"seminar","from":"2098-05-07","weeks":2,"start_number":9,"ends_on":"2098-05-08"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'ends_on with several dates is refused');

insert into results
select 'event', pg_temp.run('sessions_add',
  '{"kind":"필수 행사","dates":"2098-03-02","title":"개강총회","note":"뒤풀이 있음"}');
select is((select result -> 'sessions' -> 0 ->> 'title' from results where step = 'event'), '개강총회',
  'an event keeps its title');
select is((select result -> 'sessions' -> 0 ->> 'note' from results where step = 'event'), '뒤풀이 있음',
  'and its note');

-- A dry run leaves nothing.
select is((pg_temp.dry_run($$ pg_temp.run('sessions_add',
    '{"kind":"seminar","dates":"2098-05-07, 2098-05-14","start_number":9,"dry_run":true}') $$)
    -> 'sessions' -> 1 ->> 'title'), '10회', 'a dry run answers with the sessions it would add');
select is(jsonb_array_length(pg_temp.seminars()), 8, 'and adds none');

-- ---------------------------------------------------------------------------
-- attendance.set

insert into results
select 'absent', pg_temp.run('attendance_set',
  '{"season":"98-1","kind":"세미나","numbers":"3, 4","members":["테스트회원","테스트둘"],"status":"결석"}');
select is((select (result ->> 'changed')::integer from results where step = 'absent'), 4,
  'two sessions × two members are marked at once');
select is((select result ->> 'status' from results where step = 'absent'), 'absent',
  '결석 is read as absent');
select is(pg_temp.mark(4, '테스트둘'), 'absent', 'the mark is stored');
select is(
  (select result -> 'sessions' -> 0 -> 'changed' -> 0 ->> 'from' from results where step = 'absent'),
  null, 'a new mark comes from nothing');

insert into results
select 'present', pg_temp.run('attendance_set',
  '{"season":"98-1","kind":"seminar","number":3,"members":"테스트회원","status":"출석"}');
select is(
  (select (result -> 'sessions' -> 0 -> 'changed' -> 0) - 'member' from results where step = 'present'),
  '{"from":"absent","to":"present"}'::jsonb, 'a changed mark says what it was');
select is(pg_temp.mark(3, '테스트회원'), 'present', 'the new status is stored');
select is((pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":3,"members":"테스트회원","status":"present"}') ->> 'changed')::integer,
  0, 'setting a mark to what it is changes nothing');
select is((pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","numbers":"5-6","members":"테스트둘","status":"인정 지각","reason":"수업"}')
    ->> 'changed')::integer,
  2, 'a range of numbers and a Korean status with a space are read');
select is(pg_temp.mark(6, '테스트둘'), 'excused_late', '인정 지각 is excused_late');

select is((pg_temp.dry_run($$ pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":7,"generation":99,"status":"지각","dry_run":true}') $$)
    ->> 'changed')::integer, 4, 'a dry run counts the marks it would make for everyone in 99기');
select is(pg_temp.mark(7, '테스트회원'), null, 'and makes none');

select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":3,"members":"테스트OB","status":"출석"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an OB member is refused');
insert into results select 'did', pg_temp.run('sessions_add', '{"kind":"deepintodeep","dates":"2098-01-15","start_number":1}');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-winter","kind":"deepintodeep","number":1,"members":"테스트선배","status":"excused_absent"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'and a 시니어 for DeepIntoDeep, which asks 주니어 only');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":8,"members":"테스트회원","status":"present"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'nobody was present at a session still to come');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","numbers":"7-8","members":"테스트회원","status":"late"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'nor when only one of the sessions is');
select is((pg_temp.dry_run($$ pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":8,"members":"테스트회원","status":"excused_absent","dry_run":true}') $$)
    ->> 'changed')::integer, 1, 'an excuse may be entered ahead');
insert into results select 'party', pg_temp.run('sessions_add', '{"kind":"afterparty","dates":"2098-03-19","title":"뒤풀이"}');
select throws_ok($$ select pg_temp.run('attendance_set', jsonb_build_object('session',
    (select result -> 'sessions' -> 0 ->> 'id' from results where step = 'party'), 'members', '테스트회원', 'status', 'absent')) $$,
  '22023', 'OPS_INVALID_ARGS', '뒤풀이 takes no attendance');
select is(pg_temp.run('attendance_get', '{"member":"테스트회원(99)","season":"98-1"}') -> 'member' ->> 'name', '테스트회원',
  'attendance.get reads a name with its generation');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":3,"members":"테스트회원","status":"조퇴"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an unknown status is refused');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":12,"members":"테스트회원","status":"출석"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a number the season lacks is not found');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"seminar","number":3,"status":"출석"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'attendance with no members chosen is refused');
select throws_ok($$ select pg_temp.run('attendance_set',
    '{"season":"98-1","kind":"필수 행사","number":1,"members":"테스트회원","status":"출석"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an unnumbered kind is chosen by id, not by number');

-- Who may.
select throws_ok($$ select ops.attendance_set('00000000-0000-4000-8000-0000000000d3',
    '{"season":"98-1","kind":"seminar","number":3,"members":"테스트회원","status":"결석"}') $$,
  '42501', 'OPS_FORBIDDEN', '기술학술부장 cannot mark attendance');
select throws_ok($$ select ops.attendance_clear('00000000-0000-4000-8000-0000000000d3',
    '{"season":"98-1","kind":"seminar","number":3,"members":"테스트회원"}') $$,
  '42501', 'OPS_FORBIDDEN', '기술학술부장 cannot clear attendance');
select throws_ok($$ select ops.attendance_set('00000000-0000-4000-8000-0000000000d2',
    '{"season":"98-1","kind":"seminar","number":3,"members":"테스트회원","status":"출석"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member cannot mark attendance');
select throws_ok($$ select ops.sessions_add('00000000-0000-4000-8000-0000000000d2',
    '{"kind":"seminar","dates":"2098-05-07","start_number":9}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member cannot add sessions');
select is((pg_temp.dry_run($$ ops.sessions_add('00000000-0000-4000-8000-0000000000d3',
    '{"kind":"seminar","dates":"2098-05-07","start_number":9,"dry_run":true}') $$) ->> 'count')::integer,
  1, '기술학술부장 may change the calendar');
select throws_ok($$ select ops.sessions_remove('00000000-0000-4000-8000-0000000000d3',
    '{"season":"98-1","kind":"seminar","number":4}') $$,
  '42501', 'OPS_FORBIDDEN', 'but not remove a session that holds attendance');

-- Undo one command.
select is((select (pg_temp.run('history_undo', jsonb_build_object('batch', result ->> 'batch')) ->> 'undone')::integer
           from results where step = 'present'),
  1, 'history.undo takes back the attendance change');
select is(pg_temp.mark(3, '테스트회원'), 'absent', 'the mark is as it was before');

-- ---------------------------------------------------------------------------
-- attendance.clear

select is((pg_temp.run('attendance_clear',
    '{"season":"98-1","kind":"seminar","numbers":[3,4],"members":"테스트둘"}') ->> 'removed')::integer,
  2, 'attendance.clear removes the chosen marks');
select is(pg_temp.mark(3, '테스트둘'), null, 'the member has no mark there now');
select is(pg_temp.mark(3, '테스트회원'), 'absent', 'and the others keep theirs');

-- ---------------------------------------------------------------------------
-- sessions.update

select is((pg_temp.run('sessions_update',
    '{"season":"98-1","kind":"seminar","number":8,"new_number":10}') -> 'sessions' -> 0 -> 'changes' -> 'title'),
  '{"from":"8회","to":"10회"}'::jsonb, 'a new number renames the session');
select is((pg_temp.run('sessions_update',
    '{"season":"98-1","kind":"seminar","numbers":"6-7","shift_days":7}') -> 'sessions' -> 1 -> 'changes' -> 'held_on'),
  '{"from":"2098-04-16","to":"2098-04-23"}'::jsonb, 'shift_days moves several sessions at once');
select throws_ok($$ select pg_temp.run('sessions_update',
    '{"season":"98-1","kind":"seminar","number":1,"title":"OT"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a program session''s title cannot be set');
select throws_ok($$ select pg_temp.run('sessions_update',
    '{"season":"98-1","kind":"seminar","number":1,"new_number":2}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a number another session has is refused');
select throws_ok($$ select pg_temp.run('sessions_update',
    '{"season":"98-1","kind":"seminar","number":1,"date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a date in another run is refused');
select is((select pg_temp.run('sessions_update', jsonb_build_object('session', result -> 'sessions' -> 0 ->> 'id',
    'title', '종강총회', 'note', '')) -> 'sessions' -> 0 -> 'changes' from results where step = 'event'),
  '{"title":{"from":"개강총회","to":"종강총회"},"note":{"from":"뒤풀이 있음","to":null}}'::jsonb,
  'an event is renamed by id, and "" clears its note');

-- ---------------------------------------------------------------------------
-- sessions.remove

select is((pg_temp.dry_run($$ pg_temp.run('sessions_remove',
    '{"season":"98-1","kind":"seminar","numbers":"3-4","dry_run":true}') $$) -> 'with_them' ->> 'attendance')::integer,
  2, 'a dry run counts the attendance that would go with the sessions');
insert into results
select 'remove', pg_temp.run('sessions_remove', '{"season":"98-1","kind":"seminar","number":3}');
select is(jsonb_array_length(pg_temp.seminars()), 7, 'the session is removed');
select is((select (pg_temp.run('history_undo', jsonb_build_object('batch', result ->> 'batch')) ->> 'undone')::integer
           from results where step = 'remove'),
  2, 'undo brings back the session and its attendance');
select is(pg_temp.mark(3, '테스트회원'), 'absent', 'with the mark it had');

select * from finish();
rollback;
