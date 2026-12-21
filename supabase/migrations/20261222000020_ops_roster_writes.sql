-- Roster writes through the ops schema: members, their positions, generations.
--
--   generations ──< members ──< member_positions >── generations
--        │             │
--        │             ├── ON DELETE CASCADE: member_accounts, member_student_ids, member_profiles,
--        │             │     member_positions, attendance, point_event_members, access.oauth_*
--        │             └── ON DELETE SET NULL (kept as plain names): project_members,
--        │                   session_talk_speakers, session_reviews, aikuthon_award_members,
--        │                   aikuthon_organizers
--        └── generations_retire_members: a new newest generation makes the members two or
--            more generations behind it OB (unless grade_pinned)
--
--   ops.members_add     (members:write)      names + generation [+ grade, department]
--   ops.members_update  (members:write)      member selector + set_grade, set_grade_pinned,
--                                            set_department, set_name, set_generation
--   ops.members_remove  (members:write)      members by name or id only, never by filters
--   ops.positions_list  (positions:read)     who holds which title in a generation
--   ops.positions_set   (positions:write)    member + title [+ generation, keep_others]
--   ops.positions_remove (positions:write)   member [+ title, generation]
--   ops.generations_add (generations:write)  number → "N기"
--
-- Every write has the shape of ops.points_add (20261222000010_ops_writes.sql):
-- require → args → resolve → begin_write → change rows → finish_write, so each
-- command is one admin_change_batches row whose rows the tables' zz_admin_log
-- triggers log, history.undo takes it back, and dry_run previews it.
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent
-- executes the operations granted at the end of this file and nothing else; the
-- helpers are granted to no one. Members, positions and generations are roster
-- areas (ops.roster_areas): root and president levels read and write them, the
-- tech level reads them only, a plain member neither. Answers carry ops.member_brief
-- (name, generation, department, grade) and never student IDs, emails, accounts
-- or profile pictures. No new table.

-- ---------------------------------------------------------------------------
-- Helpers.

-- A generation by its number; without one, the newest.
create function ops.resolve_generation(p_number integer)
returns public.generations
language plpgsql
stable
set search_path = ''
as $$
declare
  v_generation public.generations;
begin
  if p_number is null then
    select * into v_generation from public.generations g order by g.number desc limit 1;
  else
    select * into v_generation from public.generations g where g.number = p_number;
  end if;
  if v_generation.id is null then
    perform ops.fail('OPS_NOT_FOUND', case when p_number is null
      then '기수가 하나도 없습니다. generations_add로 먼저 기수를 만들어 주세요.'
      else format('%s기가 없습니다. 새 기수라면 generations_add로 먼저 만들어 주세요.', p_number) end);
  end if;
  return v_generation;
end;
$$;

-- The titles member_positions allows, read from its check constraint so that
-- the constraint stays the one list (src/lib/members/positions.ts mirrors it).
create function ops.position_titles()
returns text[]
language sql
stable
set search_path = ''
as $$
  select array_agg(t.m[1] order by t.ord)
  from pg_catalog.pg_constraint c
  cross join lateral regexp_matches(pg_catalog.pg_get_constraintdef(c.oid), '''([^'']+)''', 'g')
    with ordinality as t(m, ord)
  where c.conrelid = 'public.member_positions'::regclass
    and c.conname = 'member_positions_title_valid'
$$;

-- A title as the table stores it, or a refusal naming the allowed ones.
create function ops.resolve_title(p_ref text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := regexp_replace(btrim(coalesce(p_ref, '')), '\s+', '', 'g');
begin
  if ref = '' then
    perform ops.fail('OPS_INVALID_ARGS', format('직책(title)을 알려 주세요: %s.',
      array_to_string(ops.position_titles(), ', ')));
  end if;
  if not ref = any (ops.position_titles()) then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 직책입니다: %s. 받는 값: %s.',
      p_ref, array_to_string(ops.position_titles(), ', ')));
  end if;
  return ref;
end;
$$;

-- Refuses a name that could not be told apart from a reference with a
-- generation in it ("이찬(7)", "이찬 7기"), so ops.resolve_member_ref finds it later.
create function ops.check_member_name(p_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_name = '' then
    perform ops.fail('OPS_INVALID_ARGS', '이름이 비어 있습니다.');
  end if;
  if v_name ~ '[()]' or v_name ~ '\s[0-9]{1,2}기$' or char_length(v_name) > 40 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '이름으로 쓸 수 없습니다: %s. 괄호나 "N기" 없이 40자 안으로 이름만 적어 주세요.', v_name));
  end if;
  return v_name;
