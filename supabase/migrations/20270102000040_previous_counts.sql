-- How often each program was held the half-year before, on the page of a generation's change.
--
--   generations (n) --> its break and the term after it --> activity_sessions, counted by kind
--                                                                     |
--   transition.get (n + 1) --> sessions[].previous_count <------------+
--
-- What it does: ops.transition_json also answers, for each program, how many sessions the
-- calendar has in the half-year of the generation before the one to come (its break and its
-- term together), which the editor of the schedule begins its counts with. Always the
-- generation before, worked out from the record and kept nowhere.
--
-- Who may read and write: as before, transition.get asks for transition:read. It writes nothing.

create or replace function ops.transition_json(p_number integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_plan public.transitions;
  v_season record;
  v_term record;
  v_previous daterange;
  v_days jsonb;
  v_final date;
  v_handover date;
  v_begun boolean;
  v_exists boolean := exists (select 1 from public.generations g where g.number = p_number);
  v_members integer;
  v_planned integer;
  v_ranks text;
  v_vacant text;
  v_leaving uuid[] := array(select ops.transition_leaving(p_number));
  v_stay integer;
  v_kinds jsonb;
  v_unplanned text;
  v_pending text[] := array(select p.step from ops.transition_pending(p_number) p order by p.place);
  v_blocked text[];
  v_seniors integer;
  v_steps jsonb;
begin
  select * into v_plan from public.transitions t where t.generation_number = p_number;
  select * into v_season from ops.transition_season(p_number);
  select * into v_term from ops.transition_term(p_number);
  select daterange(b.starts_on, f.ends_on, '[]') into v_previous
  from ops.transition_season(p_number - 1) b, ops.transition_term(p_number - 1) f;
  select jsonb_object_agg(d.code, (select o.day from public.official_days_of(p_number) o where o.code = d.code))
    into v_days from public.official_days d;
  v_final := (v_days ->> 'recruiting_final_day')::date;
  v_handover := (v_days ->> 'handover_day')::date;
  v_begun := v_season.starts_on <= ops.today();

  select string_agg(k.title, ', ' order by k.sort_order) into v_vacant
  from public.positions k
  where k.officer and not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = k.title);
  select count(*) into v_members from public.members m join public.generations g on g.id = m.generation_id where g.number = p_number;
  select count(*), case when bool_or(t.grade = 'senior') then format(' (주니어 %s명, 시니어 %s명)',
      count(*) filter (where t.grade = 'junior'), count(*) filter (where t.grade = 'senior')) else '' end
    into v_planned, v_ranks
  from public.transition_members t where t.generation_number = p_number and t.done_at is null;
  select count(*) into v_stay from public.active_ob_members a where a.member_id = any (v_leaving);
  select count(*) into v_seniors
  from public.members m join public.generations g on g.id = m.generation_id
  where g.number = p_number - 1 and m.grade = 'junior' and not m.grade_pinned;

  -- Each program of the half-year: its days in the calendar, those its weekdays give, and how
  -- often it was held in the half-year of the generation before.
  select jsonb_agg(jsonb_build_object(
      'kind', k.code, 'label', k.label,
      'dates', coalesce((select jsonb_agg(s.held_on order by s.held_on) from public.activity_sessions s
        where s.kind = k.code and s.held_on between v_season.starts_on and v_term.ends_on), '[]'),
      'draft', to_jsonb(ops.transition_draft(p_number, k.code)),
      'previous_count', (select count(*) from public.activity_sessions s where s.kind = k.code and s.held_on <@ v_previous),
      'weekdays', jsonb_build_object('vacation', ops.meeting_json(k.code, true) -> 'days', 'term', ops.meeting_json(k.code, false) -> 'days')) order by k.sort_order)
    into v_kinds
  from public.session_kinds k where k.runs_in is not null;
  -- A program is asked for in each of the two seasons it meets in.
  select string_agg(x.name || ' ' || x.labels, ', ' order by x.starts_on) into v_unplanned
  from (
    select half.name, half.starts_on, string_agg(k.label, '·' order by k.sort_order) as labels
    from (values (v_season.name, v_season.starts_on, v_season.ends_on, true),
                 (v_term.name, v_term.starts_on, v_term.ends_on, false)) as half (name, starts_on, ends_on, in_vacation)
    join public.session_kinds k on k.runs_in is not null
      and exists (select 1 from public.session_kind_days d where d.kind = k.code and d.in_vacation = half.in_vacation)
    where not exists (select 1 from public.activity_sessions s
        where s.kind = k.code and s.held_on between half.starts_on and half.ends_on)
    group by half.name, half.starts_on) x;
  v_blocked := array_remove(array[
    case when v_final is null then '최종합격자 발표일이 지정되지 않았습니다.'
      when ops.today() < v_final then format('최종합격자 발표일인 %s부터 실행할 수 있습니다.', ops.day_label(v_final)) end,
    case when not exists (select 1 from public.member_positions p where p.generation_number = p_number and p.title = '회장')
      then p_number || '기 회장이 지정되지 않았습니다.' end,
    case when v_planned = 0 and v_members = 0 then '신입 회원 명단이 입력되지 않았습니다.' end], null);

  select jsonb_agg(jsonb_build_object('code', s.code, 'phase', s.phase, 'label', s.label,
      'state', s.state, 'detail', s.detail, 'day', s.day) order by s.place)
    into v_steps
  from (
    select 1 as place, 'officers' as code, 'prepare' as phase, '임원 지정' as label,
      case when v_vacant is null then 'done' else 'todo' end as state,
      coalesce('미지정: ' || v_vacant, '회장, 부회장과 모든 부장이 지정되었습니다.') as detail, null::date as day
    union all
    select 2, 'active_ob', 'prepare', '활동 OB 지정',
      case when v_plan.active_ob_decided_at is not null or v_leaving = '{}' then 'done' else 'todo' end,
      case when v_leaving = '{}' then case when v_begun then '등급 변경이 완료되었습니다.' else 'OB로 변경되는 시니어가 없습니다.' end
        when v_plan.active_ob_decided_at is null then format('시니어 %s명 중 활동 OB로 지정할 회원을 선택해 주세요.', cardinality(v_leaving))
        else format('활동 OB %s명, OB %s명', v_stay, cardinality(v_leaving) - v_stay) end, null
    union all
    select 3, 'new_members', 'prepare', '신입 회원 명단',
      case when v_planned > 0 or v_members > 0 then 'done' else 'todo' end,
      case when v_planned > 0 then format('%s명 입력', v_planned) || v_ranks
        when v_members > 0 then format('%s명 등록됨', v_members) else '합격자 명단을 입력해 주세요.' end, null
    union all
    select 4, 'sessions', 'prepare', '정기 활동 일정',
      case when v_unplanned is null then 'done' else 'todo' end,
      case when v_unplanned is not null then '미입력: ' || v_unplanned
        else (select string_agg(format('%s %s회', k ->> 'label', jsonb_array_length(k -> 'dates')), ', ') from jsonb_array_elements(v_kinds) k) end, null
    union all
    select 10, 'generation', 'run', p_number || '기 생성', case when v_exists then 'done' else 'todo' end,
      format('%s 시즌에 가입한 기수로 등록합니다.', v_season.name), null
    union all
    select 11, 'members', 'run', '신입 회원 등록', case when v_planned > 0 or v_members = 0 then 'todo' else 'done' end,
      case when v_planned > 0 then v_planned || '명' when v_members > 0 then v_members || '명' else '명단 미입력' end, null
    union all
    select 40, 'rights', 'day', '권한 이전', case when v_handover <= ops.today() then 'done' else 'waiting' end,
      case when v_handover is null then '최종합격자 발표일을 지정하면 정해집니다.'
        when v_handover <= ops.today() then p_number || '기에 배정된 권한만 적용됩니다.'
        else format('%s기의 권한이 종료되고 %s기에 배정된 권한만 적용됩니다.', p_number - 1, p_number) end, v_handover
    union all
    select 41, 'grades', 'day', '등급 변경', case when v_begun then 'done' else 'waiting' end,
      case when v_begun then '주니어와 시니어, OB의 등급이 변경되었습니다.'
        else format('시니어 %s명, 활동 OB %s명, OB %s명으로 변경됩니다.', v_seniors, v_stay, cardinality(v_leaving) - v_stay) end, v_season.starts_on
    union all
    select 42, 'points', 'day', '활동 점수 집계', case when v_begun then 'done' else 'waiting' end,
      format('%s 시즌의 활동 점수를 집계합니다.', v_season.name), v_season.starts_on
    where coalesce((select se.counts_points from public.seasons se where se.name = v_season.name), true)
  ) s;

  return jsonb_build_object(
    'generation', p_number || '기', 'generation_number', p_number, 'season', v_season.name,
    'season_ends_on', v_season.ends_on,
    -- The term that follows, in the same half-year.
    'term', jsonb_build_object('season', v_term.name, 'starts_on', v_term.starts_on, 'ends_on', v_term.ends_on), 'today', ops.today(), 'days', v_days,
    -- What the draft leaves out: the public holidays and the exams in the calendar.
    'days_off', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'from', s.held_on, 'to', coalesce(s.ends_on, s.held_on)) order by s.held_on, s.title)
      from public.activity_sessions s
      where (s.kind = 'holiday' or (s.kind = 'academic' and s.title like '%고사%'))
        and s.held_on <= v_term.ends_on and coalesce(s.ends_on, s.held_on) >= v_season.starts_on), '[]'),
    'steps', v_steps,
    'run', jsonb_build_object(
      'state', case when v_plan.started_at is not null and v_pending = '{}' then 'done'
        when v_exists and v_pending = '{}' and v_blocked = '{}' then 'done'
        when v_blocked <> '{}' then 'waiting'
        when v_plan.started_at is not null then 'started' else 'ready' end,
      'pending', to_jsonb(v_pending), 'blocked_by', to_jsonb(v_blocked),
      'started_at', v_plan.started_at, 'finished_at', v_plan.finished_at),
    'active_ob', jsonb_build_object('candidates', coalesce((
      select jsonb_agg(ops.member_brief(u.id) || jsonb_build_object(
          'stays', public.stays_active(u.id),
          'position', (select ops.position_label(p.title, p.generation_number) from public.member_positions p
            join public.positions k on k.title = p.title
            where p.member_id = u.id and p.generation_number = p_number order by k.sort_order limit 1)) order by u.ord)
      from unnest(v_leaving) with ordinality as u (id, ord)), '[]')),
    'new_members', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'department', t.department, 'grade', t.grade,
        'carried_out', t.done_at is not null) order by t.sort_order)
      from public.transition_members t where t.generation_number = p_number), '[]'),
    'sessions', v_kinds);
end;
$$;
