-- One place that knows what is out of the ordinary in a change of the roster.
--
--   members.grade ───────┐
--   member_positions ────┼──> ops.member_conflicts, ops.vacancies   (the rules)
--   member_access ───────┘          ▲ before            ▲ after
--                                ops.watch ──> the write ──> ops.finish_write ──> "warnings"
--                                   └── several of them, as one change: ops.run_steps ──┘
--
-- A member's grade follows their generation, their position the generation in office and
-- their right the position, by the society's rules. None of them is without exceptions, so
-- a change against them is not refused: its answer, and so its dry run, has the
-- "warnings", one text for each rule. An operation says whom it is about with ops.watch
-- before it changes anything; what did not fit before is not said again. Something only the
-- operation knows (whom a new officer replaces) it adds with ops.warn. The site shakes the
-- panel and asks to press once more, the aiku command shows them in its preview and the
-- MCP server hands them to the agent.
--
-- An editor's save is often several operations (a grade, then a position). ops.run_steps
-- runs them as one change: one entry in the change history, all or nothing, and the rules
-- are asked of what comes out in the end, not of the steps on the way.
--
-- No table is added. Who may read: nobody by itself, only through the operations. Nothing
-- but the transaction's own settings is written.

-- What does not fit in these members as they are now.
create function ops.member_conflicts(p_members uuid[])
returns table (member_id uuid, said text)
language sql
stable
set search_path to ''
as $$
  with office as materialized (
    select public.generation_in_office() as number, public.generation_on(ops.today()) as newest
  ), held as materialized (
    -- The positions of the generation in office and of the next one.
    select o.member_id, o.generation_number as number, o.title
    from public.generation_officers() o, office
    where o.member_id = any (p_members) and o.generation_number >= office.number
  ), subject as materialized (
    select m.id, m.grade, ops.term_label('grade', m.grade) as grade_name, g.number,
      l.level, ops.term_label('access', l.level) as level_name,
      office.newest - g.number as age, due.title, ops.title_level(due.title) as due
    from public.members m
    join public.generations g on g.id = m.generation_id
    join public.member_levels(p_members) l on l.member_id = m.id
    cross join office
    -- The position whose right they are due.
    left join lateral (select h.title from held h
      where h.member_id = m.id and h.number = office.number and ops.title_level(h.title) is not null
      order by array_position(public.access_levels(), ops.title_level(h.title)),
        array_position(ops.position_titles(), h.title) limit 1) due on true
  )
  -- The right: that of the position, else of the grade. The root's is above them all.
  select s.id, format('%s 권한은 현재 직책(%s)에 맞지 않습니다. 맞는 권한은 %s입니다.',
      s.level_name, s.title, ops.term_label('access', s.due))
    from subject s where s.level <> 'root' and s.level <> s.due
  union all
  select s.id, case s.level when 'presidency' then '회장단 권한은 현재 기수의 회장과 부회장에게 맞는 권한입니다.'
      else '기학부장 권한은 현재 기수의 기술학술부장에게 맞는 권한입니다.' end
    from subject s where s.due is null and s.level in ('presidency', 'tech')
  union all
  select s.id, format('%s 권한은 OB 등급에 맞지 않습니다. 맞는 권한은 외부입니다.', s.level_name)
    from subject s where s.due is null and s.grade = 'ob' and s.level not in ('root', 'external')
  union all
  select s.id, format('외부 권한은 %s 등급에 맞지 않습니다. 맞는 권한은 일반입니다.', s.grade_name)
    from subject s where s.due is null and s.grade <> 'ob' and s.level = 'external'
  union all
  -- The grade: the newest generation of today is 주니어, the one before it 시니어, the rest OB.
  select s.id, format('%s 등급은 %s기에 맞지 않습니다. %s기는 현재 %s입니다.', s.grade_name, s.number, s.number,
      case s.age when 0 then '주니어' when 1 then '시니어' else 'OB' end)
    from subject s where s.age >= 0
      and not s.grade = any (case s.age when 0 then array['junior'] when 1 then array['senior'] else array['active_ob', 'ob'] end)
  union all
  -- The position.
  select s.id, format('OB 등급은 %s기 %s 직책에 맞지 않습니다.', h.number, h.title)
    from subject s join held h on h.member_id = s.id where s.grade = 'ob'
  union all
  select h.member_id, format('%s기 직책이 둘 이상입니다: %s.', h.number,
      string_agg(h.title, ', ' order by array_position(ops.position_titles(), h.title)))
    from held h group by h.member_id, h.number having count(*) > 1