end;
$$;

-- One member's roster fields: ops.member_brief and whether the grade is pinned.
create function ops.member_state(p_member uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select ops.member_brief(p_member)
    || jsonb_build_object('grade_pinned', (select m.grade_pinned from public.members m where m.id = p_member))
$$;

-- Who holds which title in a generation, titles in the table's order.
create function ops.generation_positions(p_generation uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', p.title, 'member', ops.member_brief(p.member_id))
      order by array_position(ops.position_titles(), p.title), m.name), '[]'::jsonb)
  from public.member_positions p
  join public.members m on m.id = p.member_id
  where p.generation_id = p_generation
$$;

revoke all on function ops.resolve_generation(integer) from public;
revoke all on function ops.position_titles() from public;
revoke all on function ops.resolve_title(text) from public;
revoke all on function ops.check_member_name(text) from public;
revoke all on function ops.member_state(uuid) from public;
revoke all on function ops.generation_positions(uuid) from public;

-- ---------------------------------------------------------------------------
-- Operations.

/*
 * members.add (members:write): adds several members to one generation at once.
 * `names` (a list), `generation` (the joining generation's number; it must
 * exist), `grade` (default junior) and `department` (for all of them). A name
 * already in that generation is refused, as is the same name twice in the list.
 */
create function ops.members_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
    perform ops.fail('OPS_INVALID_ARGS', '추가할 이름(names)을 알려 주세요. 예: 홍길동, 김철수.');
  end if;
  if ops.arg_int(args, 'generation') is null then
    perform ops.fail('OPS_INVALID_ARGS', '가입 기수(generation)를 알려 주세요. 9기면 9.');
  end if;
  v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
  v_grade := coalesce(ops.resolve_grade(ops.arg_text(args, 'grade')), 'junior');
  v_department := coalesce(ops.arg_text(args, 'department'), '');

  select string_agg(d.n, ', ') into taken
  from (select n from unnest(v_names) as n group by n having count(*) > 1) d;
  if taken is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('같은 이름을 두 번 적었습니다: %s. 한 번씩만 적어 주세요.', taken));
  end if;
  select string_agg(m.name, ', ' order by m.name) into taken
  from public.members m
  where m.generation_id = v_generation.id and m.name = any (v_names);
  if taken is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s에 이미 있는 이름입니다: %s. 그 이름은 빼고 다시 실행해 주세요. 고칠 것이 있으면 members_update를 쓰세요.',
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

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_generation.name,
    'count', cardinality(made),
    'members', ops.members_json(made)));
end;
$$;

/*
 * members.update (members:write): changes the chosen members (the member
 * selector) at once, as SQL's UPDATE … SET … WHERE. The values to set are the
 * set_* arguments, so that `generation` and `grade` keep choosing members:
 *   set_grade         pins the grade (grade_pinned true) unless set_grade_pinned is given
 *   set_grade_pinned  false lets the automatic OB rule decide again
 *   set_department    "" empties it
 *   set_name          only when exactly one member is chosen
 *   set_generation    the joining generation's number; it must exist
 * Answers each changed member's fields before and after.
 */
create function ops.members_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
      '바꿀 값을 알려 주세요: set_grade, set_grade_pinned, set_department, set_name, set_generation.');
  end if;

  chosen := ops.select_members(args);
  if v_name is not null and cardinality(chosen) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'set_name은 한 명을 고를 때만 씁니다. 지금 %s명을 골랐습니다. members에 한 명만 적어 주세요.',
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

/*
 * members.remove (members:write): takes members off the roster, by name or id
 * only (`members`), never by filters. Withdrawn members (탈회) are not kept on
 * the roster. What goes with each member is counted in the answer, so a dry run
 * shows it first: their account, student ID, profile, positions, attendance and
 * point entries are deleted; their projects, talks, reviews and AIKUTHON awards
 * stay under their name with no member link. The actor and root members are
 * refused.
 */
