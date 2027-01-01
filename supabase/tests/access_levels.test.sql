-- The six rights (20261231000120_access_rights.sql): which one a member has, how a new
-- member and a change of grade give theirs, and what ops.actor_can lets each do. Run
-- with `pnpm db:test`. One transaction, rolled back; the fixtures are made-up people in
-- made-up generations (98기, 99기), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(76);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.level(p_member text) returns text language sql as $$
  select public.member_access_level(pg_temp.who(p_member))
$$;

insert into public.generations (name) values ('98기'), ('99기');
insert into public.members (id, generation_id, name, grade, grade_pinned)
select pg_temp.who(x.id), g.id, x.name, x.grade, true
from (values
  ('b1', '98기', '테스트루트', 'senior'),
  ('b2', '99기', '테스트회장단', 'junior'),
  ('b4', '99기', '테스트기술학술', 'junior'),
  ('b5', '99기', '테스트일반', 'junior'),
  ('b6', '98기', '테스트외부', 'ob'),
  ('b7', '98기', '테스트활동', 'active_ob'),
  ('b8', '99기', '테스트기한', 'junior'),
  ('b9', '99기', '테스트직책', 'junior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;
insert into public.member_access (member_id, generation_number, level)
values (pg_temp.who('b2'), 99, 'presidency'), (pg_temp.who('b4'), 99, 'tech');
insert into public.member_positions (member_id, generation_number, title)
select pg_temp.who('b9'), g.number, t.title
from public.generations g, unnest(array['회장', '부회장', '기술학술부장', '기획집행부장']) as t (title) where g.name = '99기';
insert into access.roots (member_id) values (pg_temp.who('b1'));

-- ---------------------------------------------------------------------------
-- Which right a member has.

select is(pg_temp.level('b1'), 'root', 'the root has the root''s');
select is(pg_temp.level('b2'), 'presidency', '회장단 theirs');
select is(pg_temp.level('b4'), 'tech', '기술학술부장 theirs');
select is(pg_temp.level('b8'), 'general', 'and a member without one of theirs is 일반');
select is(pg_temp.level('b5'), 'general', 'a new member is 일반');
select is(pg_temp.level('b7'), 'general', 'a new 활동 OB too');
select is(pg_temp.level('b6'), 'external', 'a new 명예 OB is 외부');
select is(pg_temp.level('b9'), 'general', 'a position gives nothing by itself, whichever it is');
select is(public.member_access_level(gen_random_uuid()), null, 'an id not on the roster has none');
select is(public.member_access_level(null), null, 'nor has no actor');
delete from public.member_access where member_id = pg_temp.who('b9');
select is(pg_temp.level('b9'), 'external', 'a member of whom nothing is kept is 외부');
select throws_ok($$ insert into public.member_positions (member_id, generation_number, title)
  select pg_temp.who('b5'), number, '총무' from public.generations where name = '99기' $$,
  '23503', null, 'a title that is not a position is refused');

-- What the table keeps.
select throws_ok($$ insert into public.member_access (member_id, level) values (pg_temp.who('b5'), 'general') $$,
  '23505', null, 'a member is 외부 or 일반 once');
select throws_ok($$ insert into public.member_access (member_id, level) values (pg_temp.who('b9'), 'presidency') $$,
  '23514', null, 'a higher right is for one generation');
select throws_ok($$ insert into public.member_access (member_id, generation_number, level) values (pg_temp.who('b9'), 99, 'general') $$,
  '23514', null, 'and those two are for none');
select throws_ok($$ insert into public.member_access (member_id, generation_number, level) values (pg_temp.who('b9'), 99, 'recruiting') $$,
  '23514', null, 'there is no right for recruiting alone');
select throws_ok($$ insert into public.member_access (member_id, generation_number, level) values (pg_temp.who('b9'), 99, 'root') $$,
  '23514', null, 'the root''s is not kept here');

-- ---------------------------------------------------------------------------
-- A change of grade.

update public.members set grade = 'ob' where id = pg_temp.who('b5');
select is(pg_temp.level('b5'), 'external', 'becoming 명예 OB makes 외부');
update public.members set grade = 'active_ob' where id = pg_temp.who('b5');
select is(pg_temp.level('b5'), 'general', 'and 활동 OB 일반 again');
update public.member_access set level = 'external' where member_id = pg_temp.who('b5');
update public.members set grade = 'junior', department = '시험' where id = pg_temp.who('b5');
select is(pg_temp.level('b5'), 'external', 'a grade that is as active as before leaves what was given');
update public.member_access set level = 'general' where member_id = pg_temp.who('b5');
update public.members set grade = 'ob' where id = pg_temp.who('b2');
select is(pg_temp.level('b2'), 'presidency', 'a right of the term does not ask for the grade');
update public.members set grade = 'junior' where id = pg_temp.who('b2');

-- Undone, everything is as it was, what was given by hand too.
update public.member_access set level = 'external' where member_id = pg_temp.who('b7');
create temp table graded as select ops.members_update(pg_temp.who('b2'),
  '{"members":"테스트활동","set_grade":"ob"}') as a;
do $$ begin perform ops.history_undo(pg_temp.who('b2'), jsonb_build_object('batch', (select a ->> 'batch' from graded))); end $$;
select is(pg_temp.level('b7'), 'external', 'undoing a change of grade gives nobody a right they did not have');
update public.member_access set level = 'general' where member_id = pg_temp.who('b7');
create temp table graded2 as select ops.members_update(pg_temp.who('b2'),
  '{"members":"테스트활동","set_grade":"ob"}') as a;
select is(pg_temp.level('b7'), 'external', 'members.update makes 외부 as well');
do $$ begin perform ops.history_undo(pg_temp.who('b2'), jsonb_build_object('batch', (select a ->> 'batch' from graded2))); end $$;
select is(pg_temp.level('b7'), 'general', 'and undoing it brings the right back');

create temp table added as select ops.members_add(pg_temp.who('b2'),
  '{"names":["테스트새가","테스트새나"],"generation":99}') as a;
select is((select array_agg(distinct public.member_access_level(m.id)) from public.members m where m.name like '테스트새_'),
  array['general'], 'members.add makes them 일반');
do $$ begin perform ops.history_undo(pg_temp.who('b2'), jsonb_build_object('batch', (select a ->> 'batch' from added))); end $$;
select is((select count(*)::int from public.members m where m.name like '테스트새_')
  + (select count(*)::int from public.member_access a where not exists (select 1 from public.members m where m.id = a.member_id)),
  0, 'and undoing it leaves neither them nor a right');

insert into public.member_access (member_id, generation_number, level) values (pg_temp.who('b8'), 99, 'tech');
create temp table kept as select a.id, a.member_id, a.level, a.generation_number, a.created_at
from public.member_access a where a.member_id = pg_temp.who('b8');
create temp table removed as select ops.members_remove(pg_temp.who('b2'), '{"members":"테스트기한"}') as a;
select is((select a #>> '{members,0,deleted,access}' from removed), '1', 'members.remove says that a right of the term goes');
select is((select count(*)::int from public.member_access where member_id = pg_temp.who('b8')), 0, 'and all of them go');
do $$ begin perform ops.history_undo(pg_temp.who('b2'), jsonb_build_object('batch', (select a ->> 'batch' from removed))); end $$;
select set_eq($$ select id, member_id, level, generation_number, created_at from public.member_access
  where member_id = pg_temp.who('b8') $$, $$ select * from kept $$, 'undoing brings back exactly those');

-- ---------------------------------------------------------------------------
-- Who may ask.

select ok(not has_function_privilege(r, 'public.member_access_level(uuid)', 'EXECUTE'), r || ' cannot ask for a member''s right')
from unnest(array['anon', 'authenticated', 'aiku_agent']) r;
select ok(has_function_privilege('service_role', 'public.member_access_level(uuid)', 'EXECUTE'), 'the site''s server can');
select ok(not has_schema_privilege(r, 'access', 'USAGE'), r || ' cannot use the access schema')
from unnest(array['anon', 'authenticated', 'aiku_agent']) r;

insert into auth.users (id, email) values (pg_temp.who('f2'), 'rights-a@example.com'), (pg_temp.who('f5'), 'rights-b@example.com');
insert into public.member_accounts (user_id, member_id) values (pg_temp.who('f2'), pg_temp.who('b2'));
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-0000000000f2","role":"authenticated"}';
select is(public.own_access_level(), 'presidency', 'a signed-in account learns its member''s right');
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-0000000000f5","role":"authenticated"}';
select is(public.own_access_level(), null, 'one linked to no member has none');
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select public.own_access_level()', '42501', null, 'a visitor cannot ask');
reset role;

-- ---------------------------------------------------------------------------
-- What each right lets do.

select ok(ops.actor_can(pg_temp.who('b1'), 'roots:write'), 'root may hand the root over');
select ok(not ops.actor_can(pg_temp.who('b1'), 'points:delete'), 'an action other than read or write is refused, even for root');

select ok(not ops.actor_can(pg_temp.who('b2'), 'roots:write'), 'president may not touch the root''s matters');
select ok(ops.actor_can(pg_temp.who('b2'), c), 'president: ' || c)
from unnest(array['members:write', 'points:write', 'attendance:read', 'access:write', 'history:write', 'roots:read']) c;

select ok(ops.actor_can(pg_temp.who('b4'), c), 'tech: ' || c)
from unnest(array['members:read', 'access:read', 'sessions:write', 'projects:write', 'recruitments:write', 'recruiting:read']) c;
select ok(not ops.actor_can(pg_temp.who('b4'), c), 'tech may not: ' || c)
from unnest(array['members:write', 'positions:write', 'access:write', 'points:read', 'attendance:read', 'attendance:write',
  'profiles:read', 'accounts:read', 'history:read']) c;
select is(ops.members_get(pg_temp.who('b4'), '{"member":"테스트일반"}') -> 'has_account', 'null'::jsonb,
  'members.get leaves out the account for tech');
select is(ops.members_get(pg_temp.who('b2'), '{"member":"테스트일반"}') -> 'has_account', 'false'::jsonb,
  'and tells a president');

update public.members set grade = 'junior' where id = pg_temp.who('b5');

select is(pg_temp.level('b5'), 'general', 'back to 일반 for what follows');
select ok(ops.actor_can(pg_temp.who('b5'), c), 'general: ' || c)
from unnest(array['me:write', 'projects:read', 'sessions:read']) c;
select ok(not ops.actor_can(pg_temp.who('b5'), c), 'general may not: ' || c)
from unnest(array['points:read', 'members:read', 'recruiting:read', 'recruitments:write']) c;

select is((select count(*)::int from unnest(array['me:read', 'me:write', 'projects:read', 'sessions:read', 'news:read',
    'seasons:read', 'recruiting:read', 'members:read']) c where ops.actor_can(pg_temp.who('b6'), c)), 0,
  'external may do nothing here');
select throws_ok($$ select ops.todo_list(pg_temp.who('b6'), '{}') $$, '42501', 'OPS_FORBIDDEN', 'not even about themselves');
select throws_ok($$ select ops.projects_list(pg_temp.who('b6'), '{}') $$, '42501', 'OPS_FORBIDDEN', 'nor see projects');

select * from finish();
rollback;