$$;

-- The positions nobody holds in the generation in office and the next one, 부원 aside.
create function ops.vacancies()
returns setof text
language sql
stable
set search_path to ''
as $$
  select format('%s기 %s 직책이 공석이 됩니다.', n.number, t.title)
  from (select public.generation_in_office() + next as number from generate_series(0, 1) as next) n
  cross join unnest(ops.position_titles()) with ordinality as t (title, place)
  where t.title not like '%부원'
    and not exists (select 1 from public.generation_officers() o where o.generation_number = n.number and o.title = t.title)
  order by n.number, t.place
$$;

-- Adds a line to what the write under way warns of.
create function ops.warn(p_text text)
returns void
language sql
set search_path to ''
as $$
  select pg_catalog.set_config('aiku.warnings',
    (coalesce(nullif(pg_catalog.current_setting('aiku.warnings', true), ''), '[]')::jsonb || to_jsonb(p_text))::text, true)
$$;

-- Says whom the write under way is about, before it changes them; another call adds more
-- of them. Members made by the write itself are watched after it (p_new): all that does
-- not fit in them is new.
create function ops.watch(p_actor uuid, p_members uuid[], p_new boolean default false)
returns void
language plpgsql
set search_path to ''
as $$
declare
  watched jsonb := coalesce(nullif(current_setting('aiku.watched', true), '')::jsonb, jsonb_build_object(
    'actor', p_actor,
    'level', public.member_access_level(p_actor),
    'members', '[]'::jsonb,
    'before', '[]'::jsonb,
    'vacant', (select coalesce(jsonb_agg(v), '[]') from ops.vacancies() v)));
  added uuid[] := array(select m.id from unnest(p_members) as m (id) where not (watched -> 'members') ? m.id::text);
begin
  perform set_config('aiku.watched', (watched || jsonb_build_object(
    'members', (watched -> 'members') || to_jsonb(added),
    'before', (watched -> 'before') || case when p_new then '[]' else
      (select coalesce(jsonb_agg(c.member_id || ' ' || c.said), '[]') from ops.member_conflicts(added) c) end))::text, true);
end;
$$;

-- "홍길동", "홍길동, 김철수, 이영희 외 4명".
create function ops.name_list(p_members uuid[])
returns text
language sql
stable
set search_path to ''
as $$
  select string_agg(n.name, ', ' order by n.place) filter (where n.place <= 3)
    || case when count(*) > 3 then format(' 외 %s명', count(*) - 3) else '' end
  from (select m.name, row_number() over (order by m.name, m.id) as place
    from public.members m where m.id = any (p_members)) n
$$;

-- What the write under way warns of, as a list, and forgets it. Nothing yet while more steps
-- of the same change are to come.
create function ops.take_warnings()
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  watched jsonb := nullif(current_setting('aiku.watched', true), '');
  said jsonb := coalesce(nullif(current_setting('aiku.warnings', true), ''), '[]');
  levels text[] := public.access_levels();
begin
  if current_setting('aiku.together', true) = 'on' then
    return '[]';
  end if;
  if watched is not null then
    said := said || (
      select coalesce(jsonb_agg(ops.name_list(x.members) || ': ' || x.said order by x.said), '[]')
      from (
        select c.said, array_agg(c.member_id) as members
        from ops.member_conflicts(array(select jsonb_array_elements_text(watched -> 'members')::uuid)) c
        where not (watched -> 'before') ? (c.member_id || ' ' || c.said)
        group by c.said) x)
      || (select coalesce(jsonb_agg(v), '[]') from ops.vacancies() v where not (watched -> 'vacant') ? v);
    -- Whoever gives up the right to change rights cannot take it back.
    if array_position(levels, watched ->> 'level') <= array_position(levels, 'presidency')
       and array_position(levels, public.member_access_level((watched ->> 'actor')::uuid)) > array_position(levels, 'presidency') then
      said := said || to_jsonb('본인의 권한이 낮아집니다. 변경 후 직접 되돌릴 수 없습니다.'::text);
    end if;
  end if;
  perform set_config('aiku.watched', '', true);
  perform set_config('aiku.warnings', '', true);
  return said;
