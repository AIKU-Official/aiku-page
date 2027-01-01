-- When the rights of a term begin, are shared and pass (20270101000040_official_days.sql), and
-- what naming someone to a position gives them. Run with `pnpm db:test`. One transaction,
-- rolled back, with made-up members in a made-up generation (99기) that recruits 100기, whose
-- round is moved past today.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(66);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.level(p_member text) returns text language sql as $$
  select public.member_access_level(pg_temp.who(p_member))
$$;
-- What a write answers, and with p_dry what it would answer without keeping it.
create function pg_temp.round(p_actor text, p_args jsonb, p_dry boolean default false) returns jsonb language plpgsql as $$
declare said text;
begin
  return ops.recruitments_update(pg_temp.who(p_actor), '{"generation":100}' || p_args || jsonb_build_object('dry_run', p_dry));
exception when sqlstate 'AK001' then
  get stacked diagnostics said = pg_exception_detail;
  return said::jsonb;
end $$;
-- The round's three days, so many days from today.
create function pg_temp.days(p_start integer, p_close integer, p_final integer) returns jsonb language sql as $$
  select jsonb_build_object('recruiting_start_day', ops.today() + p_start, 'recruiting_close_day', ops.today() + p_close,
    'recruiting_final_day', coalesce((ops.today() + p_final)::text, ''))
$$;

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select pg_temp.who(x.id), g.id, x.name, 'junior'
from (values ('e1', '테스트회장'), ('e2', '테스트기학'), ('e3', '테스트차기회장'), ('e4', '테스트위임'),
             ('e5', '테스트루트'), ('e6', '테스트기획'), ('e7', '테스트차기기획'), ('e8', '테스트차기기학')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_id, title)
select pg_temp.who(x.id), g.id, x.title
from (values ('e1', '회장'), ('e2', '기술학술부장'), ('e6', '기획집행부장')) as x (id, title)
cross join public.generations g where g.name = '99기';
insert into public.member_access (member_id, generation_number, level)
values (pg_temp.who('e1'), 99, 'presidency'), (pg_temp.who('e2'), 99, 'tech');
delete from access.roots where true;
insert into access.roots (member_id) values (pg_temp.who('e5'));
insert into public.recruitments (generation_number, recruiting_start_day, recruiting_close_day, recruiting_final_day, apply_url)
values (100, ops.today() + 10, ops.today() + 20, ops.today() + 25, 'https://example.com/100');

select is(pg_temp.level('e6'), 'general', 'the lead of another department is 일반');
select is(ops.positions_set(pg_temp.who('e1'), '{"member":"테스트기획","title":"planning_lead"}') ->> 'already_held', 'true',
  'and their title is written in English in a command');

-- Naming someone gives the right that goes with the position, for that generation.
create function pg_temp.name_to(p_verb text, p_member text, p_title text) returns jsonb language plpgsql as $$
declare args jsonb := jsonb_build_object('member', p_member, 'title', p_title);
begin
  return case p_verb when 'set' then ops.positions_set(pg_temp.who('e5'), args || '{"keep_others":true}')
    else ops.positions_remove(pg_temp.who('e5'), args) end;
end $$;
select is(pg_temp.name_to('set', '테스트위임', 'vice_president') ->> 'access', 'presidency', 'positions.set says which right it gives');
select is((select a.level || a.generation_number from public.member_access a where a.member_id = pg_temp.who('e4')
  and a.generation_number is not null), 'presidency99', 'and gives it for that generation');
do $$ begin perform pg_temp.name_to('set', '테스트위임', 'tech_lead'); end $$;
select is(pg_temp.level('e4'), 'presidency', 'a lower position beside it takes nothing away');
do $$ begin perform pg_temp.name_to('remove', '테스트위임', 'vice_president'); end $$;
select is(pg_temp.level('e4'), 'tech', 'with one of the two gone the other''s right is left');
do $$ begin perform pg_temp.name_to('remove', '테스트위임', 'tech_lead'); end $$;
select is(pg_temp.level('e4'), 'general', 'and with the last one none');
do $$ begin
  perform pg_temp.name_to('set', '테스트위임', 'president');
  perform pg_temp.name_to('set', '테스트위임', 'vice_president');
  perform pg_temp.name_to('remove', '테스트위임', 'president');
