-- The ops schema: the only way an AI agent (aiku-mcp, the aiku command) reaches
-- the database. Each operation in @aiku/core's catalog (tools/aiku-cli) is one
-- function here, ops.<tool name>(actor, args) returning jsonb, which checks what
-- the actor may do before it reads anything.
--
--   aiku_agent (login role, no table rights)
--     └── execute ──> ops.<operation>(p_actor uuid, p_args jsonb) → jsonb   (security definer)
--                       ├── ops.require(actor, capability)
--                       │     └── ops.actor_can ── member_positions >── generations (newest number)
--                       ├── ops.resolve_season / resolve_member / resolve_kind
--                       └── reads seasons, members, generations, activity_sessions, attendance,
--                           member_point_entries, projects, recruitments, admin_change_batches …
--   public.season_name_parts(name): the season-name rule, now shared by
--   seasons_derive_term() and ops.resolve_season.
--
-- Who may read and write: nobody has the ops schema by default. aiku_agent may
-- use the schema and execute the operation functions granted at the end of this
-- file, one by one; it holds no right on any table, view or other function, and
-- the helpers (actor_can, require, resolve_*, arg_*) are granted to no one. The
-- actor is a member id. In this first step every operation only reads, and only a
-- current officer may run it: a position in the newest generation, as
-- isCurrentOfficer in src/lib/members/officers.ts. Student IDs, emails, avatar
-- paths and sign-in records are never returned.
--
-- Postgres adds per-schema default privileges to the global ones, so no default
-- privilege can take PUBLIC's EXECUTE away inside ops. This file therefore revokes
-- every ops function from PUBLIC explicitly, and supabase/tests/ops_permissions.test.sql
-- fails when an ops function is executable by a role it was not granted to. A
-- migration that adds an ops function revokes and grants it the same way.
--
-- Errors: the message is the code, the detail says in Korean what to do next.
--   OPS_FORBIDDEN 42501 · OPS_NOT_FOUND P0002 · OPS_AMBIGUOUS P0003 · OPS_INVALID_ARGS 22023
--
-- The aiku_agent password is not set here: locally `pnpm db:agent:local` sets one
-- and writes it to .env.agent.local; in production the owner sets it.

do $$
begin
  if not exists (select from pg_roles where rolname = 'aiku_agent') then
    create role aiku_agent login noinherit nosuperuser nocreatedb nocreaterole
      noreplication nobypassrls connection limit 10;
  end if;
end
$$;
alter role aiku_agent set statement_timeout = '15s';
alter role aiku_agent set idle_in_transaction_session_timeout = '30s';
comment on role aiku_agent is
  'AI agents (aiku-mcp, aiku CLI): may execute the granted ops.* functions and nothing else.';

create schema ops;
revoke all on schema ops from public;
grant usage on schema ops to aiku_agent;
comment on schema ops is
  'Operations of the @aiku/core catalog: ops.<tool name>(actor, args) → jsonb. See 20261221000020_ops_schema.sql.';

-- ---------------------------------------------------------------------------
-- The season-name rule, once. Returns nulls when the name is not a season name.
-- Accepted: the year in two or four digits, the term as 1, 2, 여름 or S, 겨울 or W.
-- src/lib/seasons/name.ts mirrors it for the browser.

