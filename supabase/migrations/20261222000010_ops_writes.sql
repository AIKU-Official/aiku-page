-- Writes through the ops schema: what every operation that changes the
-- database shares, and the first of them (points, undo).
--
--   ops.<write>(actor, args) → jsonb                         (security definer)
--     ├── ops.require(actor, 'area:write')
--     ├── ops.begin_write(actor, summary) ──> admin_change_batches (member_id = actor, summary)
--     │      every row it then changes is logged per row in admin_change_log by the
--     │      tables' zz_admin_log triggers, so history.undo (admin_revert_batch) or the
--     │      admin canvas can take the whole command back
--     ├── ops.select_members(args) → uuid[]   one set of members, as SQL's WHERE:
--     │      members: names or ids ("이찬", "이찬(7)", "<uuid>"), or filters:
--     │      generation, grade, include_ob, all
--     └── ops.finish_write(args, result)
--            dry_run: the result is raised as OPS_DRY_RUN (SQLSTATE AK001, the result
--            in DETAIL), which rolls everything back; @aiku/core returns it as a
--            preview. Otherwise the result with its batch id.
--
-- Points: two rules for an officer's own adjustment, 운영진 가점 (+0.5) and
-- 운영진 벌점 (-0.5), so any multiple of half a point is a point event of one of
-- them with a quantity (-1 is 운영진 벌점 × 2).
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent
-- executes the operations granted at the end of this file and nothing else;
-- the helpers are granted to no one. Writes are refused unless
-- ops.actor_can(actor, 'area:write') (20261221000030_access_levels.sql).
-- admin_change_batches.summary is read by the server and admins like the rest
-- of the table.

alter table public.admin_change_batches add column summary text;
comment on column public.admin_change_batches.summary is
  'What an agent''s command did, in one line ("points.add: 3명 -1점"); null for the admin canvas.';

insert into public.point_rules (code, label, points, sort_order) values
  ('manual_bonus', '운영진 가점', 0.5, 40),
  ('manual_penalty', '운영진 벌점', -0.5, 41)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Helpers.

