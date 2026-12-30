-- The recruiting right and the next generation's officers (20261231000120_access_rights.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- a made-up generation (99기) that recruits 100기.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(42);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select ('00000000-0000-4000-8000-0000000000' || x.id)::uuid, g.id, x.name, 'junior'
from (values ('e1', '테스트회장'), ('e2', '테스트기학'), ('e3', '테스트차기'), ('e4', '테스트위임'), ('e5', '테스트회원'))
  as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_id, title)
select x.id::uuid, g.id, x.title
from (values ('00000000-0000-4000-8000-0000000000e1', '회장'), ('00000000-0000-4000-8000-0000000000e2', '기술학술부장'))
  as x (id, title)
cross join public.generations g where g.name = '99기';
insert into public.member_access (member_id, generation_number, level)
values ('00000000-0000-4000-8000-0000000000e1', 99, 'presidency'), ('00000000-0000-4000-8000-0000000000e2', 99, 'tech');
delete from access.roots where true;

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.level(p_member text) returns text language sql as $$
  select public.member_access_level(pg_temp.who(p_member))
$$;

select throws_ok($$ select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president","generation":100}') $$,
  'P0002', 'OPS_NOT_FOUND', 'the next generation has officers only while it is being recruited');

insert into public.recruitments (generation_number, opens_on, closes_on, apply_url)
values (100, '2098-12-01', '2099-01-03', 'https://example.com/100'),
       (101, '2099-12-01', '2100-01-03', 'https://example.com/101');

select throws_ok($$ select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president","generation":101}') $$,
  'P0002', 'OPS_NOT_FOUND', 'and only the very next one');
select throws_ok($$ select ops.positions_set(pg_temp.who('e2'), '{"member":"테스트차기","title":"president","generation":100}') $$,
  '42501', null, 'the tech officer does not name them');
select throws_ok($$ select ops.recruitments_list(pg_temp.who('e3'), '{}') $$, '42501', null,
  'a member does not see the recruiting page');

select is(ops.positions_set(pg_temp.who('e1'), '{"member":"테스트회원","title":"president","generation":100}') ->> 'upcoming',
  'true', 'the president names the next one');
