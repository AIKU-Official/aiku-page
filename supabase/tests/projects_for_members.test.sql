-- Projects are read by the site's server and through ops only.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(17);

select ok(not has_table_privilege(r, 'public.' || t, 'select'), r || ' does not read ' || t)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['projects', 'project_members', 'project_tags']) t;

select ok(not has_table_privilege(r, 'public.' || t, 'insert, update, delete, truncate, references, trigger'),
  r || ' has no other right on ' || t)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['projects', 'project_members', 'project_tags']) t;

select ok(has_table_privilege('service_role', 'public.' || t, 'select'), 'the server reads ' || t)
from unnest(array['projects', 'project_members', 'project_tags']) t;

select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename in ('projects', 'project_members', 'project_tags')), 0,
  'no policy opens the project tables');

select ok(has_table_privilege('anon', 'public.tags', 'select'), 'tags stay readable for AIKUTHON');

select * from finish();
rollback;
