-- Who is active in a season (20261231000140_active_generations.sql): a generation joins
-- every winter and summer, also one that is not on the roster yet. Run with `pnpm db:test`.
-- One transaction, rolled back, with made-up members in made-up generations and seasons.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(17);

insert into public.seasons (name)
select name from unnest(array['97-여름', '97-2', '98-겨울', '98-1', '98-여름']) as name
on conflict do nothing;
-- 99기 joined in 97-여름, the season 98-겨울 is when a 100기 will.
insert into public.generations (name) values ('98기'), ('99기');
update public.generations g set season_id = s.id from public.seasons s where g.name = '99기' and s.name = '97-여름';
insert into public.members (id, generation_id, name, grade, grade_pinned)
select x.id::uuid, g.id, x.name, x.grade, x.pinned
from (values ('00000000-0000-4000-8000-0000000000b1', '99기', '테스트새내기', 'junior', false),
             ('00000000-0000-4000-8000-0000000000b2', '98기', '테스트선배', 'senior', false),
             ('00000000-0000-4000-8000-0000000000b3', '98기', '테스트고정', 'senior', true),
             ('00000000-0000-4000-8000-0000000000b4', '98기', '테스트활동', 'active_ob', true)) as x (id, generation, name, grade, pinned)
join public.generations g on g.name = x.generation;
delete from access.roots where true;
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000b1');

create function pg_temp.grades(p_day date) returns text language sql as $$
  select string_agg(coalesce(public.grade_on(m, p_day), '-'), ' ' order by m.id) from public.members m where m.name like '테스트%'
$$;
create function pg_temp.season(p_name text) returns uuid language sql as $$ select id from public.seasons where name = p_name $$;

select is(public.generation_on('2097-07-10'), 99, 'the newest generation from the season it joined in');
select is(public.generation_on('2097-12-31'), 99, 'and in the term after it');
select is(public.generation_on('2097-06-30'), 98, 'not before');
select is(public.generation_on('2098-01-01'), 100, 'the next one joins in the winter');
select is(public.generation_on('2098-04-01'), 100, 'and is still the newest in the spring');
select is(public.generation_on('2098-07-01'), 101, 'the one after it in the summer');

select is(pg_temp.grades('2097-10-01'), 'junior senior senior active_ob', 'today''s generation keeps the grades it has');
select is(pg_temp.grades('2098-01-10'), 'senior ob senior active_ob',
  'in the next one''s season each is a step on, but for whoever is pinned or 활동 OB');
select is(pg_temp.grades('2098-07-10'), 'ob ob senior active_ob', 'and another in the one after');
select is(public.grade_on(m, '2097-05-01'), null, 'nobody has a grade before they joined')
from public.members m where m.name = '테스트새내기';

select is((select string_agg(g.grade, ' ' order by m.id) from public.grades_in(array[pg_temp.season('98-겨울'), pg_temp.season('98-1')]) g
    join public.members m on m.id = g.member_id where m.name like '테스트%'),
  'senior ob senior active_ob', 'a period to come is counted with the grades of its first day');
select is((select string_agg(g.grade, ' ' order by m.id) from public.grades_in(array[pg_temp.season('97-2')]) g
    join public.members m on m.id = g.member_id where m.name like '테스트%'),
  'junior senior senior active_ob', 'and one with today''s generation with today''s');

-- What follows from it: whom a sheet asks.
insert into public.activity_sessions (id, kind, title, number, held_on) values
  ('00000000-0000-4000-8000-00000000b101', 'seminar', '901회', 901, '2097-10-02'),
  ('00000000-0000-4000-8000-00000000b102', 'seminar', '902회', 902, '2098-01-08'),
  ('00000000-0000-4000-8000-00000000b103', 'momentum', '903회', 903, '2098-01-09'),
  ('00000000-0000-4000-8000-00000000b104', 'juniormomentum', '904회', 904, '2098-01-09');
create function pg_temp.asked(p_session text) returns text language sql as $$
  select coalesce(string_agg(m.name, ', ' order by m.id), '') from ops.attendance_sheet(p_session::uuid) s
  join public.members m on m.id = s.member_id where m.name like '테스트%'
$$;
select is(pg_temp.asked('00000000-0000-4000-8000-00000000b101'), '테스트새내기, 테스트선배, 테스트고정', 'this season''s two generations');
select is(pg_temp.asked('00000000-0000-4000-8000-00000000b102'), '테스트새내기, 테스트고정', 'next season without the oldest of them');
select is(pg_temp.asked('00000000-0000-4000-8000-00000000b103'), '테스트새내기, 테스트고정', 'who are its 시니어');
select is(pg_temp.asked('00000000-0000-4000-8000-00000000b104'), '', 'its 주니어 are not on the roster yet');

select ok(not has_function_privilege(r, 'public.grades_in(uuid[])', 'EXECUTE'), r || ' may not ask for the grades')
from unnest(array['anon']) as r;

select * from finish();
rollback;