end $$;
select is(pg_temp.level('e4'), 'presidency', 'a second position with the same right keeps it');
do $$ begin
  perform pg_temp.name_to('remove', '테스트위임', 'vice_president');
  perform ops.access_set(pg_temp.who('e5'), '{"members":"테스트위임","level":"tech"}');
  perform pg_temp.name_to('set', '테스트위임', 'planning_lead');
  perform pg_temp.name_to('remove', '테스트위임', 'planning_lead');
end $$;
select is(pg_temp.level('e4'), 'tech', 'a position without a right leaves the one given apart');
do $$ begin
  perform pg_temp.name_to('set', '테스트위임', 'tech_lead');
  perform ops.access_set(pg_temp.who('e5'), '{"members":"테스트위임","level":"presidency"}');
  perform pg_temp.name_to('remove', '테스트위임', 'tech_lead');
end $$;
select is(pg_temp.level('e4'), 'presidency', 'as does losing one whose right was another');
do $$ begin
  perform ops.access_set(pg_temp.who('e5'), '{"members":"테스트위임","level":"general"}');
  perform ops.positions_set(pg_temp.who('e5'), '{"member":"테스트위임","title":"tech_lead"}');
end $$;
select is(pg_temp.level('e2'), 'general', 'whoever is replaced loses the right with the position');
do $$ begin perform ops.positions_set(pg_temp.who('e5'), '{"member":"테스트기학","title":"tech_lead"}'); end $$;
select is(array[pg_temp.level('e2'), pg_temp.level('e4')], array['tech', 'general'], 'and has it again when named again');
insert into public.generations (name) values ('97기');
do $$ begin perform ops.positions_set(pg_temp.who('e5'), '{"member":"테스트위임","title":"president:97"}'); end $$;
select is(pg_temp.level('e4'), 'general', 'a position of the past gives nothing');

-- Before shared_rights_day.
select is(public.generation_in_office(), 99, 'before the handover the present generation is in office');
do $$ begin
  perform ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기회장","title":"president:100"}');
  perform ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기기학","title":"tech_lead:100"}');
  perform ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기기획","title":"planning_lead:100"}');
  perform ops.access_set(pg_temp.who('e1'), '{"members":"테스트위임","level":"presidency"}');
end $$;
-- 회장, 기술학술부장, and the one given 회장단; then the next 회장, 기술학술부장 and 기획집행부장.
create function pg_temp.levels() returns text language sql as $$
  select string_agg(pg_temp.level(m), ' ' order by n) from unnest(array['e1', 'e2', 'e4', 'e3', 'e8', 'e7']) with ordinality as x (m, n)
$$;
select is(pg_temp.levels(), 'presidency tech presidency general general general', 'before recruiting starts the next officers are 일반');
select is((select m ->> 'next_level' from jsonb_array_elements(ops.access_list(pg_temp.who('e1'), '{"all":true}') -> 'members') m
  where m ->> 'name' = '테스트차기회장'), 'presidency', 'access.list says what they are given beforehand');
select is((select jsonb_build_array(a -> 'generation', a -> 'next_generation', a -> 'shared_rights_day', a -> 'handover_day')
    from ops.access_list(pg_temp.who('e1'), '{}') a),
  jsonb_build_array('99기', '100기', ops.today() + 10, ops.today() + 26), 'and the two days, worked out of the round');
select is((select jsonb_build_array(p -> 'shared_rights_day', p -> 'handover_day') from ops.positions_list(pg_temp.who('e1'), '{"generation":100}') p),
  jsonb_build_array(ops.today() + 10, ops.today() + 26), 'as positions.list does');

-- 기술학술부장 write the days, but not one that changes anybody's right today.
select is(pg_temp.round('e2', pg_temp.days(5, 21, 27)) -> 'warnings',
  jsonb_build_array(format('100기의 권한 전환일이 변경됩니다 (%s → %s).', ops.today() + 26, ops.today() + 28)),
  '기술학술부장 move the days to come, and are told that the handover moves');
select throws_ok($$ select pg_temp.round('e2', pg_temp.days(0, 21, 27)) $$, '42501', 'OPS_FORBIDDEN', 'not to today, which would give rights');
select is(pg_temp.levels(), 'presidency tech presidency general general general', 'and nothing is kept of it');

-- From shared_rights_day both have theirs.
create temporary table begun as select pg_temp.round('e1', pg_temp.days(0, 21, 27)) as answer;
select is(pg_temp.levels(), 'presidency tech presidency presidency tech general',
  'from recruiting_start_day the officers of both generations have their rights');
