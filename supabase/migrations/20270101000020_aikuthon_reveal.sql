-- A coming AIKUTHON's task stays hidden until those who run the site reveal
-- it, on the day, when they choose: its title and description, its metric,
-- the competition's page and its field tags (which give the task away).
--
--   aikuthons (… task_title, task_description, metric, competition_url,
--              task_revealed_at)              null: not revealed yet
--     → aikuthon_tags                         read only once revealed
--
-- What everyone else sees of a contest before then: its name, days, venue,
-- format, team size, partners, organizers and applications. The contests of
-- the past are revealed here; one entered after its day is revealed as it is
-- entered (aikuthons_reveal_past), so only a coming one starts hidden.
--
-- Who may read and write:
--   anon, authenticated   every column of aikuthons but the four of the task,
--                         which come only through public.revealed_aikuthon_tasks()
--                         (revealed contests alone); aikuthon_tags of a revealed
--                         contest. A new column of aikuthons is granted below by
--                         name, or the public pages cannot read it.
--   aiku_agent            ops.aikuthons_reveal (aikuthons:write: root, presidency,
--                         tech) to reveal or hide again; ops.aikuthons_list shows a
--                         hidden task only to those with aikuthons:write.

alter table public.aikuthons add column task_revealed_at timestamptz;
comment on column public.aikuthons.task_revealed_at is
  'When the task (title, description, metric, competition page, tags) was revealed; null: hidden.';

update public.aikuthons set task_revealed_at = now();

-- A contest entered after its day (a record of the past) needs no revealing.
create function public.aikuthons_reveal_past()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.task_revealed_at is null
     and new.starts_on < (now() at time zone 'Asia/Seoul')::date then
    new.task_revealed_at := now();
  end if;
  return new;
end;
$$;

create trigger aikuthons_reveal_past before insert on public.aikuthons
  for each row execute function public.aikuthons_reveal_past();

-- The task's columns are closed to the API roles; the rest stay open.
revoke select on public.aikuthons from anon, authenticated;
grant select (id, edition, kind, format, name, season_id, starts_on, date_precision, ends_on,
              venue, mode, overnight, team_size_min, team_size_max, platform, source_key,
              created_at, updated_at, announced_from, apply_opens_on, apply_closes_on,
              apply_url, announced_until, task_revealed_at)
  on public.aikuthons to anon, authenticated;

-- The tasks of the revealed contests, as the public pages show them.
create function public.revealed_aikuthon_tasks()
returns table (aikuthon_id uuid, task_title text, task_description text, metric text,
               competition_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.task_title, a.task_description, a.metric, a.competition_url
  from public.aikuthons a
  where a.task_revealed_at is not null
$$;
revoke all on function public.revealed_aikuthon_tasks() from public;
grant execute on function public.revealed_aikuthon_tasks() to anon, authenticated, service_role;

drop policy "Anyone can read AIKUTHON tags" on public.aikuthon_tags;
create policy "Anyone can read the tags of a revealed AIKUTHON" on public.aikuthon_tags
  for select to anon, authenticated
  using (exists (select 1 from public.aikuthons a
                 where a.id = aikuthon_id and a.task_revealed_at is not null));

-- An AIKUTHON as the operations answer it, now saying whether its task is revealed.
create or replace function ops.aikuthon_json(p_id uuid, p_full boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'edition', a.edition, 'kind', a.kind, 'format', a.format, 'name', a.name,
    'season', s.name, 'starts_on', a.starts_on, 'date_precision', a.date_precision,
    'ends_on', a.ends_on, 'venue', a.venue, 'mode', a.mode, 'overnight', a.overnight,
    'team_size_min', a.team_size_min, 'team_size_max', a.team_size_max,
    'platform', a.platform, 'task_title', a.task_title, 'metric', a.metric,
    'competition_url', a.competition_url, 'task_revealed', a.task_revealed_at is not null,
    'announced_from', a.announced_from, 'apply_opens_on', a.apply_opens_on,
    'apply_closes_on', a.apply_closes_on, 'apply_url', a.apply_url,
    'announced_until', a.announced_until,
    'tags', (select coalesce(jsonb_agg(t.name order by x.sort_order), '[]')
             from public.aikuthon_tags x join public.tags t on t.id = x.tag_id
             where x.aikuthon_id = a.id),
    'tracks', (select coalesce(jsonb_agg(t.name order by t.sort_order), '[]')
               from public.aikuthon_tracks t where t.aikuthon_id = a.id),
    'co_hosts', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'co_host'),
    'supervisors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                    from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'supervisor'),
    'sponsors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'sponsor'),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object(
                   'rank', w.rank, 'prize', w.prize, 'team_name', w.team_name,
                   'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'member_id', m.member_id)
                                 order by m.sort_order), '[]')
                               from public.aikuthon_award_members m where m.award_id = w.id))
                 order by w.rank, w.sort_order, w.team_name), '[]')
               from public.aikuthon_awards w where w.aikuthon_id = a.id),
    'organizers', (select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'member_id', o.member_id)
                     order by o.sort_order), '[]')
                   from public.aikuthon_organizers o where o.aikuthon_id = a.id))
    || case when p_full then jsonb_build_object('task_description', a.task_description) else '{}'::jsonb end
  from public.aikuthons a
  join public.seasons s on s.id = a.season_id
  where a.id = p_id
