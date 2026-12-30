-- What the audit of December 2026 found where a command and the site disagreed.
-- No table is added; the functions that change sit over these:
--
--   session_kinds ── point_rules                                   (a rule removed)
--     └─ activity_sessions ── attendance ── members                (attendance.set, overview.stats)
--   members ── member_access_grants, recruitment_officers,
--              access.calendar_feeds                               (members.remove, calendar.*)
--   projects ── project_members                                    (projects.add, projects.update)
--   admin_change_batches ── admin_change_log                       (history.undo)
--   members ── access.roots                                        (roots.transfer, root_member_ids)
--
-- Who may read and write each is as it was: attendance:write, members:write,
-- projects:write, history:write and overview:read, and a member's own calendar
-- address (me:read, me:write), now for those the Dashboard is for. New is that who
-- the root is shows beside their name on the public Members page: the site's server
-- reads it with public.root_member_ids, which no API role may call, and access.roots
-- itself stays closed.
--
-- Files on a talk: talks.files_add lets an officer attach up to five, while the
-- presenters' form on the site takes one (TALK_LIMITS.files), which replaces theirs.
-- 20261222000070_ops_file_uploads.sql gives both as one limit; they are two.

-- ---------------------------------------------------------------------------
-- 뒤풀이: no attendance is taken, by the society's rule. TODO, the sheets and the
-- commands follow takes_attendance; its point rule goes. Marks already stored stay.

update public.session_kinds set takes_attendance = false where code = 'afterparty';
delete from public.point_rules where session_kind = 'afterparty';

-- An undo puts rows back as they were, so the marks of a kind that has stopped
-- taking attendance come back too, with the member or the session they belong to.
create or replace function public.attendance_kind_check()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if coalesce(current_setting('aiku.admin_reverting', true), '') <> 'on'
     and not (select k.takes_attendance from public.activity_sessions s
              join public.session_kinds k on k.code = s.kind where s.id = new.session_id) then
    raise exception 'ATTENDANCE_KIND' using errcode = '23514',
      hint = 'Attendance is taken only for kinds that take it (session_kinds.takes_attendance).';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The calendar address: for those who have the Dashboard (주니어, 시니어, 활동 OB).
-- An OB's address opens nothing, so none is given.

