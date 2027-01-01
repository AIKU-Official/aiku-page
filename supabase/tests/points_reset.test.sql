-- points.reset and seasons.counts_points (20261223000020_activity_points.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members
-- in a made-up generation (99기) and seasons long before AIKU (2001, 2002).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(21);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, 'junior'
from (values ('00000000-0000-4000-8000-0000000000c1', '테스트임원'),
             ('00000000-0000-4000-8000-0000000000c2', '테스트회원')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_number, title)
select '00000000-0000-4000-8000-0000000000c1', number, '회장' from public.generations where name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

-- A season stored before one that was reset does not count: here none is yet.
update public.seasons set counts_points = true where true;
insert into public.seasons (name) values ('2001-S'), ('2001-2'), ('2002-W');
insert into public.activity_sessions (id, kind, title, number, held_on) values
  ('00000000-0000-4000-8000-0000000000d1', 'seminar', '1회', 1, '2001-09-06'),
  ('00000000-0000-4000-8000-0000000000d2', 'seminar', '1회', 1, '2002-01-10');
insert into public.attendance (session_id, member_id, status)
select id, '00000000-0000-4000-8000-0000000000c2', 'absent' from public.activity_sessions
where id in ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d2');

create function pg_temp.total(p_season text)
returns numeric
language sql
as $$
  select (ops.points_summary('00000000-0000-4000-8000-0000000000c1',
    jsonb_build_object('member', '테스트회원', 'season', p_season)) ->> 'total')::numeric
$$;
create temp table results (step text primary key, result jsonb);

select ok((select bool_and(counts_points) from public.seasons where name in ('01-여름', '01-2', '02-겨울')),
  'a new season counts points');
insert into results select 'add', ops.points_add('00000000-0000-4000-8000-0000000000c1',
  '{"members":"테스트회원","points":3,"title":"도움","date":"2001-09-10"}');
select is(pg_temp.total('01-2'), 2.0, 'attendance and points given by hand add up');

select throws_ok($$ select ops.points_reset('00000000-0000-4000-8000-0000000000c2', '{"through":"01-2"}') $$,
  '42501', null, 'a member cannot reset points');
select throws_ok($$ select ops.points_reset('00000000-0000-4000-8000-0000000000c1', '{}') $$,
  '22023', 'OPS_INVALID_ARGS', 'the season must be named');
insert into public.seasons (name) values ('2098-2');
select throws_ok($$ select ops.points_reset('00000000-0000-4000-8000-0000000000c1', '{"through":"98-2"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a season that has not begun cannot be reset');
select throws_ok($$ select ops.points_reset('00000000-0000-4000-8000-0000000000c1', '{"through":"01-2","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run is raised as OPS_DRY_RUN');
select is(pg_temp.total('01-2'), 2.0, 'and changes nothing');

insert into results select 'reset', ops.points_reset('00000000-0000-4000-8000-0000000000c1', '{"through":"01-2"}');
select is((select result - 'batch' - 'note' - 'rows_changed' from results where step = 'reset'),
  '{"through": "01-2", "seasons": ["01-여름", "01-2"], "count": 1, "events_removed": 1,
    "dry_run": false, "tables": ["point_event_members", "point_events", "seasons"]}'::jsonb,
  'it answers the seasons it set aside and what it removed');
select is(pg_temp.total('01-2'), 0.0, 'everyone is at zero in the season');
select is((select count(*) from public.member_point_entries e join public.seasons s on s.id = e.season_id
           where s.name in ('01-여름', '01-2')), 0::bigint, 'with no entries left');
select is((select count(*) from public.attendance where session_id = '00000000-0000-4000-8000-0000000000d1'),
  1::bigint, 'the attendance itself stays');
select is(pg_temp.total('02-겨울'), -1.0, 'the next season counts as before');
select is(ops.seasons_resolve('00000000-0000-4000-8000-0000000000c1', '{"season":"01-2"}') -> 'counts_points',
  'false'::jsonb, 'seasons.resolve says the season does not count');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000c1',
                    '{"members":"테스트회원","points":1,"title":"t","date":"2001-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'points cannot be given in a season that does not count');
select lives_ok($$ select ops.points_reset('00000000-0000-4000-8000-0000000000c1', '{"through":"01-2"}') $$,
  'resetting again is harmless');
do $$ begin perform ops.seasons_add('00000000-0000-4000-8000-0000000000c1', '{"seasons":"2001-1, 2002-1"}'); end $$;
select is((select counts_points from public.seasons where name = '01-1'), false,
  'a season stored only afterwards but lying before the reset is set aside with it');
select is((select counts_points from public.seasons where name = '02-1'), true, 'one after it counts');

select lives_ok($$ select ops.history_undo('00000000-0000-4000-8000-0000000000c1',
  jsonb_build_object('batch', (select result ->> 'batch' from results where step = 'reset'))) $$,
  'a reset is undone like any command');
select is(pg_temp.total('01-2'), 2.0, 'which brings the points back');

select is_empty($$ select label from public.point_rules where label ~ '상벌|벌점' $$,
  'no rule is called a demerit');
select is_empty($$ select proname from pg_proc where pronamespace = 'ops'::regnamespace and prosrc ~ '상벌|벌점' $$,
  'nor does any answer say so');

select * from finish();
rollback;
