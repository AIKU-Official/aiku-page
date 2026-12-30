-- Who is active in a season, by rule: from the seasons and the generations, not from the
-- grades of today.
--
--   seasons ──< generations (season_id: the one each joined in) ──< members (grade)
--        └──> generation_on(day) ──> grade_on(member, day) ──> attendance sheets, TODO,
--                                          └──> grades_in(seasons) ──> 활동 점수, 현황, schedules
--
-- A generation joins in every break: winter and summer. The newest of a day is 주니어, the
-- one before it 시니어 and those before that OB. A season that comes after the newest
-- stored generation's therefore has the next one, although its row is only added when its
-- members join: in 27-겨울 and 27-1 it is the 9기, so the 8기 are 시니어 and the 7기 are
-- asked nothing any more. Until now the grades of today were taken for every later day.
--
-- No table is added. Who may read: the operations and the site's server. Nothing is written.

create function public.generation_on(p_day date)
returns integer
language sql
stable
set search_path to ''
as $$
  with stored as (
    select g.number, s.starts_on
    from public.generations g left join public.seasons s on s.id = g.season_id
  ), newest as (
    select number, starts_on from stored order by number desc nulls last limit 1
  )
  select case
    when newest.starts_on <= p_day then newest.number + (
      select count(*)::integer from public.seasons s
      where s.term in ('winter', 'summer') and s.starts_on > newest.starts_on and s.starts_on <= p_day)
    else (select max(number) from stored where coalesce(starts_on <= p_day, true)) end
  from newest
$$;

create or replace function public.grade_on(p_member public.members, p_day date)
returns text
language sql
stable
set search_path to ''
as $$
  select case
    when s.starts_on > p_day then null
    -- The generation of today, or whoever stays what they are: OB, or a grade pinned by hand.
    when newest.on_day = newest.stored
      or (newest.on_day > newest.stored and (p_member.grade_pinned or p_member.grade in ('active_ob', 'ob')))
      then p_member.grade
    when mine.number = newest.on_day then 'junior'
    when mine.number = newest.on_day - 1 then 'senior'
    else 'ob' end
  from public.generations mine
  left join public.seasons s on s.id = mine.season_id
  cross join (select public.generation_on(p_day) as on_day,
    (select max(g.number) from public.generations g) as stored) as newest
  where mine.id = p_member.generation_id
$$;

-- Everyone's grade in some seasons: as of today when it is in them, else of their nearest day.
create function public.grades_in(p_seasons uuid[])
returns table (member_id uuid, grade text)
language sql
stable
set search_path to ''
as $$
  with day as materialized (
    select coalesce(greatest(min(s.starts_on), least(max(s.ends_on), (now() at time zone 'Asia/Seoul')::date)),
      (now() at time zone 'Asia/Seoul')::date) as day
    from public.seasons s where s.id = any (p_seasons)
  )
  select m.id, public.grade_on(m, day.day) from public.members m cross join day
$$;
revoke all on function public.generation_on(date), public.grades_in(uuid[]) from public, anon, authenticated;
grant execute on function public.generation_on(date), public.grades_in(uuid[]) to service_role;

