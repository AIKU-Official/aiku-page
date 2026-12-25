-- Projects are for signed-in members, so the API roles no longer read them.
--
--   seasons ──< projects ──< project_members >── members
--                  └──< project_tags >── tags
--
-- Until now anyone holding the site's public key could read the three project
-- tables through the API, whatever the pages showed.
--
-- Who may read and write now: the site's server only (service_role), which
-- checks for a signed-in roster member first (src/actions/projects.ts), and
-- members through ops.projects_*. anon and authenticated have no access:
-- signing in alone does not make someone a member. tags stays readable, since
-- AIKUTHON's public pages use it.

drop policy "Anyone can read projects" on public.projects;
drop policy "Anyone can read project members" on public.project_members;
drop policy "Anyone can read project tags" on public.project_tags;

revoke all on public.projects, public.project_members, public.project_tags
  from anon, authenticated;
