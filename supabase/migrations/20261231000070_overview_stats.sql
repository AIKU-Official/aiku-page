-- overview.stats: the figures behind the plots of 운영자 > 개요. No table of its own.
--
--   attendance → activity_sessions → session_kinds → activity_programs   (rates)
--   member_point_entries, session_talk_speakers → members                (per member)
--
-- One period (two seasons, as points are counted). A rate counts only whom a
-- session asks for (public.kind_asks, by the grade they had on the day) and only
-- sheets that were taken; 출석, 지각 and 인정 지각 are attendance.
--
-- Who may read: overview:read, a personal area (it has members' points and
-- absences), so root and president, not the tech officer. Nobody writes it.

create or replace function ops.personal_areas()
returns text[]
language sql
immutable
set search_path to ''
as $$ select array['points', 'attendance', 'profiles', 'accounts', 'student_ids', 'signup_requests', 'history', 'overview'] $$;

create function ops.overview_stats(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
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
            where a.member_id = m.id and a.status = 'absent' and s.season_id = any (period.season_ids)),
          -- Those planned for later in the period too: they are already theirs.
          'talks', (select count(*) from public.session_talk_speakers sp
            join public.session_talks t on t.id = sp.talk_id
            join public.activity_sessions s on s.id = t.session_id
            where sp.member_id = m.id and s.season_id = any (period.season_ids)))
        order by g.number, m.name), '[]')
        from public.members m join public.generations g on g.id = m.generation_id
        where m.grade in ('junior', 'senior'))));
end;
$$;
revoke all on function ops.overview_stats(uuid, jsonb) from public;
grant execute on function ops.overview_stats(uuid, jsonb) to aiku_agent;