end;
$$;
revoke all on function ops.member_conflicts(uuid[]), ops.vacancies(), ops.warn(text), ops.watch(uuid, uuid[], boolean),
  ops.name_list(uuid[]), ops.take_warnings() from public;

-- ---------------------------------------------------------------------------
-- Every write tells them
-- ---------------------------------------------------------------------------

-- The steps of one change share its entry in the change history.
create or replace function ops.begin_write(p_actor uuid, p_summary text)
returns uuid
language plpgsql
set search_path to ''
as $$
declare
  batch uuid := nullif(current_setting('aiku.admin_batch', true), '');
begin
  if batch is not null and current_setting('aiku.together', true) = 'on' then
    update public.admin_change_batches b set summary = left(b.summary || ' · ' || p_summary, 500) where b.id = batch;
    return batch;
  end if;
  insert into public.admin_change_batches (member_id, summary)
  values (p_actor, left(p_summary, 500))
  returning id into batch;
  perform set_config('aiku.admin_batch', batch::text, true);
  return batch;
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

-- ---------------------------------------------------------------------------
-- The operations on the roster say whom they are about
-- ---------------------------------------------------------------------------

create or replace function ops.members_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_names text[];
  v_generation public.generations;
  v_grade text;
  v_department text;
  taken text;
  made uuid[];
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, 'names', 'generation', 'grade', 'department', 'dry_run');
  select array_agg(ops.check_member_name(n) order by ord) into v_names
  from unnest(ops.arg_list(args, 'names')) with ordinality as t(n, ord);
  if v_names is null then
    perform ops.fail('OPS_INVALID_ARGS', '추가할 이름(names)을 지정해 주세요. 예: 홍길동, 김철수.');
  end if;
  if ops.arg_int(args, 'generation') is null then
    perform ops.fail('OPS_INVALID_ARGS', '가입 기수(generation)를 지정해 주세요. 9기면 9.');
  end if;
  v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
  v_grade := coalesce(ops.resolve_grade(ops.arg_text(args, 'grade')), 'junior');
  v_department := coalesce(ops.arg_text(args, 'department'), '');

  select string_agg(d.n, ', ') into taken
  from (select n from unnest(v_names) as n group by n having count(*) > 1) d;
  if taken is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('같은 이름을 두 번 적었습니다: %s. 한 번씩만 입력해 주세요.', taken));
  end if;
  select string_agg(m.name, ', ' order by m.name) into taken
  from public.members m
  where m.generation_id = v_generation.id and m.name = any (v_names);
  if taken is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s에 이미 있는 이름입니다: %s. 그 이름은 제외한 후 다시 실행해 주세요. 수정할 항목이 있으면 members_update를 사용해 주세요.',
      v_generation.name, taken));
  end if;

  perform ops.begin_write(p_actor, format('members.add: %s %s명 (%s)',
    v_generation.name, cardinality(v_names), array_to_string(v_names, ', ')));
  with inserted as (
    insert into public.members (generation_id, name, grade, department)
    select v_generation.id, t.n, v_grade, v_department
    from unnest(v_names) with ordinality as t(n, ord)
    order by t.ord
    returning id
  )
  select array_agg(id) into made from inserted;
  select array_agg(m.id order by m.sort_order) into made from public.members m where m.id = any (made);
  perform ops.watch(p_actor, made, p_new => true);

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_generation.name,
    'count', cardinality(made),
    'members', ops.members_json(made)));
end;
$$;

