-- What aiku_agent (the AI agents' role) can and cannot do, and who may act
-- through the ops functions. Run with `pnpm db:test` (supabase test db) against
-- the local stack. Everything happens in one transaction that is rolled back;
-- the fixtures are made-up people in made-up generations (98기, 99기) and
-- seasons (2098), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(47);

-- ---------------------------------------------------------------------------
-- The role itself.

select has_role('aiku_agent');
select isnt_superuser('aiku_agent');
select ok((select rolcanlogin from pg_roles where rolname = 'aiku_agent'), 'aiku_agent can log in');
select ok(not (select rolinherit from pg_roles where rolname = 'aiku_agent'), 'aiku_agent inherits nothing');
select ok(not (select rolbypassrls from pg_roles where rolname = 'aiku_agent'), 'aiku_agent does not bypass RLS');
select ok(not (select rolcreaterole or rolcreatedb or rolreplication from pg_roles where rolname = 'aiku_agent'),
  'aiku_agent cannot create roles or databases, or replicate');
select is_empty($$ select r.rolname from pg_auth_members a join pg_roles r on r.oid = a.roleid
                   where a.member = 'aiku_agent'::regrole $$,
  'aiku_agent is a member of no other role');

-- ---------------------------------------------------------------------------
-- What the catalog says it can reach.

select is_empty($$
  select c.relkind::text || ' ' || n.nspname || '.' || c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'v', 'm', 'p', 'f')
    and n.nspname not in ('pg_catalog', 'information_schema')
    and n.nspname !~ '^pg_(toast_)?temp_'
    and has_schema_privilege('aiku_agent', n.oid, 'USAGE')
    and (has_table_privilege('aiku_agent', c.oid, 'SELECT')
      or has_table_privilege('aiku_agent', c.oid, 'INSERT')
      or has_table_privilege('aiku_agent', c.oid, 'UPDATE')
      or has_table_privilege('aiku_agent', c.oid, 'DELETE')
      or has_table_privilege('aiku_agent', c.oid, 'TRUNCATE'))
$$, 'aiku_agent can reach no table or view (outside the system catalogs)');

select is_empty($$
  select n.nspname || '.' || p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef and n.nspname <> 'ops'
    and has_schema_privilege('aiku_agent', n.oid, 'USAGE')
    and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
$$, 'aiku_agent can execute no security definer function outside ops');

select set_eq($$
  select p.proname::text from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
$$, array['aikuthons_add', 'aikuthons_awards_set', 'aikuthons_list', 'aikuthons_organizers_set',
          'aikuthons_apply', 'aikuthons_remove', 'aikuthons_reveal', 'aikuthons_teams', 'aikuthons_teams_set', 'aikuthons_update', 'attendance_clear', 'attendance_get', 'attendance_set', 'attendance_take', 'calendar_link', 'calendar_list', 'calendar_renew', 'days_list',
          'generations_add', 'history_clear', 'history_list', 'history_undo', 'members_add', 'members_find',
          'members_get', 'members_remove', 'members_roster', 'members_update', 'news_add',
          'news_list', 'news_remove', 'news_update', 'publications_add', 'publications_list',
          'publications_remove', 'publications_stats', 'publications_update', 'points_add', 'points_at_risk',
          'overview_stats', 'points_remove', 'points_reset', 'points_rules', 'points_summary', 'positions_list',
          'positions_remove', 'positions_set', 'projects_add', 'projects_get', 'projects_list',
          'projects_files_set', 'projects_remove', 'projects_update', 'recruitment_current', 'recruitments_add', 'recruitments_list',
          'recruitments_remove', 'recruitments_update', 'roots_transfer', 'schedule_get', 'schedule_meetings_get', 'schedule_meetings_set', 'schedule_set', 'seasons_add', 'seasons_resolve',
          'session_kinds_list', 'sessions_add', 'sessions_list', 'sessions_remove',
          'sessions_update', 'signups_approve', 'signups_list', 'signups_reject', 'tags_list', 'tags_merge', 'tags_remove', 'tags_rename',
          'talks_add', 'talks_files_add', 'talks_files_remove', 'talks_list', 'talks_move', 'talks_remove',
          'talks_update', 'todo_list', 'transition_active_ob_set', 'transition_get', 'transition_members_set',
          'transition_run', 'transition_sessions_set', 'access_list', 'access_set', 'actor_allowed', 'run_steps'],
  'aiku_agent executes exactly the catalog operations in ops, and the gateway''s actor_allowed and run_steps');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and (has_function_privilege('public', p.oid, 'EXECUTE')
      or has_function_privilege('anon', p.oid, 'EXECUTE')
      or has_function_privilege('authenticated', p.oid, 'EXECUTE'))
