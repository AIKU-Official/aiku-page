-- The rules of the roster and the changes made of several operations
-- (20261231000160_member_rules.sql): what a write warns of, and ops.run_steps.
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- made-up generations (97기 to 99기, the last one in office).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(39);

create function pg_temp.who(p_member text) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-0000000000' || p_member)::uuid
$$;

insert into public.generations (name) values ('97기'), ('98기'), ('99기');
insert into public.members (id, generation_id, name, grade, grade_pinned)
select pg_temp.who(x.id), g.id, x.name, x.grade, x.grade in ('ob', 'active_ob')
from (values ('d1', '98기', '테스트루트', 'senior'), ('d2', '99기', '테스트회장', 'junior'),
             ('d3', '99기', '테스트부회장', 'junior'), ('d4', '99기', '테스트가', 'junior'),
             ('d5', '99기', '테스트나', 'junior'), ('d6', '97기', '테스트명예', 'ob'),
             ('d7', '97기', '테스트활동', 'active_ob')) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;
delete from access.roots where true;
insert into access.roots (member_id) values (pg_temp.who('d1'));
insert into auth.users (id, email) values (pg_temp.who('d4'), 'rules-test@example.com');
insert into public.member_accounts (user_id, member_id) values (pg_temp.who('d4'), pg_temp.who('d4'));
select ops.positions_set(pg_temp.who('d1'), '{"member":"테스트회장","title":"president"}');
select ops.positions_set(pg_temp.who('d1'), '{"member":"테스트부회장","title":"vice_president"}');

-- What a write would warn of, asked with a dry run; the answer with `p_key` as well.
create function pg_temp.plan_of(p_function text, p_args jsonb, p_actor text default 'd1') returns jsonb language plpgsql as $$
declare said text;
begin
  execute format('select ops.%I($1, $2)', p_function) using pg_temp.who(p_actor), p_args || '{"dry_run":true}';
  return null;
exception when sqlstate 'AK001' then
  get stacked diagnostics said = pg_exception_detail;
  return said::jsonb;
end $$;
create function pg_temp.warns(p_function text, p_args jsonb, p_actor text default 'd1') returns text language sql as $$
  select coalesce(string_agg(w, ' / '), '') from jsonb_array_elements_text(
    coalesce(pg_temp.plan_of(p_function, p_args, p_actor) -> 'warnings', '[]')) w
$$;

-- ---------------------------------------------------------------------------
-- A right against the position and the grade
-- ---------------------------------------------------------------------------

select is(pg_temp.warns('access_set', '{"members":"테스트가","level":"presidency"}'),
  '테스트가: 회장단 권한은 현재 기수의 회장과 부회장, 공동 권한 기간에는 차기 기수의 회장과 부회장에게도 맞는 권한입니다.', '회장단 without the position');
select is(pg_temp.warns('access_set', '{"members":"테스트나, 테스트가","level":"tech"}'),
  '테스트가, 테스트나: 기술학술부장 권한은 현재 기수의 기술학술부장, 공동 권한 기간에는 차기 기수의 기술학술부장에게도 맞는 권한입니다.', 'several members, one line a rule');
select is(pg_temp.warns('access_set', '{"members":"테스트부회장","level":"general"}'),
  '테스트부회장: 일반 권한은 현재 직책(99기 부회장)에 맞지 않습니다. 맞는 권한은 회장단입니다.', 'less than the position is due');
select is(pg_temp.warns('access_set', '{"members":"테스트가","level":"external"}'),
  '테스트가: 외부 권한은 주니어 등급에 맞지 않습니다. 맞는 권한은 일반입니다.', '외부 for an active member');
select is(pg_temp.warns('access_set', '{"members":"테스트명예","level":"general"}'),
  '테스트명예: 일반 권한은 OB 등급에 맞지 않습니다. 맞는 권한은 외부입니다.', '일반 for an OB');
select is(pg_temp.warns('access_set', '{"members":"테스트활동","level":"general"}'), '테스트활동: 이미 일반 권한입니다.', '일반 is what anyone active has');
select is(pg_temp.warns('access_set', '{"members":"테스트가","level":"general"}'),
  '테스트가: 이미 일반 권한입니다.', 'what changes nothing says so');
