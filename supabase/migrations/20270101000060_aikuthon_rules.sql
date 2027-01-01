-- The rules of a coming AIKUTHON, decided here and nowhere else:
--
--   aikuthons (apply_start_day, apply_close_day,    the days applications are taken
--              task_reveal, teams_reveal)           now | contest_day | never
--     ├─< aikuthon_tags                             public with the task
--     ├─< aikuthon_teams ──< aikuthon_team_members  public with the teams
--     └─< aikuthon_applications >── members         who may apply: grade_on(starts_on) = junior
--
--   aikuthon_revealed(reveal, starts_on, date_precision)
--     now: at once · contest_day: from 00:00 (Korea) of the day of the contest · never: not
--
-- * The task and the teams become public by themselves on the day of the contest, which is
--   what the site says of them. aikuthons.reveal shows them sooner (now), leaves them to the
--   day (contest_day) or keeps them back (never). It replaces task_revealed_at and
--   teams_revealed_at, which only a hand could set.
-- * The application days are named as the official days are (recruiting_start_day,
--   recruiting_close_day): apply_start_day and apply_close_day, for apply_opens_on and
--   apply_closes_on.
-- * The draft of a JUNIORTHON's teams follows the contest's own team size.
-- * aikuthons.teams says whether the one who asks may apply (may_apply), by the grade of the
--   day of the contest, as aikuthons.apply checks it.
--
-- Anyone reads the new columns, as they read the old ones; aikuthons:write changes them,
-- through ops. The old columns stay, read by nothing here, until the site no longer asks for
-- them (20270101000070_drop_aikuthon_old_days.sql).

-- ---------------------------------------------------------------------------
-- The columns.

alter table public.aikuthons
  add column apply_start_day date,
  add column apply_close_day date,
  add column task_reveal text not null default 'contest_day'
    constraint aikuthons_task_reveal_valid check (task_reveal in ('now', 'contest_day', 'never')),
  add column teams_reveal text not null default 'contest_day'
    constraint aikuthons_teams_reveal_valid check (teams_reveal in ('now', 'contest_day', 'never'));

comment on column public.aikuthons.apply_start_day is
  'First day applications are taken; null with apply_close_day: none are.';
comment on column public.aikuthons.apply_close_day is
  'Last day applications are taken, until 23:59.';
comment on column public.aikuthons.task_reveal is
  'When the task (title, description, metric, competition page, tags) is public: now, contest_day (from 00:00 of starts_on) or never.';
comment on column public.aikuthons.teams_reveal is
  'When a JUNIORTHON''s teams are public: now, contest_day (from 00:00 of starts_on) or never.';

grant select (apply_start_day, apply_close_day, task_reveal, teams_reveal)
  on public.aikuthons to anon, authenticated;

create function public.aikuthon_revealed(p_reveal text, p_starts_on date, p_date_precision text)
returns boolean
language sql
stable
set search_path to ''
as $$
  select case p_reveal
    when 'now' then true
    when 'never' then false
    -- A contest known only by its month is over for certain once the month is.
    else (now() at time zone 'Asia/Seoul')::date >= case
      when p_date_precision = 'month' then (p_starts_on + interval '1 month')::date
      else p_starts_on end
  end
$$;
comment on function public.aikuthon_revealed(text, date, text) is
  'Whether a contest''s task or teams are public at this moment, by task_reveal or teams_reveal.';

-- What was shown stays shown, and what was hidden after its day stays hidden.
update public.aikuthons a
set apply_start_day = a.apply_opens_on,
    apply_close_day = a.apply_closes_on,
    task_reveal = case
      when (a.task_revealed_at is not null)
           = public.aikuthon_revealed('contest_day', a.starts_on, a.date_precision) then 'contest_day'
      when a.task_revealed_at is not null then 'now'
      else 'never' end,
    teams_reveal = case
      when a.teams_revealed_at is not null
           and not public.aikuthon_revealed('contest_day', a.starts_on, a.date_precision) then 'now'
      when a.teams_revealed_at is null
           and public.aikuthon_revealed('contest_day', a.starts_on, a.date_precision)
           and exists (select 1 from public.aikuthon_teams t where t.aikuthon_id = a.id) then 'never'
      else 'contest_day' end;