$$, 'no ops function is executable by PUBLIC, anon or authenticated');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and p.prosecdef <> has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
$$, 'exactly the granted operations are security definer; the helpers are not');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and not coalesce('search_path=""' = any (p.proconfig), false)
$$, 'every ops function pins an empty search_path');

-- The rights: what decides them is the site's server's to ask; a signed-in account its own.
select is_empty($$
  select p.proname || ' ' || r.rolname from pg_proc p
  cross join (values ('public'), ('anon'), ('authenticated'), ('aiku_agent')) as r (rolname)
  where p.pronamespace in ('public'::regnamespace, 'access'::regnamespace)
    and p.proname in ('access_levels', 'member_levels', 'member_access_level', 'own_access_level',
      'members_give_access', 'recruitments_drop_access', 'may_connect')
    and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
    and (p.proname, r.rolname) <> ('own_access_level', 'authenticated')
$$, 'only a signed-in account asks for a right, and only its own');
select ok(has_function_privilege('authenticated', 'public.own_access_level()', 'EXECUTE'), 'which it may');
select set_eq($$
  select p.proname::text from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('access_levels', 'member_levels', 'member_access_level', 'own_access_level')
    and has_function_privilege('service_role', p.oid, 'EXECUTE')
$$, array['access_levels', 'member_levels', 'member_access_level', 'own_access_level'],
  'the site''s server asks for anyone''s');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.member_access'::regclass)
    and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'member_access'),
  'the table of rights is closed to every API role');

select ok(not has_schema_privilege('anon', 'ops', 'USAGE')
      and not has_schema_privilege('authenticated', 'ops', 'USAGE'),
  'the API roles cannot see the ops schema');

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so only its officer is current.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000a1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a3', '98기', '테스트옛임원', 'senior'),
  ('00000000-0000-4000-8000-0000000000a4', '99기', '테스트동명', 'junior'),
  ('00000000-0000-4000-8000-0000000000a5', '98기', '테스트동명', 'senior'),
  ('00000000-0000-4000-8000-0000000000a6', '98기', '테스트OB', 'ob')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

update public.members set grade_pinned = true, grade = 'ob'
where id = '00000000-0000-4000-8000-0000000000a6';

insert into public.member_positions (member_id, generation_number, title)
select '00000000-0000-4000-8000-0000000000a1'::uuid, number, '회장' from public.generations where name = '99기'
union all
select '00000000-0000-4000-8000-0000000000a3'::uuid, number, '회장' from public.generations where name = '98기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

-- Five Seminar sessions in 2098-2 that the junior member and the OB member both missed: -5 each.
insert into public.activity_sessions (kind, title, held_on)
select 'seminar', n || '회', make_date(2098, 9, 1) + n * 7 from generate_series(1, 5) as n;
insert into public.attendance (session_id, member_id, status)
select s.id, m.id::uuid, 'absent'
from public.activity_sessions s
cross join (values ('00000000-0000-4000-8000-0000000000a2'), ('00000000-0000-4000-8000-0000000000a6')) as m (id)
where s.held_on between '2098-09-01' and '2098-12-31';

-- The season trigger, now through season_name_parts.
insert into public.seasons (name) values ('2097-W'), ('2098-S');
select is((select name from public.seasons where year = 2097 and term = 'winter'), '97-겨울',
  'a season typed as 2097-W is stored as 97-겨울');
select throws_ok($$ insert into public.seasons (name) values ('97-3') $$, '22023', 'SEASON_NAME_FORMAT',
  'a malformed season name is still refused');

-- ---------------------------------------------------------------------------
-- As aiku_agent.

-- pgTAP lives in the extensions schema; let aiku_agent run it for the rest of this
-- (rolled-back) transaction. The checks of what aiku_agent can reach ran above.
grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

select throws_ok($$ select count(*) from public.members $$, '42501', null,
  'aiku_agent cannot read members directly');
select throws_ok($$ select count(*) from public.member_student_ids $$, '42501', null,
  'aiku_agent cannot read student ID hashes');
select throws_ok($$ select count(*) from public.member_point_entries $$, '42501', null,
  'aiku_agent cannot read points directly');
select throws_ok($$ insert into public.attendance (session_id, member_id, status)
                    select id, '00000000-0000-4000-8000-0000000000a1', 'present'
                    from public.activity_sessions limit 1 $$, '42501', null,
  'aiku_agent cannot write attendance');
