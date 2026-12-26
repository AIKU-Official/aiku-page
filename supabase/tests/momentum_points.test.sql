-- Junior and Senior Momentum cost the same points for a missed or late session
-- (20261222000080_junior_momentum_points.sql). Run with `pnpm db:test`. One
-- transaction, rolled back, with a made-up member and season (2098).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(3);

select results_eq(
  $$select attendance_status, points from public.point_rules
    where session_kind = 'juniormomentum' order by 1$$,
  $$select attendance_status, points from public.point_rules
    where session_kind = 'momentum' order by 1$$,
  'Junior Momentum has the same attendance rules as Senior Momentum'
);
select results_eq(
  $$select label from public.point_rules
    where session_kind in ('juniormomentum', 'momentum') order by sort_order, code$$,
  $$values ('Junior Momentum 무단결석'), ('Junior Momentum 무단지각'),
           ('Senior Momentum 무단결석'), ('Senior Momentum 무단지각')$$,
  'each rule names its Momentum, Junior first'
);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select '00000000-0000-4000-8000-0000000000f1', id, '테스트회원', 'junior'
from public.generations where name = '99기';
insert into public.seasons (name) values ('2098-W');
insert into public.activity_sessions (id, kind, title, number, held_on)
values ('00000000-0000-4000-8000-0000000000f2', 'juniormomentum', '1회', 1, '2098-01-10');
insert into public.attendance (session_id, member_id, status)
values ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000f1', 'absent');

select results_eq(
  $$select label, points from public.member_point_entries
    where member_id = '00000000-0000-4000-8000-0000000000f1'$$,
  $$select 'Junior Momentum 무단결석', points from public.point_rules where code = 'momentum_absent'$$,
  'missing a Junior Momentum session costs what missing a Senior one does'
);

select * from finish();
rollback;
