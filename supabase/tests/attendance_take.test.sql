-- Taking attendance (20261227000010_attendance_take.sql): who is on a session's
-- sheet, writing it whole, reasons, who may, undo. Run with `pnpm db:test`. One
-- rolled-back transaction with made-up people in made-up generations (98기, 99기),
-- which leaves no real member in a grade that is asked.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(32);

insert into public.generations (name) values ('98기'), ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000d1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000d2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000d3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000d5', '98기', '테스트선배', 'senior'),
  ('00000000-0000-4000-8000-0000000000d6', '98기', '테스트OB', 'ob')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;
update public.members set grade_pinned = true, grade = 'ob' where id = '00000000-0000-4000-8000-0000000000d6';
-- Whoever a pin keeps in an asked grade would be on the sheet too.
update public.members set grade = 'ob' where grade in ('junior', 'senior')
  and id::text not like '00000000-0000-4000-8000-%';
insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values ('00000000-0000-4000-8000-0000000000d1', '회장'),
             ('00000000-0000-4000-8000-0000000000d3', '기술학술부장')) as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

insert into public.seasons (name) values ('2001-1'), ('2001-S'), ('2098-1');
insert into public.program_runs (id, kind, season_id)
select x.id::uuid, x.kind, s.id
from (values ('00000000-0000-4000-8000-0000000000e1', 'seminar', '01-1'),
             ('00000000-0000-4000-8000-0000000000e2', 'momentum', '01-여름'),
             ('00000000-0000-4000-8000-0000000000e4', 'deepintodeep', '01-여름'),
             ('00000000-0000-4000-8000-0000000000e3', 'seminar', '98-1')) as x (id, kind, season)
join public.seasons s on s.name = x.season;
insert into public.activity_sessions (id, kind, run_id, number, title, held_on, season_id)
select x.id::uuid, x.kind, x.run::uuid, x.number, x.number || '회', x.day::date, r.season_id
from (values
  ('00000000-0000-4000-8000-0000000000f1', 'seminar', '00000000-0000-4000-8000-0000000000e1', 1, '2001-03-08'),
  ('00000000-0000-4000-8000-0000000000f2', 'momentum', '00000000-0000-4000-8000-0000000000e2', 1, '2001-07-05'),
  ('00000000-0000-4000-8000-0000000000f4', 'deepintodeep', '00000000-0000-4000-8000-0000000000e4', 1, '2001-07-10'),
  ('00000000-0000-4000-8000-0000000000f3', 'seminar', '00000000-0000-4000-8000-0000000000e3', 1, '2098-03-06')
) as x (id, kind, run, number, day)
join public.program_runs r on r.id = x.run::uuid;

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
create function pg_temp.sheet()
returns jsonb
language sql
as $$ select pg_temp.run('attendance_get', '{"session":"00000000-0000-4000-8000-0000000000f1"}') $$;
create function pg_temp.names(p_list jsonb)
returns text
language sql
as $$ select string_agg(m ->> 'name', ',' order by m ->> 'name') from jsonb_array_elements(p_list) m $$;
create function pg_temp.mark(p_name text)
returns text
language sql
as $$ select concat_ws(':', m ->> 'status', nullif(m ->> 'reason', ''))
      from jsonb_array_elements(pg_temp.sheet() -> 'marks') m where m ->> 'name' = p_name $$;

create temp table results (step text primary key, result jsonb);
grant all on results to aiku_agent;
grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- Before.
select is(pg_temp.sheet() ->> 'taken', 'false', 'a sheet nobody filled is not taken');
select is(pg_temp.names(pg_temp.sheet() -> 'unmarked'), '테스트기술,테스트선배,테스트임원,테스트회원',
  '주니어 and 시니어 are on a Seminar sheet, OB are not');
select is(pg_temp.names(pg_temp.run('attendance_get', '{"session":"00000000-0000-4000-8000-0000000000f2"}') -> 'unmarked'),
  '테스트선배', 'Senior Momentum asks 시니어 only');
select is(pg_temp.names(pg_temp.run('attendance_get', '{"session":"00000000-0000-4000-8000-0000000000f4"}') -> 'unmarked'),
  '테스트기술,테스트임원,테스트회원', 'DeepIntoDeep asks 주니어 only');