create function public.season_name_parts(p_name text, out year smallint, out term text, out name text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  parts text[] := regexp_match(btrim(p_name), '^(?:20)?([0-9]{2})-(1|2|여름|겨울|[sS]|[wW])$');
begin
  if parts is null then
    return;
  end if;
  year := 2000 + parts[1]::smallint;
  term := case upper(parts[2])
    when '겨울' then 'winter' when 'W' then 'winter'
    when '여름' then 'summer' when 'S' then 'summer'
    else parts[2] end;
  -- One stored form, whatever alias was typed.
  name := parts[1] || '-' || case term when 'winter' then '겨울' when 'summer' then '여름' else term end;
end;
$$;

revoke all on function public.season_name_parts(text) from public, anon, authenticated;
grant execute on function public.season_name_parts(text) to service_role;

create or replace function public.seasons_derive_term()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parsed record;
  first_month integer;
  last_month integer;
begin
  select * into parsed from public.season_name_parts(new.name);
  if parsed.name is null then
    raise exception 'SEASON_NAME_FORMAT' using errcode = '22023',
      hint = 'Season names look like 26-1, 26-여름 (26-S), 26-2 or 26-겨울 (26-W); the year may have four digits.';
  end if;
  new.year := parsed.year;
  new.term := parsed.term;
  new.name := parsed.name;
  -- Within a year: winter (Jan–Feb), 1st term, summer, 2nd term.
  -- Smaller sorts first, so the newest season comes first.
  new.sort_order := -(new.year * 10 + array_position(array['winter', '1', 'summer', '2'], new.term));
  first_month := case new.term when 'winter' then 1 when '1' then 3 when 'summer' then 7 else 9 end;
  last_month := case new.term when 'winter' then 2 when '1' then 6 when 'summer' then 8 else 12 end;
  new.starts_on := make_date(new.year, first_month, 1);
  new.ends_on := (make_date(new.year, last_month, 1) + interval '1 month' - interval '1 day')::date;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers. Not granted to anyone; the operations call them as their owner.

create function ops.fail(p_code text, p_detail text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  raise exception using
    message = p_code,
    detail = p_detail,
    errcode = case p_code
      when 'OPS_FORBIDDEN' then '42501'
      when 'OPS_NOT_FOUND' then 'P0002'
      when 'OPS_AMBIGUOUS' then 'P0003'
      else '22023' end;
end;
$$;

-- Today in Korea, the day every "current" answer is about.
create function ops.today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- Whether the actor may do what the capability names ("points:read"). In this
-- step only reads exist, and they are open to the current officers.
create function ops.actor_can(p_actor uuid, p_capability text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_actor is not null
    and coalesce(p_capability, '') ~ '^[a-z][a-z0-9_]*:read$'
    and exists (
      select 1
      from public.member_positions p
      join public.generations g on g.id = p.generation_id
      where p.member_id = p_actor
        and g.number = (select max(number) from public.generations)
    );
$$;

create function ops.require(p_actor uuid, p_capability text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not ops.actor_can(p_actor, p_capability) then
    perform ops.fail('OPS_FORBIDDEN',
      '이 작업을 할 권한이 없습니다. 지금 기수의 임원으로 연결해야 합니다.');
  end if;
end;
$$;

-- The arguments as an object, refusing keys the operation does not take.
create function ops.args(p_args jsonb, variadic p_allowed text[])
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  args jsonb := coalesce(p_args, '{}'::jsonb);
  unknown text;
begin
  if jsonb_typeof(args) <> 'object' then
    perform ops.fail('OPS_INVALID_ARGS', '인자는 JSON 객체로 보내 주세요.');
  end if;
  select string_agg(key, ', ') into unknown
  from jsonb_object_keys(args) as key
  where key <> all (p_allowed);
  if unknown is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 인자입니다: %s. 받는 인자: %s.',
      unknown, coalesce(nullif(array_to_string(p_allowed, ', '), ''), '없음')));
  end if;
  return args;
end;
$$;

create function ops.arg_text(p_args jsonb, p_key text)
returns text
language sql
immutable
set search_path = ''
as $$ select nullif(btrim(p_args ->> p_key), '') $$;

create function ops.arg_int(p_args jsonb, p_key text)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, p_key);
begin
  if value is not null and value !~ '^-?[0-9]{1,9}$' then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 정수를 넣어 주세요.', p_key));
  end if;
  return value::integer;
end;
$$;

create function ops.arg_numeric(p_args jsonb, p_key text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, p_key);
begin
  if value is not null and value !~ '^-?[0-9]{1,6}(\.[0-9]{1,3})?$' then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 숫자를 넣어 주세요.', p_key));
  end if;
  return value::numeric;
end;
$$;

create function ops.arg_bool(p_args jsonb, p_key text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, p_key);
begin
  if value is not null and value not in ('true', 'false') then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 true나 false를 넣어 주세요.', p_key));
  end if;
  return value::boolean;
end;
$$;

create function ops.arg_uuid(p_args jsonb, p_key text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, p_key);
begin
  if value is not null
    and value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 id(uuid)를 넣어 주세요.', p_key));
  end if;
  return value::uuid;
end;
$$;

-- OB members (명예 and 활동 OB) are outside attendance and points.
-- Mirrors isOb in src/lib/members/studio.ts; change both together.
create function ops.is_ob(p_grade text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_grade in ('ob', 'active_ob') $$;

-- At or below this total a member repeats the period (재이수 기준).
-- Mirrors RETAKE_THRESHOLD in src/actions/activity.ts; change both together.
create function ops.retake_threshold()
returns numeric
language sql
immutable
set search_path = ''
as $$ select -5::numeric $$;

-- A stored season by any accepted name; without a name, the season today falls in.
create function ops.resolve_season(p_name text)
returns public.seasons
language plpgsql
stable
set search_path = ''
as $$
declare
  parsed record;
  v_season public.seasons;
begin
  if p_name is null or btrim(p_name) = '' then
    select * into v_season from public.seasons s where ops.today() between s.starts_on and s.ends_on;
    if v_season.id is null then
      perform ops.fail('OPS_NOT_FOUND', '오늘이 속한 시즌이 아직 없습니다. 시즌을 알려 주세요.');
    end if;
    return v_season;
  end if;
  select * into parsed from public.season_name_parts(p_name);
  if parsed.name is null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '시즌을 읽지 못했습니다: %s. 26-1, 26-여름, 26-2, 26-겨울처럼 적어 주세요.', p_name));
  end if;
  select * into v_season from public.seasons s where s.name = parsed.name;
  if v_season.id is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s 시즌이 없습니다.', parsed.name));
  end if;
  return v_season;
