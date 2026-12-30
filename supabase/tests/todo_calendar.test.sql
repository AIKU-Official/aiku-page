-- A member's TODO and calendar address (20261226000040_todo_calendar.sql). Run
-- with `pnpm db:test`; made-up people, everything is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(22);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000f1', '테스트시니어', 'senior'),
  ('00000000-0000-4000-8000-0000000000f2', '테스트주니어', 'junior'),
  ('00000000-0000-4000-8000-0000000000f3', '테스트활동', 'active_ob'),
  ('00000000-0000-4000-8000-0000000000f4', '테스트명예', 'ob')) as x (id, name, grade)
join public.generations g on g.name = '99기';

-- Only the made-up sessions: whatever is stored near today is left out of the way.
delete from public.activity_sessions where held_on between ops.today() - 40 and ops.today() + 40;
insert into public.activity_sessions (id, kind, title, number, held_on) values
  ('00000000-0000-4000-8000-00000000f101', 'seminar', '901회', 901, ops.today() - 15),
  ('00000000-0000-4000-8000-00000000f102', 'seminar', '902회', 902, ops.today() - 3),
  ('00000000-0000-4000-8000-00000000f103', 'seminar', '903회', 903, ops.today() + 20),
  ('00000000-0000-4000-8000-00000000f104', 'ot', '테스트 총회', null, ops.today() + 6),
  ('00000000-0000-4000-8000-00000000f105', 'ot', '테스트 나중', null, ops.today() + 7),
  ('00000000-0000-4000-8000-00000000f106', 'juniormomentum', '901회', 901, ops.today() + 2),
  ('00000000-0000-4000-8000-00000000f108', 'afterparty', '테스트 뒤풀이', null, ops.today() + 3),
  ('00000000-0000-4000-8000-00000000f107', 'notice', '테스트 공지', null, ops.today() + 1);
insert into public.session_talks (id, session_id, title, sort_order) values
  ('00000000-0000-4000-8000-00000000f201', '00000000-0000-4000-8000-00000000f101', '옛 발표', 0),
  ('00000000-0000-4000-8000-00000000f202', '00000000-0000-4000-8000-00000000f102', '남의 발표', 0),
  ('00000000-0000-4000-8000-00000000f203', '00000000-0000-4000-8000-00000000f102', '내 발표', 1),
  ('00000000-0000-4000-8000-00000000f204', '00000000-0000-4000-8000-00000000f103', '', 0),
  ('00000000-0000-4000-8000-00000000f206', '00000000-0000-4000-8000-00000000f106', '주니어 발표', 0);
insert into public.session_talk_speakers (talk_id, member_id, name, sort_order) values
  ('00000000-0000-4000-8000-00000000f203', '00000000-0000-4000-8000-0000000000f1', '테스트시니어', 0),
  ('00000000-0000-4000-8000-00000000f204', '00000000-0000-4000-8000-0000000000f1', '테스트시니어', 0),
  ('00000000-0000-4000-8000-00000000f204', '00000000-0000-4000-8000-0000000000f3', '테스트활동', 1);

create function pg_temp.todos(p_member text)
returns text
language sql
as $$
  select string_agg(concat_ws(' ', i ->> 'type', i ->> 'kind', i ->> 'title'), ' / ' order by o)
  from jsonb_array_elements(public.member_todos(p_member::uuid)) with ordinality as u(i, o)
$$;

select is(pg_temp.todos('00000000-0000-4000-8000-0000000000f1'),
  'slides seminar 903회 / session ot 테스트 총회',
  'a senior: slides of a coming talk and the week''s event; no past or Junior Momentum session');
select is(pg_temp.todos('00000000-0000-4000-8000-0000000000f2'),
  'session juniormomentum 901회 / session ot 테스트 총회',
  'a junior: their own Momentum and the week''s event');
select is(pg_temp.todos('00000000-0000-4000-8000-0000000000f3'), 'slides seminar 903회',
  '활동 OB are asked only for the slides of their own talk');
select is(public.member_todos('00000000-0000-4000-8000-0000000000f4'), '[]'::jsonb, 'OB have nothing to do');

-- Doing each takes it off.
insert into public.session_talk_files (talk_id, path, name)
values ('00000000-0000-4000-8000-00000000f204', 'talks/00000000-0000-4000-8000-00000000f204/test.pdf', 'test.pdf');
select is(pg_temp.todos('00000000-0000-4000-8000-0000000000f1'), 'session ot 테스트 총회',
  'slides that went up leave the list');

-- The calendar's keys.
select is((select count(*) from public.members m where not exists
  (select 1 from access.calendar_feeds f where f.member_id = m.id)), 0::bigint, 'every member has a key, new ones too');
select is(public.calendar_feed_member(public.calendar_feed_key('00000000-0000-4000-8000-0000000000f1')),
  '00000000-0000-4000-8000-0000000000f1'::uuid, 'a key opens its member''s calendar');
select is(public.calendar_feed_member('nothing'), null, 'an unknown key opens none');
select ok(not has_table_privilege(r, 'access.calendar_feeds', 'SELECT'), r || ' cannot read the keys')
from unnest(array['anon', 'authenticated', 'aiku_agent']) as r;
select ok(not has_function_privilege(r, 'public.calendar_feed_member(text)', 'EXECUTE')
  and not has_function_privilege(r, 'public.calendar_feed_key(uuid)', 'EXECUTE')
  and not has_function_privilege(r, 'public.member_todos(uuid)', 'EXECUTE'), r || ' cannot call the site''s functions')
from unnest(array['anon', 'authenticated', 'aiku_agent']) as r;

-- Through ops, a plain member for themselves.
create temp table before as select public.calendar_feed_key('00000000-0000-4000-8000-0000000000f2') as key;
select is(ops.todo_list('00000000-0000-4000-8000-0000000000f2', '{}') ->> 'count', '2', 'todo.list counts the member''s own');
select is(ops.calendar_link('00000000-0000-4000-8000-0000000000f2', '{}') ->> 'url',
  (select 'https://aiku.kr/calendar/' || key || '.ics' from before), 'calendar.link gives the member''s address');
select ok(ops.calendar_link('00000000-0000-4000-8000-0000000000f3', '{}') ->> 'url' is not null, '활동 OB have an address too');
select throws_ok($$ select ops.calendar_link('00000000-0000-4000-8000-0000000000f4', '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'OB, who have no Dashboard, are given none');
select throws_ok($$ select ops.calendar_renew('00000000-0000-4000-8000-0000000000f4', '{"dry_run": true}') $$,
  '42501', 'OPS_FORBIDDEN', 'nor a new one');
select throws_ok($$ select ops.calendar_renew('00000000-0000-4000-8000-0000000000f2', '{"dry_run": true}') $$,
  'AK001', 'OPS_DRY_RUN', 'calendar.renew has a dry run');
select is(public.calendar_feed_key('00000000-0000-4000-8000-0000000000f2'), (select key from before),
  'the dry run kept the key');
create temp table after as select ops.calendar_renew('00000000-0000-4000-8000-0000000000f2', '{}') as answer;
select ok((select answer ->> 'url' from after) = 'https://aiku.kr/calendar/' || public.calendar_feed_key('00000000-0000-4000-8000-0000000000f2') || '.ics'
  and public.calendar_feed_member((select key from before)) is null, 'a new address ends the old one');

select * from finish();
rollback;