$$;

-- An AIKUTHON as someone without aikuthons:write may see it: a hidden task emptied.
create function ops.aikuthon_shown(p_json jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when (p_json ->> 'task_revealed')::boolean then p_json
    else p_json || jsonb_build_object('task_title', '', 'metric', '', 'competition_url', null,
                                      'tags', '[]'::jsonb)
         || case when p_json ? 'task_description' then jsonb_build_object('task_description', '')
                 else '{}'::jsonb end
  end
$$;
revoke all on function ops.aikuthon_shown(jsonb) from public;

create or replace function ops.aikuthons_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
  writer boolean := ops.actor_can(p_actor, 'aikuthons:write');
begin
  perform ops.require(p_actor, 'aikuthons:read');
  args := ops.args(p_args, 'season', 'aikuthon');
  if ops.arg_text(args, 'aikuthon') is not null then
    return jsonb_build_object('aikuthons', jsonb_build_array(
      (select case when writer then j else ops.aikuthon_shown(j) end
       from ops.aikuthon_json(ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon')), true) j)));
  end if;
  if ops.arg_text(args, 'season') is not null then
    season := ops.resolve_season(ops.arg_text(args, 'season'));
  end if;
  return jsonb_build_object('aikuthons', (
    select coalesce(jsonb_agg(case when writer then j else ops.aikuthon_shown(j) end
                              order by a.starts_on desc), '[]')
    from public.aikuthons a
    cross join lateral ops.aikuthon_json(a.id, false) j
    where season.id is null or a.season_id = season.id));
end;
$$;

-- aikuthons.reveal: the task shown to everyone now, or (hide) hidden again.
create function ops.aikuthons_reveal(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_id uuid;
  v_hide boolean;
  v_name text;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'hide', 'dry_run');
  v_id := ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  v_hide := coalesce(ops.arg_bool(args, 'hide'), false);
  select a.name into v_name from public.aikuthons a where a.id = v_id;
  perform ops.begin_write(p_actor, format('aikuthons.reveal: %s %s', v_name,
    case when v_hide then '주제 비공개' else '주제 공개' end));
  update public.aikuthons a
  set task_revealed_at = case when v_hide then null else coalesce(a.task_revealed_at, now()) end
  where a.id = v_id;
  return ops.finish_write(args, jsonb_build_object('aikuthon', ops.aikuthon_json(v_id, true)));
end;
$$;
revoke all on function ops.aikuthons_reveal(uuid, jsonb) from public;
grant execute on function ops.aikuthons_reveal(uuid, jsonb) to aiku_agent;
