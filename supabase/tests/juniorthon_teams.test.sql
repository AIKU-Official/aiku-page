-- JUNIORTHON applications and teams (20270101000030_juniorthon_teams.sql): who may apply and
-- when, what those who keep the page see, the draft, a team set by hand, and revealing the
-- teams. Run with `pnpm db:test` against the local stack. Everything happens in one
-- transaction that is rolled back; the fixtures are made-up people in made-up generations
-- (98기, 99기), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(46);

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so its 회장 is in office and its
-- members are 주니어; 98기's member is a 시니어.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000c1', '99기', '테스트회장', 'junior'),
  ('00000000-0000-4000-8000-0000000000c2', '99기', '테스트주니어가', 'junior'),
  ('00000000-0000-4000-8000-0000000000c3', '99기', '테스트주니어나', 'junior'),
  ('00000000-0000-4000-8000-0000000000c4', '99기', '테스트주니어다', 'junior'),
  ('00000000-0000-4000-8000-0000000000c5', '99기', '테스트주니어라', 'junior'),
  ('00000000-0000-4000-8000-0000000000c6', '99기', '테스트주니어마', 'junior'),
  ('00000000-0000-4000-8000-0000000000c7', '98기', '테스트시니어', 'senior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

insert into public.member_positions (member_id, generation_number, title)
select '00000000-0000-4000-8000-0000000000c1', g.number, '회장'
from public.generations g where g.name = '99기';
insert into public.member_access (member_id, generation_number, level)
select p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where p.member_id = '00000000-0000-4000-8000-0000000000c1';

grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- A JUNIORTHON in ten days, taking applications from yesterday to five days on, and an
-- AIKUTHON beside it.
select ok(ops.aikuthons_add('00000000-0000-4000-8000-0000000000c1', jsonb_build_object(
    'kind', 'juniorthon', 'edition', 96, 'name', '테스트 JUNIORTHON',
    'starts_on', (now() at time zone 'Asia/Seoul')::date + 10,
    'apply_start_day', (now() at time zone 'Asia/Seoul')::date - 1,
    'apply_close_day', (now() at time zone 'Asia/Seoul')::date + 5)) ? 'aikuthon',
  'a JUNIORTHON taking applications on the site is added');
select ok(ops.aikuthons_add('00000000-0000-4000-8000-0000000000c1', jsonb_build_object(
    'edition', 95, 'starts_on', (now() at time zone 'Asia/Seoul')::date + 10)) ? 'aikuthon',
  'and an AIKUTHON');

-- ---------------------------------------------------------------------------
-- Applying.

select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c2', '{"aikuthon":"96"}') -> 'may_apply', 'true'::jsonb,
  'a 주니어 on the day may apply');
select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c7', '{"aikuthon":"96"}') -> 'may_apply', 'false'::jsonb,
  'a 시니어 may not');
select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') -> 'may_apply', 'true'::jsonb,
  'those who keep the page are told too');