alter table public.aikuthons
  drop constraint aikuthons_schedule_ordered,
  drop constraint aikuthons_schedule_by_day,
  add constraint aikuthons_schedule_ordered check (
    (apply_start_day is null) = (apply_close_day is null)
    and (apply_url is null or apply_start_day is not null)
    and (apply_start_day is null or (apply_start_day <= apply_close_day and apply_close_day <= starts_on))
    and (announced_from is null or announced_from <= coalesce(apply_start_day, starts_on))
    and (announced_until is null or announced_until >= coalesce(ends_on, starts_on))),
  add constraint aikuthons_schedule_by_day check (
    date_precision = 'day'
    or num_nulls(announced_from, apply_start_day, apply_close_day, announced_until) = 4);

-- ---------------------------------------------------------------------------
-- What is public.

drop trigger aikuthons_reveal_past on public.aikuthons;
drop function public.aikuthons_reveal_past();

create or replace function public.revealed_aikuthon_tasks()
returns table (aikuthon_id uuid, task_title text, task_description text, metric text, competition_url text)
language sql
stable
security definer
set search_path to ''
as $$
  select a.id, a.task_title, a.task_description, a.metric, a.competition_url
  from public.aikuthons a
  where public.aikuthon_revealed(a.task_reveal, a.starts_on, a.date_precision)
$$;

alter policy "Anyone can read the tags of a revealed AIKUTHON" on public.aikuthon_tags
  using (exists (select 1 from public.aikuthons a
                 where a.id = aikuthon_id
                   and public.aikuthon_revealed(a.task_reveal, a.starts_on, a.date_precision)));
alter policy "Anyone can read the revealed teams of an AIKUTHON" on public.aikuthon_teams
  using (exists (select 1 from public.aikuthons a
                 where a.id = aikuthon_id
                   and public.aikuthon_revealed(a.teams_reveal, a.starts_on, a.date_precision)));
alter policy "Anyone can read the members of revealed AIKUTHON teams" on public.aikuthon_team_members
  using (exists (select 1 from public.aikuthons a
                 where a.id = aikuthon_id
                   and public.aikuthon_revealed(a.teams_reveal, a.starts_on, a.date_precision)));

-- ---------------------------------------------------------------------------
-- The operations that name the application days, and that say whether the task is public.

