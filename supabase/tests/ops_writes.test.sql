-- The ops writes and what they share (20261222000010_ops_writes.sql): the
-- member selector, dry runs, one change batch per command, and undo, through
-- points.add, points.remove and history.undo. Run with `pnpm db:test`
-- (supabase test db) against the local stack. Everything happens in one
-- transaction that is rolled back; the fixtures are made-up people in made-up
-- generations (98기, 99기) and seasons (2098), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(49);

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so only its officers are current.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000b1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000b2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000b3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000b4', '99기', '테스트동명', 'junior'),
  ('00000000-0000-4000-8000-0000000000b5', '98기', '테스트동명', 'senior'),
  ('00000000-0000-4000-8000-0000000000b6', '98기', '테스트선배', 'senior'),
  ('00000000-0000-4000-8000-0000000000b7', '98기', '테스트OB', 'ob')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

update public.members set grade_pinned = true, grade = 'ob'
where id = '00000000-0000-4000-8000-0000000000b7';

insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values
  ('00000000-0000-4000-8000-0000000000b1', '회장'),
  ('00000000-0000-4000-8000-0000000000b3', '기술학술부장')
) as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

insert into public.seasons (name) values ('2098-2');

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

-- A member's points total in 2098's second term, as points.summary counts it.
create function pg_temp.total(p_member text)
returns numeric
language sql
as $$
  select (ops.points_summary('00000000-0000-4000-8000-0000000000b1',
    jsonb_build_object('member', p_member, 'season', '98-2')) ->> 'total')::numeric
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
-- Who may write points: personal records, so not the technical officer.

select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b2',
                    '{"members":"테스트회원","points":-1,"title":"t","date":"2098-09-10"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a member who is not an officer cannot write points');
select lives_ok($$ select ops.seasons_resolve('00000000-0000-4000-8000-0000000000b3', '{"season":"98-2"}') $$,
  'the technical officer reads what is not personal');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b3',
                    '{"members":"테스트회원","points":-1,"title":"t","date":"2098-09-10"}') $$,
  '42501', 'OPS_FORBIDDEN', 'the technical officer cannot write points');
select throws_ok($$ select ops.history_undo('00000000-0000-4000-8000-0000000000b3',
                    jsonb_build_object('batch', gen_random_uuid())) $$,
  '42501', 'OPS_FORBIDDEN', 'the technical officer cannot undo changes');

-- ---------------------------------------------------------------------------
-- The member selector and the arguments.

select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트OB","points":-1,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an OB member named is refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":98,"include_ob":true,"points":-1,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a filter that takes OB members in is refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","grade":"junior","points":-1,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'names together with a grade are refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","all":true,"points":-1,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'names together with all are refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"points":-1,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an empty selector is refused, never everyone');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":[],"points":-1,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an empty list is refused too');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트동명","points":-1,"title":"t","date":"2098-09-10"}') $$,
  'P0003', 'OPS_AMBIGUOUS', 'a name two members share is refused, not guessed');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","points":0.3,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'points must be a multiple of 0.5');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","points":0,"title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'zero points are refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","points":-1,"date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a reason (title) is required');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","points":-1,"rule":"special_event","title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'points and a rule together are refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","rule":"세미나 무단결석","title":"t","date":"2098-09-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a rule counted from attendance is refused');
select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","points":-1,"title":"t","date":"2098-09-10","who":"x"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an unknown argument is refused');

-- ---------------------------------------------------------------------------
-- A dry run: the plan comes back in DETAIL and nothing is kept.

select throws_ok($$ select ops.points_add('00000000-0000-4000-8000-0000000000b1',
                    '{"members":"테스트회원","points":-1,"title":"dry","date":"2098-09-10","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run is raised as OPS_DRY_RUN');
select is(
  pg_temp.dry_run($$ ops.points_add('00000000-0000-4000-8000-0000000000b1',
    '{"members":"테스트회원, 테스트동명(98)","points":-1,"title":"dry","date":"2098-09-10","dry_run":true}') $$)
    - 'event' - 'members',
  '{"dry_run": true, "count": 2, "points_each": -1.0, "rule": "운영진 감점", "title": "dry",
    "date": "2098-09-10", "season": "98-2", "rows_changed": 3,
    "tables": ["point_event_members", "point_events"]}'::jsonb,
  'the dry run''s DETAIL holds the plan: who, how much, how many rows, which tables');
