-- Winter and summer start on the day of their OT.
--
--   activity_sessions (kind ot) --> season_days --> seasons (starts_on, ends_on)
--                                                      |
--        activity_sessions, aikuthons, point_events <--+  season_id, by the day
--
-- A generation's activity begins with its OT, and with it the season: a winter or
-- summer season starts on the first OT held around it (December to February, June to
-- August), or on 1 January and 1 July as before while no OT is on the calendar. The
-- season before it ends on the day before. 1 and 2 start on 1 March and 1 September.
--
-- The rule is public.season_days alone. When an OT is added, moved or deleted, a
-- trigger brings the stored seasons in line with it, and then what is filed under a
-- season by its day; a session keeps the run its number is counted in. Undoing puts
-- the rows back as they were. A generation joins with the next winter or summer
-- season, which used to be found six months on.
--
-- Read and written as before: seasons by everyone and by seasons:write, the calendar
-- by sessions:write; the functions are the server's own.

-- The day of the OT a winter or summer season starts with, or the first of its months.
create function public.season_opens(p_year integer, p_term text)
returns date
language sql
stable
set search_path to ''
as $$
  select coalesce(
    (select min(s.held_on) from public.activity_sessions s
     where s.kind = 'ot'
       and s.held_on >= first.day - interval '1 month' and s.held_on < first.day + interval '2 months'),
    first.day)
  from (select make_date(p_year, case p_term when 'winter' then 1 else 7 end, 1) as day) as first
$$;

-- The rule.
create function public.season_days(p_year integer, p_term text, out starts_on date, out ends_on date)
language sql
stable
set search_path to ''
as $$
  with opened as (
    select public.season_opens(p_year, 'summer') as summer,
           public.season_opens(case p_term when '2' then p_year + 1 else p_year end, 'winter') as winter
  )
  select case p_term when 'winter' then o.winter when '1' then make_date(p_year, 3, 1)
                     when 'summer' then o.summer else make_date(p_year, 9, 1) end,
         case p_term when 'winter' then make_date(p_year, 3, 1) when '1' then o.summer
                     when 'summer' then make_date(p_year, 9, 1) else o.winter end - 1
  from opened o
$$;

-- The winter or summer season after a season: when the next generation joins.
create function public.next_break(p_year integer, p_term text, out year integer, out term text)
language sql
immutable
set search_path to ''
as $$
  select case when p_term in ('winter', '1') then p_year else p_year + 1 end,
         case when p_term in ('winter', '1') then 'summer' else 'winter' end
$$;

create or replace function public.seasons_derive_term()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  parsed record;
begin
  -- A change being undone puts the row back as it was (public.admin_revert_batch).
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return new;
  end if;
  select * into parsed from public.season_name_parts(new.name);
  if parsed.name is null then
    raise exception 'SEASON_NAME_FORMAT' using errcode = '22023',
      hint = 'Season names look like 26-1, 26-summer (26-여름), 26-2 or 26-winter (26-겨울); the year may have four digits.';
  end if;
  new.year := parsed.year;
  new.term := parsed.term;
  new.name := parsed.name;
  -- Within a year: winter, 1st term, summer, 2nd term.
  -- Smaller sorts first, so the newest season comes first.
  new.sort_order := -(new.year * 10 + array_position(array['winter', '1', 'summer', '2'], new.term));
  select d.starts_on, d.ends_on into new.starts_on, new.ends_on from public.season_days(new.year, new.term) d;
  return new;
end;
$$;

create or replace function public.season_for_date(p_day date, p_create boolean DEFAULT false)
returns uuid
language plpgsql
set search_path to ''
as $$
declare
  found uuid;
begin
  select id into found from public.seasons where p_day between starts_on and ends_on;
  if found is not null or not p_create then
    return found;
  end if;
  insert into public.seasons (name)
  select to_char(y.year % 100, 'FM00') || '-' || t.term
  from (values (extract(year from p_day)::integer), (extract(year from p_day)::integer + 1),
               (extract(year from p_day)::integer - 1)) as y(year)
  cross join unnest(array['winter', '1', 'summer', '2']) as t(term)
  cross join lateral public.season_days(y.year, t.term) d
  where p_day between d.starts_on and d.ends_on
  returning id into found;
  return found;
end;
$$;

create or replace function public.activity_sessions_derive()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  run_kind text;
  bare text;
