-- 기수 전환 (20270102000010_generation_transition.sql): what the next generation needs is
-- planned, seen step by step and carried out once. Run with `pnpm db:test`. One transaction,
-- rolled back, with made-up members in made-up generations; 99기 joined in the season of today
-- and the round of 100기 is the newest.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(78);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;
create function pg_temp.op(p_name text, p_args jsonb, p_actor text default 'a1') returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  execute format('select ops.%I($1, $2)', p_name) into answer using pg_temp.who(p_actor), p_args;
  return answer;
end $$;
-- What an operation is refused with.
create function pg_temp.refused(p_name text, p_args jsonb, p_actor text default 'a1') returns text language plpgsql as $$
declare said text;
begin
  perform pg_temp.op(p_name, p_args, p_actor);
  return null;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  return sqlerrm || ': ' || said;
end $$;
create function pg_temp.step(p_code text) returns text language sql as $$
  select s ->> 'state' from jsonb_array_elements(pg_temp.op('transition_get', '{}') -> 'steps') s where s ->> 'code' = p_code
$$;
create function pg_temp.names(p_list jsonb) returns text language sql as $$
  select string_agg(x ->> 'name', ', ' order by x ->> 'name') from jsonb_array_elements(p_list) x where x ->> 'name' like '테스트%'
$$;
create function pg_temp.run_state() returns text language sql as $$ select pg_temp.op('transition_get', '{}') #>> '{run,state}' $$;
create function pg_temp.season() returns public.seasons language sql as $$
  select s from public.seasons s join ops.transition_season(100) t on t.name = s.name $$;

-- The last day of the break 100기 joins in, stored or not.
create function pg_temp.break_ends() returns date language sql as $$ select s.ends_on from ops.transition_season(100) s $$;

delete from public.recruitments where true;
insert into public.generations (name) values ('97기'), ('98기');
insert into public.generations (name, season_id) values ('99기', public.season_for_date(ops.today(), true));
insert into public.members (id, generation_id, name, grade, grade_pinned)
select pg_temp.who(x.id), g.id, x.name, x.grade, x.pinned
from (values ('a1', '99기', '테스트루트', 'junior', false), ('a2', '99기', '테스트부장', 'junior', false),
             ('a4', '98기', '테스트남음', 'senior', false), ('a5', '98기', '테스트떠남', 'senior', false),
             ('a6', '98기', '테스트고정', 'senior', true), ('a7', '97기', '테스트명예', 'ob', false)) as x (id, generation, name, grade, pinned)
join public.generations g on g.name = x.generation;
delete from access.roots where true;
insert into access.roots (member_id) values (pg_temp.who('a1'));

-- Nothing to prepare before a round is registered.
select is(pg_temp.op('transition_get', '{}') -> 'generation', 'null'::jsonb, 'no transition without a round');
select matches(pg_temp.refused('transition_members_set', '{"rows":"가나다"}'), 'OPS_NOT_FOUND.*리크루팅', 'and no plan is kept');

insert into public.recruitments (generation_number, recruiting_start_day, recruiting_close_day, recruiting_final_day, apply_url)
values (100, ops.today() - 5, ops.today() + 2, ops.today() + 3, 'https://example.com/100');
select is(pg_temp.op('transition_get', '{}') ->> 'generation', '100기', 'it is about the generation of the newest round');
select is((select string_agg(s ->> 'phase', ' ' order by ord) from jsonb_array_elements(pg_temp.op('transition_get', '{}') -> 'steps') with ordinality as x (s, ord)),
  'prepare prepare prepare prepare run run day day day', 'the steps are in order: prepared, run, and come with their day');
select is(pg_temp.step('officers') || ' ' || pg_temp.step('active_ob') || ' ' || pg_temp.step('new_members') || ' ' || pg_temp.step('sessions'),
  'todo todo todo todo', 'nothing is done yet');