end;
$$;

-- The points period a season counts in: winter with the 1st term, summer with the
-- 2nd. Mirrors pointsPeriod in src/lib/seasons/name.ts; change both together.
create function ops.points_period(p_season public.seasons, out label text, out season_ids uuid[])
language plpgsql
stable
set search_path = ''
as $$
declare
  yy text := to_char(p_season.year % 100, 'FM00');
  names text[] := case when p_season.term in ('winter', '1')
    then array[yy || '-겨울', yy || '-1']
    else array[yy || '-여름', yy || '-2'] end;
begin
  label := array_to_string(names, ' · ');
  select coalesce(array_agg(s.id), '{}') into season_ids from public.seasons s where s.name = any (names);
end;
$$;

-- A member by id, or by exact name (optionally with the joining generation's
-- number). Several members with the name are refused with the candidates, so the
-- caller asks the person instead of guessing.
create function ops.resolve_member(p_ref text, p_generation integer default null)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := btrim(coalesce(p_ref, ''));
  matches uuid[];
  listing text;
begin
  if ref = '' then
    perform ops.fail('OPS_INVALID_ARGS', '회원 이름이나 id를 알려 주세요.');
  end if;
  if ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if exists (select 1 from public.members m where m.id = ref::uuid) then
      return ref::uuid;
    end if;
    perform ops.fail('OPS_NOT_FOUND', '그 id의 회원이 없습니다.');
  end if;
  select array_agg(m.id order by g.number desc nulls last, m.sort_order) into matches
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.name = ref and (p_generation is null or g.number = p_generation);
  if matches is null then
    perform ops.fail('OPS_NOT_FOUND', format(
      '이름이 %s인 회원이 없습니다%s. members_find로 비슷한 이름을 찾아보세요.',
      ref, case when p_generation is null then '' else format(' (%s기)', p_generation) end));
  end if;
  if cardinality(matches) > 1 then
    select string_agg(format('%s기 %s (id %s)', coalesce(g.number::text, '?'),
        coalesce(nullif(m.department, ''), '학과 미상'), m.id), '; '
        order by g.number desc nulls last)
      into listing
    from public.members m
    left join public.generations g on g.id = m.generation_id
    where m.id = any (matches);
    perform ops.fail('OPS_AMBIGUOUS', format(
      '이름이 %s인 회원이 %s명입니다: %s. 기수(generation)나 id로 한 명을 골라 주세요.',
      ref, cardinality(matches), listing));
  end if;
  return matches[1];
end;
$$;

-- A session kind by code or by its name (session_kinds.label).
create function ops.resolve_kind(p_ref text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_code text;
begin
  if p_ref is null or btrim(p_ref) = '' then
    return null;
  end if;
  select k.code into v_code from public.session_kinds k
  where lower(k.code) = lower(btrim(p_ref)) or lower(k.label) = lower(btrim(p_ref));
  if v_code is null then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 일정 종류입니다: %s. 받는 값: %s.', p_ref,
      (select string_agg(k.label || ' (' || k.code || ')', ', ' order by k.sort_order)
       from public.session_kinds k)));
  end if;
  return v_code;
end;
$$;

-- One member as the other answers show them.
create function ops.member_brief(p_member uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'name', m.name,
    'generation', g.name,
    'generation_number', g.number,
    'department', m.department,
    'grade', m.grade)
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.id = p_member
$$;