select is(
  (select jsonb_agg(m ->> 'id' order by m ->> 'id') from jsonb_array_elements(
     pg_temp.dry_run($$ ops.points_add('00000000-0000-4000-8000-0000000000b1',
       '{"members":["테스트회원","테스트동명(98)"],"points":-1,"title":"dry","date":"2098-09-10","dry_run":true}') $$)
     -> 'members') m),
  '["00000000-0000-4000-8000-0000000000b2", "00000000-0000-4000-8000-0000000000b5"]'::jsonb,
  'the plan names the members, the "이름(기수)" form picking one of two');
select is(pg_temp.total('테스트회원'), 0.0, 'the dry runs gave no points');

reset role;
select is_empty($$ select 1 from public.point_events where title = 'dry' $$,
  'a dry run leaves no point event');
select is_empty($$ select 1 from public.admin_change_batches where summary like 'points.add:%(dry)' $$,
  'a dry run leaves no change batch');
set local role aiku_agent;

-- ---------------------------------------------------------------------------
-- points.add for real.

insert into results
select 'named', ops.points_add('00000000-0000-4000-8000-0000000000b1',
  '{"members":"테스트회원, 테스트동명 98기","points":-1,"title":"지각","date":"2098-09-10"}');
select is((select result - 'event' - 'members' - 'batch' from results where step = 'named'),
  '{"dry_run": false, "count": 2, "points_each": -1.0, "rule": "운영진 감점", "title": "지각",
    "date": "2098-09-10", "season": "98-2", "rows_changed": 3,
    "tables": ["point_event_members", "point_events"]}'::jsonb,
  'a real run answers the result, the rows it changed and its tables');
select ok((select result ->> 'batch' from results where step = 'named') is not null,
  'a real run names its batch');
select is(pg_temp.total('테스트회원'), -1.0, 'the named member has -1');
select is(pg_temp.total('테스트동명(98)'), -1.0, 'and so has the one picked by "이름 98기"');

insert into results
select 'generation', ops.points_add('00000000-0000-4000-8000-0000000000b1',
  '{"generation":98,"points":0.5,"title":"행사 도움","date":"2098-09-11"}');
select is(
  (select jsonb_agg(m ->> 'name' order by m ->> 'name') from results, jsonb_array_elements(result -> 'members') m
   where step = 'generation'),
  '["테스트동명", "테스트선배"]'::jsonb,
  'a generation means its members, leaving out OB');

insert into results
select 'grade', ops.points_add('00000000-0000-4000-8000-0000000000b1',
  '{"generation":99,"grade":"주니어","rule":"study_lead","quantity":2,"title":"스터디","date":"2098-09-12"}');
select is((select result -> 'count' from results where step = 'grade'), '4'::jsonb,
  'a generation and a grade together pick the members both name');
select is((select result ->> 'points_each' from results where step = 'grade')::numeric, 4.0,
  'a rule is given quantity times');

reset role;
select is(
  (select count(*) from public.admin_change_log
   where batch_id = (select (result ->> 'batch')::uuid from results where step = 'named')),
  3::bigint, 'the command''s rows are all in its one batch');
select is(
  (select count(distinct l.batch_id) from public.admin_change_log l, results r
   where r.step = 'named'
     and r.result ->> 'event' in (l.new_row ->> 'id', l.new_row ->> 'event_id')),
  1::bigint, 'one command makes one batch');
select is(
  (select b.summary from public.admin_change_batches b
   where b.id = (select (result ->> 'batch')::uuid from results where step = 'named')),
  'points.add: 2명 -1.0점 (지각)', 'the batch says what the command did');
set local role aiku_agent;

-- ---------------------------------------------------------------------------
-- points.remove.