select is((select answer -> 'warnings' from begun),
  '["테스트차기기학: 권한이 변경됩니다 (일반 → 기술학술부장).", "테스트차기회장: 권한이 변경됩니다 (일반 → 회장단)."]'::jsonb,
  'the save says whose rights it changed');
select is(public.generation_in_office(), 99, 'the present generation stays in office');
select ok(ops.actor_can(pg_temp.who('e3'), c), 'the next 회장: ' || c) from unnest(array['members:write', 'access:write', 'points:read', 'recruitments:write']) c;
select is((select string_agg((m ->> 'name') || ' ' || (m ->> 'term'), ', ') from jsonb_array_elements(
    ops.access_list(pg_temp.who('e3'), '{"level":"presidency"}') -> 'members') m),
  '테스트위임 99기, 테스트차기회장 100기, 테스트회장 99기', 'access.list says by which term each has it');
select is((select string_agg(s.generation || ' ' || s.title, ', ') from public.public_positions s where s.member_id = pg_temp.who('e3')), '100기 회장',
  'and the site names them from that day, before their generation is on the roster');
set local role anon;
select is((select string_agg(s.generation || ' ' || s.title, ', ') from public.public_positions s where s.member_id = pg_temp.who('e3')), '100기 회장',
  'to everyone');
reset role;
select is(ops.access_set(pg_temp.who('e1'), '{"members":"테스트차기회장","level":"tech"}') #>> '{members,0,term}', '100기',
  'another right for one of them stays in their term');
select is(pg_temp.level('e3'), 'tech', 'and is theirs at once');
do $$ begin perform ops.access_set(pg_temp.who('e1'), '{"members":"테스트차기회장","level":"presidency"}'); end $$;

-- Its last day, and the day after.
do $$ begin perform pg_temp.round('e1', pg_temp.days(-20, -5, 0)); end $$;
select is(pg_temp.levels(), 'presidency tech presidency presidency tech general', 'on recruiting_final_day both still have them');
select is((select d ->> 'day' from jsonb_array_elements(ops.days_list(pg_temp.who('e2'), '{}') -> 'days') d where d ->> 'code' = 'handover_day'),
  (ops.today() + 1)::text, 'and handover_day is the day after');
select throws_ok($$ select pg_temp.round('e8', pg_temp.days(-20, -5, -1)) $$, '42501', 'OPS_FORBIDDEN', 'the next 기술학술부장 does not bring it forward');
select ok(pg_temp.round('e1', pg_temp.days(-20, -5, -1), true) -> 'warnings' ? '테스트위임, 테스트회장: 권한이 변경됩니다 (회장단 → 일반).',
  'a dry run says whose rights would end');
select is(pg_temp.level('e1'), 'presidency', 'and ends none');
create temporary table passed as select pg_temp.round('e1', pg_temp.days(-20, -5, -1)) as answer;
select is(pg_temp.levels(), 'general general general presidency tech general', 'from handover_day the next generation''s alone');
select is((select answer -> 'your_access' from passed), '{"before": "presidency", "after": "general"}'::jsonb, 'which the answer says to whom it concerns');
select is(public.generation_in_office(), 100, 'its generation is in office, without a row yet');
select is(ops.positions_list(pg_temp.who('e3'), '{}') ->> 'generation', '100기', 'positions.list is about it');
select is(public.member_titles(pg_temp.who('e3')) || public.member_titles(pg_temp.who('e1')), array['100기 회장'],
  'president:100 is the president of today, without anybody naming them');
select is(ops.positions_set(pg_temp.who('e3'), '{"member":"테스트차기회장","title":"president"}') -> 'code', '"president:100"'::jsonb,
  'whom president alone now means');
select throws_ok($$ select ops.positions_set(pg_temp.who('e3'), '{"member":"테스트기학","title":"president:101"}') $$, 'P0002', 'OPS_NOT_FOUND',
  'the next one is not known until the next round');
select throws_ok($$ select ops.positions_list(pg_temp.who('e1'), '{}') $$, '42501', null, 'and not for the former 회장');
select is(ops.positions_set(pg_temp.who('e3'), '{"member":"테스트기학","title":"vice_president"}') ->> 'generation', '100기',
  'the new 회장 names its officers');
select is(pg_temp.level('e2'), 'presidency', 'who have their rights at once');
select throws_ok($$ select ops.recruitments_remove(pg_temp.who('e3'), '{"generation":100}') $$, '22023', 'OPS_INVALID_ARGS',
  'its round, by whose days it is in office, cannot be removed');