-- ---------------------------------------------------------------------------
-- Operations. Each is one catalog entry; the comment names its capability.

-- seasons.resolve (seasons:read): a season, its dates and its points period.
create function ops.seasons_resolve(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
  period record;
begin
  perform ops.require(p_actor, 'seasons:read');
  args := ops.args(p_args, 'season');
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  select * into period from ops.points_period(season);
  return jsonb_build_object(
    'id', season.id,
    'name', season.name,
    'starts_on', season.starts_on,
    'ends_on', season.ends_on,
    'today', ops.today(),
    'points_period', period.label);
end;
$$;

-- members.find (members:read): members whose name contains the query.
create function ops.members_find(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  query text;
  v_generation integer;
  pattern text;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'members:read');
  args := ops.args(p_args, 'query', 'generation');
  query := ops.arg_text(args, 'query');
  v_generation := ops.arg_int(args, 'generation');
  if query is null then
    perform ops.fail('OPS_INVALID_ARGS', '찾을 이름(query)을 알려 주세요.');
  end if;
  pattern := '%' || replace(replace(replace(query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(ops.member_brief(c.id) || jsonb_build_object('exact', c.exact)
      order by c.exact desc, c.number desc nulls last, c.name), '[]')
    into v_rows
  from (
    select m.id, m.name, g.number, m.name = query as exact
    from public.members m
    left join public.generations g on g.id = m.generation_id
    where m.name ilike pattern and (v_generation is null or g.number = v_generation)
    order by m.name = query desc, g.number desc nulls last, m.name
    limit 30
  ) c;
  return jsonb_build_object('query', query, 'candidates', v_rows);
end;
$$;

-- members.get (members:read): one member, their positions, account and projects.
create function ops.members_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  member uuid;
begin
  perform ops.require(p_actor, 'members:read');
  args := ops.args(p_args, 'member', 'generation');
  member := ops.resolve_member(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
  return ops.member_brief(member) || jsonb_build_object(
    'grade_pinned', (select m.grade_pinned from public.members m where m.id = member),
    'ob', ops.is_ob((select m.grade from public.members m where m.id = member)),
    'positions', (
      select coalesce(jsonb_agg(jsonb_build_object('generation', g.name, 'title', p.title)
        order by g.number desc), '[]')
      from public.member_positions p
      join public.generations g on g.id = p.generation_id
      where p.member_id = member),
    -- A member's account and profile are theirs: only for actors who may read them.
    'has_account', case when ops.actor_can(p_actor, 'accounts:read') then
      exists (select 1 from public.member_accounts a where a.member_id = member) end,
    'profile', case when ops.actor_can(p_actor, 'profiles:read') then (
      select jsonb_build_object('is_public', pr.is_public, 'headline', pr.headline)
      from public.member_profiles pr
      where pr.member_id = member) end,
    'projects', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', pj.id, 'title', pj.title, 'season', s.name, 'role', pm.role,
          'award_rank', pj.award_rank)
        order by s.sort_order, pj.sort_order), '[]')
      from public.project_members pm
      join public.projects pj on pj.id = pm.project_id
      join public.seasons s on s.id = pj.season_id
      where pm.member_id = member));
end;
$$;

-- members.roster (members:read): the roster, by generation and grade.
create function ops.members_roster(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_generation integer;
  v_grade text;
  include_ob boolean;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'members:read');
  args := ops.args(p_args, 'generation', 'grade', 'include_ob');
  v_generation := ops.arg_int(args, 'generation');
  v_grade := ops.arg_text(args, 'grade');
  include_ob := coalesce(ops.arg_bool(args, 'include_ob'), v_grade is not null and ops.is_ob(v_grade));
  if v_grade is not null and not exists (select 1 from public.members m where m.grade = v_grade) then
    perform ops.fail('OPS_INVALID_ARGS', format('모르는 등급입니다: %s. 받는 값: %s.', v_grade,
      (select string_agg(distinct m.grade, ', ') from public.members m)));
  end if;
  select coalesce(jsonb_agg(ops.member_brief(r.id) || jsonb_build_object('title', r.title)
      order by r.number desc nulls last, r.sort_order, r.name), '[]')
    into v_rows
  from (
    select m.id, m.name, m.sort_order, g.number,
      (select p.title from public.member_positions p
       join public.generations pg on pg.id = p.generation_id
       where p.member_id = m.id
         and pg.number = (select max(x.number) from public.generations x)
       limit 1) as title
    from public.members m
    left join public.generations g on g.id = m.generation_id
    where (v_generation is null or g.number = v_generation)
      and (v_grade is null or m.grade = v_grade)
      and (include_ob or not ops.is_ob(m.grade))
  ) r;
  return jsonb_build_object('count', jsonb_array_length(v_rows), 'members', v_rows);
