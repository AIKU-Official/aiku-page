-- access.list, access.set and roots.transfer (20261231000040_member_access.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- a made-up generation (99기).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(28);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, 'junior'
from (values ('00000000-0000-4000-8000-0000000000e1', '테스트루트'),
             ('00000000-0000-4000-8000-0000000000e2', '테스트회장'),
             ('00000000-0000-4000-8000-0000000000e3', '테스트회원')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_id, title)
select '00000000-0000-4000-8000-0000000000e2', g.id, '회장' from public.generations g where g.name = '99기';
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
select throws_ok($$ select pg_temp.grant_level('e3', '{"members":"테스트회원","level":"president"}') $$, '42501', null,
  'a member cannot give themselves rights');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"tech"}') ->> 'level', 'tech',
  'the president gives the tech officer''s rights');
select throws_ok($$ select pg_temp.grant_level('e3', '{"members":"테스트회원","level":"president"}') $$, '42501', null,
  'with which nobody can raise themselves');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000e3', 'points:read'), 'nor read personal records');
select throws_ok($$ select pg_temp.grant_level('e2', '{"members":"테스트회원","level":"root"}') $$, '22023',
  'OPS_INVALID_ARGS', 'root is not given this way');
select throws_ok($$ select pg_temp.grant_level('e1', '{"members":"테스트회원","level":"root"}') $$, '22023',
  'OPS_INVALID_ARGS', 'not even by the root');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"president"}') ->> 'level', 'president',
  'the president gives the president''s rights');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000e3', 'roots:write'), 'which are not the root''s');
select is(pg_temp.grant_level('e2', '{"members":"테스트회원","level":"none"}') ->> 'level', 'member', 'and takes them back');
select is(pg_temp.grant_level('e2', '{"members":"테스트회장","level":"none"}') ->> 'level', 'president',
  'a position keeps its own rights');
do $$ begin perform pg_temp.grant_level('e2', '{"members":"테스트회원","level":"president"}'); end $$;
insert into public.generations (name) values ('100기');
select is(pg_temp.level('e3'), 'member', 'a grant ends when the next generation is there');
delete from public.generations where name = '100기';
do $$ begin perform pg_temp.grant_level('e2', '{"members":"테스트회원","level":"none"}'); end $$;

select throws_ok($$ select pg_temp.transfer('e1', '{}') $$, '22023', 'OPS_INVALID_ARGS', 'someone has to be named');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트루트"}') $$, '22023', 'OPS_INVALID_ARGS',
  'the root already is one');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트회원"}') $$, '22023', 'OPS_INVALID_ARGS',
  'a member who cannot sign in cannot be root');
select throws_ok($$ select pg_temp.transfer('e1', '{"member":"테스트회장","dry_run":true}') $$, 'AK001', 'OPS_DRY_RUN',
  'a dry run is raised as OPS_DRY_RUN');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000e1'), 'root', 'and hands nothing over');
select is(pg_temp.transfer('e1', '{"member":"테스트회장"}') - 'from' - 'to',
  '{"your_level": "member", "tables": ["members"], "dry_run": false}'::jsonb,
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