begin
  -- A change being undone puts the row back as it was (public.admin_revert_batch).
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return new;
  end if;
  new.season_id := public.season_for_date(new.held_on, true);
  if new.run_id is null then
    new.run_id := public.program_run_for(new.kind, new.held_on);
  else
    select kind into run_kind from public.program_runs where id = new.run_id;
    if run_kind is distinct from new.kind then
      raise exception 'SESSION_RUN_KIND' using errcode = '23514',
        hint = 'A session belongs to a run of its own program.';
    end if;
  end if;
  if new.run_id is null then
    new.number := null;
    return new;
  end if;

  -- A remark in brackets at the end of the title becomes the note (unless one is set).
  if new.note is null then
    new.note := nullif(btrim((regexp_match(new.title, '\(([^)]*)\)\s*$'))[1]), '');
  end if;
  bare := btrim(regexp_replace(new.title, '\s*\([^)]*\)\s*$', ''));
  if new.number is null then
    new.number := (regexp_match(bare, '(\d+)\s*(?:회|강)\s*$'))[1]::smallint;
  end if;
  if new.number is null then
    raise exception 'SESSION_NUMBER_REQUIRED' using errcode = '23514',
      hint = 'A DeepIntoDeep, Momentum or Seminar session has a number ("12회").';
  end if;
  new.title := new.number || '회';
  return new;
end;
$$;

create or replace function public.aikuthons_derive_season()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- A change being undone puts the row back as it was (public.admin_revert_batch).
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return new;
  end if;
  new.season_id := public.season_for_date(new.starts_on, true);
  return new;
end;
$$;

create or replace function public.point_events_derive_season()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- A change being undone puts the row back as it was (public.admin_revert_batch).
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return new;
  end if;
  -- An event without a date keeps the season it was given.
  if new.held_on is not null then
    new.season_id := public.season_for_date(new.held_on, true);
  end if;
  return new;
end;
$$;

create or replace function public.generations_derive_season()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  before public.seasons;
begin
  if new.season_id is null then
    select s.* into before
    from public.generations g join public.seasons s on s.id = g.season_id
    where g.number = new.number - 1;
    if before.id is not null then
      new.season_id := public.season_for_date(
        (select d.starts_on from public.next_break(before.year, before.term) n
         cross join lateral public.season_days(n.year, n.term) d), true);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.generation_terms()
returns TABLE(number integer, starts_on date, seated boolean, begun boolean)
language sql
stable
security definer
set search_path to ''
as $$
  with seated as (
    select g.number, s.starts_on, true as seated, s.year, s.term
    from public.generations g left join public.seasons s on s.id = g.season_id
    where g.number is not null
  ), known as (
    select n.number, n.starts_on, n.seated from seated n
    union all
    select n.number + 1, d.starts_on, false
    from seated n
    left join lateral public.next_break(n.year, n.term) b on n.year is not null
    left join lateral public.season_days(b.year, b.term) d on true
    where n.number = (select max(x.number) from seated x)
      and exists (select 1 from public.recruitments r where r.generation_number = n.number + 1)
  ), dated as (
    select k.number, coalesce(h.handover_on, k.starts_on) as starts_on, k.seated
    from known k left join public.generation_handovers h on h.generation_number = k.number
  )
  select d.number, d.starts_on, d.seated,
    coalesce(d.starts_on <= (now() at time zone 'Asia/Seoul')::date, d.seated)
  from dated d
$$;

-- Brings what is stored in line with the rule: the seasons' days, and under which
-- season a session, an AIKUTHON or points with a day are filed. Changes nothing when
-- everything already agrees. The derive triggers do the work.
create function public.settle_seasons()
returns void
language plpgsql
set search_path to ''
as $$
begin
  update public.seasons s set name = s.name
  where not exists (select 1 from public.season_days(s.year, s.term) d where (d.starts_on, d.ends_on) = (s.starts_on, s.ends_on));
  update public.activity_sessions s set held_on = s.held_on
  where not exists (select 1 from public.seasons se where se.id = s.season_id and s.held_on between se.starts_on and se.ends_on);
  update public.aikuthons a set starts_on = a.starts_on
  where not exists (select 1 from public.seasons se where se.id = a.season_id and a.starts_on between se.starts_on and se.ends_on);
  update public.point_events p set held_on = p.held_on
  where p.held_on is not null
    and not exists (select 1 from public.seasons se where se.id = p.season_id and p.held_on between se.starts_on and se.ends_on);
end;
$$;

-- After an OT was added, moved or deleted, or a session became one or stopped being one.
create function public.activity_sessions_settle()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return null;
  end if;
  if tg_op = 'UPDATE' and (old.kind, old.held_on) = (new.kind, new.held_on) then
    return null;
  end if;
  if 'ot' in (case when tg_op <> 'INSERT' then old.kind end, case when tg_op <> 'DELETE' then new.kind end) then
    perform public.settle_seasons();
  end if;
  return null;
end;
$$;