create function ops.members_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
      '지울 회원을 members에 이름이나 id로 적어 주세요. 같은 이름이 여럿이면 "이찬(7)"처럼 기수를 붙입니다. 조건으로 여러 명을 한꺼번에 지우지는 않습니다.');
  end if;
  select array_agg(distinct ops.resolve_member_ref(ref, null)) into chosen from unnest(refs) as ref;
  if p_actor = any (chosen) then
    perform ops.fail('OPS_INVALID_ARGS', '자기 자신은 명단에서 지울 수 없습니다. 다른 임원에게 부탁해 주세요.');
  end if;
  select string_agg(m.name, ', ') into refused
  from access.roots r join public.members m on m.id = r.member_id
  where r.member_id = any (chosen);
  if refused is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'root 회원은 지울 수 없습니다: %s. 먼저 root에서 빼야 합니다.', refused));
  end if;

  -- What goes with each member, counted before anything is deleted.
  select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
      'deleted', jsonb_build_object(
        'account', exists (select 1 from public.member_accounts a where a.member_id = m.id),
        'profile', exists (select 1 from public.member_profiles p where p.member_id = m.id),
        'positions', (select count(*) from public.member_positions p where p.member_id = m.id),
        'attendance', (select count(*) from public.attendance a where a.member_id = m.id),
        'point_entries', (select count(*) from public.point_event_members e where e.member_id = m.id)),
      'kept_as_name', jsonb_build_object(
        'projects', (select count(*) from public.project_members p where p.member_id = m.id),
        'talks', (select count(*) from public.session_talk_speakers s where s.member_id = m.id),
        'reviews', (select count(*) from public.session_reviews r where r.member_id = m.id),
        'aikuthon_awards', (select count(*) from public.aikuthon_award_members a where a.member_id = m.id),
        'aikuthon_organizers', (select count(*) from public.aikuthon_organizers o where o.member_id = m.id)))
    order by g.number, m.sort_order)
    into plan
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.id = any (chosen);

  perform ops.begin_write(p_actor, format('members.remove: %s명 (%s)', cardinality(chosen),
    (select string_agg(m.name, ', ') from public.members m where m.id = any (chosen))));
  delete from public.members m where m.id = any (chosen);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'members', plan,
    'note', '계정·학번·프로필·직책·출결·상벌점은 함께 지워지고, 프로젝트·발표·리뷰·AIKUTHON 기록은 이름만 남습니다. history_undo로 되돌리면 로그인 연결(CLI·MCP 승인)을 뺀 나머지가 돌아옵니다.'));
end;
$$;

-- positions.list (positions:read): who holds which title in a generation
-- (default: the newest), and the titles there are.
create function ops.positions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_generation public.generations;
begin
  perform ops.require(p_actor, 'positions:read');
  args := ops.args(p_args, 'generation');
  v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
  return jsonb_build_object(
    'generation', v_generation.name,
    'newest', v_generation.number = (select max(g.number) from public.generations g),
    'titles', to_jsonb(ops.position_titles()),
    'positions', ops.generation_positions(v_generation.id));
end;
$$;

/*
 * positions.set (positions:write): gives a member a title in a generation
 * (default: the newest). Whoever held that title there before loses it, and the
 * answer names them in `replaced`; with keep_others they keep it too. The
 * member's other titles are left as they are. When the actor's own access level
 * changes (handing over 회장), the answer says so.
 */
create function ops.positions_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_generation public.generations;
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
  v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
  keep := coalesce(ops.arg_bool(args, 'keep_others'), false);

  held := exists (select 1 from public.member_positions p
    where p.member_id = v_member and p.generation_id = v_generation.id and p.title = v_title);
  if not keep then
    select array_agg(p.member_id) into replaced from public.member_positions p
    where p.generation_id = v_generation.id and p.title = v_title and p.member_id <> v_member;
  end if;

  if not held or replaced is not null then
    perform ops.begin_write(p_actor, format('positions.set: %s %s %s%s',
      v_generation.name, v_title, (select m.name from public.members m where m.id = v_member),
      case when replaced is null then ''
        else ' (' || (select string_agg(m.name, ', ') from public.members m where m.id = any (replaced)) || ' 대신)' end));
    delete from public.member_positions p
    where p.generation_id = v_generation.id and p.title = v_title and p.member_id = any (replaced);
    if not held then
      insert into public.member_positions (member_id, generation_id, title)
      values (v_member, v_generation.id, v_title);
    end if;
  end if;

  result := jsonb_build_object(
    'generation', v_generation.name,
    'title', v_title,
    'member', ops.member_brief(v_member),
    'already_held', held,
    'replaced', ops.members_json(coalesce(replaced, '{}')),
    'positions', ops.generation_positions(v_generation.id));
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

/*
 * positions.remove (positions:write): takes a member's title in a generation
 * (default: the newest) away; without a title, every title they hold there.
 */
