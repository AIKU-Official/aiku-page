-- The members of the departments, and officers kept back until their generation's
-- shared_rights_day (20270101000040_official_days.sql). Run with `pnpm db:test`.
-- One transaction, rolled back, with made-up members in 99기, which recruits 100기.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(12);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select pg_temp.who(x.id), g.id, x.name, 'junior'
from (values ('d1', '테스트회장'), ('d2', '테스트부원가'), ('d3', '테스트부원나'), ('d4', '테스트차기회장'),
             ('d5', '테스트차기부원'), ('d6', '테스트일반')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_number, title)
select pg_temp.who('d1'), g.number, '회장' from public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);
-- Its round opens in two days.
insert into public.recruitments (generation_number, recruiting_start_day, recruiting_close_day, recruiting_final_day, apply_url)
values (100, ops.today() + 2, ops.today() + 10, ops.today() + 14, 'https://example.com/100');

select is(ops.positions_set(pg_temp.who('d1'), '{"member":"테스트부원가","title":"planning_member"}') ->> 'title', '기획집행부원',
  'a member of a department is named in English in a command');
select is(ops.positions_set(pg_temp.who('d1'), '{"member":"테스트부원나","title":"planning_member"}') -> 'replaced', '[]'::jsonb,
  'a second one replaces nobody');
select is((select count(*)::int from jsonb_array_elements(ops.positions_list(pg_temp.who('d1'), '{}') -> 'positions') p
  where p ->> 'title' = '기획집행부원'), 2, 'and the chart has both');
select is(public.member_access_level(pg_temp.who('d2')), 'general', 'who have a member''s rights');
select is(jsonb_array_length(ops.positions_set(pg_temp.who('d1'),
    '{"member":"테스트일반","title":"planning_member","keep_others":false,"dry_run":false}') -> 'replaced'), 2,
  'unless the others are to go');
select is(ops.positions_remove(pg_temp.who('d1'), '{"member":"테스트일반","title":"planning_member"}') -> 'removed',
  '["기획집행부원"]'::jsonb, 'and one is taken off');
do $$ begin
  perform ops.positions_set(pg_temp.who('d1'), '{"member":"테스트부원가","title":"tech_member"}');
  perform ops.positions_set(pg_temp.who('d1'), '{"member":"테스트차기회장","title":"president:100"}');
  perform ops.positions_set(pg_temp.who('d1'), '{"member":"테스트차기부원","title":"finance_member:100"}');
  perform ops.generations_add(pg_temp.who('d1'), '{"number":100}');
end $$;

-- 100기 is on the roster; its shared_rights_day is in two days.
select is((select array_agg(p.title order by p.title) from public.member_positions p
  join public.generations g on g.number = p.generation_number where g.name = '100기'), array['재정총무부원', '회장'],
  'the next generation''s officers and department members get their rows with it');
select is((select count(*)::int from public.public_positions s where s.member_id in (pg_temp.who('d1'), pg_temp.who('d2'), pg_temp.who('d4'))),
  1, 'the site shows the officers in office alone before that day');

set local role anon;
select is((select array_agg(title) from public.member_positions where member_id in
  (pg_temp.who('d1'), pg_temp.who('d2'), pg_temp.who('d4'), pg_temp.who('d5'))), array['회장'],
  'the public reads no more from the table');
select throws_ok('insert into public.public_positions (title) values (''회장'')', '55000', null, 'and writes nothing through the view');
reset role;

-- The day comes.
do $$ begin
  perform ops.recruitments_update(pg_temp.who('d1'), jsonb_build_object('generation', 100, 'recruiting_start_day', ops.today()));
end $$;
set local role anon;
select is((select array_agg(title) from public.public_positions where member_id = pg_temp.who('d4')), array['회장'],
  'from it the next ones are public too');
select is((select count(*)::int from public.public_positions where member_id = pg_temp.who('d5')), 0,
  'and the members of departments still not');

select * from finish();
rollback;
