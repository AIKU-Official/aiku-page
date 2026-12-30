-- access.list, access.set and roots.transfer (20261231000120_access_rights.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- a made-up generation (99기).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(40);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, 'junior'
from (values ('00000000-0000-4000-8000-0000000000e1', '테스트루트'),
             ('00000000-0000-4000-8000-0000000000e2', '테스트회장'),
             ('00000000-0000-4000-8000-0000000000e3', '테스트회원')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_id, title)
select '00000000-0000-4000-8000-0000000000e2', g.id, '회장' from public.generations g where g.name = '99기';
insert into public.member_access (member_id, generation_number, level)
values ('00000000-0000-4000-8000-0000000000e2', 99, 'presidency');
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000f2', 'roots-test@example.com');
insert into public.member_accounts (user_id, member_id)
values ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000e2');
delete from access.roots where true;
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000e1');

create function pg_temp.transfer(p_actor text, p_args jsonb) returns jsonb language sql as $$
  select ops.roots_transfer(('00000000-0000-4000-8000-0000000000' || p_actor)::uuid, p_args)
$$;

select throws_ok($$ select pg_temp.transfer('e2', '{"member":"테스트회장"}') $$, '42501', null,
  'the president cannot take the root');
select throws_ok($$ select pg_temp.transfer('e3', '{"member":"테스트회원"}') $$, '42501', null, 'nor can a member');

create function pg_temp.grant_level(p_actor text, p_args jsonb) returns jsonb language sql as $$
  select r || jsonb_build_object('level', r #> '{members,0,level}')
  from ops.access_set(('00000000-0000-4000-8000-0000000000' || p_actor)::uuid, p_args) r
$$;
create function pg_temp.level(p_member text) returns text language sql as $$
  select public.member_access_level(('00000000-0000-4000-8000-0000000000' || p_member)::uuid)
$$;

select is((select string_agg(m ->> 'name', ', ') from jsonb_array_elements(
    ops.access_list('00000000-0000-4000-8000-0000000000e2', '{}') -> 'members') m), '테스트루트, 테스트회장',
  'the list says who has more than a member''s rights, the root first');
select throws_ok($$ select ops.access_list('00000000-0000-4000-8000-0000000000e3', '{}') $$, '42501', null,
  'a member does not see it');
select throws_ok($$ select pg_temp.grant_level('e3', '{"members":"테스트회원","level":"presidency"}') $$, '42501', null,
  'a member cannot give themselves rights');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"tech"}') ->> 'level', 'tech',
  'the president gives the tech officer''s rights');
select throws_ok($$ select pg_temp.grant_level('e3', '{"members":"테스트회원","level":"presidency"}') $$, '42501', null,
  'with which nobody can raise themselves');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000e3', 'points:read'), 'nor read personal records');
select throws_ok($$ select pg_temp.grant_level('e2', '{"members":"테스트회원","level":"root"}') $$, '22023',
  'OPS_INVALID_ARGS', 'root is not given this way');
select throws_ok($$ select pg_temp.grant_level('e1', '{"members":"테스트회원","level":"root"}') $$, '22023',
  'OPS_INVALID_ARGS', 'not even by the root');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"presidency"}') ->> 'level', 'presidency',
  'the president gives the president''s rights');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000e3', 'roots:write'), 'which are not the root''s');
select throws_ok($$ select pg_temp.grant_level('e2', '{"members":"테스트회원","level":"none"}') $$, '22023',
  'OPS_INVALID_ARGS', 'a member always has one of the rights');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"general"}') ->> 'level', 'general', 'and makes them 일반 again');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"external"}') #>> '{members,0,before}', 'general',
  'the answer says what each had');
select is(pg_temp.level('e3'), 'external', 'and 외부, which opens nothing');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"external"}') -> 'rows_changed', '0'::jsonb,
  'the same right again changes nothing');
do $$ begin perform pg_temp.grant_level('e2', '{"members":"테스트회원","level":"presidency"}'); end $$;
insert into public.generations (name) values ('100기');
select is(pg_temp.level('e3'), 'external', 'a right of the term ends when the next generation is in office, and leaves what is kept');
delete from public.generations where name = '100기';

