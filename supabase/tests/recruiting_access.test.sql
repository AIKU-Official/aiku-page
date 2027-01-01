-- Who works on recruiting, and the next generation's officers (20261231000120_access_rights.sql,
-- 20270101000040_official_days.sql): 기술학술부장 and above of both generations, and nobody else.
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- a made-up generation (99기) that recruits 100기.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(69);

delete from public.recruitments;
insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select ('00000000-0000-4000-8000-0000000000' || x.id)::uuid, g.id, x.name, 'junior'
from (values ('e1', '테스트회장'), ('e2', '테스트기학'), ('e3', '테스트차기'), ('e4', '테스트위임'), ('e5', '테스트회원'))
  as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values ('00000000-0000-4000-8000-0000000000e1', '회장'), ('00000000-0000-4000-8000-0000000000e2', '기술학술부장'))
  as x (id, title)
cross join public.generations g where g.name = '99기';
insert into public.member_access (member_id, generation_number, level)
values ('00000000-0000-4000-8000-0000000000e1', 99, 'presidency'), ('00000000-0000-4000-8000-0000000000e2', 99, 'tech');
delete from access.roots where true;

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.plan_warnings(p_args jsonb) returns jsonb language plpgsql as $$
declare said text;
begin
  perform ops.access_set('00000000-0000-4000-8000-0000000000e1', p_args || '{"dry_run":true}');
  return null;
exception when sqlstate 'AK001' then
  get stacked diagnostics said = pg_exception_detail;
  return said::jsonb -> 'warnings';
end $$;
create function pg_temp.level(p_member text) returns text language sql as $$
  select public.member_access_level(pg_temp.who(p_member))
$$;