select is(pg_temp.warns('access_set', '{"members":"테스트루트","level":"general"}'),
  '테스트루트: 루트 권한이 그대로 유지됩니다.', 'as does what the root keeps');
select is(pg_temp.warns('access_set', '{"members":"테스트회장","level":"general"}', 'd2'),
  '테스트회장: 일반 권한은 현재 직책(99기 회장)에 맞지 않습니다. 맞는 권한은 회장단입니다. / 본인의 권한이 낮아집니다. 변경 후 직접 되돌릴 수 없습니다.',
  'giving up the right to change rights');
select is(pg_temp.warns('roots_transfer', '{"member":"테스트가"}'),
  '테스트가: 회장단 권한이 없는 학회원입니다. 현재 권한은 일반입니다.', 'the root''s rights to whom they do not come next');

-- ---------------------------------------------------------------------------
-- A grade against the generation and the position
-- ---------------------------------------------------------------------------

select is(pg_temp.warns('members_update', '{"members":"테스트가","set_department":"컴퓨터학과"}'), '', 'an ordinary change warns of nothing');
select is(pg_temp.warns('members_update', '{"members":"테스트가","set_grade":"senior"}'),
  '테스트가: 시니어 등급은 99기에 맞지 않습니다. 99기는 현재 주니어입니다.', 'a grade that is not the generation''s');
select is(pg_temp.warns('members_update', '{"members":"테스트활동","set_grade":"senior","set_grade_pinned":true}'),
  '테스트활동: 시니어 등급은 97기에 맞지 않습니다. 97기는 현재 OB입니다.', 'nor is one of an older generation');
select is(pg_temp.warns('members_update', '{"members":"테스트활동","set_grade":"ob"}'), '', '활동 OB and OB both are');
select ok(pg_temp.warns('members_update', '{"members":"테스트부회장","set_grade":"ob","set_grade_pinned":true}')
  like '%테스트부회장: OB 등급은 99기 부회장 직책에 맞지 않습니다.%', 'an OB holds no position');
select is(pg_temp.warns('members_add', '{"names":"테스트다","generation":99,"grade":"senior"}'),
  '테스트다: 시니어 등급은 99기에 맞지 않습니다. 99기는 현재 주니어입니다.', 'a new member is asked about too');
select is(pg_temp.warns('members_add', '{"names":"테스트다","generation":99}'), '', 'and is ordinary with the generation''s grade');

-- ---------------------------------------------------------------------------
-- Positions
-- ---------------------------------------------------------------------------

select is(pg_temp.warns('positions_set', '{"member":"테스트가","title":"president"}'),
  '테스트회장: 99기 회장 직책이 해제됩니다.', 'whoever is replaced is named');
select is(pg_temp.warns('positions_set', '{"member":"테스트가","title":"president","keep_others":true}'), '', 'two may hold one position');
select is(pg_temp.warns('positions_set', '{"member":"테스트부회장","title":"planning_lead"}'),
  '테스트부회장: 99기 직책이 둘 이상입니다: 부회장, 기획집행부장.', 'one member with two positions');
select is(pg_temp.warns('positions_remove', '{"member":"테스트부회장"}'),
  '99기 부회장 직책이 공석이 됩니다.', 'a position left to nobody');
select is(pg_temp.warns('positions_set', '{"member":"테스트가","title":"planning_member"}'), '', 'the members of a department are several');
select is(pg_temp.warns('members_remove', '{"members":"테스트부회장"}'), '99기 부회장 직책이 공석이 됩니다.', 'as when its holder leaves');

-- What did not fit before is not said again.
select ok((ops.access_set(pg_temp.who('d1'), '{"members":"테스트가","level":"presidency"}') -> 'warnings') ? '테스트가: 회장단 권한은 현재 기수의 회장과 부회장, 공동 권한 기간에는 차기 기수의 회장과 부회장에게도 맞는 권한입니다.',
  'a warned change is not refused: its answer carries the warning');
select is(pg_temp.warns('members_update', '{"members":"테스트가","set_department":"수학과"}'), '', 'and later changes do not repeat it');

