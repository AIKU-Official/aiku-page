-- overview.stats (20261231000070_overview_stats.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members of a
-- made-up generation (99기) in a made-up season long past.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(10);

insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select ('00000000-0000-4000-8000-0000000000' || x.id)::uuid, g.id, x.name, x.grade
from (values ('e1', '테스트회장', 'senior'), ('e2', '테스트기학', 'junior'), ('e3', '테스트회원', 'junior'),
             ('e4', '테스트오비', 'active_ob')) as x (id, name, grade)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values ('00000000-0000-4000-8000-0000000000e1', '회장'), ('00000000-0000-4000-8000-0000000000e2', '기술학술부장'))
  as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);
insert into public.seasons (name, year, term, starts_on, ends_on, counts_points)
values ('02-여름', 2002, 'summer', '2002-07-01', '2002-08-31', false),
       ('02-2', 2002, '2', '2002-09-01', '2002-12-31', false);
insert into public.activity_sessions (id, kind, title, held_on, season_id)
select x.id::uuid, 'networkingday', x.title, x.held_on::date, s.id
from (values ('00000000-0000-4000-8000-0000000000a1', '테스트 행사', '2002-09-10'),
             ('00000000-0000-4000-8000-0000000000a2', '저장되지 않은 행사', '2002-10-10')) as x (id, title, held_on)
cross join public.seasons s where s.name = '02-2';
insert into public.attendance (session_id, member_id, status)
select ('00000000-0000-4000-8000-0000000000' || x.session)::uuid, ('00000000-0000-4000-8000-0000000000' || x.member)::uuid, x.status
from (values ('a1', 'e1', 'present'), ('a1', 'e2', 'late'), ('a1', 'e3', 'absent'), ('a1', 'e4', 'present'),
             ('a2', 'e3', 'excused_absent')) as x (session, member, status);
-- A Junior Momentum mark of a 시니어, whom it does not ask.
insert into public.activity_sessions (id, kind, title, number, held_on)
values ('00000000-0000-4000-8000-0000000000a3', 'juniormomentum', '901회', 901, '2002-07-20');
insert into public.attendance (session_id, member_id, status)
values ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000e1', 'absent');

create temporary table answer as
select ops.overview_stats('00000000-0000-4000-8000-0000000000e1', '{"season":"02-2"}') as a;

select throws_ok($$ select ops.overview_stats('00000000-0000-4000-8000-0000000000e2', '{}') $$, '42501', null,
  'the tech officer does not see members'' points and absences here either');
select throws_ok($$ select ops.overview_stats('00000000-0000-4000-8000-0000000000e3', '{}') $$, '42501', null,
  'nor does a member');
select is((select a ->> 'sessions' from answer), '1', 'a sheet nobody came to was not taken');
select is((select a -> 'months' from answer),
  '[{"month":"2002-09","rates":[{"generation":99,"attended":2,"marked":3}]}]'::jsonb,
  'late is attendance, and 활동 OB, who are not asked, do not count');
select is((select a #>> '{programs,0,program}' from answer), 'Networking Day', 'by activity, under its own name');
select is((select m ->> 'absences' from answer, jsonb_array_elements(a -> 'members') m where m ->> 'name' = '테스트회원'),
  '1', 'an excused absence is not 무단결석');
select is((select m ->> 'absences' from answer, jsonb_array_elements(a -> 'members') m where m ->> 'name' = '테스트회장'),
  '0', 'nor is an absence from what the member is not asked');
select is((select count(*)::int from answer, jsonb_array_elements(a -> 'members') m where m ->> 'name' = '테스트오비'),
  0, 'members are 주니어 and 시니어');
select is((select m -> 'points' from answer, jsonb_array_elements(a -> 'members') m where m ->> 'name' = '테스트회원'),
  'null'::jsonb, 'no points in a period that counts none');
update public.seasons set counts_points = true where name = '02-2';
select ok((select (m ->> 'points')::numeric <= 0
    from jsonb_array_elements(ops.overview_stats('00000000-0000-4000-8000-0000000000e1', '{"season":"02-2"}') -> 'members') m
    where m ->> 'name' = '테스트회원'), 'and a number in one that does');

select * from finish();
rollback;
