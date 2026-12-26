-- Taking attendance: one session's whole sheet, written at once.
--
--   activity_sessions ──< attendance >── members
--
-- attendance.set gives many members one status. A roll call is the other way
-- round: one session, everyone expected at it, and only those who did not come
-- are named. attendance.take writes that sheet as one undoable change, and
-- attendance.get answers with who is on it and not marked yet. The site's sheet
-- (/attendance), the aiku command and the MCP server all use the two.
--
-- Who is on a sheet: whoever the kind of session asks (public.kind_asks: 주니어 and
-- 시니어, but DeepIntoDeep and Junior Momentum 주니어 only, Senior Momentum 시니어
-- only), and anyone already marked at the session whatever their grade is now. TODO
-- asks by the same function, which takes the place of other_grade_kind.
-- A sheet counts as taken once somebody on it is present. Before its day only the
-- excused can be entered, which does not make it taken.
--
-- Who may read and write: as before, attendance:read and attendance:write (roots,
-- 회장 and 부회장). No table changes, and attendance stays closed to the API roles.

create function public.kind_asks(p_kind text, p_grade text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_grade
    when 'junior' then p_kind <> 'momentum'
    when 'senior' then p_kind not in ('deepintodeep', 'juniormomentum')
  end, false)
$$;

create or replace function public.member_todos(p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Seoul')::date as day),
  me as (
    select m.id, m.grade
    from public.members m where m.id = p_member and m.grade in ('junior', 'senior', 'active_ob')),
  sessions as (
    select s.id, s.kind, k.label as kind_label, s.number, s.title, s.held_on, s.ends_on,
           k.members_write, k.takes_attendance,
           public.kind_asks(s.kind, me.grade) as asked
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

drop function public.other_grade_kind(text);

create function ops.attendance_sheet(p_session uuid)
returns table (member_id uuid, expected boolean, status text, reason text)
language sql
stable
set search_path = ''
as $$
  select m.id, asked.yes, a.status, a.reason
  from public.activity_sessions s
  cross join public.members m
  cross join lateral (select public.kind_asks(s.kind, m.grade) as yes) as asked
  left join public.attendance a on a.session_id = s.id and a.member_id = m.id
  where s.id = p_session and (asked.yes or a.status is not null)
$$;

create function ops.attendance_take(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_sessions uuid[];
  v_session uuid;
  v_ahead boolean;
  labels jsonb := ops.attendance_status_labels();
  code text;
  ref text;
  parts text[];
  v_member uuid;
  -- member id → status, and member id → reason, as the sheet is to be.
  v_marks jsonb := '{}';
  v_reasons jsonb := '{}';
  obs text;
  v_changed jsonb;
  v_totals jsonb;
  v_unmarked integer;
begin
  perform ops.require(p_actor, 'attendance:write');
  args := ops.args(p_args, variadic ops.session_selector_keys() || ops.attendance_statuses()
    || array['reasons', 'dry_run']);
  v_sessions := ops.select_sessions(args);
  if cardinality(v_sessions) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS', '출석부는 한 번에 일정 하나만 기록합니다. number로 회차 하나를 지정해 주세요.');
  end if;
  v_session := v_sessions[1];
  perform ops.require_attendance_kind(v_sessions);
  select s.held_on > (now() at time zone 'Asia/Seoul')::date into v_ahead
  from public.activity_sessions s where s.id = v_session;

  foreach code in array ops.attendance_statuses() loop
    foreach ref in array coalesce(ops.arg_list(args, code), '{}') loop
      v_member := ops.resolve_member_ref(ref, null);
      if v_marks ? v_member::text and v_marks ->> v_member::text <> code then
        perform ops.fail('OPS_INVALID_ARGS', format('한 사람을 두 상태에 넣을 수 없습니다: %s (%s, %s).',
          ops.member_brief(v_member) ->> 'name', v_marks ->> v_member::text, code));
      end if;
      v_marks := v_marks || jsonb_build_object(v_member::text, code);
    end loop;
  end loop;
  select string_agg(m.name, ', ' order by m.name) into obs
  from public.members m
  where v_marks ? m.id::text and ops.is_ob(m.grade)
    and not exists (select 1 from public.attendance a where a.session_id = v_session and a.member_id = m.id);
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('OB는 출결 대상이 아닙니다: %s. 빼고 다시 해 주세요.', obs));
  end if;
  if v_ahead and exists (select 1 from jsonb_each_text(v_marks) w
      where w.value not in ('excused_absent', 'excused_late')) then
    perform ops.fail('OPS_INVALID_ARGS',
      '진행 예정인 일정에는 excused_absent와 excused_late만 미리 기록할 수 있습니다.');
  end if;
  -- Without a list of who came, everyone expected and not named otherwise did, once it is the day.
  if not v_ahead and not args ? 'present' then
    select v_marks || coalesce(jsonb_object_agg(sh.member_id::text, 'present'), '{}') into v_marks
    from ops.attendance_sheet(v_session) sh
    where sh.expected and not v_marks ? sh.member_id::text;
  end if;

  foreach ref in array coalesce(ops.arg_list(args, 'reasons'), '{}') loop
    parts := regexp_match(ref, '^(.+?)\s*:\s*(.+)$');
    if parts is null then
      perform ops.fail('OPS_INVALID_ARGS', format('reasons는 "이름: 사유" 형식으로 적어 주세요: %s', ref));
    end if;
    v_member := ops.resolve_member_ref(parts[1], null);
    if coalesce(v_marks ->> v_member::text, 'present') = 'present' then
      perform ops.fail('OPS_INVALID_ARGS', format('사유는 지각이나 결석인 사람에게만 적습니다: %s.', parts[1]));
    end if;
    v_reasons := v_reasons || jsonb_build_object(v_member::text, left(parts[2], 500));
  end loop;

  -- The answer is drawn before the write, from the sheet as it was. A person left
  -- out of a full list loses their mark if they are expected; anyone else keeps it.
  with sheet as (
    select coalesce(sh.member_id, w.key::uuid) as member_id, sh.status as before, coalesce(sh.reason, '') as old_reason,
      case when w.key is null and not sh.expected then sh.status else w.value end as after,
      case when w.key is null and not sh.expected then sh.reason
           when args ? 'reasons' or sh.status is distinct from w.value then coalesce(v_reasons ->> w.key, '')
           else sh.reason end as new_reason
    from ops.attendance_sheet(v_session) sh
    full join jsonb_each_text(v_marks) w on w.key::uuid = sh.member_id
  )
  select
    coalesce(jsonb_agg(jsonb_build_object('member', ops.member_brief(sheet.member_id), 'from', sheet.before,
        'to', sheet.after, 'reason', coalesce(sheet.new_reason, '')) order by m.name)
      filter (where sheet.before is distinct from sheet.after
        or (sheet.after is not null and sheet.old_reason <> sheet.new_reason)), '[]'),
    (select jsonb_object_agg(s, (select count(*) from sheet x where x.after = s)) from unnest(ops.attendance_statuses()) as s),
    count(*) filter (where sheet.after is null)
    into v_changed, v_totals, v_unmarked
  from sheet join public.members m on m.id = sheet.member_id;

  perform ops.begin_write(p_actor, format('attendance.take: %s → %s', ops.session_brief(v_session) ->> 'label',
    (select coalesce(string_agg(format('%s %s', labels ->> s, v_totals ->> s), ', ' order by ord), '미기록')
     from unnest(ops.attendance_statuses()) with ordinality as t(s, ord) where (v_totals ->> s)::integer > 0)));
  delete from public.attendance a
  where a.session_id = v_session
    and a.member_id in (select (c -> 'member' ->> 'id')::uuid from jsonb_array_elements(v_changed) c
                        where c ->> 'to' is null);
  insert into public.attendance (session_id, member_id, status, reason)
  select v_session, (c -> 'member' ->> 'id')::uuid, c ->> 'to', c ->> 'reason'
  from jsonb_array_elements(v_changed) c where c ->> 'to' is not null
  on conflict (session_id, member_id) do update set status = excluded.status, reason = excluded.reason;

  return ops.finish_write(args, jsonb_build_object(
    'session', ops.session_brief(v_session),
    'totals', v_totals,
    'unmarked', v_unmarked,
    'changed', v_changed));
end;
$$;

-- attendance.get for one session also says whether the sheet was taken and who
-- on it has no mark yet.
create or replace function ops.attendance_get(p_actor uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  args jsonb;
  member uuid;
  v_session uuid;
  season public.seasons;
  period record;
  v_kind text;
  v_number integer;
  matches uuid[];
begin
  perform ops.require(p_actor, 'attendance:read');
  args := ops.args(p_args, 'member', 'generation', 'session', 'season', 'kind', 'number');

  if ops.arg_text(args, 'member') is not null then
    member := ops.resolve_member(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
    season := ops.resolve_season(ops.arg_text(args, 'season'));
    select * into period from ops.points_period(season);
    return jsonb_build_object(
      'member', ops.member_brief(member),
      'ob', ops.is_ob((select m.grade from public.members m where m.id = member)),
      'period', period.label,
      'sessions', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'held_on', s.held_on, 'kind', s.kind, 'kind_label', k.label, 'title', s.title,
            'number', s.number, 'status', a.status, 'reason', a.reason)
          order by s.held_on, k.sort_order), '[]')
        from public.attendance a
        join public.activity_sessions s on s.id = a.session_id
        join public.session_kinds k on k.code = s.kind
        where a.member_id = member and s.season_id = any (period.season_ids)));
  end if;

  v_session := ops.arg_uuid(args, 'session');
  if v_session is null then
    v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
    v_number := ops.arg_int(args, 'number');
    if v_kind is null or v_number is null then
      perform ops.fail('OPS_INVALID_ARGS',
        'member, 또는 session(id), 또는 season, kind, number로 일정을 알려 주세요.');
    end if;
    season := ops.resolve_season(ops.arg_text(args, 'season'));
    select array_agg(s.id) into matches from public.activity_sessions s
    where s.season_id = season.id and s.kind = v_kind and s.number = v_number;
    if matches is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s 시즌에 그 일정이 없습니다. sessions_list로 확인해 보세요.', season.name));
    end if;
    if cardinality(matches) > 1 then
      perform ops.fail('OPS_AMBIGUOUS', format(
        '그 일정이 %s개입니다. sessions_list에서 id를 골라 session으로 알려 주세요.', cardinality(matches)));
    end if;
    v_session := matches[1];
  end if;
  if not exists (select 1 from public.activity_sessions s where s.id = v_session) then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 일정이 없습니다.');
  end if;

  return (
    select jsonb_build_object(
      'session', jsonb_build_object('id', s.id, 'held_on', s.held_on, 'kind', s.kind,
        'kind_label', k.label, 'title', s.title, 'number', s.number, 'season', se.name),
      'marks', (
        select coalesce(jsonb_agg(ops.member_brief(a.member_id)
            || jsonb_build_object('status', a.status, 'reason', a.reason)
          order by a.status, m.name), '[]')
        from public.attendance a
        join public.members m on m.id = a.member_id
        where a.session_id = s.id),
      'taken', exists (select 1 from public.attendance a where a.session_id = s.id and a.status = 'present'),
      'unmarked', case when k.takes_attendance then (
        select coalesce(jsonb_agg(ops.member_brief(sh.member_id) order by m.name), '[]')
        from ops.attendance_sheet(s.id) sh
        join public.members m on m.id = sh.member_id
        where sh.status is null) else '[]'::jsonb end)
    from public.activity_sessions s
    join public.session_kinds k on k.code = s.kind
    join public.seasons se on se.id = s.season_id
    where s.id = v_session);
end;
$$;

revoke all on function public.kind_asks(text, text) from public, anon, authenticated;
revoke all on function ops.attendance_sheet(uuid) from public;
revoke all on function ops.attendance_take(uuid, jsonb) from public;
grant execute on function ops.attendance_take(uuid, jsonb) to aiku_agent;