-- ---------------------------------------------------------------------------
-- Several operations as one change
-- ---------------------------------------------------------------------------

create function pg_temp.steps(p_steps jsonb, p_accepted jsonb default '[]', p_actor text default 'd1') returns jsonb language plpgsql as $$
declare said text;
begin
  return ops.run_steps(pg_temp.who(p_actor), jsonb_build_object('steps', p_steps, 'accepted', p_accepted));
exception when sqlstate 'AK001' then
  get stacked diagnostics said = pg_exception_detail;
  return said::jsonb;
end $$;
create function pg_temp.holder(p_title text) returns text language sql as $$
  select string_agg(m.name, ', ' order by m.name) from public.member_positions p
  join public.members m on m.id = p.member_id join public.generations g on g.number = p.generation_number
  where g.name = '99기' and p.title = p_title
$$;
-- 부회장 becomes 회장: on the way they hold both positions, in the end one.
create temp table promotion as select '[{"function":"positions_set","args":{"member":"테스트부회장","title":"president"}},
  {"function":"positions_remove","args":{"member":"테스트부회장","title":"vice_president"}}]'::jsonb as steps,
  '["테스트회장: 99기 회장 직책이 해제됩니다.", "99기 부회장 직책이 공석이 됩니다."]'::jsonb as warnings;

select is(pg_temp.steps(steps), jsonb_build_object('results', '[]'::jsonb, 'warnings', warnings),
  'the rules are asked of what comes out, not of the steps on the way') from promotion;
select is(pg_temp.holder('회장'), '테스트회장', 'nothing is kept while something is not accepted');
select is(pg_temp.steps(steps, '["테스트회장: 99기 회장 직책이 해제됩니다."]') -> 'warnings', '["99기 부회장 직책이 공석이 됩니다."]'::jsonb,
  'only what was not accepted yet is said') from promotion;
create temp table promoted as select pg_temp.steps(steps, warnings) as answer from promotion;
select is((select jsonb_build_array(answer -> 'warnings', jsonb_array_length(answer -> 'results')) from promoted), '[[], 2]'::jsonb,
  'accepted, it is done and each step answers');
select is(pg_temp.holder('회장') || coalesce(pg_temp.holder('부회장'), ''), '테스트부회장', 'and kept');
select is((select count(distinct r ->> 'batch') from promoted, jsonb_array_elements(answer -> 'results') r), 1::bigint,
  'as one entry of the change history');
select is((select b.summary from public.admin_change_batches b, promoted where b.id = (answer #>> '{results,0,batch}')::uuid),
  'positions.set: 99기 회장 테스트부회장 (테스트회장 대신) · positions.remove: 99기 테스트부회장 부회장', 'which names both');
select ok(ops.history_undo(pg_temp.who('d1'), jsonb_build_object('batch', (select answer #>> '{results,0,batch}' from promoted))) is not null
  and pg_temp.holder('회장') = '테스트회장' and pg_temp.holder('부회장') = '테스트부회장', 'and is undone at once');

-- All or nothing, and nothing a caller could not do otherwise.
select throws_ok($$ select ops.run_steps(pg_temp.who('d1'), '{"steps":[
  {"function":"members_update","args":{"members":"테스트나","set_department":"물리학과"}},
  {"function":"positions_remove","args":{"member":"테스트나"}}]}') $$, 'P0002', null, 'a step refused refuses the change');
select is((select department from public.members where id = pg_temp.who('d5')), '', 'the steps before it are not kept');
select throws_ok($$ select ops.run_steps(pg_temp.who('d5'), '{"steps":[{"function":"members_update","args":{"members":"테스트나","set_name":"테스트"}}]}') $$,
  '42501', null, 'each step asks for its own right');
select throws_ok(format($$ select ops.run_steps(pg_temp.who('d1'), '{"steps":[{"function":"%s","args":{}}]}') $$, name), '22023', 'OPS_INVALID_ARGS',
  'only the operations are steps: not ' || name) from unnest(array['warn', 'history_undo', 'history_clear']) as name;

select * from finish();
rollback;