-- A list argument: a JSON array, or one string of items split by commas.
create function ops.arg_list(p_args jsonb, p_key text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  value jsonb := p_args -> p_key;
  items text[];
begin
  if value is null or value = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(value) = 'array' then
    select array_agg(btrim(item)) into items
    from jsonb_array_elements_text(value) as item
    where btrim(item) <> '';
  elsif jsonb_typeof(value) in ('string', 'number') then
    select array_agg(btrim(item)) into items
    from regexp_split_to_table(value #>> '{}', ',') as item
    where btrim(item) <> '';
  else
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 목록이나 쉼표로 나눈 글을 넣어 주세요.', p_key));
  end if;
  return items;
end;
$$;

-- A grade by its code or its Korean name: junior (주니어), senior (시니어),
-- active_ob (활동 OB), ob (OB, 명예 OB). Mirrors MEMBER_GRADE_LABELS.
create function ops.resolve_grade(p_ref text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  ref text := lower(regexp_replace(btrim(coalesce(p_ref, '')), '\s+', '', 'g'));
begin
  if ref = '' then
    return null;
  end if;
  return case
    when ref in ('junior', '주니어') then 'junior'
    when ref in ('senior', '시니어') then 'senior'
    when ref in ('active_ob', 'activeob', '활동ob') then 'active_ob'
    when ref in ('ob', '명예ob') then 'ob'
    else ops.fail_text('OPS_INVALID_ARGS', format(
      '모르는 등급입니다: %s. 받는 값: junior(주니어), senior(시니어), active_ob(활동 OB), ob(OB).', p_ref))
  end;
end;
$$;

-- ops.fail inside an expression: raises, and is typed text so a CASE can end in it.
create function ops.fail_text(p_code text, p_detail text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  perform ops.fail(p_code, p_detail);
  return null;
end;
$$;

-- One member reference with an optional generation in it: "이찬", "이찬(7)",
-- "이찬(7기)", "이찬 7기", or an id.
create function ops.resolve_member_ref(p_ref text, p_generation integer)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  parts text[] := regexp_match(btrim(p_ref), '^(.+?)\s*(?:\(\s*([0-9]{1,2})\s*기?\s*\)|\s([0-9]{1,2})기)$');
begin
  if parts is null then
    return ops.resolve_member(p_ref, p_generation);
  end if;
  return ops.resolve_member(parts[1], coalesce(parts[2], parts[3])::integer);
end;
$$;

/*
 * The members a command is about, as a WHERE clause would pick them:
 *   members      names or ids, a list or "a, b, c"; generation then only tells
 *                apart members who share a name.
 *   generation   joining generation (8 for 8기)
 *   grade        junior, senior, active_ob, ob, or their Korean names
 *   include_ob   with the filters, OB members too (they are left out otherwise,
 *                unless grade names an OB grade)
 *   all          true: everyone the filters leave (needed when no filter is given)
 * Refuses an empty choice, and members together with grade or all.
 */
create function ops.select_members(p_args jsonb)
returns uuid[]
language plpgsql
stable
set search_path = ''
as $$
declare
  refs text[] := ops.arg_list(p_args, 'members');
  v_generation integer := ops.arg_int(p_args, 'generation');
  v_grade text := ops.resolve_grade(ops.arg_text(p_args, 'grade'));
  include_ob boolean;
  everyone boolean := coalesce(ops.arg_bool(p_args, 'all'), false);
  chosen uuid[];
begin
  if refs is not null then
    if v_grade is not null or everyone then
      perform ops.fail('OPS_INVALID_ARGS',
        'members로 회원을 고를 때는 grade나 all을 함께 쓰지 않습니다. 둘 중 하나로 골라 주세요.');
    end if;
    select array_agg(distinct ops.resolve_member_ref(ref, v_generation)) into chosen
    from unnest(refs) as ref;
    return chosen;
  end if;
  if v_generation is null and v_grade is null and not everyone then
    perform ops.fail('OPS_INVALID_ARGS',
      '누구에게 할지 알려 주세요: members(이름 목록), 또는 generation, grade, 모두라면 all.');
  end if;
  include_ob := coalesce(ops.arg_bool(p_args, 'include_ob'), v_grade is not null and ops.is_ob(v_grade));
  select array_agg(m.id order by g.number, m.sort_order, m.name) into chosen
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where (v_generation is null or g.number = v_generation)
    and (v_grade is null or m.grade = v_grade)
    and (include_ob or not ops.is_ob(m.grade));
  if chosen is null then
    perform ops.fail('OPS_NOT_FOUND', '조건에 맞는 회원이 없습니다.');
  end if;
  return chosen;
end;
$$;

-- The selector's argument names, for ops.args.
create function ops.member_selector_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['members', 'generation', 'grade', 'include_ob', 'all'] $$;

-- The members, each as ops.member_brief, in the order given.
create function ops.members_json(p_members uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(ops.member_brief(id) order by ord), '[]'::jsonb)
  from unnest(p_members) with ordinality as t(id, ord)
$$;

-- Starts a command's change batch: every row changed after this in the same
-- transaction is logged under it.
create function ops.begin_write(p_actor uuid, p_summary text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  batch uuid;
begin
  insert into public.admin_change_batches (member_id, summary)
  values (p_actor, left(p_summary, 500))
  returning id into batch;
  perform set_config('aiku.admin_batch', batch::text, true);
  return batch;
end;
$$;

-- Ends a command: with dry_run, raises its result so that nothing is kept;
-- otherwise answers with it and the batch to undo it with.
create function ops.finish_write(p_args jsonb, p_result jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  batch text := nullif(current_setting('aiku.admin_batch', true), '');
  changed jsonb;
begin
  perform set_config('aiku.admin_batch', '', true);
  -- The tables the command changed and how many rows: the site rebuilds the
  -- public pages that show them, and a preview says how much would change.
  select jsonb_build_object(
           'rows_changed', count(*),
           'tables', coalesce(jsonb_agg(distinct l.table_name), '[]'::jsonb))
    into changed
    from public.admin_change_log l
   where l.batch_id = batch::uuid;
  if coalesce(ops.arg_bool(p_args, 'dry_run'), false) then
    raise exception using
      message = 'OPS_DRY_RUN',
      detail = (p_result || changed || jsonb_build_object('dry_run', true))::text,
      errcode = 'AK001';
  end if;
  return p_result || changed || jsonb_build_object('dry_run', false, 'batch', batch);
end;
$$;

-- A rule by its code or label.
create function ops.resolve_rule(p_ref text)
returns public.point_rules
language plpgsql
stable
set search_path = ''
as $$
declare
  rule public.point_rules;
begin
  select * into rule from public.point_rules r
  where lower(r.code) = lower(btrim(p_ref)) or r.label = btrim(p_ref);
  if rule.code is null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 상벌점 규칙입니다: %s. points_rules로 목록을 보세요.', p_ref));
  end if;
  return rule;
end;
$$;

-- A date argument (YYYY-MM-DD).
create function ops.arg_date(p_args jsonb, p_key text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, p_key);
begin
  if value is not null and value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 날짜를 2026-12-22처럼 넣어 주세요.', p_key));
  end if;
  begin
    return value::date;
  exception when others then
    perform ops.fail('OPS_INVALID_ARGS', format('%s의 날짜가 달력에 없습니다: %s.', p_key, value));
  end;
end;
$$;

revoke all on function ops.arg_list(jsonb, text) from public;
revoke all on function ops.resolve_grade(text) from public;
revoke all on function ops.fail_text(text, text) from public;
revoke all on function ops.resolve_member_ref(text, integer) from public;
revoke all on function ops.select_members(jsonb) from public;
revoke all on function ops.member_selector_keys() from public;
revoke all on function ops.members_json(uuid[]) from public;
revoke all on function ops.begin_write(uuid, text) from public;
revoke all on function ops.finish_write(jsonb, jsonb) from public;
revoke all on function ops.resolve_rule(text) from public;
revoke all on function ops.arg_date(jsonb, text) from public;

-- A point event's id beside each of its entries, so a command can take it back.
create or replace view public.member_point_entries
with (security_invoker = true) as
 SELECT a.member_id,
    s.season_id,
    s.held_on,
    s.title,
    r.label,
    r.points,
    'attendance'::text AS source,
    null::uuid AS event_id
   FROM public.attendance a
     JOIN public.activity_sessions s ON s.id = a.session_id
     JOIN public.point_rules r ON r.session_kind = s.kind AND r.attendance_status = a.status
UNION ALL
 SELECT m.member_id,
    e.season_id,
    e.held_on,
    e.title,
    r.label,
    r.points * e.quantity::numeric AS points,
    'event'::text AS source,
    e.id AS event_id
   FROM public.point_event_members m
     JOIN public.point_events e ON e.id = m.event_id
     JOIN public.point_rules r ON r.code = e.rule_code
UNION ALL
 SELECT pm.member_id,
    p.season_id,
    NULL::date AS held_on,
    p.title,
    ('우수 프로젝트 '::text || p.award_rank) || '등'::text AS label,
    (4 - p.award_rank)::numeric AS points,
    'project'::text AS source,
    null::uuid AS event_id
   FROM public.project_members pm
     JOIN public.projects p ON p.id = pm.project_id
  WHERE pm.member_id IS NOT NULL AND p.award_rank IS NOT NULL;

-- points.summary now names each point event's id (`event`), for points.remove.
create or replace function ops.points_summary(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  member uuid;
  season public.seasons;
  period record;
  total numeric;
begin
  perform ops.require(p_actor, 'points:read');
  args := ops.args(p_args, 'member', 'generation', 'season');
  member := ops.resolve_member_ref(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  select * into period from ops.points_period(season);
  if ops.is_ob((select m.grade from public.members m where m.id = member)) then
    return jsonb_build_object('member', ops.member_brief(member), 'ob', true,
      'period', period.label, 'note', 'OB는 출결과 상벌점 대상이 아닙니다.');
  end if;
  select round(coalesce(sum(e.points), 0), 1) into total
  from public.member_point_entries e
  where e.member_id = member and e.season_id = any (period.season_ids);
  return jsonb_build_object(
    'member', ops.member_brief(member),
    'ob', false,
    'period', period.label,
    'threshold', ops.retake_threshold(),
    'total', total,
    'at_risk', total <= ops.retake_threshold(),
    'entries', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('held_on', e.held_on,
          'title', e.title, 'label', e.label, 'points', e.points, 'source', e.source,
          'event', e.event_id))
        order by e.held_on nulls last), '[]')
      from public.member_point_entries e
      where e.member_id = member and e.season_id = any (period.season_ids)));
end;
$$;

-- history.list now says what an agent's command did (`summary`).
create or replace function ops.history_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  max_rows integer;
begin
  perform ops.require(p_actor, 'history:read');
  args := ops.args(p_args, 'limit');
  max_rows := coalesce(ops.arg_int(args, 'limit'), 20);
  if max_rows not between 1 and 100 then
    perform ops.fail('OPS_INVALID_ARGS', 'limit은 1에서 100 사이로 넣어 주세요.');
  end if;
  return jsonb_build_object('batches', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id,
        'at_kst', to_char(b.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
        'by', (select m.name from public.members m where m.id = b.member_id),
        'summary', b.summary,
        'reverts', b.reverts,
        'changes', (select jsonb_object_agg(c.table_name || ' ' || c.op, c.n)
                    from (select l.table_name, l.op, count(*) as n
                          from public.admin_change_log l where l.batch_id = b.id
                          group by l.table_name, l.op) c))
      order by b.created_at desc), '[]')
    from (select * from public.admin_change_batches order by created_at desc limit max_rows) b));
end;
$$;

-- ---------------------------------------------------------------------------
-- Operations.

-- points.rules (points:read): the rules points are counted by.
create function ops.points_rules(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform ops.require(p_actor, 'points:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object('rules', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'code', r.code, 'label', r.label, 'points', r.points,
        'attendance', case when r.session_kind is null then null
          else (select k.label from public.session_kinds k where k.code = r.session_kind)
            || ' ' || case r.attendance_status when 'late' then '지각' else '결석' end end)
      order by r.sort_order), '[]')
    from public.point_rules r));
