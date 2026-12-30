-- The members of the five departments beside their heads, and a generation's officers
-- kept back until the day it takes office. No table is added:
--
--   generations ── member_positions ── members        (five titles more: 기획부원 and so on)
--   recruitments ── recruitment_officers ── members   (the same, for the generation being recruited)
--   member_positions ── shown_positions               (a view: what the site shows of them)
--
-- Who may read and write: positions:read and positions:write, as before. The public
-- (anon, authenticated) reads of member_positions only what the site shows: 회장, 부회장
-- and the heads of departments, of the generations whose day (generation_terms) has
-- come. A department's member (부원) shows on 운영자's organisation chart alone, and has
-- no rights by it. The next generation's officers, who sit in member_positions as soon
-- as the generation is added, are read by the public from their 권한 전환일.
--
-- shown_positions is the same rule for the site's server, which Row Level Security does
-- not hold; every page that names people reads positions through it.

alter table public.member_positions drop constraint member_positions_title_valid;
alter table public.member_positions add constraint member_positions_title_valid check (title in (
  '회장', '부회장', '기획부장', '재정총무부장', '대외협력부장', '홍보전략부장', '기술학술부장',
  '기획부원', '재정총무부원', '대외협력부원', '홍보전략부원', '기술학술부원'));
alter table public.recruitment_officers drop constraint recruitment_officers_title_check;
alter table public.recruitment_officers add constraint recruitment_officers_title_check check (title in (
  '회장', '부회장', '기획부장', '재정총무부장', '대외협력부장', '홍보전략부장', '기술학술부장',
  '기획부원', '재정총무부원', '대외협력부원', '홍보전략부원', '기술학술부원'));

create or replace function ops.position_title_codes()
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select jsonb_build_object('president', '회장', 'vice_president', '부회장', 'planning', '기획부장',
    'finance', '재정총무부장', 'external', '대외협력부장', 'publicity', '홍보전략부장', 'tech', '기술학술부장',
    'planning_member', '기획부원', 'finance_member', '재정총무부원', 'external_member', '대외협력부원',
    'publicity_member', '홍보전략부원', 'tech_member', '기술학술부원')
$$;

-- ---------------------------------------------------------------------------
-- What the public reads.

create function public.begun_generations()
returns setof uuid
language sql
stable
security definer
set search_path to ''
as $$
  select g.id from public.generations g join public.generation_terms() t on t.number = g.number where t.begun
$$;
comment on function public.begun_generations() is
  'The generations that have taken office, the present and the former ones: whose officers are public.';
revoke all on function public.begun_generations() from public;
grant execute on function public.begun_generations() to anon, authenticated, service_role;

drop policy "Anyone can read member positions" on public.member_positions;
create policy "Anyone can read the positions the site shows" on public.member_positions
  for select to anon, authenticated
  using (title not like '%부원' and generation_id in (select public.begun_generations()));

create view public.shown_positions with (security_invoker = true) as
  select p.member_id, p.generation_id, p.title
  from public.member_positions p
  where p.title not like '%부원' and p.generation_id in (select public.begun_generations());
comment on view public.shown_positions is
  'The positions the site shows: not the members of a department, and none before the generation takes office.';
revoke all on public.shown_positions from public, anon, authenticated, service_role;
grant select on public.shown_positions to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The commands: a department has several members, so a new one replaces nobody unless
-- asked to.

do $migration$
declare
  definition text := pg_get_functiondef('ops.positions_set(uuid,jsonb)'::regprocedure);
  before constant text := $old$keep := coalesce(ops.arg_bool(args, 'keep_others'), false);$old$;
begin
  if position(before in definition) = 0 then
    raise exception 'ops.positions_set does not say %', before;
  end if;
  execute replace(definition, before,
    $new$keep := coalesce(ops.arg_bool(args, 'keep_others'), v_title like '%부원');$new$);
end;
$migration$;
