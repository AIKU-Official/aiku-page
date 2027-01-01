-- What the audit of the functions put right (20261231000180_audit_fixes.sql) and no other
-- file covers: undoing once time has passed, a rename that would meet a namesake, points by
-- the grade of their own season, and the wording of the refusals. Run with `pnpm db:test`.
-- One transaction, rolled back, with made-up members in made-up generations (98기 to 100기)
-- and seasons (2097, 2098).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(29);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.op(p_name text, p_args jsonb) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  execute format('select ops.%I($1, $2)', p_name) using pg_temp.who('a1'), p_args into answer;
  return answer;
end;
$$;
-- What a refusal says; null when it is none.
create function pg_temp.refusal(p_name text, p_args jsonb) returns text language plpgsql as $$
declare said text;
begin
  perform pg_temp.op(p_name, p_args);
  return null;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  return said;
end;
$$;

update public.seasons set counts_points = true where true;
insert into public.seasons (name) select unnest(array['97-여름', '97-2', '98-겨울', '98-1']);
-- Somebody's season has started already, on an empty database too.
insert into public.generations (name) values ('1기') on conflict do nothing;
insert into public.generations (name, season_id)
select x.name, s.id from (values ('98기', '97-여름'), ('99기', '98-겨울')) as x (name, season)
join public.seasons s on s.name = x.season;
insert into public.members (id, generation_id, name, grade, grade_pinned)
select pg_temp.who(x.id), g.id, x.name, x.grade, x.pinned
from (values ('a1', '99기', '테스트루트', 'junior', false), ('a2', '99기', '테스트회원', 'junior', false),
             ('a3', '98기', '테스트선배', 'senior', false), ('a4', '99기', '테스트고정', 'junior', true)) as x (id, generation, name, grade, pinned)
join public.generations g on g.name = x.generation;
delete from access.roots where true;
insert into access.roots (member_id) values (pg_temp.who('a1'));

-- 테스트회원 on one of each thing that keeps a member's name, 테스트선배 beside them on two.
insert into public.projects (id, season_id, title)
select pg_temp.who('c1'), id, '테스트프로젝트' from public.seasons where name = '98-겨울';
insert into public.project_members (project_id, member_id, name)
select pg_temp.who('c1'), m.id, m.name from public.members m where m.id in (pg_temp.who('a2'), pg_temp.who('a3'));
insert into public.activity_sessions (id, kind, title, held_on)
values (pg_temp.who('d1'), 'seminar', '1회', '2098-01-10');
insert into public.session_talks (id, session_id, title) values (pg_temp.who('e1'), pg_temp.who('d1'), '테스트 발표');
insert into public.session_talk_speakers (talk_id, member_id, name) values (pg_temp.who('e1'), pg_temp.who('a2'), '테스트회원');
insert into public.attendance (session_id, member_id, status) values
  (pg_temp.who('d1'), pg_temp.who('a2'), 'absent'), (pg_temp.who('d1'), pg_temp.who('a3'), 'absent');
insert into public.news (id, kind, title, published_on) values (pg_temp.who('f1'), 'award', '테스트 수상', '2098-01-20');
insert into public.news_members (news_id, member_id, name) values (pg_temp.who('f1'), pg_temp.who('a2'), '테스트회원');
insert into public.aikuthons (id, name, starts_on, edition) values (pg_temp.who('b1'), '테스트톤', '2098-01-15', 9801);
insert into public.aikuthon_awards (id, aikuthon_id, rank) values (pg_temp.who('b2'), pg_temp.who('b1'), 1);
insert into public.aikuthon_award_members (award_id, member_id, name) values
  (pg_temp.who('b2'), pg_temp.who('a2'), '테스트회원'), (pg_temp.who('b2'), null, '테스트손님');
insert into public.aikuthon_organizers (aikuthon_id, member_id, name) values (pg_temp.who('b1'), pg_temp.who('a2'), '테스트회원');

-- ---------------------------------------------------------------------------
-- Undoing a change, once time has passed

-- The tables the changes below touch.
create temp table touched as select unnest(array['seasons', 'generations', 'members', 'member_access', 'projects',
  'project_members', 'activity_sessions', 'session_talk_speakers', 'news_members', 'aikuthon_award_members',
  'aikuthon_organizers', 'attendance']) as name;
-- now() is fixed inside a transaction, so an hour passing is written as every stamp made in
-- it, in the rows and in what the history says of them, moved an hour back.
create function pg_temp.an_hour_passes() returns void language plpgsql as $$
declare
  stamped record;
  stamp constant text := to_jsonb(now()) #>> '{}';
  earlier constant text := to_jsonb(now() - interval '1 hour') #>> '{}';