select throws_ok($$ select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president:100"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'the next generation has officers only while it is being recruited');

insert into public.recruitments (generation_number, recruiting_start_day, recruiting_close_day, recruiting_final_day, apply_url)
values (100, ops.today() - 3, ops.today() + 10, ops.today() + 15, 'https://example.com/100'),
       (101, ops.today() + 200, ops.today() + 210, ops.today() + 215, 'https://example.com/101');

select throws_ok($$ select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president:101"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'and only the very next one');
select throws_ok($$ select ops.positions_set(pg_temp.who('e2'), '{"member":"테스트차기","title":"president:100"}') $$,
  '42501', null, 'the tech officer does not name them');
select throws_ok($$ select ops.recruitments_list(pg_temp.who('e3'), '{}') $$, '42501', null,
  'a member does not see the recruiting page');
select throws_ok($$ select ops.access_set(pg_temp.who('e1'), '{"members":"테스트차기","level":"recruiting"}') $$, '22023', 'OPS_INVALID_ARGS',
  'and cannot be given it apart');

select is(ops.positions_set(pg_temp.who('e1'), '{"member":"테스트회원","title":"president:100"}') ->> 'upcoming',
  'true', 'the president names the next one');
select is(ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president:100"}')
  #>> '{replaced,0,name}', '테스트회원', 'another name takes the place of the first');
select is(pg_temp.level('e5'), 'general', 'who is 일반 again');
select is(pg_temp.level('e3'), 'presidency', 'the next president has the right of the position, recruiting having begun');
select is((select array_agg(p.generation_number) from public.member_positions p where p.member_id = pg_temp.who('e3')), array[100],
  'and the position, in the one table, with the number of a generation that is not there yet');
select is(ops.positions_list(pg_temp.who('e1'), '{"generation":100}') #>> '{positions,0,member,name}', '테스트차기',
  'positions.list answers for the generation being recruited');
select is((select jsonb_build_array(a -> 'title', a -> 'code', a -> 'generation', a -> 'access') from ops.positions_set(pg_temp.who('e3'),
  '{"member":"테스트위임","title":"tech_lead:100"}') a), '["기술학술부장", "tech_lead:100", "100기", "tech"]'::jsonb,
  'who names the next tech officer, and is answered in the same words');
select is(pg_temp.level('e4'), 'tech', 'who has the right of it');

-- A position is named with the generation that holds it, everywhere the same.
select is((select string_agg((p ->> 'title') || ' ' || (p ->> 'code'), ', ') from jsonb_array_elements(
    ops.positions_list(pg_temp.who('e1'), '{"generation":100}') -> 'positions') p),
  '회장 president:100, 기술학술부장 tech_lead:100', 'positions.list names them with it');
select is((select string_agg((m ->> 'name') || ' ' || (m #>> '{positions,0,code}'), ', ') from jsonb_array_elements(
    ops.access_list(pg_temp.who('e1'), '{}') -> 'members') m),
  '테스트차기 president:100, 테스트회장 president:99, 테스트기학 tech_lead:99, 테스트위임 tech_lead:100', 'as does access.list, beside those in office');
select is(ops.members_get(pg_temp.who('e1'), '{"member":"테스트차기"}') -> 'positions',
  '[{"code": "president:100", "title": "회장", "generation": "100기"}]'::jsonb, 'and members.get');
select is((select m -> 'positions' from jsonb_array_elements(ops.members_roster(pg_temp.who('e1'), '{}') -> 'members') m where m ->> 'name' = '테스트차기'),
  '[{"code": "president:100", "title": "회장", "generation": "100기"}]'::jsonb, 'and members.roster');
select is(public.member_titles(pg_temp.who('e3')), array['100기 회장'], 'and what a member is told of themselves');
select is((select jsonb_agg(ops.positions_remove(pg_temp.who('e1'), a || '{"member":"테스트위임"}') -> 'removed') from (values
    ('{"title":"tech_lead:100"}'::jsonb)) v (a)), '[["기술학술부장"]]'::jsonb, 'it is taken away by the same name');
select is((select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트위임","title":"100기 기술학술부장"}') ->> 'code'), 'tech_lead:100',
  'which is read as it is written in Korean too');
select throws_ok(format($$ select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"%s"}') $$, title),
  '22023', 'OPS_INVALID_ARGS', title || ' names no position')
from unnest(array['head:100', 'next_president', 'president:', 'president:x', '']) as title;
select throws_ok($$ select ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기","title":"president","generation":100}') $$,
  '22023', 'OPS_INVALID_ARGS', 'the generation is in the title and nowhere else');
select throws_ok($$ select ops.positions_remove(pg_temp.who('e1'), '{"member":"테스트차기","title":"president:100","generation":99}') $$,
  '22023', 'OPS_INVALID_ARGS', 'and not two of them');
select is(pg_temp.plan_warnings('{"members":"테스트차기","level":"general"}'),
  '["테스트차기: 100기에 배정된 회장단 권한이 함께 해제됩니다.", "테스트차기: 일반 권한은 현재 직책(100기 회장)에 맞지 않습니다. 맞는 권한은 회장단입니다."]'::jsonb, 'the rules name it too');
select is((select string_agg(m ->> 'name', ', ') from jsonb_array_elements(ops.access_list(pg_temp.who('e1'), '{}') -> 'members') m),
  '테스트차기, 테스트회장, 테스트기학, 테스트위임', 'these four work on it, two of each generation');
select ok(ops.actor_can(pg_temp.who(m), 'recruitments:write') and ops.actor_can(pg_temp.who(m), 'recruiting:read'), 'as ' || m || ' may')
from unnest(array['e1', 'e2', 'e3', 'e4']) m;
select ok(not ops.recruitments_list(pg_temp.who('e4'), '{}') ? 'access', 'who they are is not said by the recruiting page');
select is(ops.recruitments_list(pg_temp.who('e4'), '{}') #>> '{rounds,0,generation_number}', '101',
  'which has every round, the newest first');
select is((ops.recruitment_current(pg_temp.who('e5'), '{}') -> 'round') - array['apply_url', 'announced_from', 'announced_until'],
  jsonb_build_object('generation_number', 100, 'recruiting_start_day', ops.today() - 3, 'recruiting_close_day', ops.today() + 10,
    'recruiting_final_day', ops.today() + 15), 'a member is told the days of the round, and nothing of the rights');

-- The official days, each by its one name.
select is((select jsonb_object_agg(d ->> 'code', d -> 'day') from jsonb_array_elements(ops.days_list(pg_temp.who('e4'), '{}') -> 'days') d)
    - array['ot_day', 'season_start_day'],
  jsonb_build_object('recruiting_start_day', ops.today() - 3, 'recruiting_close_day', ops.today() + 10, 'recruiting_final_day', ops.today() + 15,
    'shared_rights_day', ops.today() - 3, 'handover_day', ops.today() + 16), 'days.list has them for the generation being recruited');
select is((select string_agg((d ->> 'code') || '=' || (d ->> 'follows') || '+' || (d ->> 'days_after'), ' ' order by d ->> 'code')
    from jsonb_array_elements(ops.days_list(pg_temp.who('e4'), '{"generation":99}') -> 'days') d where d ->> 'follows' is not null),
  'handover_day=recruiting_final_day+1 season_start_day=ot_day+0 shared_rights_day=recruiting_start_day+0', 'and which day each follows');
select throws_ok($$ select ops.days_list(pg_temp.who('e5'), '{}') $$, '42501', null, 'a member does not read them there');
select throws_ok($$ select ops.days_list(pg_temp.who('e4'), '{"generation":400}') $$, 'P0002', 'OPS_NOT_FOUND', 'nor anybody those of a generation not known');
select throws_ok($$ update public.official_days set days_after = null where code = 'handover_day' $$, '23514', null,
  'a day that follows another says by how many days');
select throws_ok(x.change, '23514', 'OFFICIAL_DAY_FIXED', 'the names stay as they are: ' || x.change) from (values
  ($$insert into public.official_days (code, label, sort_order) values ('a_day', 'a', 90)$$),
  ($$delete from public.official_days where code = 'handover_day'$$),
  ($$update public.official_days set code = 'another_day' where code = 'handover_day'$$),
  ($$update public.official_days set follows = 'handover_day', days_after = 1 where code = 'recruiting_final_day'$$)) as x (change);

select throws_ok($$ select ops.recruitments_remove(pg_temp.who('e4'), '{"generation":100}') $$, '42501', 'OPS_FORBIDDEN',
  'a round with officers is removed by the president only');
select throws_ok($$ select ops.recruitments_remove(pg_temp.who('e1'), '{"generation":100,"dry_run":true}') $$, 'AK001',
  'OPS_DRY_RUN', 'who sees beforehand what goes with it');
select throws_ok($$ select ops.positions_remove(pg_temp.who('e1'), '{"member":"테스트차기","title":"tech_lead:100"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a position that is not held is not taken away');

-- With a round goes what was given to its generation, and comes back with it.
create temporary table dropped as select ops.recruitments_remove(pg_temp.who('e1'), '{"generation":100}') as answer;
select is(pg_temp.level('e3') || ' ' || pg_temp.level('e4'), 'general general', 'without the round nobody has the next generation''s rights');
select is((select count(*)::int from public.member_access where generation_number = 100), 0, 'nor are they kept');
do $$ begin
  perform ops.history_undo(pg_temp.who('e1'), jsonb_build_object('batch', (select answer ->> 'batch' from dropped)));
end $$;
select is(pg_temp.level('e3') || ' ' || pg_temp.level('e4'), 'presidency tech', 'undoing brings them back');

-- 일반 and 외부 leave nothing of the next term behind.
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
select is(pg_temp.level('e3'), 'presidency', 'undone, they have it again');

insert into access.roots (member_id) values (pg_temp.who('e5'));
create temporary table made as select ops.generations_add(pg_temp.who('e5'), '{"number":100}') as answer;
select is((select answer #>> '{officers,0,member,name}' from made), '테스트차기', 'adding the generation seats its officers');
select is((select count(*)::int from public.member_positions p where p.generation_number = 100 and p.title = '회장'), 1, 'who were kept with the rest all along');
select is(pg_temp.level('e1') || ' ' || pg_temp.level('e3'), 'presidency presidency', 'and both presidents keep their rights until the handover');
do $$ begin
  perform ops.history_undo(pg_temp.who('e5'), jsonb_build_object('batch', (select answer ->> 'batch' from made)));
end $$;
select is((select count(*)::int from public.generations g where g.number = 100), 0, 'undoing takes the generation away');
select is(pg_temp.level('e3'), 'presidency', 'and its officers are the next ones still');

-- A right given by itself goes to the term it is meant for.
create function pg_temp.terms(p_member text) returns integer[] language sql as $$
  select array_agg(a.generation_number order by a.generation_number) from public.member_access a
  where a.member_id = pg_temp.who(p_member) and a.generation_number is not null
$$;
create function pg_temp.give(p_name text, p_level text) returns jsonb language sql as $$
  select ops.access_set(pg_temp.who('e1'), jsonb_build_object('members', p_name, 'level', p_level))
$$;
delete from public.member_positions where member_id in (pg_temp.who('e4'), pg_temp.who('e5'));
delete from public.member_access where member_id in (pg_temp.who('e4'), pg_temp.who('e5')) and generation_number is not null;
delete from access.roots where true;
insert into public.member_positions (member_id, generation_number, title) values (pg_temp.who('e4'), 100, '기술학술부장');
select is(pg_temp.give('테스트위임', 'tech') #>> '{members,0,term}', '100기', 'the next 기술학술부장''s right is of the next generation''s term');
select is(pg_temp.terms('e4'), array[100], 'and of no other');
select is(pg_temp.give('테스트회원', 'tech') #>> '{members,0,term}', '99기', 'without a position it is of the generation in office');
update public.member_access set generation_number = 99 where member_id = pg_temp.who('e4') and generation_number = 100;
select is((select array_agg(c.said) from ops.member_conflicts(array[pg_temp.who('e4')]) c),
  array['100기 기술학술부장 직책에 맞는 권한이 100기에 배정되지 않아 100기의 권한 전환일부터 적용되지 않습니다.'],
  'one that would end on the handover day is told');
do $$ begin perform pg_temp.give('테스트위임', 'tech'); end $$;
select is(pg_temp.terms('e4'), array[99, 100], 'giving it again puts that right');
select is((select count(*)::int from ops.member_conflicts(array[pg_temp.who('e4')])), 0, 'and nothing is left to tell');
do $$ begin perform pg_temp.give('테스트위임', 'general'); end $$;
select is(pg_temp.terms('e4'), null, '일반 leaves none of it');

-- A round deleted before its generation is on the roster takes the term with it.
delete from public.recruitments where generation_number = 100;
select is((select count(*)::int from public.member_positions where generation_number = 100), 0, 'without the round there are no officers of it');
select is((select count(*)::int from public.member_access where generation_number = 100), 0, 'nor rights');

select * from finish();
rollback;