end;
$$;

/*
 * points.add (points:write): gives the chosen members the same points at once,
 * as one point event: `points` (any multiple of 0.5, e.g. -1) as 운영진 가점 or
 * 벌점, or a `rule` (특별 행사 참여, 스터디장 …) with an optional quantity.
 * `title` says why; `date` defaults to today and decides the season.
 */
create function ops.points_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, variadic ops.member_selector_keys()
    || array['points', 'rule', 'quantity', 'title', 'date', 'dry_run']);
  chosen uuid[];
  amount numeric := ops.arg_numeric(args, 'points');
  rule_ref text := ops.arg_text(args, 'rule');
  v_quantity integer := ops.arg_int(args, 'quantity');
  v_title text := ops.arg_text(args, 'title');
  v_date date := coalesce(ops.arg_date(args, 'date'), ops.today());
  v_season uuid;
  rule public.point_rules;
  obs text;
  event uuid;
begin
  perform ops.require(p_actor, 'points:write');
  if v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', 'title에 이유를 적어 주세요. 예: 12회 세미나 무단 불참.');
  end if;
  if (amount is null) = (rule_ref is null) then
    perform ops.fail('OPS_INVALID_ARGS', 'points(점수, 예: -1)와 rule(규칙) 중 하나만 주세요.');
  end if;
  if amount is not null then
    if amount = 0 or amount * 2 <> trunc(amount * 2) then
      perform ops.fail('OPS_INVALID_ARGS', 'points는 0이 아닌 0.5 단위로 주세요. 예: -1, 0.5, 2.');
    end if;
    if v_quantity is not null then
      perform ops.fail('OPS_INVALID_ARGS', 'points를 줄 때는 quantity를 쓰지 않습니다.');
    end if;
    rule := ops.resolve_rule(case when amount > 0 then 'manual_bonus' else 'manual_penalty' end);
    v_quantity := abs(amount * 2)::integer;
  else
    rule := ops.resolve_rule(rule_ref);
    if rule.session_kind is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s은(는) 출결로 매겨지는 규칙입니다. attendance_set으로 출결을 적어 주세요.', rule.label));
    end if;
    v_quantity := coalesce(v_quantity, 1);
    if v_quantity < 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'quantity는 1 이상으로 주세요.');
    end if;
  end if;
  v_season := public.season_for_date(v_date, false);
  if v_season is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s이(가) 속한 시즌이 없습니다.', v_date));
  end if;
  chosen := ops.select_members(args);
  select string_agg(m.name, ', ') into obs
  from public.members m where m.id = any (chosen) and ops.is_ob(m.grade);
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('OB는 상벌점을 받지 않습니다: %s.', obs));
  end if;

  perform ops.begin_write(p_actor, format('points.add: %s명 %s점 (%s)',
    cardinality(chosen), rule.points * v_quantity, v_title));
  insert into public.point_events (season_id, rule_code, title, held_on, quantity)
  values (v_season, rule.code, v_title, v_date, v_quantity)
  returning id into event;
  insert into public.point_event_members (event_id, member_id)
  select event, id from unnest(chosen) as id;

  return ops.finish_write(args, jsonb_build_object(
    'event', event,
    'rule', rule.label,
    'title', v_title,
    'date', v_date,
    'season', (select s.name from public.seasons s where s.id = v_season),
    'points_each', rule.points * v_quantity,
    'count', cardinality(chosen),
    'members', ops.members_json(chosen)));