select throws_ok($$ select ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c2',
                    '{"aikuthon":"95","school_year":1,"major":"ai","study":"none","contests":"none"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'only a JUNIORTHON takes applications on the site');
select throws_ok($$ select ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c7',
                    '{"aikuthon":"96","school_year":3,"major":"ai","study":"project","contests":"many"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a 시니어 may not apply to a JUNIORTHON');
select throws_ok($$ select ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c2',
                    '{"aikuthon":"96","school_year":5,"major":"ai","study":"none","contests":"none"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a school year past 4 is refused');
select throws_ok($$ select ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c2',
                    '{"aikuthon":"96","school_year":1,"major":"인공지능","study":"none","contests":"none"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an answer outside its choices is refused');
select throws_ok($$ select ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c2',
                    '{"aikuthon":"96","school_year":1,"major":"ai","study":"none","contests":"none","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of an application answers with its plan');
select is((ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') ->> 'count')::integer,
  0, 'the dry run kept nothing');

select is(ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c2',
            '{"aikuthon":"96","school_year":4,"major":"ai","study":"project","contests":"many"}')
          -> 'application' ->> 'skill', '10.00', 'the strongest answers score 10');
select lives_ok($$ select ops.aikuthons_apply(a.id, jsonb_build_object('aikuthon', '96') || a.answers)
                   from (values
                     ('00000000-0000-4000-8000-0000000000c3'::uuid, '{"school_year":1,"major":"other","study":"none","contests":"none"}'::jsonb),
                     ('00000000-0000-4000-8000-0000000000c4'::uuid, '{"school_year":2,"major":"ai","study":"course","contests":"one"}'::jsonb),
                     ('00000000-0000-4000-8000-0000000000c5'::uuid, '{"school_year":1,"major":"other","study":"course","contests":"none"}'::jsonb),
                     ('00000000-0000-4000-8000-0000000000c6'::uuid, '{"school_year":3,"major":"ai","study":"project","contests":"one"}'::jsonb)
                   ) as a (id, answers) $$,
  'four more 주니어 apply');
select is(ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c3',
            '{"aikuthon":"96","school_year":1,"major":"other","study":"none","contests":"one"}')
          -> 'application' ->> 'contests', 'one', 'applying again changes the answers');
select is(jsonb_array_length(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') -> 'applications'),
  5, 'and keeps one application a member');

-- ---------------------------------------------------------------------------
-- Who sees what.

select is((ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') ->> 'count')::integer,
  5, 'those who keep the page see how many applied');
select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') -> 'applications' -> 0 ->> 'name',
  '테스트주니어가', 'and every application, the strongest first');
select ok(not (ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96"}') ?| array['count', 'applications']),
  'an applicant sees neither the count nor the others');
select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96"}') -> 'mine' ->> 'contests',
  'one', 'but sees their own application');
select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c7', '{"aikuthon":"96"}') -> 'mine',
  'null'::jsonb, 'one who did not apply has none');

-- ---------------------------------------------------------------------------
-- The draft.

select throws_ok($$ select ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96","draft":true}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not make the teams');
select throws_ok($$ select ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'teams or draft must be given');
select ok(set_config('test.draft', (ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1',
            '{"aikuthon":"96","draft":true}') -> 'teams')::text, true) is not null,
  'a draft is made from the applications');
select is((select array_agg(jsonb_array_length(t -> 'members') order by jsonb_array_length(t -> 'members'))
           from jsonb_array_elements(current_setting('test.draft')::jsonb) t),
  array[2, 3], 'five applicants make a pair and one team of three');
select is((select count(distinct m ->> 'member_id')::integer
           from jsonb_array_elements(current_setting('test.draft')::jsonb) t,
                jsonb_array_elements(t -> 'members') m),
  5, 'every applicant is on a team, once');
select ok((select max(s) - min(s) from (
             select avg((x ->> 'skill')::numeric) as s
             from jsonb_array_elements(current_setting('test.draft')::jsonb) t,
                  jsonb_array_elements(t -> 'members') m
             join jsonb_array_elements(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c1',
                    '{"aikuthon":"96"}') -> 'applications') x on x ->> 'member_id' = m ->> 'member_id'
             group by t ->> 'number') d) < 2.5,
  'the teams are close in skill on average');
select is(ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","draft":true}') -> 'teams',
  current_setting('test.draft')::jsonb, 'the same applications give the same draft');

-- The contest's own team size.
create function pg_temp.sizes(p_teams jsonb) returns bigint[] language sql as $$
  select array_agg(n order by n) from (
    select jsonb_array_length(t -> 'members')::bigint as n from jsonb_array_elements(p_teams) t) x
$$;
savepoint sized;
select ok(ops.aikuthons_update('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","team_size_max":3}') ? 'aikuthon',
  'a contest of at most three to a team');
