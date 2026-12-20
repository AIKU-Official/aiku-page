-- Access levels: who may do what, on the site and through the ops functions.
--
--   access.roots ── member_id >── members                    (the site's roots, kept apart)
--   member_positions >── generations (newest number)          (회장, 부회장, 기술학술부장)
--        └── public.member_access_level(member) → 'root' | 'president' | 'tech' | 'member' | null
--               ├── the site: admins are root and president (src/lib/members/officers.ts)
--               └── ops.actor_can(actor, 'area:read' | 'area:write')
--
-- The four levels, highest first:
--   root       a member listed in access.roots. Root does not depend on any
--              position, so it lasts when the officers change. Everything.
--   president  회장 or 부회장 of the newest generation. Everything except
--              changing who is root.
--   tech       기술학술부장 of the newest generation. Everything except the
--              members' information: it neither reads nor changes their
--              personal records (ops.personal_areas: points, attendance,
--              profiles, reviews, accounts …), and reads but does not change
--              the roster itself (ops.roster_areas).
--   member     any other roster member. Their own things (area "me") and the
--              areas the public site shows anyway (ops.public_areas).
--   null       not a roster member: nothing.
--
-- Who may read and write: access.roots is closed to every API role and is not
-- in the public schema, so the admin canvas neither draws nor writes it; roots
-- are added by hand in SQL (or later by a root-only operation). The level
-- function is executable by service_role (the site's server) only; the ops
-- functions call it as their owner. The new title widens member_positions'
-- check, whose table keeps its existing rules.

create schema access;
revoke all on schema access from public, anon, authenticated;
comment on schema access is
  'Who holds which access level beyond positions: see 20261221000030_access_levels.sql.';

create table access.roots (
  member_id uuid primary key references public.members (id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table access.roots enable row level security;
revoke all on access.roots from public, anon, authenticated;
comment on table access.roots is
  'Members who are root: every right on the site and through ops, whatever their position.';

alter table public.member_positions drop constraint member_positions_title_valid;
alter table public.member_positions add constraint member_positions_title_valid
  check (title in ('회장', '부회장', '기술학술부장'));

create function public.member_access_level(p_member uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with newest as (
    select p.title
    from public.member_positions p
    join public.generations g on g.id = p.generation_id
    where p.member_id = p_member
      and g.number = (select max(number) from public.generations)
  )
  select case
    when not exists (select 1 from public.members m where m.id = p_member) then null
    when exists (select 1 from access.roots r where r.member_id = p_member) then 'root'
    when exists (select 1 from newest where title in ('회장', '부회장')) then 'president'
    when exists (select 1 from newest where title = '기술학술부장') then 'tech'
    else 'member'
  end;
$$;
revoke all on function public.member_access_level(uuid) from public, anon, authenticated;
grant execute on function public.member_access_level(uuid) to service_role;
comment on function public.member_access_level(uuid) is
  'root, president, tech or member; null for an id that is not a roster member.';

-- Members' personal records: a tech level neither reads nor changes them.
-- "history" is here because the change log holds the rows it changed.
create function ops.personal_areas()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['points', 'attendance', 'reviews', 'profiles', 'accounts', 'student_ids',
                   'signup_requests', 'history'] $$;

-- The roster itself: a tech level reads it (the public site shows most of
-- it) but does not change it.
create function ops.roster_areas()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['members', 'positions', 'generations', 'roots'] $$;

-- What the public site shows anyway: what a member level may read.
create function ops.public_areas()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['seasons', 'sessions', 'projects', 'aikuthons', 'recruitments',
                   'tags', 'calendar'] $$;

revoke all on function ops.personal_areas() from public;
revoke all on function ops.roster_areas() from public;
revoke all on function ops.public_areas() from public;

-- Whether the actor may do what the capability names: "points:read",
-- "projects:write", "me:write". The levels are described at the top of this file.
create or replace function ops.actor_can(p_actor uuid, p_capability text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  level text := public.member_access_level(p_actor);
  area text := split_part(coalesce(p_capability, ''), ':', 1);
  action text := split_part(coalesce(p_capability, ''), ':', 2);
begin
  if level is null or coalesce(p_capability, '') !~ '^[a-z][a-z0-9_]*:(read|write)$' then
    return false;
  end if;
  return case level
    when 'root' then true
    when 'president' then area <> 'roots' or action = 'read'
    when 'tech' then area <> 'roots'
      and not (area = any (ops.personal_areas()))
      and (action = 'read' or not (area = any (ops.roster_areas())))
    else area = 'me' or (action = 'read' and area = any (ops.public_areas()))
  end;
end;
$$;

create or replace function ops.require(p_actor uuid, p_capability text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not ops.actor_can(p_actor, p_capability) then
    perform ops.fail('OPS_FORBIDDEN',
      '이 작업을 할 권한이 없습니다. 회장단, 기술학술부장 등 필요한 직책의 계정으로 로그인해야 합니다.');
  end if;
end;
$$;
