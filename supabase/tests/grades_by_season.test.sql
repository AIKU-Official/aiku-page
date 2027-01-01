-- Grades change on the day a season starts (20270101000090_grades_by_season.sql), not when the
-- next generation is added. Run with `pnpm db:test`. One transaction, rolled back, with
-- made-up members in made-up generations; 99기 joined in the season of today.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(25);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.grades() returns text language sql as $$
  select string_agg(m.grade, ' ' order by m.id) from public.members m where m.name like '테스트%'
$$;
create function pg_temp.names(p_list jsonb) returns text language sql as $$
  select string_agg(x ->> 'name', ', ' order by x ->> 'name') from jsonb_array_elements(p_list) x where x ->> 'name' like '테스트%'
$$;
create function pg_temp.op(p_name text, p_args jsonb) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  execute format('select ops.%I($1, $2)', p_name) into answer using pg_temp.who('a1'), p_args;
  return answer;
end $$;

insert into public.seasons (name) select unnest(array['98-겨울', '98-1']) on conflict do nothing;
insert into public.generations (name) values ('97기'), ('98기');
insert into public.generations (name, season_id) values ('99기', public.season_for_date(ops.today(), true));
insert into public.members (id, generation_id, name, grade, grade_pinned)
select pg_temp.who(x.id), g.id, x.name, x.grade, x.pinned
from (values ('a1', '99기', '테스트루트', 'junior', false), ('a2', '99기', '테스트신입', 'junior', false),
             ('a3', '99기', '테스트고정', 'junior', true), ('a4', '98기', '테스트선배', 'senior', false),
             ('a5', '98기', '테스트활동', 'active_ob', false), ('a6', '97기', '테스트명예', 'ob', false)) as x (id, generation, name, grade, pinned)
join public.generations g on g.name = x.generation;
delete from access.roots where true;
insert into access.roots (member_id) values (pg_temp.who('a1'));

-- The rule.
select is((select string_agg(public.settled_grade(g, a, false), ' ' order by a, g) from unnest(array['junior', 'senior', 'active_ob', 'ob']) g, unnest(array[-1, 0, 1, 2]) a),
  'active_ob junior ob senior active_ob junior ob senior active_ob senior ob senior active_ob ob ob ob', 'one rule by how far behind the newest');
select is(public.generation_on(ops.today()), 99, 'the newest generation is the one whose season has started');
select is(pg_temp.op('positions_list', '{}') ->> 'newest_number', '99', 'which the editors are told');
select is(pg_temp.grades(), 'junior junior junior senior active_ob ob', 'everybody has the grade of today');

-- Added before its season: nobody's grade changes, and who will is told with the day.
create temporary table added as select ops.generations_add(pg_temp.who('a1'), '{"number":100}') as answer;
update public.generations set season_id = (select id from public.seasons where name = '98-겨울') where name = '100기';
select is(pg_temp.grades(), 'junior junior junior senior active_ob ob', 'the next generation added early changes nobody');
select is((select pg_temp.names(answer -> 'promoted_to_senior') || ' / ' || pg_temp.names(answer -> 'retired_to_ob') from added),
  '테스트루트, 테스트신입 / 테스트선배', 'the answer names whose grade will');
select ok((select (answer #>> '{generation,season_start_day}')::date > ops.today() from added), 'and from which day');
select is((select string_agg(coalesce(public.grade_on(m, ops.today()), '-'), ' ' order by m.id) from public.members m where m.name like '테스트%'),
  pg_temp.grades(), 'attendance and points go by the very same grades today');
select is((select string_agg(public.grade_on(m, '2098-02-01'), ' ' order by m.id) from public.members m where m.name like '테스트%'),
  'senior senior junior ob active_ob ob', 'and by the next ones from its season on');
select is((select count(*)::int from ops.member_conflicts(array[pg_temp.who('a2'), pg_temp.who('a4')])), 0, 'so nobody is said to have a wrong grade');
select is(pg_temp.op('members_add', '{"names":"테스트구십","generation":100}') ->> 'count', '1', 'its members may be added too');
select is((select m.grade from public.members m where m.name = '테스트구십'), 'junior', 'as 주니어');
delete from public.members where name = '테스트구십';
select is((select public.grade_on(m, '1990-01-01') from public.members m where m.name = '테스트신입'), null, 'nobody has a grade before they joined');

-- The day comes by itself: what the trigger would do at once is left to the clock here.
select is((select count(*)::int from cron.job where jobname = 'settle-grades' and active), 1, 'the database looks every hour');
do $$ begin perform public.settle_grades_by_clock(); end $$;
select is((select count(*)::int from public.admin_change_batches where summary like '%등급 자동 변경%' and created_at = now()), 0, 'and keeps no entry while nothing changes');
alter table public.generations disable trigger generations_settle_grades;
update public.generations set season_id = public.season_for_date(ops.today(), true) where name = '100기';
alter table public.generations enable trigger generations_settle_grades;
do $$ begin perform public.settle_grades_by_clock(); end $$;
select is(pg_temp.grades(), 'senior senior junior ob active_ob ob', 'on the day 주니어 become 시니어 and 시니어 OB, but for who is pinned or 활동 OB');
select is(public.member_access_level(pg_temp.who('a4')), 'external', 'and the right of an OB is 외부');
select is((select b.member_id is null from public.admin_change_batches b where b.summary like '%시즌 시작에 따른 등급 자동 변경: %명' and b.created_at = now()), true,
  'an entry of the change history, by nobody');
do $$ begin perform public.settle_grades_by_clock(); end $$;
select is((select count(*)::int from public.admin_change_batches where summary like '%등급 자동 변경%' and created_at = now()), 1, 'once');

-- A grade given by hand against the rule stays, pinned.
select is(pg_temp.op('members_update', '{"members":"테스트신입","set_grade":"junior"}') #> '{changed,0,after}',
  '{"grade": "junior", "grade_pinned": true}'::jsonb, '주니어 a generation behind the newest is pinned');
select is(pg_temp.op('members_update', '{"members":"테스트신입","set_grade_pinned":false}') #> '{changed,0,after}',
  '{"grade": "senior", "grade_pinned": false}'::jsonb, 'and 시니어 again when let go');
select is(pg_temp.op('members_update', '{"members":"테스트활동","set_grade":"ob"}') #> '{changed,0,after}',
  '{"grade": "ob"}'::jsonb, 'a grade the rule leaves alone is not pinned');

-- And undone as any other change.
create temporary table undone as select ops.history_undo(pg_temp.who('a1'), jsonb_build_object('batch',
  (select b.id from public.admin_change_batches b where b.summary like 'members.update:%grade=ob%' and b.created_at = now()))) as answer;
select is((select m.grade from public.members m where m.id = pg_temp.who('a5')), 'active_ob', 'an undo brings a grade back');

select ok(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'), f || ' is not for the public')
from unnest(array['public.settle_grades()', 'public.settle_grades_by_clock()']) f;

select * from finish();
rollback;