end;
$$;

/*
 * points.remove (points:write): takes a point event back, for everyone in it,
 * or only for the chosen members (the selector) when one is given.
 */
create function ops.points_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, variadic ops.member_selector_keys() || array['event', 'dry_run']);
  v_event public.point_events;
  chosen uuid[];
  removed uuid[];
  whole boolean;
begin
  perform ops.require(p_actor, 'points:write');
  select * into v_event from public.point_events e where e.id = ops.arg_uuid(args, 'event');
  if v_event.id is null then
    perform ops.fail('OPS_NOT_FOUND', 'event에 상벌점 항목의 id를 주세요. points_summary의 내역에서 얻습니다.');
  end if;
  whole := not (args ?| ops.member_selector_keys());
  if whole then
    select array_agg(member_id) into removed from public.point_event_members where event_id = v_event.id;
  else
    chosen := ops.select_members(args);
    select array_agg(member_id) into removed from public.point_event_members
    where event_id = v_event.id and member_id = any (chosen);
    if removed is null then
      perform ops.fail('OPS_NOT_FOUND', '고른 회원 중 이 항목을 받은 사람이 없습니다.');
    end if;
  end if;

  perform ops.begin_write(p_actor, format('points.remove: %s (%s명)', v_event.title, coalesce(cardinality(removed), 0)));
  delete from public.point_event_members where event_id = v_event.id and member_id = any (removed);
  if whole or not exists (select 1 from public.point_event_members where event_id = v_event.id) then
    delete from public.point_events where id = v_event.id;
  end if;

  return ops.finish_write(args, jsonb_build_object(
    'event', v_event.id,
    'title', v_event.title,
    'count', coalesce(cardinality(removed), 0),
    'members', ops.members_json(coalesce(removed, '{}'))));