-- Who may.
select matches(pg_temp.refused('transition_get', '{}', 'a2'), 'OPS_FORBIDDEN', 'a member may not see who was accepted');
select pg_temp.op('access_set', '{"members":"00000000-0000-4000-8000-0000000000a2","level":"tech"}') is not null as tech \gset
select matches(pg_temp.refused('transition_get', '{}', 'a2'), 'OPS_FORBIDDEN', 'nor may 기술학술부장');

-- How often a program was held the half-year before: the break and the term of 99기, no day more.
delete from public.activity_sessions where kind = 'juniormomentum';
insert into public.activity_sessions (kind, number, held_on)
select 'juniormomentum', x.number, x.day
from ops.transition_season(99) b, ops.transition_term(99) f,
  lateral (values (901, b.starts_on - 1), (902, b.starts_on), (903, f.ends_on)) as x (number, day);
select is((select (x ->> 'previous_count')::int from jsonb_array_elements(pg_temp.op('transition_get', '{}') -> 'sessions') x where x ->> 'kind' = 'juniormomentum'),
  2, 'the count of the generation before is of its break and its term');
delete from public.activity_sessions where kind = 'juniormomentum';

-- The officers, named as ever.
insert into public.member_positions (member_id, generation_number, title)
select pg_temp.who('a2'), 100, p.title from public.positions p where p.officer and p.title <> '부회장';
select is(pg_temp.step('officers'), 'todo', 'a vacant position keeps the step open');
select pg_temp.op('positions_set', '{"member":"테스트남음","title":"vice_president:100"}') is not null as vice \gset
select is(pg_temp.step('officers'), 'done', 'all named, wherever that was done');