end;
$$;

-- sessions.list (sessions:read): a season's calendar, with attendance counts.
create function ops.sessions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
  v_kind text;
  v_number integer;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'sessions:read');
  args := ops.args(p_args, 'season', 'kind', 'number');
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
  v_number := ops.arg_int(args, 'number');
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'held_on', s.held_on, 'ends_on', s.ends_on, 'kind', s.kind,
      'kind_label', k.label, 'title', s.title, 'number', s.number, 'note', s.note,
      'attendance', case when k.takes_attendance then (
        select coalesce(jsonb_object_agg(c.status, c.n), '{}')
        from (select a.status, count(*) as n from public.attendance a
              where a.session_id = s.id group by a.status) c) end)
      order by s.held_on, k.sort_order), '[]')
    into v_rows
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  where s.season_id = season.id
    and (v_kind is null or s.kind = v_kind)
    and (v_number is null or s.number = v_number);
  return jsonb_build_object('season', season.name, 'sessions', v_rows);
end;
$$;

-- attendance.get (attendance:read): one member's attendance over a points
-- period, or everyone's mark at one session (by id, or by season, kind and number).
create function ops.attendance_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
        'member, 또는 session(id), 또는 season·v_kind·number로 일정을 알려 주세요.');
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
        where a.session_id = s.id))
    from public.activity_sessions s
    join public.session_kinds k on k.code = s.kind
    join public.seasons se on se.id = s.season_id
    where s.id = v_session);
end;
$$;

-- points.summary (points:read): one member's points over a points period.
create function ops.points_summary(p_actor uuid, p_args jsonb)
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
  member := ops.resolve_member(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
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
      select coalesce(jsonb_agg(jsonb_build_object('held_on', e.held_on, 'title', e.title,
          'label', e.label, 'points', e.points, 'source', e.source)
        order by e.held_on nulls last), '[]')
      from public.member_point_entries e
      where e.member_id = member and e.season_id = any (period.season_ids)));
end;
$$;

-- points.at_risk (points:read): members at or near the retake threshold in a
-- points period; with a kind, only those who attend that kind's sessions, with
-- their marks there.
create function ops.points_at_risk(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
  period record;
  v_kind text;
  within numeric;
  considered integer;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'points:read');
  args := ops.args(p_args, 'season', 'kind', 'within');
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  select * into period from ops.points_period(season);
  v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
  within := coalesce(ops.arg_numeric(args, 'within'), 0);
  if within < 0 then
    perform ops.fail('OPS_INVALID_ARGS', 'within은 0 이상이어야 합니다.');
  end if;

  with
  active as (
    select a.member_id from public.attendance a
    join public.activity_sessions s on s.id = a.session_id
    where s.season_id = any (period.season_ids) and (v_kind is null or s.kind = v_kind)
    union
    select e.member_id from public.member_point_entries e
    where v_kind is null and e.season_id = any (period.season_ids)
  ),
  people as (
    select m.id, m.name
    from public.members m
    join active on active.member_id = m.id
    where not ops.is_ob(m.grade)
  ),
  totals as (
    select p.id, p.name, round(coalesce(sum(e.points), 0), 1) as total
    from people p
    left join public.member_point_entries e
      on e.member_id = p.id and e.season_id = any (period.season_ids)
    group by p.id, p.name
  )
  select (select count(*) from people),
    coalesce(jsonb_agg(ops.member_brief(t.id) || jsonb_build_object(
        'total', t.total,
        'at_risk', t.total <= ops.retake_threshold(),
        'marks', case when v_kind is not null then (
          select coalesce(jsonb_object_agg(c.status, c.n), '{}')
          from (select a.status, count(*) as n from public.attendance a
                join public.activity_sessions s on s.id = a.session_id
                where a.member_id = t.id and s.kind = v_kind
                  and s.season_id = any (period.season_ids)
                group by a.status) c) end)
      order by t.total, t.name), '[]')
    into considered, v_rows
  from totals t
  where t.total <= ops.retake_threshold() + within;

  return jsonb_build_object(
    'period', period.label,
    'kind', (select k.label from public.session_kinds k where k.code = v_kind),
    'threshold', ops.retake_threshold(),
    'within', within,
    'considered', considered,
    'members', v_rows);