create or replace function ops.calendar_link(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform ops.require(p_actor, 'me:read');
  perform ops.args(p_args, variadic '{}'::text[]);
  if coalesce((select m.grade from public.members m where m.id = p_actor), 'ob') = 'ob' then
    perform ops.fail('OPS_FORBIDDEN', 'AIKU Dashboard는 주니어, 시니어, 활동 OB만 볼 수 있습니다.');
  end if;
  return ops.calendar_address(public.calendar_feed_key(p_actor));
end;
$$;

-- ---------------------------------------------------------------------------
-- The root's sign on the Members page.

create function public.root_member_ids()
returns setof uuid
language sql
stable
security definer
set search_path to ''
as $$ select r.member_id from access.roots r $$;
comment on function public.root_member_ids() is 'The root member, for the sign beside their name on the site.';
revoke all on function public.root_member_ids() from public, anon, authenticated;
grant execute on function public.root_member_ids() to service_role;

-- ---------------------------------------------------------------------------
-- The rest are changes within a function, made to its text as it stands.

do $migration$
declare
  phrases constant text[][] := array[
    ['ops.calendar_renew(uuid,jsonb)',
     $old$  args := ops.args(p_args, 'dry_run');
$old$,
     $new$  args := ops.args(p_args, 'dry_run');
  if coalesce((select m.grade from public.members m where m.id = p_actor), 'ob') = 'ob' then
    perform ops.fail('OPS_FORBIDDEN', 'AIKU Dashboard는 주니어, 시니어, 활동 OB만 볼 수 있습니다.');
  end if;
$new$],

    -- Whoever attendance.take would refuse, attendance.set refuses too: a member the
    -- session does not ask, by their grade that day (ops.attendance_sheet; a mark that
    -- is already there can still be corrected), and before the day anything but an
    -- excuse. This replaces "an OB now", which refused what they did as a 시니어.
    ['ops.attendance_set(uuid,jsonb)',
     $old$  select string_agg(m.name, ', ') into obs
  from public.members m where m.id = any (v_members) and ops.is_ob(m.grade);
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('OB는 출결 대상이 아닙니다: %s. 제외한 후 다시 실행해 주세요.', obs));
  end if;
$old$,
     $new$  select string_agg(case when cardinality(v_sessions) > 1
      then format('%s(%s)', ops.session_brief(x.session_id) ->> 'label', x.names) else x.names end,
      ', ' order by x.held_on, x.number) into obs
  from (
    select s.id as session_id, s.held_on, s.number, string_agg(m.name, ', ' order by m.name) as names
    from public.activity_sessions s cross join public.members m
    where s.id = any (v_sessions) and m.id = any (v_members)
      and not exists (select 1 from ops.attendance_sheet(s.id) sh where sh.member_id = m.id)
    group by s.id, s.held_on, s.number) x;
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('이 일정의 출결 대상이 아닙니다: %s. 제외한 후 다시 실행해 주세요.', obs));
  end if;
  if v_status not in ('excused_absent', 'excused_late') and exists (
      select 1 from public.activity_sessions s where s.id = any (v_sessions) and s.held_on > ops.today()) then
    perform ops.fail('OPS_INVALID_ARGS',
      '진행 예정인 일정에는 excused_absent와 excused_late만 미리 기록할 수 있습니다.');
  end if;
$new$],

    -- "홍길동(7)" wherever one member is named.
    ['ops.members_get(uuid,jsonb)', 'ops.resolve_member(', 'ops.resolve_member_ref('],
    ['ops.attendance_get(uuid,jsonb)', 'ops.resolve_member(', 'ops.resolve_member_ref('],

    -- As the site's 변경 기록 refuses it (revertBlocked): the login is gone.
    ['ops.history_undo(uuid,jsonb)',
     $old$    perform ops.fail('OPS_INVALID_ARGS', '이미 되돌린 변경입니다.');
  end if;
$old$,
     $new$    perform ops.fail('OPS_INVALID_ARGS', '이미 되돌린 변경입니다.');
  end if;
  if exists (select 1 from public.admin_change_log l
             where l.batch_id = v_batch.id and l.table_name = 'member_signup_requests' and l.op = 'delete'
               and l.old_row ->> 'email' like '%@id.aiku-page.vercel.app'
               and not exists (select 1 from auth.users u where u.id = (l.old_row ->> 'user_id')::uuid)) then
    perform ops.fail('OPS_INVALID_ARGS',
      'AIKU ID 가입 요청을 거절한 변경은 로그인 계정이 함께 삭제되어 되돌릴 수 없습니다.');
  end if;
$new$],

    -- Everything that goes with a member is in the plan.
    ['ops.members_remove(uuid,jsonb)',
     $old$        'positions', (select count(*) from public.member_positions p where p.member_id = m.id),
$old$,
     $new$        'positions', (select count(*) from public.member_positions p where p.member_id = m.id),
        'next_positions', (select count(*) from public.recruitment_officers o where o.member_id = m.id),
        'access', (select count(*) from public.member_access_grants a where a.member_id = m.id),
$new$],
    ['ops.members_remove(uuid,jsonb)',
     '계정·학번·프로필·직책·출결·활동 점수는 함께 삭제되고, 프로젝트·발표·소식·AIKUTHON 기록은 이름만 남습니다. history_undo로 되돌리면 로그인 연결(CLI·MCP 승인)을 뺀 나머지가 돌아옵니다.',
     '계정·학번·프로필·직책·권한·출결·활동 점수·캘린더 구독 주소는 함께 삭제되고, 프로젝트·발표·소식·AIKUTHON 기록은 이름만 남습니다. history_undo로 되돌리면 로그인 연결(CLI·MCP 승인)과 캘린더 구독 주소를 제외한 나머지가 복구되며, 캘린더는 새 주소로 다시 구독해야 합니다.'],

    -- 무단결석 only of who was asked, as the rates beside it count.
    ['ops.overview_stats(uuid,jsonb)',
     $old$where a.member_id = m.id and a.status = 'absent' and s.season_id = any (period.season_ids)),$old$,
     $new$where a.member_id = m.id and a.status = 'absent' and s.season_id = any (period.season_ids)
              and public.kind_asks(s.kind, public.grade_on(m, s.held_on))),$new$],

    -- The sign moves with the root: `members` has the gateway rebuild the pages that name people.
    ['ops.roots_transfer(uuid,jsonb)', $old$'tables', '[]'::jsonb$old$, $new$'tables', '["members"]'::jsonb$new$],

    -- A project keeps a leader, as the site's editor asks.
    ['ops.project_leaders_set(uuid,text[])',
     $old$begin
  foreach v_ref$old$,
     $new$begin
  if coalesce(cardinality(p_refs), 0) = 0 then
    perform ops.fail('OPS_INVALID_ARGS', '팀장(leaders)을 한 명 이상 입력해 주세요.');
  end if;
  foreach v_ref$new$],
    ['ops.project_leaders_set(uuid,text[])', '리더(leaders)', '팀장(leaders)']];
  definition text;
  i integer;
begin
  for i in 1 .. array_length(phrases, 1) loop
    definition := pg_get_functiondef(phrases[i][1]::regprocedure);
    if position(phrases[i][2] in definition) = 0 then
      raise exception '% does not say %', phrases[i][1], phrases[i][2];
    end if;
    execute replace(definition, phrases[i][2], phrases[i][3]);
  end loop;
end;
$migration$;