select is(pg_temp.sizes(ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","draft":true}') -> 'teams'),
  array[2, 3]::bigint[], 'has as few teams as hold everyone');
select ok(ops.aikuthons_update('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","team_size_min":5,"team_size_max":5}') ? 'aikuthon',
  'a contest of five to a team');
select is(pg_temp.sizes(ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","draft":true}') -> 'teams'),
  array[5]::bigint[], 'puts its five applicants in one');
select ok((select bool_or(w like '%팀 인원(5명)과 다른 팀%1팀 2명, 2팀 3명%')
           from jsonb_array_elements_text(ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1',
             '{"aikuthon":"96","teams":[["테스트주니어가","테스트주니어나"],["테스트주니어다","테스트주니어라","테스트주니어마"]]}') -> 'warnings') w),
  'teams outside the contest''s size are warned of');
rollback to savepoint sized;

-- ---------------------------------------------------------------------------
-- Teams by hand.

select throws_ok($$ select ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1',
                    '{"aikuthon":"96","teams":"테스트주니어가, 테스트주니어나 | 테스트주니어가, 테스트주니어다"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a member on two teams is refused');
select is(ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1',
            '{"aikuthon":"96","teams":"1: 테스트주니어가, 테스트주니어나 | 2: 테스트주니어다, 테스트시니어"}') -> 'teams' -> 1 -> 'members' -> 1 ->> 'name',
  '테스트시니어', 'teams are given as text, a team to each "|"');
select ok((select bool_or(w like '%참가 신청하지 않은%테스트시니어%') and bool_or(w like '%배정되지 않은 신청자%')
           from jsonb_array_elements_text(ops.aikuthons_teams_set('00000000-0000-4000-8000-0000000000c1',
             '{"aikuthon":"96","teams":[["테스트주니어가","테스트주니어나"],["테스트주니어다","테스트시니어"]]}') -> 'warnings') w),
  'a member who did not apply and applicants left out are warned of');

-- ---------------------------------------------------------------------------
-- Revealing the teams, and leaving.

select is(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96"}') -> 'teams',
  '[]'::jsonb, 'a member does not see the teams before they are revealed');
select throws_ok($$ select ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"95","part":"teams"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a contest without teams has none to reveal');
select throws_ok($$ select ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","when":"later"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a moment outside the three is refused');
savepoint today;
select ok(ops.aikuthons_update('00000000-0000-4000-8000-0000000000c1', jsonb_build_object('aikuthon', '96',
            'starts_on', (now() at time zone 'Asia/Seoul')::date, 'apply_close_day', (now() at time zone 'Asia/Seoul')::date)) ? 'aikuthon',
  'on the day of the contest');
select is((select jsonb_build_array(a -> 'teams_revealed', jsonb_array_length(a -> 'teams'))
           from ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96"}') a),
  '[true, 2]'::jsonb, 'every member sees the teams without anybody revealing them');
select is((ops.aikuthons_list('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96"}') -> 'aikuthons' -> 0 ->> 'task_revealed')::boolean,
  true, 'and the task');
select is((ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","when":"never"}')
           -> 'aikuthon' ->> 'task_revealed')::boolean, false, 'unless it is kept back');
rollback to savepoint today;
select is((ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96","part":"teams"}')
           ->> 'teams_revealed')::boolean, true, 'aikuthons.reveal with part teams reveals them');
select is(jsonb_array_length(ops.aikuthons_teams('00000000-0000-4000-8000-0000000000c3', '{"aikuthon":"96"}') -> 'teams'),
  2, 'every member sees them once revealed');
select is((ops.aikuthons_list('00000000-0000-4000-8000-0000000000c1', '{"aikuthon":"96"}') -> 'aikuthons' -> 0 ->> 'task_revealed')::boolean,
  false, 'revealing the teams leaves the task hidden');
select ok((select bool_or(w like '%팀에서도 제외%') from jsonb_array_elements_text(
             ops.aikuthons_apply('00000000-0000-4000-8000-0000000000c2', '{"aikuthon":"96","withdraw":true}') -> 'warnings') w),
  'withdrawing takes the applicant off their team too, and says so');

select * from finish();
rollback;