end;
$$;

-- projects.list (projects:read): projects, by season, title or placing.
create function ops.projects_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
  query text;
  awarded boolean;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'projects:read');
  args := ops.args(p_args, 'season', 'query', 'awarded');
  if ops.arg_text(args, 'season') is not null then
    season := ops.resolve_season(ops.arg_text(args, 'season'));
  end if;
  query := ops.arg_text(args, 'query');
  awarded := coalesce(ops.arg_bool(args, 'awarded'), false);
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'one_line', p.one_line, 'season', s.name,
      'award_rank', p.award_rank,
      'members', (select coalesce(jsonb_agg(pm.name order by pm.sort_order), '[]')
                  from public.project_members pm where pm.project_id = p.id),
      'tags', (select coalesce(jsonb_agg(t.name order by pt.sort_order), '[]')
               from public.project_tags pt join public.tags t on t.id = pt.tag_id
               where pt.project_id = p.id))
      order by s.sort_order, p.sort_order), '[]')
    into v_rows
  from public.projects p
  join public.seasons s on s.id = p.season_id
  where (season.id is null or p.season_id = season.id)
    and (query is null or p.title ilike '%' || replace(replace(replace(query, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    and (not awarded or p.award_rank is not null);
  return jsonb_build_object('count', jsonb_array_length(v_rows), 'projects', v_rows);
end;
$$;

-- projects.get (projects:read): one project in full.
create function ops.projects_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  project uuid;
  result jsonb;
begin
  perform ops.require(p_actor, 'projects:read');
  args := ops.args(p_args, 'project');
  project := ops.arg_uuid(args, 'project');
  if project is null then
    perform ops.fail('OPS_INVALID_ARGS', '프로젝트 id(project)를 알려 주세요. projects_list에서 찾을 수 있습니다.');
  end if;
  select jsonb_build_object(
      'id', p.id, 'title', p.title, 'one_line', p.one_line, 'season', s.name,
      'award_rank', p.award_rank, 'github_url', p.github_url,
      'presentation', p.presentation_name, 'image_count', coalesce(cardinality(p.image_paths), 0),
      'markdown', p.markdown,
      'members', (select coalesce(jsonb_agg(jsonb_build_object('name', pm.name, 'role', pm.role,
                    'member_id', pm.member_id) order by pm.sort_order), '[]')
                  from public.project_members pm where pm.project_id = p.id),
      'tags', (select coalesce(jsonb_agg(t.name order by pt.sort_order), '[]')
               from public.project_tags pt join public.tags t on t.id = pt.tag_id
               where pt.project_id = p.id))
    into result
  from public.projects p
  join public.seasons s on s.id = p.season_id
  where p.id = project;
  if result is null then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 프로젝트가 없습니다.');
  end if;
  return result;
end;
$$;

-- recruitment.current (recruitments:read): the round announced now or next,
-- chosen as the home page chooses it (getRecruitment in src/lib/data/public.ts).
create function ops.recruitment_current(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform ops.require(p_actor, 'recruitments:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object(
    'today', ops.today(),
    'round', (
      select jsonb_build_object('generation_number', r.generation_number,
        'announced_from', r.announced_from, 'opens_on', r.opens_on, 'closes_on', r.closes_on,
        'announced_until', r.announced_until, 'apply_url', r.apply_url)
      from public.recruitments r
      where r.announced_until >= ops.today()
      order by r.announced_from
      limit 1));
end;
$$;

-- history.list (history:read): recent admin saves and undos, as summaries.
create function ops.history_list(p_actor uuid, p_args jsonb)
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
-- Privileges: nothing in ops for anyone, then each operation to aiku_agent.

revoke all on all functions in schema ops from public, anon, authenticated, service_role;

grant execute on function
  ops.seasons_resolve(uuid, jsonb),
  ops.members_find(uuid, jsonb),
  ops.members_get(uuid, jsonb),
  ops.members_roster(uuid, jsonb),
  ops.sessions_list(uuid, jsonb),
  ops.attendance_get(uuid, jsonb),
  ops.points_summary(uuid, jsonb),
  ops.points_at_risk(uuid, jsonb),
  ops.projects_list(uuid, jsonb),
  ops.projects_get(uuid, jsonb),
  ops.recruitment_current(uuid, jsonb),
  ops.history_list(uuid, jsonb)
to aiku_agent;
