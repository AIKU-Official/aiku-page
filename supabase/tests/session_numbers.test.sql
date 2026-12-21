-- Program sessions are numbered (20261222000001_numbered_program_sessions.sql):
-- a DeepIntoDeep, Momentum or Seminar session without a number is refused, a
-- numbered one is stored as "N회", and other calendar entries keep their titles.
-- Run with `pnpm db:test`. One transaction, rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

select is(
  (select count(*)::int from public.activity_sessions s
   join public.session_kinds k on k.code = s.kind
   where k.runs_in is not null and s.number is null),
  0,
  'no program session is stored without a number'
);

select throws_ok(
  $$insert into public.activity_sessions (kind, title, held_on) values ('seminar', '개강총회', '2026-10-01')$$,
  '23514', 'SESSION_NUMBER_REQUIRED',
  'a Seminar entry without a number is refused'
);

select throws_ok(
  $$insert into public.activity_sessions (kind, title, held_on) values ('momentum', '26-2 OT', '2026-07-20')$$,
  '23514', 'SESSION_NUMBER_REQUIRED',
  'a Momentum entry without a number is refused'
);

select throws_ok(
  $$insert into public.activity_sessions (kind, title, held_on) values ('deepintodeep', 'OT', '2026-01-10')$$,
  '23514', 'SESSION_NUMBER_REQUIRED',
  'a DeepIntoDeep entry without a number is refused'
);

insert into public.activity_sessions (kind, title, held_on)
values ('seminar', '26-2 Seminar 97회 (뒤풀이)', '2026-10-01');
select is(
  (select title || ' ' || note from public.activity_sessions where kind = 'seminar' and number = 97),
  '97회 뒤풀이',
  'a numbered session is stored as N회, its remark as the note'
);

select throws_ok(
  $$update public.activity_sessions set title = '개강총회', number = null where kind = 'seminar' and number = 97$$,
  '23514', 'SESSION_NUMBER_REQUIRED',
  'a numbered session cannot lose its number'
);

insert into public.activity_sessions (kind, title, held_on) values ('event', 'OT', '2026-10-01');
select is(
  (select title from public.activity_sessions where kind = 'event' and held_on = '2026-10-01' and title = 'OT'),
  'OT',
  'other calendar entries keep their titles'
);

select * from finish();
rollback;