create function ops.positions_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_generation public.generations;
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
  v_generation := ops.resolve_generation(ops.arg_int(args, 'generation'));
  select array_agg(p.title order by array_position(ops.position_titles(), p.title)) into removed
  from public.member_positions p
  where p.member_id = v_member and p.generation_id = v_generation.id
    and (v_title is null or p.title = v_title);
  if removed is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s은(는) %s에 %s 직책이 없습니다. positions_list로 확인해 보세요.',
      (select m.name from public.members m where m.id = v_member), v_generation.name,
      coalesce(v_title, '맡은')));
  end if;

  perform ops.begin_write(p_actor, format('positions.remove: %s %s %s', v_generation.name,
    (select m.name from public.members m where m.id = v_member), array_to_string(removed, ', ')));
  delete from public.member_positions p
  where p.member_id = v_member and p.generation_id = v_generation.id and p.title = any (removed);

  result := jsonb_build_object(
    'generation', v_generation.name,
    'member', ops.member_brief(v_member),
    'removed', to_jsonb(removed),
    'positions', ops.generation_positions(v_generation.id));
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

/*
 * generations.add (generations:write): adds generation `number` as "N기".
 * A new newest generation does two things the answer lists: members two or
 * more generations behind it become OB (retired_to_ob), and the officers of the
 * generation before it are no longer current, so they lose their access until
 * the new generation's officers are set with positions_set. An actor who would
 * lose the right to set them is refused, so that nobody is left unable to.
 */
create function ops.generations_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_number integer;
  newest_before integer := (select max(g.number) from public.generations g);
  active_before uuid[];
  v_generation public.generations;
  retired uuid[];
  past_officers jsonb;
begin
  perform ops.require(p_actor, 'generations:write');
  args := ops.args(p_args, 'number', 'dry_run');
  v_number := ops.arg_int(args, 'number');
  if v_number is null or v_number < 0 or v_number > 999 then
    perform ops.fail('OPS_INVALID_ARGS', '만들 기수의 번호(number)를 알려 주세요. 9기면 9.');
  end if;
  if exists (select 1 from public.generations g where g.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s기는 이미 있습니다.', v_number));
  end if;

  select array_agg(m.id) into active_before from public.members m where not ops.is_ob(m.grade);
  -- Officers who stop being current once this is the newest generation.
  if v_number > coalesce(newest_before, -1) then
    select coalesce(jsonb_agg(ops.member_brief(p.member_id) || jsonb_build_object('title', p.title)
        order by array_position(ops.position_titles(), p.title)), '[]'::jsonb)
      into past_officers
    from public.member_positions p
    join public.generations g on g.id = p.generation_id
    where g.number = newest_before;
  end if;

  perform ops.begin_write(p_actor, format('generations.add: %s기', v_number));
  insert into public.generations (name) values (v_number || '기') returning * into v_generation;

  if not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기를 만들면 지금 직책이 지난 기수의 것이 되어 새 임원을 정할 권한이 사라집니다. root 회원에게 %s기 추가와 새 임원 지정을 함께 부탁해 주세요.',
      v_number, v_number));
  end if;

  select array_agg(m.id order by g.number, m.sort_order) into retired
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before) and ops.is_ob(m.grade);

  return ops.finish_write(args, jsonb_build_object(
    'generation', jsonb_build_object('id', v_generation.id, 'name', v_generation.name,
      'number', v_generation.number),
    'newest', past_officers is not null,
    'retired_to_ob', ops.members_json(coalesce(retired, '{}')),
    'officers_no_longer_current', coalesce(past_officers, '[]'::jsonb),
    'next', case when past_officers is not null then format(
      '%s기 임원을 positions_set으로 정해 주세요. 그 전까지 지난 기수 임원은 root가 아니면 권한이 없습니다.',
      v_number) end));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: each operation to aiku_agent only.

revoke all on function ops.members_add(uuid, jsonb) from public;
revoke all on function ops.members_update(uuid, jsonb) from public;
revoke all on function ops.members_remove(uuid, jsonb) from public;
revoke all on function ops.positions_list(uuid, jsonb) from public;
revoke all on function ops.positions_set(uuid, jsonb) from public;
revoke all on function ops.positions_remove(uuid, jsonb) from public;
revoke all on function ops.generations_add(uuid, jsonb) from public;
grant execute on function ops.members_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.members_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.members_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.positions_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.positions_set(uuid, jsonb) to aiku_agent;
grant execute on function ops.positions_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.generations_add(uuid, jsonb) to aiku_agent;