create or replace function ops.members_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  chosen uuid[];
  v_grade text;
  v_pinned boolean;
  v_department text;
  v_name text;
  v_generation public.generations;
  taken text;
  v_before jsonb;
  changes jsonb;
  unchanged jsonb;
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, variadic ops.member_selector_keys()
    || array['set_grade', 'set_grade_pinned', 'set_department', 'set_name', 'set_generation', 'dry_run']);
  v_grade := ops.resolve_grade(ops.arg_text(args, 'set_grade'));
  v_pinned := ops.arg_bool(args, 'set_grade_pinned');
  if v_grade is not null then
    v_pinned := coalesce(v_pinned, true);
  end if;
  if args ? 'set_department' and jsonb_typeof(args -> 'set_department') <> 'null' then
    v_department := coalesce(ops.arg_text(args, 'set_department'), '');
  end if;
  if ops.arg_text(args, 'set_name') is not null then
    v_name := ops.check_member_name(ops.arg_text(args, 'set_name'));
  end if;
  if ops.arg_int(args, 'set_generation') is not null then
    v_generation := ops.resolve_generation(ops.arg_int(args, 'set_generation'));
  end if;
  if v_grade is null and v_pinned is null and v_department is null and v_name is null
     and v_generation.id is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '변경할 값을 지정해 주세요: set_grade, set_grade_pinned, set_department, set_name, set_generation.');
  end if;

  chosen := ops.select_members(args);
  if v_name is not null and cardinality(chosen) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'set_name은 한 명을 고를 때만 씁니다. 지금 %s명을 골랐습니다. members에 한 명만 입력해 주세요.',
      cardinality(chosen)));
  end if;

  -- After the change no two members may share a name within a generation.
  if v_name is not null or v_generation.id is not null then
    with after_change as (
      select m.id,
        case when m.id = any (chosen) then coalesce(v_name, m.name) else m.name end as name,
        case when m.id = any (chosen) then coalesce(v_generation.id, m.generation_id)
          else m.generation_id end as generation_id
      from public.members m
    )
    select string_agg(distinct a.name || ' (' || g.name || ')', ', ') into taken
    from after_change a
    join after_change b on b.name = a.name and b.generation_id = a.generation_id and b.id <> a.id
    join public.generations g on g.id = a.generation_id
    where a.id = any (chosen);
    if taken is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '바꾸면 같은 기수에 같은 이름이 둘이 됩니다: %s. 이름이나 기수를 다르게 주세요.', taken));
    end if;
  end if;

  select jsonb_object_agg(id, ops.member_state(id)) into v_before from unnest(chosen) as id;

  perform ops.watch(p_actor, chosen);
  perform ops.begin_write(p_actor, format('members.update: %s명 (%s)', cardinality(chosen),
    concat_ws(', ',
      'grade=' || v_grade,
      'grade_pinned=' || v_pinned,
      'department=' || v_department,
      'name=' || v_name,
      'generation=' || v_generation.name)));
  update public.members m set
    grade = coalesce(v_grade, m.grade),
    grade_pinned = coalesce(v_pinned, m.grade_pinned),
    department = coalesce(v_department, m.department),
    name = coalesce(v_name, m.name),
    generation_id = coalesce(v_generation.id, m.generation_id)
  where m.id = any (chosen)
    and (m.grade is distinct from coalesce(v_grade, m.grade)
      or m.grade_pinned is distinct from coalesce(v_pinned, m.grade_pinned)
      or m.department is distinct from coalesce(v_department, m.department)
      or m.name is distinct from coalesce(v_name, m.name)
      or m.generation_id is distinct from coalesce(v_generation.id, m.generation_id));

  -- Each member's changed fields, before and after (the OB rule may have had a say).
  with states as (
    select t.id, t.ord, v_before -> t.id::text as old_state, ops.member_state(t.id) as new_state
    from unnest(chosen) with ordinality as t(id, ord)
  ),
  diffs as (
    select s.id, s.ord, s.old_state, s.new_state,
      (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(s.new_state) as k
       where s.old_state -> k is distinct from s.new_state -> k) as keys
    from states s
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id,
        'name', d.new_state ->> 'name',
        'before', (select jsonb_object_agg(k, d.old_state -> k) from unnest(d.keys) as k),
        'after', (select jsonb_object_agg(k, d.new_state -> k) from unnest(d.keys) as k))
      order by d.ord) filter (where cardinality(d.keys) > 0), '[]'::jsonb),
    coalesce(jsonb_agg(d.new_state order by d.ord) filter (where cardinality(d.keys) = 0), '[]'::jsonb)
    into changes, unchanged
  from diffs d;

  return ops.finish_write(args, jsonb_build_object(
    'count', jsonb_array_length(changes),
    'changed', changes,
    'unchanged', unchanged));