-- 활동 OB.
select is(pg_temp.names(pg_temp.op('transition_get', '{}') #> '{active_ob,candidates}'), '테스트남음, 테스트떠남',
  'who would be OB is asked about, and not who is pinned');
select is((select string_agg(c.said, ' ') from ops.member_conflicts(array[pg_temp.who('a4')]) c),
  '시즌 시작일에 OB가 되어 100기 부회장 직책에 맞지 않습니다. 활동 OB로 지정하면 유지됩니다.', 'an officer who would be OB is warned about');
select matches(pg_temp.op('transition_active_ob_set', '{"members":[]}') ->> 'warnings', '테스트남음.*100기 부회장', 'also when nobody is to stay');
select is(pg_temp.step('active_ob'), 'done', 'nobody is an answer too');
select matches(pg_temp.refused('transition_active_ob_set', '{}'), 'OPS_INVALID_ARGS', 'and saying nothing is none');
select matches(pg_temp.refused('transition_active_ob_set', '{"members":"00000000-0000-4000-8000-0000000000a1"}'), 'OB로 변경되는 시니어만', 'only who would be OB');
select is(pg_temp.names(pg_temp.op('transition_active_ob_set', '{"members":"테스트남음"}') -> 'ob'), '테스트떠남', 'the rest become OB');
select is((select m.grade from public.members m where m.id = pg_temp.who('a4')), 'senior', 'the grade waits for the day');
select is_empty($$ select * from ops.member_conflicts(array[pg_temp.who('a4')]) $$, 'and the officer fits');
select is(public.settled_grade('senior', 2, true) || ' ' || public.settled_grade('junior', 1, true) || ' ' || public.settled_grade('ob', 3, true),
  'active_ob senior ob', 'who stays becomes 활동 OB where the others become OB');

-- The new members.
select matches(pg_temp.refused('transition_members_set', '{"rows":"가나다; 가나다, 수학과"}'), '두 번', 'one name once');
select matches(pg_temp.refused('transition_members_set', '{}'), 'OPS_INVALID_ARGS', 'the list is needed');
select is(pg_temp.op('transition_members_set', '{"rows":"테스트신입, 컴퓨터학과; 테스트둘;\n"}') ->> 'count', '2', 'lines of a name and a department');
select is(pg_temp.op('transition_members_set', '{"rows":[{"name":"테스트신입","department":"컴퓨터학과"},{"name":"테스트둘"}]}') ->> 'count', '2', 'or a list, in place of the former');
select is((select count(*)::int from public.members where name in ('테스트신입', '테스트둘')), 0, 'nobody is on the roster yet');

select is(pg_temp.op('transition_members_set', '{"rows":"테스트신입, 컴퓨터학과; 테스트둘; 테스트셋, 수학과, 통계학과, senior"}') #> '{rows,2}',
  '{"name":"테스트셋","department":"수학과, 통계학과","grade":"senior"}'::jsonb, 'who is accepted as 시니어 has the grade last');
select is((select s ->> 'detail' from jsonb_array_elements(pg_temp.op('transition_get', '{}') -> 'steps') s where s ->> 'code' = 'new_members'),
  '3명 입력 (주니어 2명, 시니어 1명)', 'and is counted apart');
select matches(pg_temp.refused('transition_members_set', '{"rows":[{"name":"가나다","grade":"ob"}]}'), 'junior 또는 senior', 'nobody joins as an OB');

-- The sessions, of the break and of the term after it.
select is((select f.starts_on from ops.transition_term(100) f), pg_temp.break_ends() + 1, 'the term follows the break');
select is((select string_agg(distinct half, ' ' order by half) from (select case when d <= pg_temp.break_ends() then 'break' else 'term' end as half from unnest(ops.transition_draft(100, 'deepintodeep')) d) x),
  'break', 'DeepIntoDeep is held in the break alone');
select is((select count(distinct d <= pg_temp.break_ends())::int from unnest(ops.transition_draft(100, 'seminar')) d), 2, 'Seminar in both');
insert into public.activity_sessions (kind, title, held_on, ends_on)
select 'academic', x.title, f.starts_on + x.at, f.starts_on + x.at + 6 from ops.transition_term(100) f, (values ('중간고사', 49), ('기말고사', 98)) x (title, at);
select is_empty($$ select 1 from unnest(ops.transition_draft(100, 'seminar')) d, ops.transition_term(100) f where d between f.starts_on + 49 and f.starts_on + 55 or d >= f.starts_on + 98 and d <= f.ends_on $$,
  'not during the exams, and not after the last');
select matches((select s ->> 'detail' from jsonb_array_elements(pg_temp.op('transition_get', '{}') -> 'steps') s where s ->> 'code' = 'sessions'),
  '^미입력: \S+ DeepIntoDeep·Junior Momentum·Senior Momentum·Seminar, \S+ Junior Momentum·Senior Momentum·Seminar$', 'each season asks for the programs that meet in it');
-- The program sessions of the half-year, as the calendar has them.
create function pg_temp.held(p_kind text default null) returns table (kind text, held_on date, number smallint) language sql as $$
  select s.kind, s.held_on, s.number from public.activity_sessions s, ops.transition_season(100) b, ops.transition_term(100) f
  where s.number is not null and s.kind = coalesce(p_kind, s.kind) and s.held_on between b.starts_on and f.ends_on $$;
insert into public.activity_sessions (kind, title, held_on)
select 'holiday', '테스트휴일', (ops.transition_draft(100, 'seminar'))[2];
select is(pg_temp.op('transition_sessions_set', '{"draft":true}') is not null, true, 'the draft of every program is put in the calendar');
select is(pg_temp.step('sessions'), 'done', 'and the step is done');
select is_empty($$ select 1 from pg_temp.held() t join public.activity_sessions s on s.kind = 'holiday' and s.held_on = t.held_on $$, 'without the holidays');
select is_empty($$ select 1 from pg_temp.held() t where not exists (select 1 from public.session_kind_days d where d.kind = t.kind and d.in_vacation = (t.held_on <= pg_temp.break_ends()) and d.weekday = extract(isodow from t.held_on)) $$, 'on the days each program meets');
select is((select min(t.held_on) > s.starts_on and max(t.held_on) <= f.ends_on from pg_temp.held() t, ops.transition_season(100) s, ops.transition_term(100) f
  group by s.starts_on, f.ends_on), true, 'after the OT and within the half-year');
select matches(pg_temp.refused('transition_sessions_set', '{"kind":"seminar","dates":["2020-01-02"]}'), '포함되지 않는 날짜', 'a day of another season is refused');
select matches(pg_temp.refused('transition_sessions_set', '{"kind":"ot","draft":true}'), 'OPS_INVALID_ARGS', 'and a kind that is not numbered');
select matches(pg_temp.refused('transition_sessions_set', '{"kind":"seminar"}'), '하나를 지정', 'days or the draft');
-- So many sessions from a day on.
select is(pg_temp.op('transition_sessions_set', jsonb_build_object('kind', 'seminar', 'draft', true, 'from', (ops.transition_draft(100, 'seminar'))[2], 'count', 3)) #> '{sessions,0,dates}',
  to_jsonb((ops.transition_draft(100, 'seminar'))[2:4]), 'the draft from a day on, so many sessions');
select matches(pg_temp.refused('transition_sessions_set', '{"kind":"seminar","draft":true,"count":99}'), '정기 요일은 \d+일', 'no more than it has days');
select matches(pg_temp.refused('transition_sessions_set', '{"kind":"seminar","dates":[],"count":3}'), '초안 적용', 'and of the draft alone');
select is(pg_temp.op('transition_get', '{}') #>> '{sessions,0,weekdays}', '{"term": [], "vacation": ["tuesday", "thursday"]}', 'the answer says on which weekdays it meets');
select is((select count(*)::int from jsonb_array_elements(pg_temp.op('transition_get', '{}') -> 'days_off') d where d ->> 'title' in ('중간고사', '기말고사', '테스트휴일')), 3, 'and which days the draft leaves out');
create temporary table kept as select (ops.transition_draft(100, 'seminar'))[1:3] as days;
select is(pg_temp.op('transition_sessions_set', jsonb_build_object('kind', 'seminar', 'dates', (select days from kept))) #> '{sessions,0,dates}',
  (select to_jsonb(days) from kept), 'the days of one program are replaced');
select is((select jsonb_agg(h.held_on order by h.number) || to_jsonb(max(h.number)) from pg_temp.held('seminar') h), (select to_jsonb(days) || '3' from kept), 'numbered by their days');
-- What a session has stays with its day, whatever its number becomes.
insert into public.session_talks (session_id, title) select s.id, '테스트발표' from public.activity_sessions s, kept where s.kind = 'seminar' and s.held_on = kept.days[3];
select is(pg_temp.op('transition_sessions_set', jsonb_build_object('kind', 'seminar', 'dates', (select to_jsonb(days[2:3]) from kept))) -> 'warnings', null, 'a day without talks goes quietly');
select is((select s.number || ' ' || (s.held_on = kept.days[3]) from public.session_talks t join public.activity_sessions s on s.id = t.session_id, kept where t.title = '테스트발표'), '2 true', 'the talk is on its day, which is 2회 now');
select matches(pg_temp.op('transition_sessions_set', '{"kind":"seminar","dates":[]}') ->> 'warnings', '발표 1건', 'a day with one is warned about');
select is_empty($$ select * from pg_temp.held('seminar') $$, 'and all of a program can be taken out');
select is(pg_temp.step('sessions'), 'todo', 'which opens the step again');
-- The view that the Dashboard, the subscription and calendar.list ask.
select is((select count(*)::int from public.calendar_entries e where e.number is not null and e.kind = 'deepintodeep' and e.starts_on in (select held_on from pg_temp.held('deepintodeep'))),
  (select count(*)::int from pg_temp.held('deepintodeep')), 'they are on the calendar at once');
select is((select count(*)::int from jsonb_array_elements(pg_temp.op('calendar_list', jsonb_build_object('from', (select min(held_on) from pg_temp.held()), 'to', pg_temp.break_ends()), 'a2') -> 'entries') e where e ->> 'title' = '테스트휴일'), 1, 'with the holidays, for every member');
select matches(pg_temp.refused('calendar_list', '{"from":"2027-02-01","to":"2027-01-01"}'), 'OPS_INVALID_ARGS', 'from a day on, and not back');
select is(has_table_privilege('anon', 'public.calendar_entries', 'select') or has_table_privilege('authenticated', 'public.calendar_entries', 'select'), false, 'the public does not read it');

-- The run waits for the announcement.
select is(pg_temp.run_state(), 'waiting', 'not before the final day');
select matches(pg_temp.refused('transition_run', '{}'), '최종합격자 발표일', 'and says so');
update public.recruitments set recruiting_close_day = ops.today() - 1, recruiting_final_day = ops.today() where generation_number = 100;
select is(pg_temp.run_state(), 'ready', 'from that day on');
select matches(pg_temp.refused('transition_run', '{"step":"members"}'), 'generation', 'the generation comes first');
select is(pg_temp.refused('transition_run', '{"dry_run":true}') like 'OPS_DRY_RUN%"finished": true%', true, 'a dry run goes through all of it');
select is((select count(*)::int from public.generations where number = 100), 0, 'and keeps nothing');

-- Step by step.
select is(pg_temp.op('transition_run', '{"step":"generation"}') -> 'remaining', '["members"]'::jsonb, 'one step, and what is left');
select is(pg_temp.run_state(), 'started', 'a run that was cut off is seen');
select is((select string_agg(m.grade, ' ' order by m.id) from public.members m where m.name like '테스트%'), 'junior junior senior senior senior ob', 'nobody''s grade changed');
-- Somebody was put on the roster by hand meanwhile.
select is(pg_temp.op('members_add', '{"names":"테스트둘","generation":100}') ->> 'count', '1', 'a member added by hand');
select is(pg_temp.op('transition_run', '{}') ->> 'finished', 'true', 'the rest at once');
select is((select string_agg(m.name || ':' || m.department || ':' || m.grade, ' ' order by m.name) from public.members m join public.generations g on g.id = m.generation_id where g.number = 100),
  '테스트둘::junior 테스트셋:수학과, 통계학과:senior 테스트신입:컴퓨터학과:junior', 'everybody is there once, in the grade they were accepted in');
select is(pg_temp.run_state(), 'done', 'it is done');
select matches(pg_temp.refused('transition_run', '{}'), '이미 완료', 'once');
select matches(pg_temp.refused('transition_members_set', '{"rows":"가나다"}'), 'members_add', 'after which the roster is changed itself');

-- What was left out is put in afterwards, without another run.
select is(pg_temp.step('sessions'), 'todo', 'what was left out is still asked for');
select pg_temp.op('transition_sessions_set', '{"kind":"seminar","draft":true}') is not null as later \gset
select is(pg_temp.step('sessions') || ' ' || pg_temp.run_state(), 'done done', 'and nothing is left');

-- Before the season starts, each is asked for what is for their own grade.
select is((select string_agg(m.name || ':' || public.grade_on(m, (select (k.days)[1] from kept k)), ' ' order by m.name) from public.members m where m.name in ('테스트신입', '테스트셋')),
  '테스트셋:senior 테스트신입:junior', 'who was accepted as 시니어 is one from the first day');
select ok((select public.grade_on(m, (select (k.days)[1] from kept k)) from public.members m where m.id = pg_temp.who('a2')) = 'senior', 'beside the generation before');

-- On the day: 활동 OB for who stays.
select is((select string_agg(public.grade_on(m, (pg_temp.season()).starts_on), ' ' order by m.id) from public.members m where m.id in (pg_temp.who('a4'), pg_temp.who('a5'), pg_temp.who('a6'))),
  'active_ob ob senior', 'by the rule of the day, whoever asks');
update public.generations set season_id = (select season_id from public.generations where number = 99) where number = 100;
select public.settle_grades() as settled \gset
select is((select string_agg(m.grade, ' ' order by m.id) from public.members m where m.id in (pg_temp.who('a4'), pg_temp.who('a5'), pg_temp.who('a6'))),
  'active_ob ob senior', 'and when the season has started');

select * from finish();
rollback;
