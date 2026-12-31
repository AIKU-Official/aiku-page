-- The day the rights of a term pass to the next generation (20261231000080_handover.sql,
-- 20261231000120_access_rights.sql), and what naming someone to a position gives them.
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in a
-- made-up generation (99기) that recruits 100기, whose season's start is moved past.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(57);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.level(p_member text) returns text language sql as $$
  select public.member_access_level(pg_temp.who(p_member))
$$;
-- 99기's first season holds the day so many months ago, so 100기's is six months on.
create function pg_temp.joined(p_months integer) returns void language sql as $$
  update public.generations set season_id = public.season_for_date(
    ((now() at time zone 'Asia/Seoul')::date - make_interval(months => p_months))::date, true)
  where name = '99기'
$$;

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select pg_temp.who(x.id), g.id, x.name, 'junior'
from (values ('e1', '테스트회장'), ('e2', '테스트기학'), ('e3', '테스트차기회장'), ('e4', '테스트위임'),
             ('e5', '테스트루트'), ('e6', '테스트기획'), ('e7', '테스트차기기획')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_id, title)
select pg_temp.who(x.id), g.id, x.title
from (values ('e1', '회장'), ('e2', '기술학술부장'), ('e6', '기획집행부장')) as x (id, title)
cross join public.generations g where g.name = '99기';
insert into public.member_access (member_id, generation_number, level)
values (pg_temp.who('e1'), 99, 'presidency'), (pg_temp.who('e2'), 99, 'tech');
delete from access.roots where true;
insert into access.roots (member_id) values (pg_temp.who('e5'));
insert into public.recruitments (generation_number, opens_on, closes_on, apply_url)
values (100, '2098-12-01', '2099-01-03', 'https://example.com/100');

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
  perform ops.access_set(pg_temp.who('e5'), '{"members":"테스트위임","level":"recruiting"}');
  perform pg_temp.name_to('set', '테스트위임', 'planning_lead');
  perform pg_temp.name_to('remove', '테스트위임', 'planning_lead');
end $$;
select is(pg_temp.level('e4'), 'recruiting', 'a position without a right leaves the one given apart');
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
do $$ begin perform ops.positions_set(pg_temp.who('e5'), '{"member":"테스트위임","title":"president","generation":97}'); end $$;
select is(pg_temp.level('e4'), 'general', 'a position of the past gives nothing');

-- Before the season.
select pg_temp.joined(0);
select is(public.generation_in_office(), 99, 'before the next season the present generation is in office');
do $$ begin
  perform ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기회장","title":"president","generation":100}');
  perform ops.positions_set(pg_temp.who('e1'), '{"member":"테스트차기기획","title":"planning_lead","generation":100}');
  perform ops.access_set(pg_temp.who('e1'), '{"members":"테스트위임","level":"presidency"}');
end $$;
select is(pg_temp.level('e1'), 'presidency', 'its president has their rights');
select is(pg_temp.level('e3'), 'recruiting', 'the next one those of the recruiting');
select is(pg_temp.level('e7'), 'general', 'and the next head of another department none');
select is(pg_temp.level('e4'), 'presidency', 'a grant counts');
select is(ops.positions_list(pg_temp.who('e1'), '{}') ->> 'next_generation', '100기', 'positions.list names the next one');
select ok((ops.positions_list(pg_temp.who('e1'), '{"generation":100}') ->> 'starts_on')::date > ops.today(),
  'and the day it takes over');
select is(ops.access_list(pg_temp.who('e1'), '{}') ->> 'handover_on',
  ops.positions_list(pg_temp.who('e1'), '{"generation":100}') ->> 'starts_on', 'which access.list says too');

-- Added before the season: nobody's rights end by it.
create temporary table early as select ops.generations_add(pg_temp.who('e1'), '{"number":100}') as answer;
select is((select answer -> 'access_ended' from early), '[]'::jsonb,
  'the president adds the next generation early and nobody''s rights end');
select is((select answer ->> 'in_office' from early), 'false', 'it is not in office yet');
select is(pg_temp.level('e1'), 'presidency', 'the president keeps theirs');
select is(pg_temp.level('e3'), 'recruiting', 'and the next one waits');
select is((select x ->> 'name' from jsonb_array_elements(ops.members_roster(pg_temp.who('e1'), '{"generation":99}') -> 'members') x
  where x ->> 'title' = '회장'), '테스트회장', 'the roster''s titles are those in office');
do $$ begin
  perform ops.history_undo(pg_temp.who('e1'), jsonb_build_object('batch', (select answer ->> 'batch' from early)));
end $$;

-- The society's own day (20261231000090_handover_day.sql).
select throws_ok($$ select ops.generations_handover(pg_temp.who('e3'), '{"day":"2027-01-09"}') $$, '42501', null,
  'the next president cannot bring their rights forward');