end;
$$;

create or replace function ops.members_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  refs text[];
  chosen uuid[];
  refused text;
  plan jsonb;
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, 'members', 'dry_run');
  refs := ops.arg_list(args, 'members');
  if refs is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '삭제할 회원을 members에 이름이나 id로 입력해 주세요. 같은 이름이 여럿이면 "이찬(7)"처럼 기수를 붙입니다. 조건으로 여러 명을 한꺼번에 삭제하지는 않습니다.');
  end if;
  select array_agg(distinct ops.resolve_member_ref(ref, null)) into chosen from unnest(refs) as ref;
  if p_actor = any (chosen) then
    perform ops.fail('OPS_INVALID_ARGS', '자기 자신은 명단에서 삭제할 수 없습니다. 다른 임원에게 요청해 주세요.');
  end if;
  select string_agg(m.name, ', ') into refused
  from access.roots r join public.members m on m.id = r.member_id
  where r.member_id = any (chosen);
  if refused is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'root 회원은 삭제할 수 없습니다: %s. 먼저 roots_transfer로 루트 권한을 이전해야 합니다.', refused));
  end if;

  -- What goes with each member, counted before anything is deleted.
  select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
      'deleted', jsonb_build_object(
        'account', exists (select 1 from public.member_accounts a where a.member_id = m.id),
        'profile', exists (select 1 from public.member_profiles p where p.member_id = m.id),
        'positions', (select count(*) from public.member_positions p where p.member_id = m.id),
        'next_positions', (select count(*) from public.recruitment_officers o where o.member_id = m.id),
        'access', (select count(*) from public.member_access a where a.member_id = m.id and a.generation_number is not null),
        'attendance', (select count(*) from public.attendance a where a.member_id = m.id),
        'point_entries', (select count(*) from public.point_event_members e where e.member_id = m.id)),
      'kept_as_name', jsonb_build_object(
        'projects', (select count(*) from public.project_members p where p.member_id = m.id),
        'talks', (select count(*) from public.session_talk_speakers s where s.member_id = m.id),
        'news', (select count(*) from public.news_members n where n.member_id = m.id),
        'aikuthon_awards', (select count(*) from public.aikuthon_award_members a where a.member_id = m.id),
        'aikuthon_organizers', (select count(*) from public.aikuthon_organizers o where o.member_id = m.id)))
    order by g.number, m.sort_order)
    into plan
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.id = any (chosen);

  perform ops.watch(p_actor, chosen);
  perform ops.begin_write(p_actor, format('members.remove: %s명 (%s)', cardinality(chosen),
    (select string_agg(m.name, ', ') from public.members m where m.id = any (chosen))));
  delete from public.members m where m.id = any (chosen);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'members', plan,
    'note', '계정·학번·프로필·직책·권한·출결·활동 점수·캘린더 구독 주소는 함께 삭제되고, 프로젝트·발표·소식·AIKUTHON 기록은 이름만 남습니다. history_undo로 되돌리면 로그인 연결(CLI·MCP 승인)과 캘린더 구독 주소를 제외한 나머지가 복구되며, 캘린더는 새 주소로 다시 구독해야 합니다.'));
end;
$$;

