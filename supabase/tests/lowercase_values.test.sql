-- One lowercase English form for every value a command takes
-- (20261223000050_lowercase_values.sql). Run with `pnpm db:test`; everything is
-- rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(17);

-- What ops.fail says, for the messages.
create function pg_temp.refusal(p_sql text)
returns text
language plpgsql
as $$
declare
  detail text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics detail = pg_exception_detail;
  return coalesce(nullif(detail, ''), sqlerrm);
end;
$$;

-- Seasons.
select results_eq(
  $$ select (public.season_name_parts(n)).name from unnest(array['26-summer', '26-winter', '2026-Summer', '26-1', '26-2', '26-s', '26-W', '26-여름', '2026-겨울']) with ordinality u(n, o) order by o $$,
  $$ values ('26-여름'), ('26-겨울'), ('26-여름'), ('26-1'), ('26-2'), ('26-여름'), ('26-겨울'), ('26-여름'), ('26-겨울') $$,
  'every spelling of a season reads as its one stored name');
select is((public.season_name_parts('26-spring')).name, null, 'a word that is no term is not a season');
insert into public.seasons (name) values ('2097-winter');
select is((select name from public.seasons where year = 2097 and term = 'winter'), '97-겨울',
  'a season added as 2097-winter is stored as 97-겨울');
select matches(pg_temp.refusal($$ select ops.resolve_season('26-3') $$), '26-summer, 26-2, 26-winter',
  'an unreadable season names the lowercase forms');

-- Position titles: every title the table allows has a code, and every code a title.
select set_eq($$ select value from jsonb_each_text(ops.position_title_codes()) $$,
  $$ select unnest(ops.position_titles()) $$, 'each position title has one code');
select is(ops.resolve_title('president'), '회장', 'president is 회장');
select is(ops.resolve_title('Vice_President'), '부회장', 'vice_president is 부회장, whatever the case');
select is(ops.resolve_title('tech_lead'), '기술학술부장', 'tech_lead is 기술학술부장');
select is(ops.resolve_title('부회장'), '부회장', 'the title itself is still read');
select matches(pg_temp.refusal($$ select ops.resolve_title('chair') $$), 'president, vice_president, planning_lead, finance_lead, relations_lead, publicity_lead, tech_lead, planning_member',
  'an unknown title names the codes');

-- Grades, attendance, kinds: the codes are read, and the refusals hold no Korean value.
select is(ops.resolve_grade('active_ob'), 'active_ob', 'a grade is read by its code');
select matches(pg_temp.refusal($$ select ops.resolve_grade('x') $$), 'junior, senior, active_ob, ob\.',
  'an unknown grade names the codes');
select is(ops.resolve_attendance_status('excused_absent'), 'excused_absent', 'an attendance is read by its code');
select matches(pg_temp.refusal($$ select ops.resolve_attendance_status('x') $$), 'present, .*excused_absent\.$',
  'an unknown attendance names the codes');
select matches(pg_temp.refusal($$ select ops.resolve_attendance_status('') $$), 'present, .*excused_absent\.$',
  'a missing attendance names the codes');
select doesnt_match(pg_temp.refusal($$ select ops.resolve_kind('x') $$), '세미나|모멘텀',
  'an unknown kind names the codes');

-- A schedule's rows without 회.
select is(ops.schedule_args('{"rows": "1 2027-03-04 | cv: 홍길동 | nlp: 김철수"}'),
  '[{"number": 1, "date": "2027-03-04", "track": "cv", "speakers": "홍길동"}, {"number": 1, "date": "2027-03-04", "track": "nlp", "speakers": "김철수"}]'::jsonb,
  'a row of the schedule needs only the number');

select * from finish();
rollback;
