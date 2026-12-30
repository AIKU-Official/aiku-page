-- The roster writes through the ops functions (20261222000020_ops_roster_writes.sql):
-- members.add / update / remove, positions.list / set / remove, generations.add.
-- Run with `pnpm db:test`. Everything happens in one transaction that is rolled
-- back; the fixtures are made-up people in made-up generations (98기, 99기) and
-- dates (2098), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(52);

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so its officers are current.
--   b1 회장 (presidency level)   b2 plain member   b3 기술학술부장 (tech level)
--   b4, b5 share a name        b6 root            b7 leaves (has attendance, a past title)

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000b1', '99기', '테스트회장', 'junior'),
  ('00000000-0000-4000-8000-0000000000b2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000b3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000b4', '99기', '테스트동명', 'junior'),
  ('00000000-0000-4000-8000-0000000000b5', '98기', '테스트동명', 'senior'),
  ('00000000-0000-4000-8000-0000000000b6', '98기', '테스트루트', 'senior'),
  ('00000000-0000-4000-8000-0000000000b7', '98기', '테스트탈회', 'senior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

insert into public.member_positions (member_id, generation_id, title)
select x.id::uuid, g.id, x.title
from (values
  ('00000000-0000-4000-8000-0000000000b1', '99기', '회장'),
  ('00000000-0000-4000-8000-0000000000b3', '99기', '기술학술부장'),
  ('00000000-0000-4000-8000-0000000000b7', '98기', '부회장')
) as x (id, generation, title)
join public.generations g on g.name = x.generation;
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.id = p.generation_id
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000b6');
insert into public.member_access (member_id, level, generation_number)
values ('00000000-0000-4000-8000-0000000000b7', 'recruiting', 99);

-- Five Seminar sessions in 2098-2, all attended by the member who leaves.
insert into public.activity_sessions (kind, title, held_on)
select 'seminar', n || '회', make_date(2098, 9, 1) + n * 7 from generate_series(1, 5) as n;
insert into public.attendance (session_id, member_id, status)
select s.id, '00000000-0000-4000-8000-0000000000b7', 'present'
from public.activity_sessions s
where s.kind = 'seminar' and s.held_on between '2098-09-01' and '2098-12-31';

-- And a mark from when 뒤풀이 still took attendance.
update public.session_kinds set takes_attendance = true where code = 'afterparty';
insert into public.activity_sessions (id, kind, title, held_on)
values ('00000000-0000-4000-8000-0000000000c1', 'afterparty', '테스트 뒤풀이', '2098-10-01');
insert into public.attendance (session_id, member_id, status)
values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b7', 'present');
update public.session_kinds set takes_attendance = false where code = 'afterparty';

-- A dry run's plan: the OPS_DRY_RUN error's detail, or null when the command did not raise it.
create function pg_temp.dry_run(p_sql text)
returns jsonb
language plpgsql
as $$
declare
  detail text;
begin
  execute p_sql;
  return null;
exception when sqlstate 'AK001' then
  get stacked diagnostics detail = pg_exception_detail;
  return detail::jsonb;
end;
$$;

-- pgTAP lives in the extensions schema; let aiku_agent run it for the rest of this
-- (rolled-back) transaction.
grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- ---------------------------------------------------------------------------
-- Who may write the roster.

select throws_ok($$ select ops.members_add('00000000-0000-4000-8000-0000000000b3', '{"names":"테스트신입","generation":99}') $$,
  '42501', 'OPS_FORBIDDEN', 'the tech level cannot add members');
select throws_ok($$ select ops.positions_set('00000000-0000-4000-8000-0000000000b3', '{"member":"테스트회원","title":"부회장"}') $$,
  '42501', 'OPS_FORBIDDEN', 'the tech level cannot set positions');
select throws_ok($$ select ops.generations_add('00000000-0000-4000-8000-0000000000b3', '{"number":100}') $$,
  '42501', 'OPS_FORBIDDEN', 'the tech level cannot add generations');
select lives_ok($$ select ops.positions_list('00000000-0000-4000-8000-0000000000b3', '{}') $$,
  'the tech level reads positions');
select throws_ok($$ select ops.members_update('00000000-0000-4000-8000-0000000000b2', '{"members":"테스트회원","set_department":"수학과"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member cannot update members, even themselves');
select throws_ok($$ select ops.positions_list('00000000-0000-4000-8000-0000000000b2', '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member cannot list positions');

-- ---------------------------------------------------------------------------
-- members.add

select is(pg_temp.dry_run($$ select ops.members_add('00000000-0000-4000-8000-0000000000b1',
    '{"names":"테스트신입1, 테스트신입2","generation":99,"dry_run":true}') $$) ->> 'count',
  '2', 'a dry run of members.add plans two members');
select is((select count(*)::int from ops.members_find('00000000-0000-4000-8000-0000000000b1', '{"query":"테스트신입"}') as r,
            jsonb_array_elements(r -> 'candidates')), 0,
  'the dry run left no member behind');
select is((select jsonb_agg(jsonb_build_array(x ->> 'name', x ->> 'generation', x ->> 'grade', x ->> 'department'))
           from (select ops.members_add('00000000-0000-4000-8000-0000000000b1',
                   '{"names":["테스트신입1","테스트신입2"],"generation":99,"department":"컴퓨터학과"}') as r) s,
                jsonb_array_elements(s.r -> 'members') as x),
  '[["테스트신입1", "99기", "junior", "컴퓨터학과"], ["테스트신입2", "99기", "junior", "컴퓨터학과"]]'::jsonb,
  'members.add makes the members in order, as juniors of 99기 with the department');
select set_eq($$ select jsonb_object_keys(ops.members_find('00000000-0000-4000-8000-0000000000b1',
                   '{"query":"테스트신입1"}') -> 'candidates' -> 0) $$,
  array['id', 'name', 'generation', 'generation_number', 'department', 'grade', 'exact'],
  'a new member comes back without student IDs, emails, accounts or pictures');
select throws_ok($$ select ops.members_add('00000000-0000-4000-8000-0000000000b1', '{"names":"테스트회원, 테스트새사람","generation":99}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a name already in the generation is refused');
select throws_ok($$ select ops.members_add('00000000-0000-4000-8000-0000000000b1', '{"names":"테스트새사람, 테스트새사람","generation":99}') $$,
  '22023', 'OPS_INVALID_ARGS', 'the same name twice in the list is refused');
select throws_ok($$ select ops.members_add('00000000-0000-4000-8000-0000000000b1', '{"names":"테스트새사람","generation":97}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a generation that does not exist is not made on the way');
select throws_ok($$ select ops.members_add('00000000-0000-4000-8000-0000000000b1', '{"names":"테스트새사람(99)","generation":99}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a name that looks like a reference with a generation is refused');

-- ---------------------------------------------------------------------------
-- members.update

select throws_ok($$ select ops.members_update('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트동명","set_department":"물리학과"}') $$,
  'P0003', 'OPS_AMBIGUOUS', 'a name two members share is refused, not guessed');
select is(ops.members_update('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트동명(98)","set_department":"물리학과"}')
    -> 'changed' -> 0 -> 'after' ->> 'department',
  '물리학과', 'the generation in the reference picks one of them');
select is(pg_temp.dry_run($$ select ops.members_update('00000000-0000-4000-8000-0000000000b1',
    '{"generation":99,"set_grade":"시니어","dry_run":true}') $$) ->> 'count',
  '6', 'a dry run of "99기 전원 시니어로" plans six members');
select is((ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트회원"}') ->> 'grade'),
  'junior', 'the dry run changed no grade');
select is((select x from jsonb_array_elements(ops.members_update('00000000-0000-4000-8000-0000000000b1',
             '{"generation":99,"set_grade":"senior"}') -> 'changed') as x
           where x ->> 'id' = '00000000-0000-4000-8000-0000000000b1'),
  jsonb_build_object('id', '00000000-0000-4000-8000-0000000000b1', 'name', '테스트회장',
    'before', jsonb_build_object('grade', 'junior', 'grade_pinned', false),
    'after', jsonb_build_object('grade', 'senior', 'grade_pinned', true)),
  'members.update answers each member''s changed fields before and after, and pins the grade');
select is(jsonb_array_length(ops.members_update('00000000-0000-4000-8000-0000000000b1',
    '{"generation":99,"set_grade":"senior"}') -> 'unchanged'),
  6, 'running it again changes nobody');
select throws_ok($$ select ops.members_update('00000000-0000-4000-8000-0000000000b1', '{"generation":99,"set_name":"테스트"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'set_name is refused for more than one member');
select throws_ok($$ select ops.members_update('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트신입1","set_name":"테스트회원"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a rename to a name the generation already has is refused');
select throws_ok($$ select ops.members_update('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트신입1"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an update with nothing to set is refused');
select is(ops.members_update('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트신입2","set_name":"테스트새이름","set_generation":98}')
    -> 'changed' -> 0 -> 'after',
  '{"name": "테스트새이름", "generation": "98기", "generation_number": 98}'::jsonb,
  'one member is renamed and moved to another generation');

-- ---------------------------------------------------------------------------
-- members.remove

select throws_ok($$ select ops.members_remove('00000000-0000-4000-8000-0000000000b1', '{"generation":98}') $$,
  '22023', 'OPS_INVALID_ARGS', 'members.remove takes no filters');
select throws_ok($$ select ops.members_remove('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트회장"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an officer cannot remove themselves');
select throws_ok($$ select ops.members_remove('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트루트"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a root member cannot be removed');
select is(pg_temp.dry_run($$ select ops.members_remove('00000000-0000-4000-8000-0000000000b1',
    '{"members":"테스트탈회","dry_run":true}') $$) -> 'members' -> 0 -> 'deleted',
  '{"account": false, "profile": false, "positions": 1, "next_positions": 0, "access": 2, "attendance": 6, "point_entries": 0}'::jsonb,
  'the dry run counts what goes with the member');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트탈회"}') ->> 'id',
  '00000000-0000-4000-8000-0000000000b7', 'the dry run removed nobody');

do $$ begin
  perform set_config('test.removal',
    ops.members_remove('00000000-0000-4000-8000-0000000000b1', '{"members":"테스트탈회"}') ->> 'batch', true);
end $$;
select throws_ok($$ select ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트탈회"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'members.remove takes the member off the roster');
select is((ops.attendance_get('00000000-0000-4000-8000-0000000000b1', '{"season":"98-2","kind":"seminar","number":1}')
    -> 'marks')::text, '[]', 'their attendance went with them');

select is(ops.history_undo('00000000-0000-4000-8000-0000000000b1', jsonb_build_object('batch', current_setting('test.removal'))) ->> 'reverts',
  current_setting('test.removal'), 'history.undo takes the removal back');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트탈회"}') -> 'positions',
  '[{"code": "vice_president", "title": "부회장", "generation": "98기"}]'::jsonb, 'the member is back with their past title');
select is(jsonb_array_length(ops.attendance_get('00000000-0000-4000-8000-0000000000b1',
    '{"member":"테스트탈회","season":"98-2"}') -> 'sessions'),
  6, 'and with their attendance, that of a kind which no longer takes any too');
select ok(exists (select 1 from jsonb_array_elements(ops.access_list('00000000-0000-4000-8000-0000000000b1', '{}') -> 'members') m
    where m ->> 'name' = '테스트탈회'), 'and the rights given to them');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트동명(98)"}') ->> 'id',
  '00000000-0000-4000-8000-0000000000b5', 'members.get reads a name with its generation');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트동명","generation":99}') ->> 'id',
  '00000000-0000-4000-8000-0000000000b4', 'or the generation apart');
select throws_ok($$ select ops.members_get('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트동명"}') $$,
  'P0003', 'OPS_AMBIGUOUS', 'and neither when two share the name');

-- ---------------------------------------------------------------------------
-- positions

select is(ops.positions_list('00000000-0000-4000-8000-0000000000b1', '{}') -> 'titles',
  '["회장", "부회장", "기획집행부장", "재정총무부장", "대외협력부장", "홍보전략부장", "기술학술부장",
    "기획집행부원", "재정총무부원", "대외협력부원", "홍보전략부원", "기술학술부원"]'::jsonb, 'positions.list names the titles the table allows');
select throws_ok($$ select ops.positions_set('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트회원","title":"총무"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an unknown title is refused');
select is((select jsonb_agg(jsonb_build_array(x ->> 'title', x -> 'member' ->> 'name'))
           from jsonb_array_elements(ops.positions_set('00000000-0000-4000-8000-0000000000b1',
             '{"member":"테스트회원","title":"부회장"}') -> 'positions') as x),
  '[["회장", "테스트회장"], ["부회장", "테스트회원"], ["기술학술부장", "테스트기술"]]'::jsonb,
  'positions.set gives the newest generation a 부회장');
select is((select jsonb_build_object('member', r -> 'member' ->> 'id', 'already_held', r -> 'already_held',
             'replaced', r -> 'replaced' -> 0 ->> 'id', 'your_access', r -> 'your_access', 'dry_run', r -> 'dry_run')
           from pg_temp.dry_run($$ select ops.positions_set('00000000-0000-4000-8000-0000000000b1',
             '{"member":"테스트동명(99)","title":"회장","dry_run":true}') $$) as r),
  jsonb_build_object('member', '00000000-0000-4000-8000-0000000000b4', 'already_held', false,
    'replaced', '00000000-0000-4000-8000-0000000000b1',
    'your_access', '{"before": "presidency", "after": "general"}'::jsonb, 'dry_run', true),
  'handing 회장 over names who is replaced and that the actor loses their access');
select is(ops.positions_list('00000000-0000-4000-8000-0000000000b1', '{}') -> 'positions' -> 0 -> 'member' ->> 'name',
  '테스트회장', 'the dry run kept the 회장');
select is(ops.positions_set('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트회원","title":"부회장"}')
    ->> 'already_held', 'true', 'setting a title the member already holds changes nothing');
select is(ops.positions_remove('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트회원"}') -> 'removed',
  '["부회장"]'::jsonb, 'positions.remove takes the member''s titles in the newest generation away');
select throws_ok($$ select ops.positions_remove('00000000-0000-4000-8000-0000000000b1', '{"member":"테스트회원","title":"회장"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'removing a title the member does not hold is refused');

-- ---------------------------------------------------------------------------
-- generations.add

select throws_ok($$ select ops.generations_add('00000000-0000-4000-8000-0000000000b1', '{"number":99}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a generation that exists is refused');
select throws_ok($$ select ops.generations_add('00000000-0000-4000-8000-0000000000b1', '{"number":100}') $$,
  '42501', 'OPS_FORBIDDEN', 'a president who is not root cannot add the next generation and lose the right to name its officers');
select is((select jsonb_agg(x -> 'level') from jsonb_array_elements(pg_temp.dry_run($$
    select ops.generations_add('00000000-0000-4000-8000-0000000000b6', '{"number":100,"dry_run":true}') $$)
    -> 'access_ended') as x),
  '["presidency", "tech", "recruiting"]'::jsonb, 'a dry run names whose rights end with the term');
select ok((select bool_and(x ->> 'generation' = '98기') and count(*) >= 3
           from jsonb_array_elements(pg_temp.dry_run($$
             select ops.generations_add('00000000-0000-4000-8000-0000000000b6', '{"number":100,"dry_run":true}') $$)
             -> 'retired_to_ob') as x),
  'a dry run lists the 98기 members who would become OB');
select is(ops.generations_add('00000000-0000-4000-8000-0000000000b6', '{"number":100}') -> 'generation' ->> 'name',
  '100기', 'a root adds 100기');
select is(ops.members_get('00000000-0000-4000-8000-0000000000b6', '{"member":"테스트동명","generation":98}') ->> 'grade',
  'ob', 'and 98기 is OB now');

select * from finish();
rollback;