do $$ begin
  perform ops.positions_remove(pg_temp.who('e3'), '{"member":"테스트기학"}');
  perform ops.history_undo(pg_temp.who('e3'), jsonb_build_object('batch', (select answer ->> 'batch' from passed)));
end $$;
select is(pg_temp.levels(), 'presidency tech presidency presidency tech general', 'undone, both have their rights again');

-- Without a final day nothing passes.
create temporary table undecided as select pg_temp.round('e1', pg_temp.days(-20, -5, null)) as answer;
select is((select answer -> 'warnings' from undecided),
  '["최종합격자 발표일(recruiting_final_day)을 지정하지 않으면 100기로 권한이 전환되지 않습니다."]'::jsonb, 'a round without its final day is warned about');
select is((select answer #> '{round,handover_day}' from undecided), 'null'::jsonb, 'it has no handover day');
select is(pg_temp.levels(), 'presidency tech presidency presidency tech general', 'and both generations keep their rights');

-- A handover to nobody.
create function pg_temp.to_nobody() returns text language plpgsql as $$
declare said text;
begin
  delete from public.member_access where generation_number = 100;
  said := pg_temp.round('e1', pg_temp.days(-20, -5, -1), true) ->> 'warnings';
  raise exception using errcode = 'AK002', detail = said;
exception when sqlstate 'AK002' then
  get stacked diagnostics said = pg_exception_detail;
  return said;
end $$;
select ok(pg_temp.to_nobody() like '%100기에 회장단 권한을 가진 학회원이 없어 회장단의 권한은 루트만 행사할 수 있게 됩니다.%',
  'a handover to nobody is warned about');

-- The rule is data: another number of days moves the day, and with it the rights.
do $$ begin perform pg_temp.round('e1', pg_temp.days(-20, -5, -1)); end $$;
update public.official_days set days_after = 3 where code = 'handover_day';
select is((select t.handover_day from public.generation_terms() t where t.number = 100), ops.today() + 2, 'a changed rule moves the handover');
select is(pg_temp.level('e1'), 'presidency', 'and the rights with it');
update public.official_days set days_after = 1 where code = 'handover_day';
do $$ begin perform pg_temp.round('e5', pg_temp.days(-20, -5, 3)); end $$;

-- What was entered before the days were worked out is not undone any more.
do $$ begin
  insert into public.admin_change_batches (id, member_id, summary) values (pg_temp.who('ff'), pg_temp.who('e5'), 'generations.handover: 100기');
  insert into public.admin_change_log (batch_id, table_name, op, new_row) values (pg_temp.who('ff'), 'generation_handovers', 'insert', '{}');
end $$;
select throws_ok($$ select ops.history_undo(pg_temp.who('e5'), jsonb_build_object('batch', pg_temp.who('ff'))) $$, '22023', 'OPS_INVALID_ARGS',
  'a change of what is gone is refused in words');

-- The members join: before the handover nobody's rights end by it.
create temporary table early as select ops.generations_add(pg_temp.who('e1'), '{"number":100}') as answer;
select is((select answer #>> '{officers,0,title}' from early), '회장', 'its officers are named');
select is((select jsonb_build_array(answer -> 'access_ended', answer -> 'in_office', answer #> '{generation,handover_day}') from early),
  jsonb_build_array('[]'::jsonb, false, ops.today() + 4), 'the next generation is added early, and waits for its day');
select is(pg_temp.levels(), 'presidency tech presidency presidency tech general', 'nobody''s rights change');
select is((select x ->> 'name' from jsonb_array_elements(ops.members_roster(pg_temp.who('e1'), '{"generation":99}') -> 'members') x
  where x #>> '{positions,0,code}' = 'president:99'), '테스트회장', 'the roster names each position with its generation');
do $$ begin perform pg_temp.round('e1', pg_temp.days(-20, -5, -1)); end $$;
select is(pg_temp.levels(), 'general general general presidency tech general', 'on the day they pass, as without the row');
select is((select s.title from public.public_positions s where s.member_id = pg_temp.who('e3')), '회장', 'and the site shows the new 회장');

set local role anon;
select ok(exists (select 1 from public.member_positions where title = '기획집행부장'),
  'the public reads the leads of departments, as Members shows them');
select throws_ok('select 1 from public.recruitment_officers', '42501', null, 'but not who is named for the next generation');
select throws_ok('select 1 from public.official_days', '42501', null, 'nor the rules of the days');

select * from finish();
rollback;
