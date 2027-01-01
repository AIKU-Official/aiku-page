-- When a program meets and whom it asks (20270102000020_half_year_plan.sql). Run with
-- `pnpm db:test`. One transaction, rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select ('00000000-0000-4000-8000-0000000000' || x.id)::uuid, g.id, x.name, 'junior'
from (values ('a1', '테스트루트'), ('a2', '테스트회원')) as x (id, name) join public.generations g on g.name = '99기';
delete from access.roots where true;
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000a1');
create function pg_temp.set(p_args jsonb, p_actor text default 'a1') returns jsonb language sql as $$
  select ops.schedule_meetings_set(('00000000-0000-4000-8000-0000000000' || p_actor)::uuid, p_args) $$;
create function pg_temp.refused(p_args jsonb, p_actor text default 'a1') returns text language plpgsql as $$
declare said text;
begin
  perform pg_temp.set(p_args, p_actor);
  return null;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  return sqlerrm || ': ' || said;
end $$;

-- Whom a kind asks.
select is((select string_agg(k.code, ' ' order by k.code) from public.session_kinds k where not public.kind_asks(k.code, 'senior')),
  'deepintodeep juniormomentum juniorthon', 'what is for 주니어 alone');
select is((select string_agg(k.code, ' ' order by k.code) from public.session_kinds k where not public.kind_asks(k.code, 'junior')),
  'momentum', 'and for 시니어 alone');
select ok(not public.kind_asks('seminar', 'active_ob') and not public.kind_asks('seminar', null), 'nobody else is asked');

-- When a program meets.
select is(ops.schedule_meetings_get('00000000-0000-4000-8000-0000000000a1', '{}') #> '{meetings,0}',
  '{"kind":"deepintodeep","label":"DeepIntoDeep","period":"vacation","days":["tuesday","thursday"],"from":"16:00","to":"18:00"}'::jsonb,
  'the weekdays and hours of the break');
select is(ops.schedule_meetings_get('00000000-0000-4000-8000-0000000000a1', '{}') #> '{meetings,1,days}', '[]'::jsonb, 'and none in the term');
select is(pg_temp.set('{"kind":"seminar","period":"term","days":"friday, monday","from":"18:30","to":"20:00"}') -> 'meeting',
  '{"kind":"seminar","label":"Seminar","period":"term","days":["monday","friday"],"from":"18:30","to":"20:00"}'::jsonb, 'days and hours are replaced');
select is((select string_agg(d.weekday || ' ' || d.starts_at, ',') from public.session_kind_days d where d.kind = 'seminar' and d.in_vacation),
  '4 19:00:00', 'the other season keeps its own');
select is(pg_temp.set('{"kind":"seminar","period":"term","to":"21:00"}') #>> '{meeting,days}', '["monday", "friday"]', 'what is left out stays');
select is(pg_temp.set('{"kind":"seminar","period":"term","days":[]}') #> '{meeting,days}', '[]'::jsonb, 'a program may not meet at all');
select matches(pg_temp.refused('{"kind":"seminar","period":"term","days":"monday"}'), '시작 시각', 'then its hours are asked for');
select matches(pg_temp.refused('{"kind":"seminar","period":"vacation","days":"someday"}'), '모르는 요일', 'a day that is none');
select matches(pg_temp.refused('{"kind":"seminar","period":"vacation","from":"21:00"}'), '늦어야', 'the end is after the start');
select matches(pg_temp.refused('{"kind":"seminar","period":"summer"}'), 'vacation', 'the break or the term');
select matches(pg_temp.refused('{"kind":"ot","period":"term"}'), 'OPS_INVALID_ARGS', 'a numbered program');
select matches(pg_temp.refused('{"kind":"seminar","period":"term","days":[]}', 'a2'), 'OPS_FORBIDDEN', 'by whoever may write sessions');

select * from finish();
rollback;