begin
  set constraints all immediate;
  set constraints all deferred;
  for stamped in
    select c.table_name, c.column_name from information_schema.columns c join touched t on t.name = c.table_name
    where c.table_schema = 'public' and c.data_type = 'timestamp with time zone'
  loop
    execute format('alter table public.%I disable trigger user', stamped.table_name);
    execute format('update public.%1$I set %2$I = %2$I - interval ''1 hour'' where %2$I = now()',
      stamped.table_name, stamped.column_name);
    execute format('alter table public.%I enable trigger user', stamped.table_name);
  end loop;
  update public.admin_change_log l set
    old_row = replace(l.old_row::text, stamp, earlier)::jsonb, new_row = replace(l.new_row::text, stamp, earlier)::jsonb
  where l.batch_id in (select b.id from public.admin_change_batches b where b.created_at = now());
end;
$$;
create function pg_temp.state() returns jsonb language plpgsql as $$
declare
  part jsonb;
  result jsonb := '{}';
  t text;
begin
  for t in select name from touched loop
    execute format('select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from public.%I x', t) into part;
    result := result || jsonb_build_object(t, part);
  end loop;
  return result;
end;
$$;
-- How the rows are after a change that is undone an hour later, or what stopped it.
create function pg_temp.undone(p_name text, p_args jsonb) returns text language plpgsql as $$
declare
  was constant jsonb := pg_temp.state();
  answer jsonb;