select is(ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president","generation":100}')
  #>> '{replaced,0,name}', '테스트회원', 'another name takes the place of the first');
select is(pg_temp.level('e5'), 'general', 'who is 일반 again');
select is(pg_temp.level('e3'), 'recruiting', 'the next president has the recruiting level');
select is((select count(*)::int from public.member_positions p where p.member_id = pg_temp.who('e3')), 0,
  'and no position on the roster yet');
select is(ops.positions_list(pg_temp.who('e1'), '{"generation":100}') #>> '{positions,0,member,name}', '테스트차기',
  'positions.list answers for the generation being recruited');

select ok(ops.actor_can(pg_temp.who('e3'), 'recruitments:write'), 'the level writes the rounds');
select ok(ops.actor_can(pg_temp.who('e3'), 'me:write'), 'and keeps a member''s own things');
select ok(not ops.actor_can(pg_temp.who('e3'), 'members:read'), 'but not the roster');
select ok(not ops.actor_can(pg_temp.who('e3'), 'points:read'), 'nor the points');
select ok(not ops.actor_can(pg_temp.who('e3'), 'sessions:write'), 'nor the sessions');
select ok(not ops.actor_can(pg_temp.who('e3'), 'access:write'), 'nor anyone''s rights');
select ok(ops.actor_can(pg_temp.who('e2'), 'recruitments:write'), 'the tech officer writes the rounds as before');

select throws_ok($$ select ops.access_set(pg_temp.who('e3'), '{"members":"테스트위임","level":"recruiting"}') $$, '42501', null,
  'whoever has it cannot pass it on');
select throws_ok($$ select ops.access_set(pg_temp.who('e1'), '{"level":"recruiting"}') $$, '22023', 'OPS_INVALID_ARGS',
  'members have to be named');
select is(ops.access_set(pg_temp.who('e1'), '{"members":["테스트위임","테스트회원"],"level":"recruiting"}') ->> 'count', '2',
  'the president gives it to several at once');
select is(pg_temp.level('e4'), 'recruiting', 'who then have it');
do $$ begin perform ops.access_set(pg_temp.who('e1'), '{"members":["테스트회원"],"level":"general"}'); end $$;
select is(pg_temp.level('e5'), 'general', 'until it is taken back');

select is((select string_agg(m ->> 'name', ', ') from jsonb_array_elements(
    ops.access_list(pg_temp.who('e1'), '{}') -> 'members') m),
  '테스트회장, 테스트기학, 테스트위임, 테스트차기', 'access.list says who may work on it');
select ok(not ops.recruitments_list(pg_temp.who('e4'), '{}') ? 'access', 'which the recruiting page does not');
select is(ops.recruitments_list(pg_temp.who('e4'), '{}') #>> '{rounds,0,generation_number}', '101',
  'and has every round, the newest first');

select throws_ok($$ select ops.recruitments_remove(pg_temp.who('e4'), '{"generation":100}') $$, '42501', 'OPS_FORBIDDEN',
  'a round with officers is removed by the president only');
select throws_ok($$ select ops.recruitments_remove(pg_temp.who('e1'), '{"generation":100,"dry_run":true}') $$, 'AK001',
  'OPS_DRY_RUN', 'who sees beforehand what goes with it');

select throws_ok($$ select ops.positions_remove(pg_temp.who('e1'), '{"member":"테스트차기","title":"tech_lead","generation":100}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a position that is not held is not taken away');

-- With a round goes what was given to its generation, and comes back with it.
create temporary table dropped as select ops.recruitments_remove(pg_temp.who('e1'), '{"generation":100}') as answer;
select is(pg_temp.level('e3'), 'general', 'without the round nobody has the next generation''s rights');
select is((select count(*)::int from public.member_access where generation_number = 100), 0, 'nor are they kept');
do $$ begin
  perform ops.history_undo(pg_temp.who('e1'), jsonb_build_object('batch', (select answer ->> 'batch' from dropped)));
end $$;
select is((select array_agg(a.level) from public.member_access a where a.generation_number = 100), array['presidency'],
  'undoing brings back the right');
select is(pg_temp.level('e3'), 'recruiting', 'as it was');

-- 일반 leaves nothing of the next term behind either.
create temporary table cleared as select ops.access_set(pg_temp.who('e1'), '{"members":"테스트차기","level":"general"}') as answer;
select is(pg_temp.level('e3'), 'general', 'the next president can be made 일반');
select is((select count(*)::int from public.member_access where member_id = pg_temp.who('e3') and generation_number is not null), 0,
  'and then has nothing on the day either');
do $$ begin
  perform ops.history_undo(pg_temp.who('e1'), jsonb_build_object('batch', (select answer ->> 'batch' from cleared)));
end $$;
create temporary table shut as select ops.access_set(pg_temp.who('e1'), '{"members":"테스트차기","level":"external"}') as answer;
select is(array[pg_temp.level('e3'), (select count(*)::text from public.member_access
  where member_id = pg_temp.who('e3') and generation_number is not null)], array['external', '0'], '외부 does the same');
do $$ begin
  perform ops.history_undo(pg_temp.who('e1'), jsonb_build_object('batch', (select answer ->> 'batch' from shut)));
end $$;
select is((select m ->> 'next_level' from jsonb_array_elements(ops.access_list(pg_temp.who('e1'), '{"level":"recruiting"}') -> 'members') m
  where m ->> 'name' = '테스트차기'), 'presidency', 'access.list says what they are given for the day');

insert into access.roots (member_id) values (pg_temp.who('e5'));
create temporary table made as select ops.generations_add(pg_temp.who('e5'), '{"number":100}') as answer;
select is((select answer #>> '{officers,0,member,name}' from made), '테스트차기', 'adding the generation seats its officers');
select is(pg_temp.level('e3'), 'presidency', 'who have their full rights at once');
select is(pg_temp.level('e4'), 'general', 'and a right given for the last generation ends');
select is((select count(*)::int from public.recruitment_officers o join public.recruitments r on r.id = o.recruitment_id
  where r.generation_number = 100), 0, 'they are kept in one place only');

do $$ begin
  perform ops.history_undo(pg_temp.who('e5'), jsonb_build_object('batch', (select answer ->> 'batch' from made)));
end $$;
select is((select count(*)::int from public.generations g where g.number = 100), 0, 'undoing takes the generation away');
select is(pg_temp.level('e3'), 'recruiting', 'and its officers are the next ones again');

select * from finish();
rollback;