create or replace function ops.positions_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_round public.recruitments;
  v_generation public.generations;
  v_name text;
  keep boolean;
  held boolean;
  replaced uuid[];
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'generation', 'keep_others', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  v_title := ops.resolve_title(ops.arg_text(args, 'title'));
  keep := coalesce(ops.arg_bool(args, 'keep_others'), v_title like '%부원');
  -- The generation being recruited keeps its officers with its round.
  v_round := ops.upcoming_round(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
  if v_round.id is null then
    v_generation := ops.resolve_generation(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
    v_name := v_generation.name;
    select coalesce(bool_or(p.member_id = v_member), false),
      array_agg(p.member_id) filter (where p.member_id <> v_member and not keep)
      into held, replaced
    from public.member_positions p
    where p.generation_id = v_generation.id and p.title = v_title;
  else
    v_name := v_round.generation_number || '기';
    select coalesce(bool_or(o.member_id = v_member), false),
      array_agg(o.member_id) filter (where o.member_id <> v_member and not keep)
      into held, replaced
    from public.recruitment_officers o
    where o.recruitment_id = v_round.id and o.title = v_title;
  end if;

  perform ops.watch(p_actor, array[v_member] || coalesce(replaced, '{}'));
  if replaced is not null then
    perform ops.warn(format('%s: %s %s 직책이 해제됩니다.', ops.name_list(replaced), v_name, v_title));
  end if;
  if not held or replaced is not null then
    perform ops.begin_write(p_actor, format('positions.set: %s %s %s%s',
      v_name, v_title, (select m.name from public.members m where m.id = v_member),
      case when replaced is null then ''
        else ' (' || (select string_agg(m.name, ', ') from public.members m where m.id = any (replaced)) || ' 대신)' end));
    if v_round.id is null then
      delete from public.member_positions p
      where p.generation_id = v_generation.id and p.title = v_title and p.member_id = any (replaced);
      insert into public.member_positions (member_id, generation_id, title)
      values (v_member, v_generation.id, v_title) on conflict do nothing;
    else
      delete from public.recruitment_officers o
      where o.recruitment_id = v_round.id and o.title = v_title and o.member_id = any (replaced);
      insert into public.recruitment_officers (member_id, recruitment_id, title)
      values (v_member, v_round.id, v_title) on conflict do nothing;
    end if;
    perform ops.follow_position(m.id, coalesce(v_generation.number, v_round.generation_number), v_title)
    from unnest(array[v_member] || coalesce(replaced, '{}')) as m (id);
  end if;

  result := jsonb_build_object(
    'generation', v_name,
    'upcoming', v_round.id is not null,
    'title', v_title,
    'code', ops.title_code(v_title),
    'member', ops.member_brief(v_member),
    'already_held', held,
    -- The right given with it, for that generation's term.
    'access', ops.title_level(v_title),
    'replaced', ops.members_json(coalesce(replaced, '{}')),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

create or replace function ops.positions_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_round public.recruitments;
  v_generation public.generations;
  v_name text;
  removed text[];
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'generation', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  if ops.arg_text(args, 'title') is not null then
    v_title := ops.resolve_title(ops.arg_text(args, 'title'));
  end if;
  v_round := ops.upcoming_round(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
  if v_round.id is null then
    v_generation := ops.resolve_generation(coalesce(ops.arg_int(args, 'generation'), public.generation_in_office()));
  end if;
  v_name := coalesce(v_generation.name, v_round.generation_number || '기');
  select array_agg(x.title order by array_position(ops.position_titles(), x.title)) into removed
  from (
    select p.title from public.member_positions p
    where p.member_id = v_member and p.generation_id = v_generation.id
    union all
    select o.title from public.recruitment_officers o
    where o.member_id = v_member and o.recruitment_id = v_round.id
  ) x
  where v_title is null or x.title = v_title;
  if removed is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s은(는) %s에 %s 직책이 없습니다. positions_list로 확인해 보세요.',
      (select m.name from public.members m where m.id = v_member), v_name, coalesce(v_title, '맡은')));
  end if;

  perform ops.watch(p_actor, array[v_member]);
  perform ops.begin_write(p_actor, format('positions.remove: %s %s %s', v_name,
    (select m.name from public.members m where m.id = v_member), array_to_string(removed, ', ')));
  delete from public.member_positions p
  where p.member_id = v_member and p.generation_id = v_generation.id and p.title = any (removed);
  delete from public.recruitment_officers o
  where o.member_id = v_member and o.recruitment_id = v_round.id and o.title = any (removed);
  perform ops.follow_position(v_member, coalesce(v_generation.number, v_round.generation_number), t.title)
  from unnest(removed) as t (title);

  result := jsonb_build_object(
    'generation', v_name,
    'upcoming', v_round.id is not null,
    'member', ops.member_brief(v_member),
    'removed', to_jsonb(removed),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

create or replace function ops.access_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_members uuid[];
  v_level text;
  v_before jsonb;
  -- The generation in office, by number: it may have no row yet.
  v_number integer := public.generation_in_office();
  own_before text := public.member_access_level(p_actor);
  standing boolean;
  line text;
  result jsonb;
begin
  perform ops.require(p_actor, 'access:write');
  args := ops.args(p_args, 'members', 'level', 'dry_run');
  if ops.arg_list(args, 'members') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'members에 권한을 변경할 학회원의 이름을 지정해 주세요.');
  end if;
  v_members := ops.select_members(jsonb_build_object('members', args -> 'members'));
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level = 'root' then
    perform ops.fail('OPS_INVALID_ARGS', '루트 권한은 루트만 roots_transfer로 이전할 수 있습니다.');
  end if;
  if v_level is null or not (v_level = any (public.access_levels())) then
    perform ops.fail('OPS_INVALID_ARGS', format('level에 %s 중 하나를 지정해 주세요.',
      array_to_string(array_remove(public.access_levels(), 'root'), ', ')));
  end if;
  standing := v_level in ('general', 'external');
  select jsonb_object_agg(m.id, public.member_access_level(m.id)) into v_before from unnest(v_members) as m (id);

  perform ops.watch(p_actor, v_members);
  -- What this choice in particular does not change, or takes with it.
  for line in
    select ops.name_list(array_agg(x.id)) || ': ' || x.said
    from (
      select m.id, case v_before ->> m.id::text
          when 'root' then '루트 권한이 그대로 유지됩니다.'
          when v_level then format('이미 %s 권한입니다.', ops.term_label('access', v_level)) end as said
      from unnest(v_members) as m (id)
      union all
      select a.member_id, format('%s기에 배정된 %s 권한이 함께 해제됩니다.', a.generation_number, ops.term_label('access', a.level))
      from public.member_access a
      where standing and a.member_id = any (v_members) and a.generation_number > v_number) x
    where x.said is not null
    group by x.said order by x.said
  loop
    perform ops.warn(line);
  end loop;

  -- What is theirs from now on: 외부 and 일반 leave nothing of a term behind, the next
  -- one's included; a right of the term leaves the other two and the next term's as they are.
  if exists (select 1 from unnest(v_members) as m (id) where not exists (
        select 1 from public.member_access a where a.member_id = m.id and a.level = v_level
          and a.generation_number is not distinct from case when standing then null else v_number end))
     or (standing and exists (select 1 from public.member_access a
        where a.member_id = any (v_members) and a.generation_number >= v_number - 1)) then
    perform ops.begin_write(p_actor, format('access.set: %s %s',
      (select string_agg(m.name, ', ' order by m.name) from public.members m where m.id = any (v_members)), v_level));
    if standing then
      delete from public.member_access a
      where a.member_id = any (v_members) and a.generation_number >= v_number - 1;
    end if;
    insert into public.member_access (member_id, generation_number, level)
    select m.id, case when standing then null else v_number end, v_level from unnest(v_members) as m (id)
    on conflict (member_id, generation_number) do update set level = excluded.level
    where member_access.level <> excluded.level;
  end if;

  result := jsonb_build_object(
    'generation', v_number || '기',
    'level', v_level,
    'count', cardinality(v_members),
    -- The root keeps the root's rights whatever is set.
    'members', (select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
        'before', v_before ->> m.id::text, 'level', public.member_access_level(m.id)))
      from unnest(v_members) as m (id)));
  if public.member_access_level(p_actor) is distinct from own_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', own_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