-- Whatever the position: the right is changed like any other.
create temp table given_up as
  select ops.access_set('00000000-0000-4000-8000-0000000000e2', '{"members":"테스트회장","level":"recruiting"}') as a;
select is((select a -> 'your_access' from given_up), '{"before": "presidency", "after": "recruiting"}'::jsonb,
  'the president can have less than their position came with, and is told');
do $$ begin perform ops.history_undo('00000000-0000-4000-8000-0000000000e1',
  jsonb_build_object('batch', (select a ->> 'batch' from given_up))); end $$;
select is(pg_temp.level('e2'), 'presidency', 'undone, they have it again');
do $$ begin perform pg_temp.grant_level('e2', '{"members":"테스트회원","level":"general"}'); end $$;

-- access.list: by one right, everyone, or those above 일반.
create function pg_temp.listed(p_args jsonb) returns text[] language sql as $$
  select array_agg(m ->> 'name' order by ord) from jsonb_array_elements(
    ops.access_list('00000000-0000-4000-8000-0000000000e1', p_args) -> 'members') with ordinality as t (m, ord)
  where m ->> 'name' like '테스트%'
$$;
select is(pg_temp.listed('{}'), array['테스트루트', '테스트회장'], 'access.list has those above 일반');
select is(pg_temp.listed('{"level":"general"}'), array['테스트회원'], 'or those with one right');
select is(pg_temp.listed('{"all":true}'), array['테스트루트', '테스트회장', '테스트회원'], 'or everyone, the highest first');
select is((select sum(v::int)::int from jsonb_each_text(ops.access_list('00000000-0000-4000-8000-0000000000e1', '{}') -> 'counts') as c (k, v)),
  (select count(*)::int from public.members), 'and always how many have each, everyone once');
select is((select (r ->> 'count')::int from ops.access_list('00000000-0000-4000-8000-0000000000e1', '{"all":true}') r),
  (select count(*)::int from public.members), 'count is of those listed');
select throws_ok($$ select ops.access_list('00000000-0000-4000-8000-0000000000e1', '{"level":"member"}') $$, '22023',
  'OPS_INVALID_ARGS', 'a right there is not is refused');
select throws_ok($$ select ops.access_list('00000000-0000-4000-8000-0000000000e1', '{"level":"tech","all":true}') $$, '22023',
  'OPS_INVALID_ARGS', 'as is both at once');

select throws_ok($$ select pg_temp.transfer('e1', '{}') $$, '22023', 'OPS_INVALID_ARGS', 'someone has to be named');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트루트"}') $$, '22023', 'OPS_INVALID_ARGS',
  'the root already is one');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트회원"}') $$, '22023', 'OPS_INVALID_ARGS',
  'a member who cannot sign in cannot be root');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트회장","dry_run":true}') $$, 'AK001', 'OPS_DRY_RUN',
  'a dry run is raised as OPS_DRY_RUN');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000e1'), 'root', 'and hands nothing over');
select is(pg_temp.transfer('e1', '{"member":"테스트회장"}') - 'from' - 'to',
  '{"your_level": "general", "tables": ["members"], "dry_run": false}'::jsonb,
  'a transfer says what the one who gave it is now, and has the pages that name people rebuilt');
select results_eq($$ select member_id from access.roots $$,
  $$ values ('00000000-0000-4000-8000-0000000000e2'::uuid) $$, 'there is one root as before, the new one');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트회장"}') $$, '42501', null,
  'the former root cannot do it again');

-- The root's sign on the Members page, read by the site's server alone.
select results_eq($$ select public.root_member_ids() $$,
  $$ values ('00000000-0000-4000-8000-0000000000e2'::uuid) $$, 'root_member_ids gives the root');
select ok(not has_function_privilege(r, 'public.root_member_ids()', 'EXECUTE'), r || ' may not ask who the root is')
from unnest(array['anon', 'authenticated', 'aiku_agent']) as r;
select ok(has_function_privilege('service_role', 'public.root_member_ids()', 'EXECUTE'), 'the site''s server may');

select * from finish();
rollback;
