-- Winter and summer start on their OT (20261231000170_seasons_start_on_ot.sql): the
-- seasons' days follow the calendar, and what is filed by its day follows them. Run with
-- `pnpm db:test`. One transaction, rolled back, in seasons of its own.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(37);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select '00000000-0000-4000-8000-0000000000c1', g.id, '테스트루트', 'junior' from public.generations g where g.name = '99기';
delete from access.roots where true;
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000c1');
insert into public.seasons (name) select unnest(array['97-1', '97-여름', '97-2', '98-겨울', '98-1']) on conflict do nothing;

create function pg_temp.days(p_season text) returns text language sql as $$
  select to_char(starts_on, 'YYYY-MM-DD') || ' ' || to_char(ends_on, 'YYYY-MM-DD') from public.seasons where name = p_season
$$;
create function pg_temp.filed(p_title text) returns text language sql as $$
  select s.name from public.activity_sessions a join public.seasons s on s.id = a.season_id where a.title = p_title
$$;
create function pg_temp.op(p_name text, p_args jsonb) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  execute format('select ops.%I($1, $2)', p_name) using '00000000-0000-4000-8000-0000000000c1'::uuid, p_args into answer;
  return answer;
end;
$$;

-- With no OT on the calendar.
select is(pg_temp.days('98-겨울'), '2098-01-01 2098-02-28', 'a winter without an OT starts on 1 January');
select is(pg_temp.days('97-여름'), '2097-07-01 2097-08-31', 'a summer on 1 July');
select is(pg_temp.days('97-2'), '2097-09-01 2097-12-31', 'the season before ends the day before');

-- What stands on days that will change their season.
insert into public.activity_sessions (kind, title, held_on) values
  ('notice', '테스트 발표', '2098-01-08'), ('notice', '테스트 공지', '2098-01-20');
insert into public.point_events (rule_code, title, held_on)
select code, '테스트', '2098-01-08' from public.point_rules order by code limit 1;
insert into public.aikuthons (name, starts_on, edition) values ('테스트톤', '2098-01-09', 9801);
select is(pg_temp.filed('테스트 발표'), '98-겨울', 'before the OT is known a day of January is winter''s');

-- Adding it.
create temp table answers as
select 'add' as step, pg_temp.op('sessions_add', '{"kind": "ot", "title": "테스트 OT", "dates": ["2098-01-12"]}') as answer;
select is(pg_temp.days('98-겨울'), '2098-01-12 2098-02-28', 'the winter starts on its OT');
select is(pg_temp.days('97-2'), '2097-09-01 2098-01-11', 'and the season before lasts until then');
select is(pg_temp.days('98-1'), '2098-03-01 2098-06-30', 'the one after is as it was');
select is(pg_temp.filed('테스트 OT'), '98-겨울', 'the OT is the first day of its season');
select is(pg_temp.filed('테스트 발표'), '97-2', 'a day before it is filed under the season before');
select is(pg_temp.filed('테스트 공지'), '98-겨울', 'a day after it stays');
select is((select s.name from public.point_events p join public.seasons s on s.id = p.season_id where p.title = '테스트'),
  '97-2', 'points go with their day');
select is((select s.name from public.aikuthons a join public.seasons s on s.id = a.season_id where a.name = '테스트톤'),
  '97-2', 'and so does an AIKUTHON');
select is((select answer -> 'season_days' from answers where step = 'add'),
  '[{"season": "97-2", "starts_on": "2097-09-01", "ends_on": "2098-01-11", "before": {"starts_on": "2097-09-01", "ends_on": "2097-12-31"}},
    {"season": "98-겨울", "starts_on": "2098-01-12", "ends_on": "2098-02-28", "before": {"starts_on": "2098-01-01", "ends_on": "2098-02-28"}}]'::jsonb,
  'the answer says which seasons have other days');
select ok((select answer -> 'tables' from answers where step = 'add') @> '["seasons", "aikuthons", "point_events"]',
  'and names every table it changed, for the pages to be made again');

-- Moving it, also into the year before, and a second one.
insert into answers select 'move', pg_temp.op('sessions_update',
  jsonb_build_object('session', (select id from public.activity_sessions where title = '테스트 OT'), 'date', '2098-01-05'));
select is(pg_temp.days('98-겨울'), '2098-01-05 2098-02-28', 'the season moves with its OT');
select is(pg_temp.filed('테스트 발표'), '98-겨울', 'and what is filed by its day with it');
insert into answers select 'december', pg_temp.op('sessions_update',
  jsonb_build_object('session', (select id from public.activity_sessions where title = '테스트 OT'), 'date', '2097-12-28'));