end;
$$;

/*
 * history.undo (history:write): takes back one saved change, a command's batch
 * (its answer's `batch`) or a save on the admin canvas (history_list).
 */
create function ops.history_undo(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'batch', 'dry_run');
  v_batch public.admin_change_batches;
  result jsonb;
begin
  perform ops.require(p_actor, 'history:write');
  select * into v_batch from public.admin_change_batches b where b.id = ops.arg_uuid(args, 'batch');
  if v_batch.id is null then
    perform ops.fail('OPS_NOT_FOUND', 'batch에 되돌릴 변경의 id를 주세요. history_list에서 얻습니다.');
  end if;
  if exists (select 1 from public.admin_change_batches b where b.reverts = v_batch.id) then
    perform ops.fail('OPS_INVALID_ARGS', '이미 되돌린 변경입니다.');
  end if;
  result := public.admin_revert_batch(v_batch.id, p_actor);
  update public.admin_change_batches set summary = format('history.undo: %s',
      coalesce(v_batch.summary, '관리 화면 저장 ' || to_char(v_batch.created_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI')))
    where id = (result ->> 'batch')::uuid;
  result := jsonb_build_object('reverts', v_batch.id, 'summary', v_batch.summary,
    'undone', result -> 'undone', 'batch', result -> 'batch',
    'tables', (select coalesce(jsonb_agg(distinct l.table_name), '[]'::jsonb)
                 from public.admin_change_log l where l.batch_id = (result ->> 'batch')::uuid));
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = (result - 'batch' || jsonb_build_object('dry_run', true))::text;
  end if;
  return result || jsonb_build_object('dry_run', false);
end;
$$;

revoke all on function ops.points_rules(uuid, jsonb) from public;
revoke all on function ops.points_add(uuid, jsonb) from public;
revoke all on function ops.points_remove(uuid, jsonb) from public;
revoke all on function ops.history_undo(uuid, jsonb) from public;
grant execute on function ops.points_rules(uuid, jsonb) to aiku_agent;
grant execute on function ops.points_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.points_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.history_undo(uuid, jsonb) to aiku_agent;
