-- A program's schedule through ops (20261223000010_ops_schedule.sql): reading it,
-- writing it as a table, moving and swapping presenters, who is refused, and
-- taking it back. Run with `pnpm db:test` against the local stack. Everything
-- happens in one transaction that is rolled back; the fixtures are made-up people
-- in made-up generations (98기, 99기), seasons (2098) and tags, never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(51);

select set_eq($$
  select p.proname::text from pg_proc p
  where p.pronamespace = 'ops'::regnamespace and p.proname in ('schedule_get', 'schedule_set', 'talks_move')
    and p.prosecdef and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
$$, array['schedule_get', 'schedule_set', 'talks_move'],
  'aiku_agent executes the three schedule operations, each security definer');

insert into public.generations (name) values ('98기'), ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000a1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000a4', '99기', '테스트동명', 'junior'),
  ('00000000-0000-4000-8000-0000000000a5', '98기', '테스트동명', 'senior'),
  ('00000000-0000-4000-8000-0000000000a6', '99기', '테스트발표', 'junior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;
insert into public.member_positions (member_id, generation_number, title)
select '00000000-0000-4000-8000-0000000000a1'::uuid, number, '회장' from public.generations where name = '99기'
union all
select '00000000-0000-4000-8000-0000000000a3'::uuid, number, '기술학술부장' from public.generations where name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);
insert into public.tags (name, abbreviation) values ('테스트CV', 'TCV'), ('테스트NLP', 'TNLP'), ('테스트RL', null);

-- Shorthands: an operation as the president, and a session's line of the schedule.
create function pg_temp.set_rows(p_season text, p_kind text, p_rows jsonb) returns jsonb language sql as $$
  select ops.schedule_set('00000000-0000-4000-8000-0000000000a1',
    jsonb_build_object('season', p_season, 'kind', p_kind, 'rows', p_rows)) $$;
create function pg_temp.move(p_args jsonb) returns jsonb language sql as $$
  select ops.talks_move('00000000-0000-4000-8000-0000000000a1', p_args) $$;
create function pg_temp.line(p_season text, p_kind text, p_number integer) returns text language sql as $$
  select string_agg(concat_ws(' ', r ->> 'date', r ->> 'track', r ->> 'speakers', r ->> 'guests'), ' / ')
  from jsonb_array_elements(ops.schedule_get('00000000-0000-4000-8000-0000000000a1',
    jsonb_build_object('season', p_season, 'kind', p_kind)) -> 'rows') as r
  where (r ->> 'number')::integer = p_number $$;

grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- ---------------------------------------------------------------------------
-- Who may, and what is refused.

select throws_ok($$ select ops.schedule_set('00000000-0000-4000-8000-0000000000a2',
  '{"season":"98-2","kind":"세미나","rows":"1회 2098-09-04 | 테스트회원"}') $$,
  '42501', 'OPS_FORBIDDEN', 'schedule.set: a plain member is refused');
select throws_ok($$ select ops.talks_move('00000000-0000-4000-8000-0000000000a2',
  '{"season":"98-2","kind":"세미나","speaker":"테스트회원","to":2}') $$,
  '42501', 'OPS_FORBIDDEN', 'talks.move: a plain member is refused');
select throws_ok($$ select ops.schedule_set('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나"}') $$, '22023', 'OPS_INVALID_ARGS', 'schedule.set: needs rows or tracks');
select throws_ok($$ select ops.schedule_set('00000000-0000-4000-8000-0000000000a1',
  '{"kind":"세미나","rows":"1회 2098-09-04"}') $$, '22023', 'OPS_INVALID_ARGS', 'schedule.set: the season must be named');
select throws_ok($$ select pg_temp.set_rows('98-2', '필수 행사', '"1회 2098-09-04"') $$,
  '22023', 'OPS_INVALID_ARGS', 'schedule.set: an unnumbered kind has no schedule');