select is(pg_temp.days('97-2') || ' ' || pg_temp.days('98-겨울'), '2097-09-01 2097-12-27 2097-12-28 2098-02-28', 'an OT in December opens the winter after it');
select is(pg_temp.filed('테스트 OT'), '98-겨울', 'whose first day it is');
select is((select answer #> '{sessions,0,changes}' from answers where step = 'december'),
  '{"held_on": {"from": "2098-01-05", "to": "2097-12-28"}}'::jsonb, 'and the answer does not say it changed its season');
insert into public.activity_sessions (kind, title, held_on) values ('ot', '테스트 추가 OT', '2098-01-15');
select is(pg_temp.days('98-겨울'), '2097-12-28 2098-02-28', 'of two the first counts');
update public.activity_sessions set kind = 'networkingday' where title = '테스트 OT';
select is(pg_temp.days('98-겨울'), '2098-01-15 2098-02-28', 'what is no OT any more opens nothing');
insert into public.activity_sessions (kind, title, held_on) values ('ot', '테스트 개강 OT', '2098-03-05');
select is(pg_temp.days('98-1'), '2098-03-01 2098-06-30', 'nor does an OT during a term');

-- Undoing gives back every row as it was.
delete from public.activity_sessions where title in ('테스트 추가 OT', '테스트 OT', '테스트 개강 OT');
select is(pg_temp.days('98-겨울') || ' ' || pg_temp.filed('테스트 발표'), '2098-01-01 2098-02-28 98-겨울', 'without its OT the winter starts on 1 January again');
insert into answers select 'again', pg_temp.op('sessions_add', '{"kind": "ot", "title": "테스트 OT", "dates": ["2098-01-12"]}');
select lives_ok($$select public.admin_revert_batch((select (answer ->> 'batch')::uuid from answers where step = 'again'), '00000000-0000-4000-8000-0000000000c1')$$,
  'adding an OT can be undone');
select is(pg_temp.days('97-2') || ' ' || pg_temp.days('98-겨울'), '2097-09-01 2097-12-31 2098-01-01 2098-02-28', 'the seasons have their days again');
select is(pg_temp.filed('테스트 발표'), '98-겨울', 'and what was filed under them is back');
insert into answers select 'gone', pg_temp.op('sessions_remove', jsonb_build_object('session', (select id from public.activity_sessions where title = '테스트 발표')));
insert into public.activity_sessions (kind, title, held_on) values ('ot', '테스트 OT', '2098-01-12');
select lives_ok($$select public.admin_revert_batch((select (answer ->> 'batch')::uuid from answers where step = 'gone'), '00000000-0000-4000-8000-0000000000c1')$$,
  'a session deleted before the OT was known comes back');
select is(pg_temp.filed('테스트 발표'), '97-2', 'under the season its day is in now');

-- A season that is not stored yet, and generations.
select public.season_for_date('2098-07-20', true);
select is(pg_temp.days('98-여름'), '2098-07-01 2098-08-31', 'a season is made with its days');
insert into public.activity_sessions (kind, title, held_on) values ('ot', '테스트 겨울 OT', '2098-12-29');
select is(pg_temp.filed('테스트 겨울 OT'), '99-겨울', 'also by the OT that opens it');
update public.generations set season_id = (select id from public.seasons where name = '97-여름') where name = '99기';
insert into public.generations (name) values ('100기');
select is((select s.name from public.generations g join public.seasons s on s.id = g.season_id where g.name = '100기'),
  '98-겨울', 'a generation joins with the next winter or summer, whenever that starts');
select is(public.generation_on('2098-01-11') || ' ' || public.generation_on('2098-01-12'), '99 100', 'on the day of its OT');
select is((select t.handover_day from public.generation_terms() t where t.number = 100), '2098-01-12', 'from which its term is counted');


-- season_start_day follows ot_day by a rule that is data.
update public.official_days set days_after = 1 where code = 'season_start_day';
select is(pg_temp.days('98-겨울'), '2098-01-13 2098-02-28', 'another number of days after it moves the seasons');
select is((select string_agg(o.code || ' ' || o.day, ', ' order by o.code) from public.official_days_of(100) o), 'ot_day 2098-01-12, season_start_day 2098-01-13',
  'and a generation''s official days are worked out by it');
update public.official_days set days_after = 0 where code = 'season_start_day';
select is(pg_temp.days('98-겨울'), '2098-01-12 2098-02-28', 'as does the rule as it was');

select ok(not has_function_privilege('anon', 'public.settle_seasons()', 'EXECUTE')
  and not has_function_privilege('aiku_agent', 'public.settle_seasons()', 'EXECUTE'), 'only the server settles the seasons');

select * from finish();
rollback;