-- Named to come after zz_admin_log, so that the log has the OT first and what followed from it after.
create trigger zzz_settle_seasons
after insert or delete or update of kind, held_on on public.activity_sessions
for each row execute function public.activity_sessions_settle();

create or replace function public.admin_revert_batch(p_batch uuid, p_member uuid)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  entries public.admin_change_log[];
  waiting public.admin_change_log[];
  entry public.admin_change_log;
  batch uuid;
  undone integer := 0;
  progress boolean;
  last_error text;
begin
  if not exists (select 1 from public.admin_change_batches where id = p_batch) then
    raise exception 'ADMIN_BATCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.admin_change_batches where reverts = p_batch) then
    raise exception 'ADMIN_ALREADY_REVERTED' using errcode = '23505';
  end if;

  insert into public.admin_change_batches (member_id, reverts) values (p_member, p_batch) returning id into batch;
  perform set_config('aiku.admin_batch', batch::text, true);
  -- Rows go back exactly as they were: triggers that would otherwise decide
  -- a value themselves (sort order, the automatic OB rule) stand aside.
  perform set_config('aiku.admin_reverting', 'on', true);

  select coalesce(array_agg(l order by l.id desc), '{}') into entries
    from public.admin_change_log l where l.batch_id = p_batch;

  while cardinality(entries) > 0 loop
    waiting := '{}';
    progress := false;
    foreach entry in array entries loop
      begin
        perform public.admin_undo_entry(entry);
        undone := undone + 1;
        progress := true;
      exception when foreign_key_violation then
        waiting := waiting || entry;
        last_error := sqlerrm;
      end;
    end loop;
    if not progress then
      raise exception '%', last_error using errcode = '23503';
    end if;
    entries := waiting;
  end loop;

  perform set_config('aiku.admin_reverting', '', true);
  -- A session that comes back may have been filed under seasons with other days.
  perform public.settle_seasons();
  perform set_config('aiku.admin_batch', '', true);
  return jsonb_build_object('batch', batch, 'undone', undone);
end;
$$;

create or replace function ops.finish_write(p_args jsonb, p_result jsonb)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  batch text := nullif(current_setting('aiku.admin_batch', true), '');
  changed jsonb;
  moved jsonb;
  warnings jsonb := coalesce(p_result -> 'warnings', '[]') || ops.take_warnings();
begin
  if current_setting('aiku.together', true) is distinct from 'on' then
    perform set_config('aiku.admin_batch', '', true);
  end if;
  -- The tables the command changed and how many rows: the site rebuilds the
  -- public pages that show them, and a preview says how much would change.
  select jsonb_build_object(
           'rows_changed', count(*),
           'tables', coalesce(jsonb_agg(distinct l.table_name), '[]'::jsonb))
    into changed
    from public.admin_change_log l
   where l.batch_id = batch::uuid;
  -- An OT moves the start of its season: said, since much is counted by it.
  select jsonb_agg(m.day order by m.day ->> 'starts_on') into moved
  from (
    select jsonb_build_object('season', s.name, 'starts_on', s.starts_on, 'ends_on', s.ends_on,
             'before', jsonb_build_object('starts_on', l.old_row ->> 'starts_on', 'ends_on', l.old_row ->> 'ends_on')) as day
    from public.seasons s
    cross join lateral (
      select x.old_row from public.admin_change_log x
      where x.batch_id = batch::uuid and x.table_name = 'seasons' and x.op = 'update' and x.old_row ->> 'id' = s.id::text
      order by x.id limit 1) l
    where (s.starts_on::text, s.ends_on::text) is distinct from (l.old_row ->> 'starts_on', l.old_row ->> 'ends_on')) m;
  if moved is not null then
    changed := changed || jsonb_build_object('season_days', moved);
  end if;
  if warnings <> '[]' then
    changed := changed || jsonb_build_object('warnings', warnings);
  end if;
  if coalesce(ops.arg_bool(p_args, 'dry_run'), false) then
    raise exception using
      message = 'OPS_DRY_RUN',
      detail = (p_result || changed || jsonb_build_object('dry_run', true))::text,
      errcode = 'AK001';
  end if;
  return p_result || changed || jsonb_build_object('dry_run', false, 'batch', batch);
end;
$$;

-- The server's own, as the functions they stand beside.
revoke all on function public.season_days(integer, text), public.season_opens(integer, text),
  public.next_break(integer, text), public.settle_seasons(), public.activity_sessions_settle()
  from public, anon, authenticated;
grant execute on function public.season_days(integer, text), public.season_opens(integer, text),
  public.next_break(integer, text), public.settle_seasons() to service_role;

-- The seasons whose OT is on the calendar already.
select public.settle_seasons();
