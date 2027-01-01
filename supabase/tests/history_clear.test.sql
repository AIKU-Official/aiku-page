-- history.list in pages and history.clear (20261223000040_history_pages_clear.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- a made-up generation (99기).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, 'junior'
from (values ('00000000-0000-4000-8000-0000000000e1', '테스트임원'),
             ('00000000-0000-4000-8000-0000000000e2', '테스트회원'),
             ('00000000-0000-4000-8000-0000000000e3', '테스트기술')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values ('00000000-0000-4000-8000-0000000000e1', '회장'),
             ('00000000-0000-4000-8000-0000000000e3', '기술학술부장')) as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

delete from public.admin_change_batches where true;
select ops.members_update('00000000-0000-4000-8000-0000000000e1',
  jsonb_build_object('members', '테스트회원', 'set_department', '학과' || i)) from generate_series(1, 5) i;

create function pg_temp.list(p_args text) returns jsonb language sql as $$
  select ops.history_list('00000000-0000-4000-8000-0000000000e1', p_args::jsonb)
$$;
select is(pg_temp.list('{"limit":2}') - 'batches', '{"total":5,"page":1,"pages":3}'::jsonb,
  'history.list says how many changes and pages there are');
select is(jsonb_array_length(pg_temp.list('{"limit":2,"page":3}') -> 'batches'), 1, 'the last page holds the rest');
select is((select count(distinct b ->> 'id') from generate_series(1, 3) p,
             jsonb_array_elements(pg_temp.list(format('{"limit":2,"page":%s}', p)) -> 'batches') b),
  5::bigint, 'the pages together show each change once');
select is(pg_temp.list('{"limit":2,"page":9}') -> 'batches', '[]'::jsonb, 'a page past the end is empty');
select throws_ok($$ select pg_temp.list('{"page":0}') $$, '22023', 'OPS_INVALID_ARGS', 'pages start at 1');

select throws_ok($$ select ops.history_clear('00000000-0000-4000-8000-0000000000e2', '{}') $$,
  '42501', null, 'a member cannot clear the history');
select throws_ok($$ select ops.history_clear('00000000-0000-4000-8000-0000000000e3', '{}') $$,
  '42501', null, 'nor can the tech officer');
select throws_ok($$ select ops.history_clear('00000000-0000-4000-8000-0000000000e1', '{}') $$,
  '42501', null, 'nor can the president, who undoes changes but does not forget them');
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000e1');
select throws_ok($$ select ops.history_clear('00000000-0000-4000-8000-0000000000e1', '{"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run is raised as OPS_DRY_RUN');
select is((select count(*) from public.admin_change_batches), 5::bigint, 'and forgets nothing');
select is(ops.history_clear('00000000-0000-4000-8000-0000000000e1', '{}') - 'from' - 'to' - 'note',
  '{"count":5,"rows":5,"tables":[],"dry_run":false}'::jsonb, 'clearing answers what it forgot');
select is_empty($$ select 1 from public.admin_change_batches $$, 'no change is left');
select is_empty($$ select 1 from public.admin_change_log $$, 'nor any logged row');
select is((select department from public.members where id = '00000000-0000-4000-8000-0000000000e2'), '학과5',
  'what was changed stays changed');
select is(pg_temp.list('{}'), '{"total":0,"page":1,"pages":1,"batches":[]}'::jsonb, 'an empty history is one empty page');

select * from finish();
rollback;