select throws_ok($$ select pg_temp.set_rows('98-2', '세미나', '"9월 4일 | 테스트회원"') $$,
  '22023', 'OPS_INVALID_ARGS', 'schedule.set: a line it cannot read is refused');
select throws_ok($$ select pg_temp.set_rows('98-2', '세미나', '"1회 | 테스트회원"') $$,
  'P0002', 'OPS_NOT_FOUND', 'schedule.set: a season not stored needs a date');
select throws_ok($$ select pg_temp.set_rows('98-1', '세미나', '"1회 2098-09-04 | 테스트회원"') $$,
  '22023', 'OPS_INVALID_ARGS', 'schedule.set: a date of another season is refused');
select throws_ok($$ select ops.schedule_set('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","rows":"1회 2098-09-04 | 테스트회원","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'schedule.set: a dry run answers with the plan');

-- ---------------------------------------------------------------------------
-- A season's schedule in one command, by an officer who may write sessions.

select is(ops.schedule_set('00000000-0000-4000-8000-0000000000a3', '{"season":"98-2","kind":"세미나",
    "rows":"1회 2098-09-04 | 테스트회원, 테스트발표; 2회 2098-09-11 | 테스트동명(99) | 테스트동명(98)\n3회 (2098-09-18)"}')
  -> 'changes' -> 0, '{"session":"1회","to":"2098-09-04 | 테스트회원, 테스트발표"}'::jsonb,
  'schedule.set: a table of text makes the season, the sessions and their presenters');
select is(pg_temp.line('98-2', '세미나', 1), '2098-09-04 ["테스트회원", "테스트발표"]', 'schedule.get: presenters in order');
select is(pg_temp.line('98-2', '세미나', 3), '2098-09-18 []', 'schedule.get: a session without presenters is on it');
select is(ops.schedule_get('00000000-0000-4000-8000-0000000000a2', '{"kind":"seminar"}') ->> 'season', '98-2',
  'schedule.get: any member reads it; without a season, the newest run');
select is(pg_temp.set_rows('98-2', '세미나', ops.schedule_get('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar"}') -> 'rows') ->> 'rows_changed', '0',
  'schedule.set: the rows schedule.get gives, put back, change nothing (namesakes included)');
select ok(not (ops.schedule_get('00000000-0000-4000-8000-0000000000a1', '{"season":"98-2","kind":"seminar"}')
    #> '{without_talk,junior}') ? '테스트회원'
  and (ops.schedule_get('00000000-0000-4000-8000-0000000000a1', '{"season":"98-2","kind":"seminar"}')
    #> '{without_talk,junior}') ? '테스트임원', 'schedule.get: names who has no talk yet');
select is(jsonb_array_length(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks}'), 2, 'each presenter has a talk of their own');

-- Dates, notes and presenters each change alone.
select lives_ok($$ select pg_temp.set_rows('98-2', '세미나', '[{"number":3,"date":"2098-09-25","note":"시험 기간 다음"}]') $$,
  'schedule.set: a session is moved and given a note');
select is(pg_temp.line('98-2', '세미나', 1) || pg_temp.line('98-2', '세미나', 3),
  '2098-09-04 ["테스트회원", "테스트발표"]2098-09-25 []', 'schedule.set: rows not given stay as they were');
select throws_ok($$ select pg_temp.set_rows('98-2', '세미나', '"4회 | 테스트회원"') $$,
  'P0002', 'OPS_NOT_FOUND', 'schedule.set: a new number needs a date');
select throws_ok($$ select pg_temp.set_rows('98-2', '세미나', '"3회 | 테스트없음"') $$,
  'P0002', 'OPS_NOT_FOUND', 'schedule.set: a presenter not on the roster is refused');
select throws_ok($$ select pg_temp.set_rows('98-2', '세미나', '"3회 | 테스트회원; 3회 | 테스트발표"') $$,
  '22023', 'OPS_INVALID_ARGS', 'schedule.set: the same place twice is refused');
select lives_ok($$ select pg_temp.set_rows('98-2', '세미나', '[{"number":3,"speakers":[],"guests":["외부발표자"]}]') $$,
  'schedule.set: a guest presents under a plain name');

-- A talk with something in it follows its presenter and is never lost.
reset role;
update public.session_talks t set title = '채운 발표', keywords = '{키워드}'
from public.session_talk_speakers sp where sp.talk_id = t.id and sp.member_id = '00000000-0000-4000-8000-0000000000a2';
create temp table filled as select t.id from public.session_talks t where t.title = '채운 발표';
grant select on filled to aiku_agent;
set local role aiku_agent;
select throws_ok($$ select pg_temp.set_rows('98-2', '세미나', '"1회 | 테스트발표"') $$,
  '22023', 'OPS_INVALID_ARGS', 'schedule.set: a presenter with a filled talk is not dropped');
select lives_ok($$ select pg_temp.set_rows('98-2', '세미나', '"1회 | 테스트발표, 테스트임원; 3회 | 테스트회원"') $$,
  'schedule.set: presenters trade days');
select is(pg_temp.line('98-2', '세미나', 1) || ' ' || pg_temp.line('98-2', '세미나', 3),
  '2098-09-04 ["테스트발표", "테스트임원"] 2098-09-25 ["테스트회원"]', 'schedule.set: the order is as given; the empty guest talk is gone');
select is((select t ->> 'title' from jsonb_array_elements(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":3}') #> '{sessions,0,talks}') t
    where (t ->> 'id')::uuid = (select id from filled)), '채운 발표', 'schedule.set: the same talk moved, title and all');

select lives_ok($$ select ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
  (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":5}') -> 'batches') b where b ->> 'summary' = 'schedule.set: 98-2 Seminar 일정표 1회, 3회' limit 1))) $$,
  'history.undo: takes back a reordered schedule whole');
select is(pg_temp.line('98-2', '세미나', 1) || ' ' || pg_temp.line('98-2', '세미나', 3),
  '2098-09-04 ["테스트회원", "테스트발표"] 2098-09-25 [] ["외부발표자"]', 'history.undo: everyone is back in their place');
select lives_ok($$ select pg_temp.set_rows('98-2', '세미나', '"1회 | 테스트발표, 테스트임원; 3회 | 테스트회원"') $$,
  'schedule.set: and may be written again');

-- ---------------------------------------------------------------------------
-- talks.move.

select throws_ok($$ select pg_temp.move('{"season":"98-2","kind":"세미나","speaker":"테스트회원"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.move: needs a place to go');
select throws_ok($$ select pg_temp.move('{"season":"98-2","kind":"세미나","speaker":"테스트기술","to":2}') $$,
  'P0002', 'OPS_NOT_FOUND', 'talks.move: someone without a talk is said so');
select throws_ok($$ select pg_temp.move('{"season":"98-2","kind":"세미나","speaker":"테스트회원","to":3}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.move: not to where it already is');
select lives_ok($$ select pg_temp.move('{"season":"98-2","kind":"세미나","speaker":"테스트회원","to":2}') $$,
  'talks.move: to another session');
select is(pg_temp.line('98-2', '세미나', 2), '2098-09-11 ["테스트동명(99기)", "테스트동명(98기)", "테스트회원"]',
  'talks.move: after the talks already there');
select is(jsonb_array_length(pg_temp.move(
    '{"season":"98-2","kind":"세미나","speaker":"테스트회원","swap_with":"테스트발표"}') -> 'changes'), 2,
  'talks.move: two presenters swap');
select is(pg_temp.line('98-2', '세미나', 1) || ' ' || pg_temp.line('98-2', '세미나', 2),
  '2098-09-04 ["테스트회원", "테스트임원"] 2098-09-11 ["테스트동명(99기)", "테스트동명(98기)", "테스트발표"]',
  'talks.move: each takes the other''s place');
select lives_ok($$ select ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
  (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":20}') -> 'batches') b where b ->> 'summary' like 'talks.move:%맞바꿈' limit 1))) $$,
  'history.undo: takes back the swap');
select is(pg_temp.line('98-2', '세미나', 1), '2098-09-04 ["테스트발표", "테스트임원"]', 'history.undo: as before the swap');

-- ---------------------------------------------------------------------------
-- Momentum: tracks and presenters together.

select throws_ok($$ select ops.schedule_set('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","tracks":["TCV"]}') $$, '22023', 'OPS_INVALID_ARGS', 'schedule.set: Seminar has no tracks');
select is(ops.schedule_set('00000000-0000-4000-8000-0000000000a1', '{"season":"98-여름","kind":"시니어 모멘텀","tracks":"TCV, TNLP",
    "rows":"1회 2098-07-10 | TCV: 테스트회원, 테스트발표 | TNLP: 테스트임원; 2회 2098-07-17 | TNLP: 테스트회원"}') -> 'tracks',
  '["TCV","TNLP"]'::jsonb, 'schedule.set: names the tracks and fills them');
select is(pg_temp.line('98-여름', 'momentum', 1), '2098-07-10 TCV ["테스트회원", "테스트발표"] / 2098-07-10 TNLP ["테스트임원"]',
  'schedule.get: a row per track, in the run''s order');
select throws_ok($$ select pg_temp.set_rows('98-여름', 'momentum', '"1회 | 테스트회원"') $$,
  '22023', 'OPS_INVALID_ARGS', 'schedule.set: presenters need a track where the run has them');
select throws_ok($$ select ops.schedule_set('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-여름","kind":"momentum","tracks":["TCV"]}') $$, '22023', 'OPS_INVALID_ARGS',
  'schedule.set: a track with talks is not taken away');
select lives_ok($$ select pg_temp.set_rows('98-여름', 'momentum', '"1회 | TCV: 테스트발표"') $$, 'schedule.set: one track alone');
select is(pg_temp.line('98-여름', 'momentum', 1), '2098-07-10 TCV ["테스트발표"] / 2098-07-10 TNLP ["테스트임원"]',
  'schedule.set: the other track stays');
select lives_ok($$ select pg_temp.set_rows('98-여름', 'momentum', '"1회 |"') $$, 'schedule.set: an empty cell empties the session');

-- Two talks of one speaker in one session: only the id tells them apart.
create function pg_temp.move_refused(p_args jsonb) returns text language plpgsql as $$
declare said text;
begin
  perform pg_temp.move(p_args);
  return null;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  return regexp_replace(said, '.*\)\. ', '');
end;
$$;
do $$ begin perform pg_temp.set_rows('98-여름', 'momentum', '"1회 | TCV: 테스트발표 | TNLP: 테스트발표\n2회 2098-07-17 | TCV: 테스트기술"'); end $$;
select is(pg_temp.move_refused('{"season":"98-여름","kind":"momentum","speaker":"테스트발표","number":1,"to":2}'),
  'season, kind, number, speaker 대신 talk에 발표의 id를 지정해 주세요.', 'talks.move: two talks in one session are told apart by id');
select is(pg_temp.move_refused('{"season":"98-여름","kind":"momentum","speaker":"테스트기술","swap_with":"테스트발표","to":1}'),
  'talk에 그중 한 발표의 id를, swap_with에 맞바꿀 발표자를 지정해 주세요.', 'talks.move: as is the one to swap with');
select lives_ok($$ select pg_temp.move(jsonb_build_object('talk', (ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-여름","kind":"momentum","number":1}') #>> '{sessions,0,talks,0,id}'), 'to', 2)) $$, 'talks.move: and moved by it');

-- What a commit does, still as aiku_agent: the checks left for the end (a run's tracks) must read the tables.
select lives_ok('set constraints all immediate', 'every write above holds at commit, as aiku_agent');

reset role;
select * from finish();
rollback;