select throws_ok($$ select ops.generations_handover(pg_temp.who('e1'), '{"generation":101,"day":"2027-01-09"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a day is set for the next generation only');
select throws_ok($$ select ops.generations_handover(pg_temp.who('e1'), '{}') $$, '22023', 'OPS_INVALID_ARGS', 'and has to be named');
select is(ops.generations_handover(pg_temp.who('e1'), jsonb_build_object('day', ops.today() + 1)) ->> 'in_office', 'false',
  'the day before, nothing passes');
select is(ops.positions_list(pg_temp.who('e1'), '{"generation":100}') ->> 'starts_on', (ops.today() + 1)::text,
  'positions.list says the day chosen');
create temporary table passed as
  select ops.generations_handover(pg_temp.who('e1'), jsonb_build_object('day', ops.today())) as answer;
select is((select answer #>> '{your_access,after}' from passed), 'recruiting', 'on the day the rights pass, and the answer says so');
select is(pg_temp.level('e3'), 'presidency', 'to the next president');
select is((select answer -> 'warnings' from passed), null, 'with nothing to warn about, someone being there to have them');
do $$ begin
  perform ops.history_undo(pg_temp.who('e3'), jsonb_build_object('batch', (select answer ->> 'batch' from passed)));
  perform ops.generations_handover(pg_temp.who('e1'), '{"day":""}');
end $$;
select is((select count(*)::int from public.generation_handovers where generation_number = 100), 0,
  'undone and emptied, the season''s first day counts again');
select is(pg_temp.level('e1'), 'presidency', 'and the present president has their rights');

-- A day set for a generation nobody is named for.
create function pg_temp.handing_over(p_day date) returns text language plpgsql as $$
declare said text;
begin
  delete from public.recruitment_officers where true;
  delete from public.member_access where generation_number = 100;
  perform ops.generations_handover(pg_temp.who('e1'), jsonb_build_object('day', p_day, 'dry_run', true));
exception when sqlstate 'AK001' then
  get stacked diagnostics said = pg_exception_detail;
  return said::jsonb ->> 'warnings';
end;
$$;
select ok(pg_temp.handing_over(ops.today() + 3) like '["100기에 회장단 권한을 가진 학회원이 없습니다. 권한 전환일(%) 전에 positions_set으로 임원을 지정해 주세요. 공석인 직책: 회장, 부회장, %"]',
  'a handover to nobody is warned about, with the positions nobody holds');
select ok(pg_temp.handing_over(ops.today()) like '%이 변경으로 회장단의 권한은 루트만 행사할 수 있게 됩니다.%', 'the more so when it is today');
select is(pg_temp.level('e3'), 'recruiting', 'which a dry run only says');

-- The season has begun while the recruiting still runs.
select pg_temp.joined(12);
select is(public.generation_in_office(), 100, 'on the first day of its season the next generation is in office');
select is(pg_temp.level('e3'), 'presidency', 'its president has the rights without a row of the generation');
select is(pg_temp.level('e1'), 'recruiting', 'the former one only those of the recruiting');
select is(pg_temp.level('e2'), 'recruiting', 'as the former tech officer');
select is(pg_temp.level('e4'), 'recruiting', 'and whoever was given rights');
select is(pg_temp.level('e6'), 'general', 'the former head of another department none');
select throws_ok($$ select ops.positions_list(pg_temp.who('e1'), '{}') $$, '42501', null, 'the former president reads no positions');
select is(ops.positions_list(pg_temp.who('e3'), '{}') ->> 'generation', '100기', 'positions.list is about the new one');
select is(ops.positions_set(pg_temp.who('e3'), '{"member":"테스트기학","title":"tech_lead"}') ->> 'generation', '100기',
  'whose president names its officers');
select is(pg_temp.level('e2'), 'tech', 'who have their rights at once');
do $$ begin perform ops.access_set(pg_temp.who('e3'), '{"members":"테스트위임","level":"tech"}'); end $$;
select is(pg_temp.level('e4'), 'tech', 'and gives rights for the new generation');
select throws_ok($$ select ops.recruitments_remove(pg_temp.who('e3'), '{"generation":100}') $$, '22023', 'OPS_INVALID_ARGS',
  'its round, by which alone it is known, cannot be removed');

-- And once its members have joined.
do $$ begin perform ops.generations_add(pg_temp.who('e3'), '{"number":100}'); end $$;
select is(pg_temp.level('e3'), 'presidency', 'the president stays one when the generation is added');
select is(pg_temp.level('e4'), 'tech', 'a grant stays too');
select is(pg_temp.level('e1'), 'general', 'and the former president is 일반');
select is(pg_temp.level('e6'), 'general', 'as everyone of the last term');

set local role anon;
select ok(exists (select 1 from public.member_positions where title = '기획집행부장'),
  'the public reads the heads of departments, as Members shows them');
select throws_ok('select 1 from public.recruitment_officers', '42501', null, 'but not who is named for the next generation');

select * from finish();
rollback;