select throws_ok($$ select public.admin_apply_batch('[]'::jsonb, '00000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'aiku_agent cannot call admin_apply_batch');
select throws_ok($$ select public.admin_revert_batch(gen_random_uuid(), '00000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'aiku_agent cannot call admin_revert_batch');
select throws_ok($$ select public.season_for_date(current_date, true) $$, '42501', null,
  'aiku_agent cannot call season_for_date');
select throws_ok($$ select ops.actor_can('00000000-0000-4000-8000-0000000000a1', 'points:read') $$,
  '42501', null, 'aiku_agent cannot call the ops helpers');
select is(ops.actor_allowed('00000000-0000-4000-8000-0000000000a2', '{"capabilities":["seasons:read","points:read"]}'),
  '{"seasons:read": true, "points:read": false}'::jsonb,
  'actor_allowed answers each capability by ops.actor_can');
select throws_ok($$ select public.oauth_token_actor(repeat('0', 64)) $$, '42501', null,
  'aiku_agent cannot call the sign-in functions');

-- Who may act.
select throws_ok($$ select ops.members_find('00000000-0000-4000-8000-0000000000a2', '{"query":"테스트"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a member who is not an officer is refused');
select throws_ok($$ select ops.points_at_risk('00000000-0000-4000-8000-0000000000a3', '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'an officer of an earlier generation is refused');
select throws_ok($$ select ops.history_list(null, '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'no actor is refused');
select throws_ok($$ select ops.recruitment_current(gen_random_uuid(), '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'an actor who is no member is refused');
select lives_ok($$ select ops.members_find('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트"}') $$,
  'the current officer may run an operation');

-- Arguments and references.
select throws_ok($$ select ops.seasons_resolve('00000000-0000-4000-8000-0000000000a1', '{"seasn":"26-2"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an unknown argument is refused');
select throws_ok($$ select ops.seasons_resolve('00000000-0000-4000-8000-0000000000a1', '{"season":"26-3"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a malformed season is refused');
select throws_ok($$ select ops.seasons_resolve('00000000-0000-4000-8000-0000000000a1', '{"season":"2096-1"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a season that is not stored is not found');
select is(ops.seasons_resolve('00000000-0000-4000-8000-0000000000a1', '{"season":"2098-S"}') ->> 'points_period',
  '98-여름 · 98-2', 'a summer season counts with the 2nd term');
select throws_ok($$ select ops.members_get('00000000-0000-4000-8000-0000000000a1', '{"member":"테스트동명"}') $$,
  'P0003', 'OPS_AMBIGUOUS', 'a name two members share is refused, not guessed');
select is(ops.members_get('00000000-0000-4000-8000-0000000000a1', '{"member":"테스트동명","generation":98}') ->> 'id',
  '00000000-0000-4000-8000-0000000000a5', 'the generation picks one of them');
select throws_ok($$ select ops.members_get('00000000-0000-4000-8000-0000000000a1', '{"member":"테스트없음"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a name nobody has is not found');

-- What comes back.
select set_eq($$ select jsonb_object_keys(ops.members_get('00000000-0000-4000-8000-0000000000a1',
                   '{"member":"테스트임원"}')) $$,
  array['id', 'name', 'generation', 'generation_number', 'department', 'grade', 'grade_pinned',
        'ob', 'positions', 'has_account', 'profile', 'projects'],
  'a member comes back without student IDs, emails, avatars or sign-in records');
select is(
  (select jsonb_agg(m ->> 'id') from jsonb_array_elements(
     ops.points_at_risk('00000000-0000-4000-8000-0000000000a1', '{"season":"98-2","kind":"세미나"}') -> 'members') m),
  '["00000000-0000-4000-8000-0000000000a2"]'::jsonb,
  'the at-risk list holds the member at -5 and leaves out the OB member');
select is(
  (ops.points_summary('00000000-0000-4000-8000-0000000000a1', '{"member":"테스트회원","season":"98-2"}') ->> 'total')::numeric,
  -5.0, 'five Seminar absences make -5');
select is(
  jsonb_array_length(ops.attendance_get('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":3}') -> 'marks'),
  2, 'a session is found by season, kind and number');

-- The visitors' roles write nothing by themselves: whatever changes goes through ops or the server.
reset role;
select is_empty($$
  select r.rolname || ' ' || c.relname from pg_class c cross join (values ('anon'), ('authenticated')) as r (rolname)
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    and has_table_privilege(r.rolname, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
$$, 'anon and authenticated are granted no table of public for writing');

select * from finish();
rollback;