create or replace function ops.roots_transfer(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_name text;
  v_level text;
  warnings jsonb;
  result jsonb;
begin
  perform ops.require(p_actor, 'roots:write');
  args := ops.args(p_args, 'member', 'dry_run');
  if ops.arg_text(args, 'member') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'member에 루트 권한을 이전받을 학회원을 지정해 주세요.');
  end if;
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  select m.name, public.member_access_level(m.id) into v_name, v_level from public.members m where m.id = v_member;
  if exists (select 1 from access.roots r where r.member_id = v_member) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s님은 이미 루트입니다.', v_name));
  end if;
  if not exists (select 1 from public.member_accounts a where a.member_id = v_member) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s님은 연결된 로그인 계정이 없습니다. 회원 등록을 마친 학회원에게만 이전할 수 있습니다.', v_name));
  end if;
  if v_level <> 'presidency' then
    perform ops.warn(format('%s: 회장단 권한이 없는 학회원입니다. 현재 권한은 %s입니다.', v_name, ops.term_label('access', v_level)));
  end if;

  delete from access.roots r where r.member_id = p_actor;
  insert into access.roots (member_id) values (v_member);
  result := jsonb_build_object(
    'from', ops.member_brief(p_actor),
    'to', ops.member_brief(v_member),
    -- What the caller is from now on: their position's level, or a member's.
    'your_level', public.member_access_level(p_actor),
    'tables', '["members"]'::jsonb);
  warnings := ops.take_warnings();
  if warnings <> '[]' then
    result := result || jsonb_build_object('warnings', warnings);
  end if;
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = (result || jsonb_build_object('dry_run', true))::text;
  end if;
  return result || jsonb_build_object('dry_run', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Several operations as one change
-- ---------------------------------------------------------------------------

-- `steps` ([{"function": "members_update", "args": {…}}, …]) in order, each as the actor and
-- with its own check of what they may do. Whatever the rules warn of that is not in
-- `accepted` is answered as a dry run is, and nothing is kept.
create function ops.run_steps(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, 'steps', 'accepted');
  step jsonb;
  answer jsonb;
  results jsonb := '[]';
  warnings jsonb;
begin
  if jsonb_typeof(coalesce(args -> 'steps', 'null')) <> 'array' or jsonb_array_length(args -> 'steps') not between 1 and 200 then
    perform ops.fail('OPS_INVALID_ARGS', 'steps에 실행할 연산을 지정해 주세요.');
  end if;
  perform set_config('aiku.together', 'on', true);
  for step in select jsonb_array_elements(args -> 'steps') loop
    if not exists (select 1 from pg_catalog.pg_proc p
        where p.pronamespace = 'ops'::regnamespace and p.proname = step ->> 'function' and p.proname <> 'run_steps'
          and pg_catalog.oidvectortypes(p.proargtypes) = 'uuid, jsonb'
          and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')) then
      perform ops.fail('OPS_INVALID_ARGS', format('존재하지 않는 연산입니다: %s.', step ->> 'function'));
    end if;
    execute format('select ops.%I($1, $2)', step ->> 'function') into answer
      using p_actor, coalesce(step -> 'args', '{}') - 'dry_run';
    results := results || jsonb_build_array(answer);
  end loop;
  perform set_config('aiku.together', '', true);
  perform set_config('aiku.admin_batch', '', true);

  select coalesce(jsonb_agg(w), '[]') into warnings
  from jsonb_array_elements_text(ops.take_warnings() || coalesce(
    (select jsonb_agg(w) from jsonb_array_elements(results) r, jsonb_array_elements(coalesce(r -> 'warnings', '[]')) w), '[]')) w
  where not coalesce(args -> 'accepted', '[]') ? w;
  if warnings <> '[]' then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = jsonb_build_object('results', '[]'::jsonb, 'warnings', warnings)::text;
  end if;
  return jsonb_build_object('results', results, 'warnings', '[]'::jsonb);
end;
$$;
revoke all on function ops.run_steps(uuid, jsonb) from public;
grant execute on function ops.run_steps(uuid, jsonb) to aiku_agent;