begin
  answer := pg_temp.op(p_name, p_args);
  if pg_temp.state() = was then
    return 'nothing was changed';
  end if;
  perform pg_temp.an_hour_passes();
  perform pg_temp.op('history_undo', jsonb_build_object('batch', coalesce(answer ->> 'batch', answer #>> '{results,0,batch}')));
  return case when pg_temp.state() = was then 'as they were' else 'different' end;
exception when others then
  return sqlerrm;
end;
$$;
select pg_temp.an_hour_passes();

select is(pg_temp.undone('members_remove', '{"members":"테스트회원"}'), 'as they were',
  'a removed member comes back with their name on everything they were part of');
select is(pg_temp.undone('members_remove', '{"members":"테스트회원, 테스트선배"}'), 'as they were', 'as do two of one project');
select is(pg_temp.undone('members_update', '{"members":"테스트회원","set_name":"테스트개명"}'), 'as they were',
  'a rename is undone wherever the name stands');
select is(pg_temp.undone('sessions_add', '{"kind":"ot","title":"테스트 OT","dates":["2098-07-05"]}'), 'as they were',
  'an OT that makes its season and then moves it, two writes of one row');
select is(pg_temp.undone('run_steps', '{"steps":[
    {"function":"members_update","args":{"members":"테스트회원","set_department":"수학과"}},
    {"function":"members_update","args":{"members":"테스트회원","set_department":"물리학과"}}]}'), 'as they were',
  'as when two steps of one save change the same member');
select is(pg_temp.undone('generations_add', '{"number":100}'), 'as they were',
  'a generation added is undone with the grades it changed');

-- A name goes on changing between a change and its undoing.
create function pg_temp.names_on(p_project text) returns text language sql as $$
  select string_agg(name, ', ' order by name) from public.project_members where project_id = pg_temp.who(p_project)
$$;
create temp table renamed as select 'left' as step, pg_temp.op('projects_update',
  jsonb_build_object('project', pg_temp.who('c1'), 'remove_members', '테스트회원')) as answer;
insert into renamed select 'renamed', pg_temp.op('members_update', '{"members":"테스트회원","set_name":"테스트개명"}');
do $$ begin perform pg_temp.op('history_undo', jsonb_build_object('batch', (select answer ->> 'batch' from renamed where step = 'left'))); end $$;
select is(pg_temp.names_on('c1'), '테스트개명, 테스트선배', 'who comes back to a project has the name they go by now');
do $$ begin perform pg_temp.op('history_undo', jsonb_build_object('batch', (select answer ->> 'batch' from renamed where step = 'renamed'))); end $$;
select is(pg_temp.names_on('c1'), '테스트선배, 테스트회원', 'and what was added under a name that is undone follows it');

-- ---------------------------------------------------------------------------
-- A rename that would meet a namesake

select is(pg_temp.refusal('members_update', '{"members":"테스트회원","set_name":"테스트선배"}'),
  '변경하면 같은 기록에 같은 이름이 둘이 됩니다: 프로젝트 「테스트프로젝트」. 이름을 다르게 지정해 주세요.',
  'a name someone else of the project has is refused in words');
select is(pg_temp.refusal('members_update', '{"members":"테스트회원","set_name":"테스트손님"}'),
  '변경하면 같은 기록에 같은 이름이 둘이 됩니다: 테스트톤 수상. 이름을 다르게 지정해 주세요.',
  'also where that is a guest of an award');

-- ---------------------------------------------------------------------------
-- A new generation, and the points of the season before it

create temp table answers as select 'next' as step, pg_temp.op('generations_add', '{"number":100}') as answer;
create function pg_temp.names(p_list jsonb) returns text language sql as $$
  select string_agg(x ->> 'name', ', ' order by x ->> 'name') from jsonb_array_elements(p_list) x where x ->> 'name' like '테스트%'
$$;
create function pg_temp.grade(p_member text) returns text language sql as $$
  select grade from public.members where id = pg_temp.who(p_member)
$$;
create function pg_temp.grade_in(p_member text, p_season text) returns text language sql as $$
  select g.grade from public.grades_in(array(select id from public.seasons where name = p_season)) g
  where g.member_id = pg_temp.who(p_member)
$$;
select is((select pg_temp.names(answer -> 'promoted_to_senior') from answers), '테스트루트, 테스트회원',
  'the answer names the 주니어 of the generation before, who become 시니어');
select is((select pg_temp.names(answer -> 'retired_to_ob') from answers), '테스트선배', 'as it does those who become OB');
select is(pg_temp.grade('a2') || ' ' || pg_temp.grade('a3') || ' ' || pg_temp.grade('a4'), 'junior senior junior',
  'from the day its season starts, and nobody before');
select is(pg_temp.grade_in('a2', '98-여름'), 'senior', 'so the season of the new generation finds them 시니어');
select is(pg_temp.grade_in('a2', '98-겨울') || ' ' || pg_temp.grade_in('a3', '98-겨울'), 'junior senior',
  'and the one before it as they were');
select is(pg_temp.refusal('generations_add', '{"number":102}'), '최신 기수는 100기입니다. 101기를 먼저 생성해 주세요.',
  'a number that leaves one out is refused');
insert into answers select 'older', pg_temp.op('generations_add', '{"number":97}');
select is((select pg_temp.names((answer -> 'promoted_to_senior') || (answer -> 'retired_to_ob')) from answers where step = 'older'), null,
  'an older generation added afterwards changes nobody''s grade');

select is(pg_temp.op('points_at_risk', '{"season":"98-winter","within":100}') ->> 'considered', '2',
  'whoever was active in a season is still counted in it');
select is(pg_temp.op('points_summary', '{"member":"테스트선배","season":"98-winter"}') - 'member' - 'entries' - 'threshold',
  '{"ob": false, "period": "98-겨울 · 98-1", "total": -1.0, "at_risk": false}'::jsonb, 'with their points, an OB by now or not');
select is(pg_temp.op('points_summary', '{"member":"테스트선배","season":"98-summer"}') ->> 'ob', 'true',
  'and is an OB in the season they became one');
select is(pg_temp.op('attendance_get', '{"member":"테스트선배","season":"98-winter"}') ->> 'ob', 'false', 'their attendance says the same');
select is(pg_temp.op('points_add', '{"members":"테스트선배","points":1,"title":"테스트","date":"2098-02-01"}') ->> 'count', '1',
  'points are given for a day on which they were 시니어');
select is(pg_temp.refusal('points_add', '{"members":"테스트선배, 테스트회원","points":1,"title":"테스트","date":"2098-07-20"}'),
  '2098-07-20에 주니어나 시니어가 아닌 학회원에게는 활동 점수를 부여할 수 없습니다: 테스트선배.', 'not for one on which they were OB');

-- ---------------------------------------------------------------------------
-- The grade of a whole generation

update public.members set grade = 'senior' where id in (pg_temp.who('a1'), pg_temp.who('a2'));
select is((select jsonb_build_array(count(*), bool_or(x -> 'after' ? 'grade_pinned'))
           from jsonb_array_elements(pg_temp.op('members_update', '{"generation":99,"set_grade":"junior"}') -> 'changed') x),
  '[2, false]'::jsonb, 'a grade the OB rule leaves alone is not pinned');
select ok((select grade_pinned from public.members where id = pg_temp.who('a4')), 'one pinned before stays so when given again');
-- From here on 100기 has started.
update public.generations set season_id = null where name = '100기';
select is(pg_temp.op('members_update', '{"members":"테스트선배","set_grade":"senior"}') #> '{changed,0,after}',
  '{"grade": "senior", "grade_pinned": true}'::jsonb, 'one the rule would undo is');
select is(pg_temp.op('members_update', '{"members":"테스트선배","set_grade":"active_ob"}') #> '{changed,0,after}',
  '{"grade": "active_ob", "grade_pinned": false}'::jsonb, 'and is let go with another grade');
select is(pg_temp.op('members_update', '{"members":"테스트회원","set_grade":"senior","set_grade_pinned":true}') #>> '{changed,0,after,grade_pinned}',
  'true', 'what is asked for goes before that');

-- ---------------------------------------------------------------------------
-- Wording

select is_empty($$
  select p.proname || ': ' || said[1]
  from pg_proc p cross join lateral regexp_matches(p.prosrc, '''((?:[^'']|'''')*[가-힣](?:[^'']|'''')*)''', 'g') as said
  where p.pronamespace = 'ops'::regnamespace
    and said[1] ~ '골라|골랐|고를 때|고른 |쓰지 않|만 씁|줄 때|줍니다|주지 않|주거나|적습니다|적었|적거나|적을|넣을|넣습|넣어|넣었|보세요|보내 주|지움|뺌|빼 주|바꾸면|통째로|만들어 주세요|(에|게) 주세요|때 씁니다'
$$, 'the refusals and notes are in the formal register');

select * from finish();
rollback;