do $migration$
declare
  words constant text[] := array[
    ['aikuthon_check', 'apply_opens_on', 'apply_start_day'],
    ['aikuthon_check', 'apply_closes_on', 'apply_close_day'],
    ['aikuthon_keys', 'apply_opens_on', 'apply_start_day'],
    ['aikuthon_keys', 'apply_closes_on', 'apply_close_day'],
    ['aikuthon_values', 'apply_opens_on', 'apply_start_day'],
    ['aikuthon_values', 'apply_closes_on', 'apply_close_day'],
    ['aikuthons_apply', 'apply_opens_on', 'apply_start_day'],
    ['aikuthons_apply', 'apply_closes_on', 'apply_close_day'],
    ['aikuthon_json', 'apply_opens_on', 'apply_start_day'],
    ['aikuthon_json', 'apply_closes_on', 'apply_close_day'],
    ['aikuthon_json', '''task_revealed'', a.task_revealed_at is not null,',
     '''task_reveal'', a.task_reveal,
    ''task_revealed'', public.aikuthon_revealed(a.task_reveal, a.starts_on, a.date_precision),'],
    ['juniorthon_json', '''teams_revealed'', a.teams_revealed_at is not null)',
     '''teams_reveal'', a.teams_reveal,
    ''teams_revealed'', public.aikuthon_revealed(a.teams_reveal, a.starts_on, a.date_precision))']];
  definition text;
begin
  for i in 1 .. array_length(words, 1) loop
    definition := pg_get_functiondef(('ops.' || words[i][1])::regproc);
    if position(words[i][2] in definition) = 0 then
      raise exception 'ops.% does not say: %', words[i][1], words[i][2];
    end if;
    execute replace(definition, words[i][2], words[i][3]);
  end loop;
end;
$migration$;

create or replace function ops.aikuthons_reveal(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v public.aikuthons;
  v_part text;
  v_when text;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'part', 'when', 'dry_run');
  select * into v from public.aikuthons a where a.id = ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  v_part := coalesce(ops.arg_choice(args, 'part', '{"task": "task", "teams": "teams"}'), 'task');
  v_when := coalesce(ops.arg_choice(args, 'when',
    '{"now": "now", "contest_day": "contest_day", "never": "never"}'), 'now');
  if v_part = 'teams' and v_when = 'now'
     and not exists (select 1 from public.aikuthon_teams t where t.aikuthon_id = v.id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s에 공개할 팀이 없습니다. aikuthons_teams_set으로 먼저 팀을 구성해 주세요.', v.name));
  end if;
  perform ops.begin_write(p_actor, format('aikuthons.reveal: %s %s %s', v.name,
    case v_part when 'teams' then '팀' else '주제' end,
    case v_when when 'now' then '공개' when 'never' then '비공개' else '대회 당일 공개' end));
  update public.aikuthons a
  set task_reveal = case v_part when 'task' then v_when else a.task_reveal end,
      teams_reveal = case v_part when 'teams' then v_when else a.teams_reveal end
  where a.id = v.id
  returning * into v;
  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', ops.aikuthon_json(v.id, true),
    'teams_reveal', v.teams_reveal,
    'teams_revealed', public.aikuthon_revealed(v.teams_reveal, v.starts_on, v.date_precision)));
end;
$$;

-- ---------------------------------------------------------------------------
-- A JUNIORTHON's applications and teams.

create or replace function ops.aikuthons_teams(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v public.aikuthons;
  v_keeps boolean := ops.actor_can(p_actor, 'aikuthons:write');
  v_may_apply boolean;
  v_revealed boolean;
begin
  if not v_keeps then
    perform ops.require(p_actor, 'me:read');
  end if;
  args := ops.args(p_args, 'aikuthon');
  v := ops.juniorthon_of(ops.arg_text(args, 'aikuthon'));
  select public.grade_on(m, v.starts_on) = 'junior' into v_may_apply from public.members m where m.id = p_actor;
  if v_keeps then
    return ops.juniorthon_json(v.id) || jsonb_build_object('may_apply', coalesce(v_may_apply, false));
  end if;
  v_revealed := public.aikuthon_revealed(v.teams_reveal, v.starts_on, v.date_precision);
  return jsonb_build_object(
    'aikuthon', jsonb_build_object('id', v.id, 'name', v.name),
    'may_apply', coalesce(v_may_apply, false),
    'mine', (select ops.juniorthon_application_json(x) from public.aikuthon_applications x
             where x.aikuthon_id = v.id and x.member_id = p_actor),
    'teams', case when v_revealed then ops.juniorthon_teams_json(v.id) else '[]'::jsonb end,
    'teams_reveal', v.teams_reveal,
    'teams_revealed', v_revealed);
end;
$$;

-- Teams of the contest's own size, skill shared out evenly. There are as many teams as its
-- smallest size allows (two to a team where it says nothing, or allows one alone), so nobody
-- is left over: the teams that take one more are the extra ones. From the strongest down,
-- each applicant joins the team with the fewest members, and of those the one whose skill
-- adds up to the least; in pairs that is the strongest with the weakest.
create or replace function ops.juniorthon_draft(p_aikuthon uuid)
returns jsonb
language plpgsql
stable
set search_path to ''
as $$
declare
  v public.aikuthons;
  ids uuid[];
  skills numeric[];
  sums numeric[];
  sizes integer[];
  teams jsonb := '[]';
  n integer;
  t integer;
  low integer;
begin
  select * into v from public.aikuthons a where a.id = p_aikuthon;
  select array_agg(x.member_id order by s.skill desc, md5(x.member_id::text || p_aikuthon::text)),
         array_agg(s.skill order by s.skill desc, md5(x.member_id::text || p_aikuthon::text))
    into ids, skills
  from public.aikuthon_applications x
  cross join lateral (select public.juniorthon_skill(x.school_year, x.major, x.study, x.contests) as skill) s
  where x.aikuthon_id = p_aikuthon;
  n := coalesce(cardinality(ids), 0);
  if n < 2 then
    perform ops.fail('OPS_INVALID_ARGS', '팀을 구성하려면 참가 신청자가 2명 이상이어야 합니다.');
  end if;
  t := greatest(1, case
    when v.team_size_min is null and v.team_size_max is not null
      then ceil(n::numeric / v.team_size_max)::integer
    else n / greatest(v.team_size_min, least(2, v.team_size_max)) end);
  sums := array_fill(0::numeric, array[t]);
  sizes := array_fill(0, array[t]);
  select jsonb_agg('[]'::jsonb) into teams from generate_series(1, t);
  for i in 1 .. n loop
    select u.o into low from unnest(sizes, sums) with ordinality as u(size, sum, o)
    order by u.size, u.sum, u.o desc limit 1;
    sizes[low] := sizes[low] + 1;
    sums[low] := sums[low] + skills[i];
    teams := jsonb_set(teams, array[(low - 1)::text], (teams -> (low - 1)) || to_jsonb(ids[i]));
  end loop;
  return (select jsonb_agg(e order by md5(e::text || p_aikuthon::text)) from jsonb_array_elements(teams) e);
end;
$$;

-- The teams outside the contest's size, said of a contest that has one; null where there are
-- none, or where that many people cannot be shared out within it.
create function ops.juniorthon_size_warning(p_aikuthon uuid)
returns text
language sql
stable
set search_path to ''
as $$
  with contest as (
    select coalesce(a.team_size_min, 1) as low, a.team_size_max as high
    from public.aikuthons a
    where a.id = p_aikuthon and num_nonnulls(a.team_size_min, a.team_size_max) > 0
  ), sized as (
    select t.number, count(tm.member_id)::integer as size
    from public.aikuthon_teams t
    left join public.aikuthon_team_members tm on tm.team_id = t.id
    where t.aikuthon_id = p_aikuthon
    group by t.id, t.number
  )
  select format('대회의 팀 인원(%s)과 다른 팀이 있습니다: %s',
    case when c.high is null then format('%s명 이상', c.low)
         when c.high = c.low then format('%s명', c.low)
         else format('%s~%s명', c.low, c.high) end,
    string_agg(format('%s팀 %s명', s.number, s.size), ', ' order by s.number))
  from contest c
  join sized s on s.size < c.low or s.size > c.high
  where ceil((select sum(size) from sized)::numeric / coalesce(c.high, (select sum(size) from sized)))
        <= (select sum(size) from sized) / c.low
  group by c.low, c.high
$$;
revoke all on function ops.juniorthon_size_warning(uuid) from public;

do $migration$
declare
  ending constant text := '  return ops.finish_write(args, ops.juniorthon_json(v.id));';
  definition text := pg_get_functiondef('ops.aikuthons_teams_set'::regproc);
begin
  if position(ending in definition) = 0 then
    raise exception 'ops.aikuthons_teams_set ends another way';
  end if;
  execute replace(definition, ending, '  v_names := ops.juniorthon_size_warning(v.id);
  if v_names is not null then
    perform ops.warn(v_names);
  end if;
' || ending);
end;
$migration$;