select lives_ok($$ select pg_temp.run('attendance_set', '{"season":"01-1","kind":"seminar","number":1,
  "members":"테스트선배","status":"excused_absent","reason":"수업"}') $$, 'an excused absence is entered ahead');
select is(pg_temp.sheet() ->> 'taken', 'false', 'which does not make the sheet taken');

-- A dry run keeps nothing.
select throws_ok($$ select pg_temp.run('attendance_take', '{"season":"01-1","kind":"seminar","number":1,"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run answers without saving');
select is(pg_temp.sheet() ->> 'taken', 'false', 'and saves nothing');

-- Only who did not come is named.
insert into results select 'take', pg_temp.run('attendance_take', '{"season":"01-1","kind":"seminar","number":1,
  "absent":["테스트회원"],"excused_absent":"테스트선배","reasons":["테스트선배: 수업, 시험"]}');
select is((select result -> 'totals' from results where step = 'take'),
  '{"present":2,"late":0,"excused_late":0,"absent":1,"excused_absent":1}'::jsonb, 'the rest came');
select is((select result ->> 'unmarked' from results where step = 'take'), '0', 'nobody is left out');
select is(pg_temp.sheet() ->> 'taken', 'true', 'the sheet is taken');
select is(pg_temp.mark('테스트회원'), 'absent', 'the named member is absent');
select is(pg_temp.mark('테스트선배'), 'excused_absent:수업, 시험', 'a reason may hold a comma');
select is((select jsonb_array_length(result -> 'changed') from results where step = 'take'), 4,
  'the answer lists every change, a reason included');

-- Edited: a full list, as the site sends it.
insert into results select 'edit', pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f1",
  "present":["테스트임원"],"late":["테스트회원"],"excused_absent":["테스트선배"],"reasons":["테스트회원: 버스"]}');
select is(pg_temp.mark('테스트회원'), 'late:버스', 'absent became late');
select is(pg_temp.mark('테스트선배'), 'excused_absent', 'given reasons are all the reasons');
select is(pg_temp.mark('테스트기술'), null, 'who is on no list has no mark');
select is((select result ->> 'unmarked' from results where step = 'edit'), '1', 'and is counted as unmarked');
select is((pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f1",
  "present":["테스트임원"],"late":["테스트회원"],"excused_absent":["테스트선배"]}') ->> 'rows_changed')::integer,
  0, 'the same sheet again changes nothing, and keeps the reasons');

select lives_ok($$ select pg_temp.run('history_undo', jsonb_build_object('batch',
  (select result ->> 'batch' from results where step = 'edit'))) $$, 'a sheet is undone as one');
select is(pg_temp.mark('테스트회원') || pg_temp.mark('테스트기술'), 'absentpresent', 'back to the sheet before');

-- Refusals.
select throws_ok($$ select pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f1",
  "absent":"테스트회원","late":"테스트회원"}') $$, '22023', 'OPS_INVALID_ARGS', 'nobody is both late and absent');
select throws_ok($$ select pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f1",
  "absent":"테스트OB"}') $$, '22023', 'OPS_INVALID_ARGS', 'an OB is not on the sheet');
select throws_ok($$ select pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f1",
  "reasons":["테스트회원: 수업"]}') $$, '22023', 'OPS_INVALID_ARGS', 'who came needs no reason');

-- Before the day.
select throws_ok($$ select pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f3",
  "absent":"테스트회원"}') $$, '22023', 'OPS_INVALID_ARGS', 'nobody is absent from a session still to come');
insert into results select 'ahead', pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f3",
  "present":[],"excused_absent":["테스트회원"],"reasons":["테스트회원: 수업"]}');
select is((select result -> 'totals' from results where step = 'ahead'),
  '{"present":0,"late":0,"excused_late":0,"absent":0,"excused_absent":1}'::jsonb, 'an excuse is entered ahead');
select is(pg_temp.run('attendance_get', '{"session":"00000000-0000-4000-8000-0000000000f3"}') ->> 'taken',
  'false', 'and the sheet is not taken by it');
insert into results select 'none', pg_temp.run('attendance_take', '{"session":"00000000-0000-4000-8000-0000000000f3"}');
select is((select result ->> 'unmarked' from results where step = 'none'), '4',
  'with nobody named, nobody is marked, present or not');
select is((select jsonb_array_length(result -> 'changed') from results where step = 'none'), 1, 'and the excuse is taken back');

select throws_ok($$ select ops.attendance_take('00000000-0000-4000-8000-0000000000d3',
  '{"session":"00000000-0000-4000-8000-0000000000f1"}') $$, '42501', 'OPS_FORBIDDEN', '기술학술부장 may not');
select throws_ok($$ select ops.attendance_take('00000000-0000-4000-8000-0000000000d2',
  '{"session":"00000000-0000-4000-8000-0000000000f1"}') $$, '42501', 'OPS_FORBIDDEN', 'nor a member');

-- Clearing the whole sheet.
select is((pg_temp.run('attendance_clear', '{"session":"00000000-0000-4000-8000-0000000000f1","all":true,"include_ob":true}')
  ->> 'removed')::integer, 4, 'attendance.clear with all empties the sheet');

select * from finish();
rollback;