select throws_ok($$ select ops.points_remove('00000000-0000-4000-8000-0000000000b1',
                    jsonb_build_object('event', gen_random_uuid())) $$,
  'P0002', 'OPS_NOT_FOUND', 'an event that does not exist is not found');
select throws_ok(format($$ select ops.points_remove('00000000-0000-4000-8000-0000000000b1',
                    '{"event":"%s","members":"테스트선배"}') $$,
                    (select result ->> 'event' from results where step = 'named')),
  'P0002', 'OPS_NOT_FOUND', 'a member who did not get the event cannot lose it');

insert into results
select 'remove_one', ops.points_remove('00000000-0000-4000-8000-0000000000b1',
  jsonb_build_object('event', (select result ->> 'event' from results where step = 'named'),
                     'members', '테스트회원'));
select is((select result -> 'count' from results where step = 'remove_one'), '1'::jsonb,
  'removing for one member takes it from that member only');
select is(pg_temp.total('테스트회원'), 4.0, 'the member keeps only the 스터디장 points (+4)');
select is(pg_temp.total('테스트동명(98)'), -0.5, 'the other keeps the event (-1 + 0.5 from 98기)');

insert into results
select 'remove_all', ops.points_remove('00000000-0000-4000-8000-0000000000b1',
  jsonb_build_object('event', (select result ->> 'event' from results where step = 'generation')));
select is((select result -> 'count' from results where step = 'remove_all'), '2'::jsonb,
  'removing without a selector takes the event from everyone');
select is(pg_temp.total('테스트선배'), 0.0, 'and nobody keeps it');

-- ---------------------------------------------------------------------------
-- history.undo.

select is(
  pg_temp.dry_run(format($$ ops.history_undo('00000000-0000-4000-8000-0000000000b1',
    '{"batch":"%s","dry_run":true}') $$, (select result ->> 'batch' from results where step = 'remove_one')))
    -> 'undone',
  '1'::jsonb, 'a dry undo says how many rows it would put back');
select is(pg_temp.total('테스트회원'), 4.0, 'and puts nothing back');

insert into results
select 'undo', ops.history_undo('00000000-0000-4000-8000-0000000000b1',
  jsonb_build_object('batch', (select result ->> 'batch' from results where step = 'remove_one')));
select is(pg_temp.total('테스트회원'), 3.0, 'undo restores what the command took away (4 - 1)');
select is((select result -> 'dry_run' from results where step = 'undo'), 'false'::jsonb,
  'a real undo says it was not a dry run');
select throws_ok(format($$ select ops.history_undo('00000000-0000-4000-8000-0000000000b1',
                    '{"batch":"%s"}') $$, (select result ->> 'batch' from results where step = 'remove_one')),
  '22023', 'OPS_INVALID_ARGS', 'a change cannot be undone twice');

insert into results
select 'undo_add', ops.history_undo('00000000-0000-4000-8000-0000000000b1',
  jsonb_build_object('batch', (select result ->> 'batch' from results where step = 'grade')));
select is(pg_temp.total('테스트임원'), 0.0, 'undoing an add takes the points away again');
select is(pg_temp.total('테스트회원'), -1.0, 'from everyone it gave them to');

-- ---------------------------------------------------------------------------
-- history.list.

select ok(
  exists (select 1 from jsonb_array_elements(
            ops.history_list('00000000-0000-4000-8000-0000000000b1', '{"limit":100}') -> 'batches') b
          where b ->> 'summary' = 'points.add: 2명 -1.0점 (지각)'
            and b ->> 'by' = '테스트임원'),
  'history.list shows a command''s summary and who ran it');
select ok(
  exists (select 1 from jsonb_array_elements(
            ops.history_list('00000000-0000-4000-8000-0000000000b1', '{"limit":100}') -> 'batches') b
          where b ->> 'summary' = 'history.undo: points.remove: 지각 (1명)'
            and b ->> 'reverts' = (select result ->> 'batch' from results where step = 'remove_one')),
  'history.list shows an undo with the command it took back');

select * from finish();
rollback;
