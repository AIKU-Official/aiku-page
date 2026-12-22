-- Activity points (활동 점수) take the place of the old merit and demerit points,
-- and start again from zero with the 9th generation's first season (27-겨울).
--
--   seasons (counts_points, new) ──< activity_sessions ──< attendance ──┐
--                                ──< point_events ──< point_event_members ├─ member_point_entries
--                                ──< projects (award_rank) ─────────────┘
--
-- Most points are never stored: member_point_entries works them out from
-- attendance and project placings, which are records of their own and stay. So
-- a season says whether its records count (`counts_points`, true unless
-- changed), and the view leaves out the seasons that do not. ops.points_reset
-- sets everyone to zero up to and including a season: it marks those seasons
-- and deletes the points given by hand in them, as one undoable batch.
--
-- The tables keep their names (point_rules, point_events): they always said
-- only "points". The words people read change to 활동 점수, and the officers'
-- own deduction is 운영진 감점.
--
-- Who may read and write: seasons as before (public to read; written by admins
-- and ops). ops.points_reset needs points:write (root, president).

alter table public.seasons
  add column counts_points boolean not null default true;
comment on column public.seasons.counts_points is
  'Whether this season''s attendance, placings and point events count as activity points.';

create or replace view public.member_point_entries
with (security_invoker = true) as
select e.*
from (
  select a.member_id, s.season_id, s.held_on, s.title, r.label, r.points,
         'attendance'::text as source, null::uuid as event_id
  from public.attendance a
  join public.activity_sessions s on s.id = a.session_id
  join public.point_rules r on r.session_kind = s.kind and r.attendance_status = a.status
  union all
  select m.member_id, e.season_id, e.held_on, e.title, r.label, r.points * e.quantity,
         'event', e.id
  from public.point_event_members m
  join public.point_events e on e.id = m.event_id
  join public.point_rules r on r.code = e.rule_code
  union all
  select pm.member_id, p.season_id, null, p.title, '우수 프로젝트 ' || p.award_rank || '등',
         (4 - p.award_rank)::numeric, 'project', null
  from public.project_members pm
  join public.projects p on p.id = pm.project_id
  where pm.member_id is not null and p.award_rank is not null
) e
join public.seasons se on se.id = e.season_id and se.counts_points;

update public.point_rules set label = '운영진 감점' where code = 'manual_penalty';

-- ---------------------------------------------------------------------------
-- The words in what ops answers.

do $$
declare
  f oid;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'ops'::regnamespace and p.prosrc like '%상벌점%'
  loop
    execute replace(replace(replace(pg_get_functiondef(f),
      '상벌점을', '활동 점수를'), '상벌점은', '활동 점수는'), '상벌점', '활동 점수');
  end loop;
end;
$$;

-- Points cannot be given in a season that does not count them: they would be
-- saved and never seen. (The one new check, before the members are chosen.)
do $$
declare
  def text := pg_get_functiondef('ops.points_add(uuid, jsonb)'::regprocedure);
  anchor constant text := '  chosen := ops.select_members(args);';
begin
  if strpos(def, anchor) = 0 then
    raise exception 'ops.points_add has changed: %', anchor;
  end if;
  execute replace(def, anchor,
$check$  if not (select s.counts_points from public.seasons s where s.id = v_season) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s 시즌은 활동 점수를 세지 않습니다. date를 점수를 세는 시즌의 날짜로 주세요.',
      (select s.name from public.seasons s where s.id = v_season)));
  end if;
$check$ || anchor);
end;
$$;

-- seasons.resolve (seasons:read) also says whether the season counts points.
create or replace function ops.seasons_resolve(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
  period record;
begin
  perform ops.require(p_actor, 'seasons:read');
  args := ops.args(p_args, 'season');
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  select * into period from ops.points_period(season);
  return jsonb_build_object(
    'id', season.id,
    'name', season.name,
    'starts_on', season.starts_on,
    'ends_on', season.ends_on,
    'today', ops.today(),
    'points_period', period.label,
    'counts_points', season.counts_points);
end;
$$;

-- points.reset (points:write): everyone at zero up to and including a season.
-- Attendance and placings stay as they are; they only stop counting.
create function ops.points_reset(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_season public.seasons;
  v_all uuid[];
  v_names jsonb;
  v_members integer;
  v_events integer;
begin
  perform ops.require(p_actor, 'points:write');
  args := ops.args(p_args, 'through', 'dry_run');
  if ops.arg_text(args, 'through') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'through에 어느 시즌까지 0점으로 할지 알려 주세요. 예: 26-2.');
  end if;
  v_season := ops.resolve_season(ops.arg_text(args, 'through'));
  if v_season.starts_on > ops.today() then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s 시즌은 아직 시작하지 않았습니다. 지났거나 진행 중인 시즌을 주세요.', v_season.name));
  end if;
  select array_agg(s.id) into v_all from public.seasons s where s.starts_on <= v_season.starts_on;
  select coalesce(jsonb_agg(s.name order by s.starts_on), '[]') into v_names
  from public.seasons s where s.id = any (v_all) and s.counts_points;
  select count(distinct e.member_id) into v_members
  from public.member_point_entries e where e.season_id = any (v_all);

  perform ops.begin_write(p_actor, format('points.reset: %s까지', v_season.name));
  delete from public.point_event_members m using public.point_events e
  where e.id = m.event_id and e.season_id = any (v_all);
  delete from public.point_events e where e.season_id = any (v_all);
  get diagnostics v_events = row_count;
  update public.seasons s set counts_points = false
  where s.id = any (v_all) and s.counts_points;

  return ops.finish_write(args, jsonb_build_object(
    'through', v_season.name,
    'seasons', v_names,
    'members', v_members,
    'events_removed', v_events,
    'note', '출석과 우수 프로젝트 기록은 그대로 있고, 활동 점수로 세지 않을 뿐입니다. history_undo로 되돌릴 수 있습니다.'));
end;
$$;

revoke all on function ops.points_reset(uuid, jsonb) from public;
grant execute on function ops.points_reset(uuid, jsonb) to aiku_agent;