-- The sessions asked of a member, by the grade they have on the day of each.
create or replace function public.member_todos(p_member uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with today as (select (now() at time zone 'Asia/Seoul')::date as day),
  me as (
    select m as member from public.members m where m.id = p_member),
  sessions as (
    select s.id, s.kind, k.label as kind_label, s.number, s.title, s.held_on, s.ends_on,
           k.members_write, k.takes_attendance,
           public.kind_asks(s.kind, public.grade_on(me.member, s.held_on)) as asked
    from me cross join public.activity_sessions s join public.session_kinds k on k.code = s.kind),
  items as (
    select 1 as place, s.held_on, s.number, s.id, jsonb_build_object('type', 'slides', 'talk', t.id) as item
    from sessions s
    join public.session_talks t on t.session_id = s.id
    cross join today
    where s.members_write and coalesce(s.ends_on, s.held_on) >= today.day
      and exists (select 1 from public.session_talk_speakers p where p.talk_id = t.id and p.member_id = p_member)
      and not exists (select 1 from public.session_talk_files f where f.talk_id = t.id)
    union all
    select 2, s.held_on, s.number, s.id, jsonb_build_object('type', 'session')
    from sessions s cross join today
    where s.asked and s.takes_attendance
      and s.held_on <= today.day + 6 and coalesce(s.ends_on, s.held_on) >= today.day)
  select coalesce(jsonb_agg(i.item || jsonb_build_object('session', s.id, 'kind', s.kind,
           'kind_label', s.kind_label, 'number', s.number, 'title', s.title, 'date', s.held_on)
         order by i.place, i.held_on, i.number, i.id, i.item ->> 'talk'), '[]'::jsonb)
  from items i join sessions s on s.id = i.id
$$;

-- Whose talk is still to be planned: those active in the season of the schedule.
create or replace function ops.schedule_get(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_run uuid;
begin
  perform ops.require(p_actor, 'sessions:read');
  args := ops.args(p_args, 'season', 'kind');
  v_kind := ops.schedule_kind(args);
  v_run := ops.find_run(v_kind.code, ops.arg_text(args, 'season'));
  return jsonb_build_object(
    'season', coalesce(
      (select se.name from public.program_runs r join public.seasons se on se.id = r.season_id where r.id = v_run),
      case when args ? 'season' then (ops.resolve_season(ops.arg_text(args, 'season'))).name end),
    'kind', v_kind.code,
    'kind_label', v_kind.label,
    'tracks', (select coalesce(jsonb_agg(coalesce(t.abbreviation, t.name) order by rt.sort_order, t.name), '[]')
               from public.program_run_tracks rt join public.tags t on t.id = rt.tag_id where rt.run_id = v_run),
    'count', (select count(*) from public.activity_sessions s where s.run_id = v_run),
    'rows', ops.schedule_rows(v_run),
    'without_talk', (
      select coalesce(jsonb_object_agg(g.grade, g.names), '{}')
      from (select in_season.grade, jsonb_agg(ops.person_ref(m.id, m.name) order by m.name) as names
            from public.members m
            join public.grades_in(array(select r.season_id from public.program_runs r where r.id = v_run)) in_season
              on in_season.member_id = m.id
            where in_season.grade in ('junior', 'senior', 'active_ob')
              and not exists (
                select 1 from public.session_talk_speakers sp
                join public.session_talks t on t.id = sp.talk_id
                join public.activity_sessions s on s.id = t.session_id
                where sp.member_id = m.id and s.run_id = v_run)
            group by in_season.grade) g));
end;
$$;

-- 현황 is of those active in the period it shows.
create or replace function ops.overview_stats(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  period record;
  v_counted boolean;
begin
  perform ops.require(p_actor, 'overview:read');
  args := ops.args(p_args, 'season');
  select * into period from ops.points_period(ops.resolve_season(ops.arg_text(args, 'season')));
  v_counted := exists (select 1 from public.seasons s where s.id = any (period.season_ids) and s.counts_points);

  return (
    with asked as (
      select s.id as session_id, s.held_on, p.name as program, p.sort_order,
        g.number as generation, a.status
      from public.activity_sessions s
      join public.session_kinds k on k.code = s.kind and k.takes_attendance
      join public.activity_programs p on p.code = k.program
      join public.attendance a on a.session_id = s.id
      join public.members m on m.id = a.member_id
      join public.generations g on g.id = m.generation_id
      where s.season_id = any (period.season_ids) and s.held_on <= ops.today()
        and public.kind_asks(s.kind, public.grade_on(m, s.held_on))
    ), taken as (
      select * from asked where session_id in (select session_id from asked where status = 'present')
    ), monthly as (
      select to_char(held_on, 'YYYY-MM') as month, generation, count(*) as marked,
        count(*) filter (where status in ('present', 'late', 'excused_late')) as attended
      from taken group by 1, 2
    ), by_program as (
      select program, sort_order, generation, count(*) as marked,
        count(*) filter (where status in ('present', 'late', 'excused_late')) as attended
      from taken group by 1, 2, 3
    )
    select jsonb_build_object(
      'period', period.label,
      'sessions', (select count(distinct session_id) from taken),
      'counts_points', v_counted,
      'threshold', ops.retake_threshold(),
      'generations', (select coalesce(jsonb_agg(distinct generation), '[]') from taken),
      'months', (select coalesce(jsonb_agg(x.row order by x.month), '[]') from (
        select month, jsonb_build_object('month', month, 'rates', jsonb_agg(jsonb_build_object(
          'generation', generation, 'attended', attended, 'marked', marked) order by generation)) as row
        from monthly group by month) x),
      'programs', (select coalesce(jsonb_agg(x.row order by x.sort_order), '[]') from (
        select sort_order, jsonb_build_object('program', program, 'rates', jsonb_agg(jsonb_build_object(
          'generation', generation, 'attended', attended, 'marked', marked) order by generation)) as row
        from by_program group by program, sort_order) x),
      'members', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'name', m.name, 'generation', g.number,
          'points', case when v_counted then (select round(coalesce(sum(e.points), 0), 1)
            from public.member_point_entries e
            where e.member_id = m.id and e.season_id = any (period.season_ids)) end,
          'absences', (select count(*) from public.attendance a
            join public.activity_sessions s on s.id = a.session_id
            join public.session_kinds k on k.code = s.kind and k.takes_attendance and k.program is not null
            where a.member_id = m.id and a.status = 'absent' and s.season_id = any (period.season_ids)
              and public.kind_asks(s.kind, public.grade_on(m, s.held_on))),
          -- Those planned for later in the period too: they are already theirs.
          'talks', (select count(*) from public.session_talk_speakers sp
            join public.session_talks t on t.id = sp.talk_id
            join public.activity_sessions s on s.id = t.session_id
            where sp.member_id = m.id and s.season_id = any (period.season_ids)))
        order by g.number, m.name), '[]')
        from public.members m join public.generations g on g.id = m.generation_id
        join public.grades_in(period.season_ids) in_period on in_period.member_id = m.id
        where in_period.grade in ('junior', 'senior'))));
end;
$$;
