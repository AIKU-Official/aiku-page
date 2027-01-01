-- The activities' hierarchy (20261227000020_activity_programs.sql): programs over
-- kinds, their names in commands, who is asked on a day. Run with `pnpm db:test`.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(22);

-- A level a member may not have here: the operations are called as a root.
-- Somebody's season has started already, on an empty database too.
insert into public.generations (name) values ('1기') on conflict do nothing;
insert into public.generations (name, season_id)
select x.name, public.season_for_date(x.day::date, true)
from (values ('96기', '2096-07-10'), ('97기', '2097-01-10')) as x (name, day);
insert into public.generations (name) values ('98기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000c6', '96기', '테스트선배', 'ob'),
  ('00000000-0000-4000-8000-0000000000c7', '97기', '테스트시니어', 'senior'),
  ('00000000-0000-4000-8000-0000000000c8', '98기', '테스트주니어', 'junior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000c8');

create function pg_temp.run(p_op text, p_args jsonb)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
begin
  execute format('select ops.%I($1, $2)', p_op)
    into result using '00000000-0000-4000-8000-0000000000c8'::uuid, p_args;
  return result;
end;
$$;
create function pg_temp.grade(p_name text, p_day date)
returns text
language sql
as $$ select public.grade_on(m, p_day) from public.members m where m.name = p_name $$;

select is((select string_agg(name, ' > ' order by sort_order) from public.activity_programs),
  'DeepIntoDeep > Momentum > Seminar > Networking Day > AIKUTHON > Conference', 'the programs, by their official names');
select is((select string_agg(label, ', ' order by sort_order) from public.session_kinds where program = 'networkingday'),
  'Networking Day, OT, MT, HYSKAI, 연사 초청, Homecoming Day', 'Networking Day''s kinds');
select is((select string_agg(label, ', ' order by sort_order) from public.session_kinds where program = 'aikuthon'),
  'JUNIORTHON, AIKUTHON, 협업 대회', 'AIKUTHON''s kinds');
select is((select string_agg(label, ', ' order by sort_order) from public.session_kinds where program = 'momentum'),
  'Junior Momentum, Senior Momentum', 'Momentum''s kinds');
select is((select count(*) from public.session_kinds k where k.takes_attendance
    and (select count(*) from public.point_rules r where r.session_kind = k.code) <> 2), 0::bigint,
  'whatever takes attendance has its two point rules');

select is((select count(*) from public.session_kinds where program is not null and not takes_attendance), 0::bigint,
  'every event of the society''s takes attendance');
select is((select count(*) from public.session_kinds k where k.code = 'afterparty' and (k.takes_attendance
    or exists (select 1 from public.point_rules r where r.session_kind = k.code))), 0::bigint,
  '뒤풀이 takes none and has no point rule');

-- Names in commands.
select is(ops.resolve_kind('HAYAKU'), 'hyskai', 'HAYAKU is read as HYSKAI');
select is(ops.resolve_kind('세미나'), 'seminar', 'the Korean names are still read');
select is(ops.resolve_kind('event'), 'networkingday', 'and event, which it was');
select is(ops.resolve_program('Networking Day'), 'networkingday', 'a program by its name');
select throws_ok($$ select ops.resolve_program('행사') $$, '22023', 'OPS_INVALID_ARGS', 'no other name is a program');

-- When a generation joined, and the grade on a day.
select is((select s.name from public.generations g join public.seasons s on s.id = g.season_id where g.name = '98기'),
  '97-여름', 'a new generation joins in the break after the one before');
select is(pg_temp.grade('테스트주니어', '2097-08-01'), 'junior', 'since the newest joined, a member''s grade is their own');
select is(pg_temp.grade('테스트주니어', '2097-03-01'), null, 'before joining there is none');
select is(pg_temp.grade('테스트시니어', '2097-03-01'), 'junior', 'a senior was a junior');
select is(pg_temp.grade('테스트선배', '2097-03-01'), 'ob', 'and whoever is an OB today stays one on a day to come');

-- Kinds in the operations.
create temp table results (step text primary key, result jsonb);
insert into results select 'add', pg_temp.run('sessions_add',
  '{"kind":"networkingday","dates":["2097-08-20"],"title":"여름 모임"}');
select is(jsonb_array_length(pg_temp.run('sessions_list', '{"season":"97-여름","program":"networkingday"}') -> 'sessions'),
  1, 'sessions.list takes a program');
select is(pg_temp.run('sessions_update', jsonb_build_object('new_kind', 'juniorthon', 'session',
    (select result -> 'sessions' -> 0 ->> 'id' from results))) -> 'sessions' -> 0 -> 'changes' -> 'kind' ->> 'to',
  'juniorthon', 'sessions.update gives an event another kind');
select is((select string_agg(m.name, ',') from ops.attendance_sheet((select (result -> 'sessions' -> 0 ->> 'id')::uuid from results)) sh
    join public.members m on m.id = sh.member_id where sh.expected and m.name like '테스트%'),
  '테스트주니어', 'JUNIORTHON asks 주니어 only');
select throws_ok(format($$ select pg_temp.run('sessions_update', '{"new_kind":"seminar","session":"%s"}') $$,
    (select result -> 'sessions' -> 0 ->> 'id' from results)),
  '22023', 'OPS_INVALID_ARGS', 'an event does not become a numbered session');
select throws_ok(format($$ select pg_temp.run('attendance_take', '{"absent":"테스트시니어","session":"%s"}') $$,
    (select result -> 'sessions' -> 0 ->> 'id' from results)),
  '22023', 'OPS_INVALID_ARGS', 'who is not asked is not on the sheet');

select * from finish();
rollback;
