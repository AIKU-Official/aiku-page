-- The four access levels (20261221000030_access_levels.sql): who is root,
-- president, tech or member, and what ops.actor_can lets each do. Run with
-- `pnpm db:test`. One transaction, rolled back; the fixtures are made-up
-- people in made-up generations (98기, 99기), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(40);

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000b1', '98기', '테스트루트', 'senior'),
  ('00000000-0000-4000-8000-0000000000b2', '99기', '테스트회장', 'junior'),
  ('00000000-0000-4000-8000-0000000000b3', '99기', '테스트부회장', 'junior'),
  ('00000000-0000-4000-8000-0000000000b4', '99기', '테스트기학부장', 'junior'),
  ('00000000-0000-4000-8000-0000000000b5', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000b6', '98기', '테스트옛회장', 'senior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

insert into public.member_positions (member_id, generation_id, title)
select x.member::uuid, g.id, x.title
from (values
  ('00000000-0000-4000-8000-0000000000b2', '99기', '회장'),
  ('00000000-0000-4000-8000-0000000000b3', '99기', '부회장'),
  ('00000000-0000-4000-8000-0000000000b4', '99기', '기술학술부장'),
  ('00000000-0000-4000-8000-0000000000b6', '98기', '회장'),
  ('00000000-0000-4000-8000-0000000000b1', '98기', '회장')
) as x (member, generation, title)
join public.generations g on g.name = x.generation;

insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000b1');

-- ---------------------------------------------------------------------------
-- Levels.

select is(public.member_access_level('00000000-0000-4000-8000-0000000000b1'), 'root',
  'a root stays root after their generation has passed');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000b2'), 'president', '회장 is president');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000b3'), 'president', '부회장 is president');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000b4'), 'tech', '기술학술부장 is tech');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000b5'), 'member',
  'a member without a position is member');
select is(public.member_access_level('00000000-0000-4000-8000-0000000000b6'), 'member',
  'an officer of an earlier generation is member');
select is(public.member_access_level(gen_random_uuid()), null, 'an id not on the roster has no level');
select is(public.member_access_level(null), null, 'no actor has no level');
select throws_ok($$ insert into public.member_positions (member_id, generation_id, title)
  select '00000000-0000-4000-8000-0000000000b5', id, '총무' from public.generations where name = '99기' $$,
  '23514', null, 'a title outside the three is refused');

-- ---------------------------------------------------------------------------
-- Who may reach the level function and the roots.

select ok(not has_function_privilege('anon', 'public.member_access_level(uuid)', 'EXECUTE'),
  'anon cannot ask for a level');
select ok(not has_function_privilege('authenticated', 'public.member_access_level(uuid)', 'EXECUTE'),
  'authenticated cannot ask for a level');
select ok(not has_function_privilege('aiku_agent', 'public.member_access_level(uuid)', 'EXECUTE'),
  'aiku_agent cannot ask for a level');
select ok(has_function_privilege('service_role', 'public.member_access_level(uuid)', 'EXECUTE'),
  'the site server can ask for a level');
select ok(not has_schema_privilege(r, 'access', 'USAGE'), r || ' cannot use the access schema')
from unnest(array['anon', 'authenticated', 'aiku_agent']) r;

-- ---------------------------------------------------------------------------
-- What each level may do.

select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b1', 'roots:write'), 'root may change roots');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b2', 'roots:write'),
  'president may not change roots');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b3', 'members:write'),
  'president may change members');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b2', 'points:write'), 'president may change points');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b4', 'members:read'), 'tech may read members');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b4', 'members:write'),
  'tech may not change members');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b4', 'positions:write'),
  'tech may not change positions');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b4', 'sessions:write'), 'tech may change sessions');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b4', 'projects:write'), 'tech may change projects');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b4', a || ':read'),
  'tech may not read ' || a)
from unnest(array['points', 'attendance', 'reviews', 'profiles', 'accounts', 'history']) a;
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b4', 'attendance:write'),
  'tech may not change attendance');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b2', 'attendance:read'),
  'president may read attendance');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b4', '{"member":"테스트회원"}') -> 'profile',
  'null'::jsonb, 'members.get leaves out the profile for tech');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b4', '{"member":"테스트회원"}') -> 'has_account',
  'null'::jsonb, 'members.get leaves out the account for tech');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b2', '{"member":"테스트회원"}') -> 'has_account',
  'false'::jsonb, 'members.get tells a president whether the member has an account');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b5', 'me:write'), 'member may change their own');
select ok(ops.actor_can('00000000-0000-4000-8000-0000000000b5', 'projects:read'),
  'member may read what the public site shows');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b5', 'points:read'),
  'member may not read everyone''s points');
select ok(not ops.actor_can('00000000-0000-4000-8000-0000000000b1', 'points:delete'),
  'an action other than read or write is refused, even for root');

select * from finish();
rollback;
