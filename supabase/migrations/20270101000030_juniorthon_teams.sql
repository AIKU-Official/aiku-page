-- JUNIORTHON applications and teams: 주니어 apply on the site with four answers, and those
-- who keep the page make the teams from them (a draft first, two to a team, one of three
-- when the number is odd, skill shared out evenly), change them, and reveal them on the day.
--
--   aikuthons ──< aikuthon_applications >── members
--   aikuthons ──< aikuthon_teams ──< aikuthon_team_members >── members
--   aikuthons.teams_revealed_at   when the teams were revealed; null while hidden
--
-- Who may read and write:
--   aikuthon_applications  closed to API roles. A member applies, changes their answers or
--                          withdraws through ops.aikuthons_apply (me:write) and reads their
--                          own through ops.aikuthons_teams; those with aikuthons:write read
--                          every one and how many there are.
--   aikuthon_teams, aikuthon_team_members
--                          anyone may read a contest's teams once revealed; written only
--                          through ops.aikuthons_teams_set (aikuthons:write), and revealed
--                          through ops.aikuthons_reveal with part teams.

-- ---------------------------------------------------------------------------
-- Tables.

alter table public.aikuthons add column teams_revealed_at timestamptz;
-- Anyone may read it, as every other column but the task's (20270101000020).
grant select (teams_revealed_at) on public.aikuthons to anon, authenticated;

create table public.aikuthon_applications (
  id uuid primary key default gen_random_uuid(),
  aikuthon_id uuid not null references public.aikuthons (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  -- 학년: 1, 2, 3, or 4 for 4학년 이상.
  school_year smallint not null constraint aikuthon_applications_school_year check (school_year between 1 and 4),
  -- 전공: AI·컴퓨터 관련 (ai) or 그 외 (other).
  major text not null constraint aikuthon_applications_major check (major in ('ai', 'other')),
  -- 딥러닝 공부: 처음 (none), 수업·강의 (course), 프로젝트 경험 (project).
  study text not null constraint aikuthon_applications_study check (study in ('none', 'course', 'project')),
  -- 데이터톤·Kaggle 참가: 없음 (none), 1회 (one), 2회 이상 (many).
  contests text not null constraint aikuthon_applications_contests check (contests in ('none', 'one', 'many')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint aikuthon_applications_once unique (aikuthon_id, member_id)
);

create index aikuthon_applications_member_idx on public.aikuthon_applications (member_id);

alter table public.aikuthon_applications enable row level security;
revoke all on public.aikuthon_applications from anon, authenticated;

create table public.aikuthon_teams (
  id uuid primary key default gen_random_uuid(),
  aikuthon_id uuid not null references public.aikuthons (id) on delete cascade,
  number integer not null constraint aikuthon_teams_number check (number > 0),
  created_at timestamptz not null default now(),
  constraint aikuthon_teams_numbered unique (aikuthon_id, number),
  -- For the members' key, which keeps each member to one team of a contest.
  constraint aikuthon_teams_of_contest unique (id, aikuthon_id)
);

create table public.aikuthon_team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null,
  aikuthon_id uuid not null,
  member_id uuid not null references public.members (id) on delete cascade,
  -- The roster name, kept by people_take_member_name and members_rename_people.
  name text not null default '',
  sort_order integer not null default 0,
  constraint aikuthon_team_members_team foreign key (team_id, aikuthon_id)
    references public.aikuthon_teams (id, aikuthon_id) on delete cascade,
  constraint aikuthon_team_members_once unique (aikuthon_id, member_id)
);

create index aikuthon_team_members_team_idx on public.aikuthon_team_members (team_id, sort_order);
create index aikuthon_team_members_member_idx on public.aikuthon_team_members (member_id);

create trigger aikuthon_team_members_take_member_name before insert or update of member_id
  on public.aikuthon_team_members
  for each row execute function public.people_take_member_name();

-- A renamed member's name follows on every people table, this one included.
create or replace function public.members_rename_people()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- In a change being undone the names have entries of their own.
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return null;
  end if;
  update public.project_members set name = new.name where member_id = new.id;
  update public.aikuthon_award_members set name = new.name where member_id = new.id;
  update public.aikuthon_organizers set name = new.name where member_id = new.id;
  update public.aikuthon_team_members set name = new.name where member_id = new.id;
  update public.session_talk_speakers set name = new.name where member_id = new.id;
  update public.news_members set name = new.name where member_id = new.id;
  return null;
end;
$$;

alter table public.aikuthon_teams enable row level security;
alter table public.aikuthon_team_members enable row level security;
create policy "Anyone can read the revealed teams of an AIKUTHON" on public.aikuthon_teams
  for select to anon, authenticated
  using (exists (select 1 from public.aikuthons a
                 where a.id = aikuthon_id and a.teams_revealed_at is not null));
create policy "Anyone can read the members of revealed AIKUTHON teams" on public.aikuthon_team_members
  for select to anon, authenticated
  using (exists (select 1 from public.aikuthons a
                 where a.id = aikuthon_id and a.teams_revealed_at is not null));
grant select on public.aikuthon_teams, public.aikuthon_team_members to anon, authenticated;
revoke insert, update, delete, truncate on public.aikuthon_teams, public.aikuthon_team_members
  from anon, authenticated;

-- Admin saves and undos reach these tables too.
select public.admin_track('aikuthon_applications');
select public.admin_track('aikuthon_teams');
select public.admin_track('aikuthon_team_members');

-- ---------------------------------------------------------------------------
-- Skill and the draft.

-- How far along an applicant is, from 0 to 10: 데이터톤 weighs most (4), then 딥러닝 (3),
-- then 학년 (2), then 전공 (1), each answer spread evenly over its weight.
create function public.juniorthon_skill(p_school_year smallint, p_major text, p_study text, p_contests text)
returns numeric
language sql
immutable
set search_path to ''
as $$
  select round(
    4 * case p_contests when 'none' then 0 when 'one' then 0.5 else 1 end
    + 3 * case p_study when 'none' then 0 when 'course' then 0.5 else 1 end
    + 2 * (least(greatest(p_school_year, 1), 4) - 1) / 3.0
    + case p_major when 'ai' then 1 else 0 end, 2)
$$;

revoke all on function public.juniorthon_skill(smallint, text, text, text) from public, anon, authenticated;

-- One application as the operations answer with it.
create function ops.juniorthon_application_json(p_application public.aikuthon_applications)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select jsonb_build_object(
    'member_id', m.id,
    'name', m.name,
    'generation', g.number,
    'school_year', p_application.school_year,
    'major', p_application.major,
    'study', p_application.study,
    'contests', p_application.contests,
    'skill', public.juniorthon_skill(p_application.school_year, p_application.major,
      p_application.study, p_application.contests),
    'applied_at', p_application.created_at)
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.id = p_application.member_id
$$;

-- A contest's teams, by number, each with its members in order.
create function ops.juniorthon_teams_json(p_aikuthon uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'number', t.number,
      'members', (select coalesce(jsonb_agg(jsonb_build_object('name', tm.name, 'member_id', tm.member_id)
                    order by tm.sort_order), '[]'::jsonb)
                  from public.aikuthon_team_members tm where tm.team_id = t.id))
    order by t.number), '[]'::jsonb)
  from public.aikuthon_teams t
  where t.aikuthon_id = p_aikuthon
$$;

-- Everything about a contest's applications and teams, for those who keep the page.
create function ops.juniorthon_json(p_aikuthon uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select jsonb_build_object(
    'aikuthon', jsonb_build_object('id', a.id, 'name', a.name),
    'count', (select count(*) from public.aikuthon_applications x where x.aikuthon_id = a.id),
    'applications', (select coalesce(jsonb_agg(ops.juniorthon_application_json(x)
                       order by public.juniorthon_skill(x.school_year, x.major, x.study, x.contests) desc,
                         x.created_at), '[]'::jsonb)
                     from public.aikuthon_applications x where x.aikuthon_id = a.id),
    'teams', ops.juniorthon_teams_json(a.id),
    'teams_revealed', a.teams_revealed_at is not null)
  from public.aikuthons a
  where a.id = p_aikuthon
$$;

/*
 * The teams a contest's applications make: by skill, the strongest with the weakest, the
 * next with the next, so that every pair adds up alike; when the number is odd, the one
 * in the middle joins the pair that adds up least. Ties, and the order of the teams, go
 * by a hash of the member and the contest, so the same applications give the same draft
 * and a team's number says nothing of its skill. Member ids, team by team.
 */
create function ops.juniorthon_draft(p_aikuthon uuid)
returns jsonb
language plpgsql
stable
set search_path to ''
as $$
declare
  ids uuid[];
  skills numeric[];
  sums numeric[] := '{}';
  teams jsonb := '[]';
  n integer;
  t integer;
  low integer;
  i integer;
begin
  select array_agg(x.member_id order by s.skill desc, md5(x.member_id::text || p_aikuthon::text)),
         array_agg(s.skill order by s.skill desc, md5(x.member_id::text || p_aikuthon::text))
    into ids, skills
  from public.aikuthon_applications x
  cross join lateral (select public.juniorthon_skill(x.school_year, x.major, x.study, x.contests) as skill) s
  where x.aikuthon_id = p_aikuthon;
  n := coalesce(cardinality(ids), 0);
  if n < 2 then
    perform ops.fail('OPS_INVALID_ARGS', '팀을 구성하려면 참가 신청자가 2명 이상이어야 합니다.');
  end if;
  t := n / 2;
  for i in 1 .. t loop
    teams := teams || jsonb_build_array(jsonb_build_array(ids[i], ids[n + 1 - i]));
    sums := array_append(sums, skills[i] + skills[n + 1 - i]);
  end loop;
  if n % 2 = 1 then
    select u.o into low from unnest(sums) with ordinality as u(s, o) order by u.s, u.o desc limit 1;
    teams := jsonb_set(teams, array[(low - 1)::text], (teams -> (low - 1)) || to_jsonb(ids[t + 1]));
  end if;
  return (select jsonb_agg(e order by md5(e::text || p_aikuthon::text)) from jsonb_array_elements(teams) e);
end;
$$;

-- The teams given: a JSON list of teams, each a list of members or one string of them split
-- by commas, or one string of teams split by "|" or new lines ("1: 홍길동, 김철수 | 2: …");
-- answered as a JSON list of lists of names.
create function ops.arg_teams(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path to ''
as $$
declare
  value jsonb := p_args -> 'teams';
  items jsonb;
  team jsonb;
  out jsonb := '[]';
  names jsonb;
begin
  if value is null or value = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(value) = 'string' then
    select coalesce(jsonb_agg(btrim(p)), '[]') into items
    from regexp_split_to_table(value #>> '{}', '\s*(\||\n)\s*') p where btrim(p) <> '';
  elsif jsonb_typeof(value) = 'array' then
    items := value;
  else
    perform ops.fail('OPS_INVALID_ARGS', 'teams는 팀마다 회원 이름 목록을 담은 목록으로 지정해 주세요. 예: "홍길동, 김철수 | 이영희, 박민수".');
  end if;
  for team in select * from jsonb_array_elements(items) loop
    if jsonb_typeof(team) = 'array' then
      select coalesce(jsonb_agg(btrim(x)), '[]') into names
      from jsonb_array_elements_text(team) x where btrim(x) <> '';
    else
      select coalesce(jsonb_agg(btrim(x)), '[]') into names
      from regexp_split_to_table(regexp_replace(team #>> '{}', '^\s*\d+\s*[:.)]\s*', ''), ',') x
      where btrim(x) <> '';
    end if;
    if names = '[]'::jsonb then
      perform ops.fail('OPS_INVALID_ARGS', '빈 팀이 있습니다. 팀마다 회원을 한 명 이상 지정해 주세요.');
    end if;
    out := out || jsonb_build_array(names);
  end loop;
  return out;
end;
$$;

-- A contest that takes applications on the site: a JUNIORTHON without a form of its own.
create function ops.juniorthon_of(p_ref text)
returns public.aikuthons
language plpgsql
stable
set search_path to ''
as $$
declare
  v public.aikuthons;
begin
  select * into v from public.aikuthons a where a.id = ops.resolve_aikuthon(p_ref);
  if v.kind <> 'juniorthon' then
    perform ops.fail('OPS_INVALID_ARGS', '참가 신청과 팀 구성은 JUNIORTHON에서만 사용합니다.');
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Operations.

-- A 주니어's own application: made, changed, or with withdraw taken back, while applications
-- are open. Leaving takes them off their team too.
create function ops.aikuthons_apply(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v public.aikuthons;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_withdraw boolean;
  v_had public.aikuthon_applications;
  v_row public.aikuthon_applications;
  v_year integer;
  v_major text;
  v_study text;
  v_contests text;
begin
  perform ops.require(p_actor, 'me:write');
  args := ops.args(p_args, 'aikuthon', 'school_year', 'major', 'study', 'contests', 'withdraw', 'dry_run');
  v := ops.juniorthon_of(ops.arg_text(args, 'aikuthon'));
  v_withdraw := coalesce(ops.arg_bool(args, 'withdraw'), false);
  if v.apply_url is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s은(는) 신청서 링크로 참가 신청을 받습니다: %s', v.name, v.apply_url));
  end if;
  if v.apply_opens_on is null or v.apply_closes_on is null
     or v_today < v.apply_opens_on or v_today > v.apply_closes_on then
    perform ops.fail('OPS_INVALID_ARGS', format('%s의 참가 신청 기간이 아닙니다.', v.name));
  end if;
  select * into v_had from public.aikuthon_applications x
  where x.aikuthon_id = v.id and x.member_id = p_actor;

  if v_withdraw then
    if v_had.id is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s에 참가 신청한 기록이 없습니다.', v.name));
    end if;
    perform ops.begin_write(p_actor, format('aikuthons.apply: %s 참가 신청 취소', v.name));
    delete from public.aikuthon_applications x where x.id = v_had.id;
    if exists (select 1 from public.aikuthon_team_members tm where tm.aikuthon_id = v.id and tm.member_id = p_actor) then
      delete from public.aikuthon_team_members tm where tm.aikuthon_id = v.id and tm.member_id = p_actor;
      perform ops.warn('배정되어 있던 팀에서도 제외되었습니다.');
    end if;
    return ops.finish_write(args, jsonb_build_object(
      'aikuthon', jsonb_build_object('id', v.id, 'name', v.name), 'application', null));
  end if;

  if (select public.grade_on(m, v.starts_on) from public.members m where m.id = p_actor)
     is distinct from 'junior' then
    perform ops.fail('OPS_FORBIDDEN', format('%s은(는) 대회 당일 주니어인 학회원만 신청할 수 있습니다.', v.name));
  end if;
  v_year := ops.arg_int(args, 'school_year');
  v_major := ops.arg_text(args, 'major');
  v_study := ops.arg_text(args, 'study');
  v_contests := ops.arg_text(args, 'contests');
  if v_year is null or v_year not between 1 and 4 then
    perform ops.fail('OPS_INVALID_ARGS', 'school_year에 학년을 1, 2, 3, 4(4학년 이상) 중 하나로 지정해 주세요.');
  end if;
  if v_major is null or v_major not in ('ai', 'other') then
    perform ops.fail('OPS_INVALID_ARGS', 'major에 전공을 ai(AI·컴퓨터 관련) 또는 other(그 외)로 지정해 주세요.');
  end if;
  if v_study is null or v_study not in ('none', 'course', 'project') then
    perform ops.fail('OPS_INVALID_ARGS', 'study에 딥러닝 공부 경험을 none(처음), course(수업·강의), project(프로젝트 경험) 중 하나로 지정해 주세요.');
  end if;
  if v_contests is null or v_contests not in ('none', 'one', 'many') then
    perform ops.fail('OPS_INVALID_ARGS', 'contests에 데이터톤·Kaggle 참가 경험을 none(없음), one(1회), many(2회 이상) 중 하나로 지정해 주세요.');
  end if;

  perform ops.begin_write(p_actor, format('aikuthons.apply: %s 참가 %s', v.name,
    case when v_had.id is null then '신청' else '신청 수정' end));
  insert into public.aikuthon_applications (aikuthon_id, member_id, school_year, major, study, contests)
  values (v.id, p_actor, v_year, v_major, v_study, v_contests)
  on conflict (aikuthon_id, member_id) do update
    set school_year = excluded.school_year, major = excluded.major, study = excluded.study,
        contests = excluded.contests, updated_at = now()
  returning * into v_row;
  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', jsonb_build_object('id', v.id, 'name', v.name),
    'application', ops.juniorthon_application_json(v_row)));
end;
$$;

-- A JUNIORTHON's applications and teams. Those who keep the page read them all and how
-- many applied; any other member, their own application and the teams once revealed.
create function ops.aikuthons_teams(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v public.aikuthons;
begin
  args := ops.args(p_args, 'aikuthon');
  if ops.actor_can(p_actor, 'aikuthons:write') then
    v := ops.juniorthon_of(ops.arg_text(args, 'aikuthon'));
    return ops.juniorthon_json(v.id);
  end if;
  perform ops.require(p_actor, 'me:read');
  v := ops.juniorthon_of(ops.arg_text(args, 'aikuthon'));
  return jsonb_build_object(
    'aikuthon', jsonb_build_object('id', v.id, 'name', v.name),
    'mine', (select ops.juniorthon_application_json(x) from public.aikuthon_applications x
             where x.aikuthon_id = v.id and x.member_id = p_actor),
    'teams', case when v.teams_revealed_at is null then '[]'::jsonb else ops.juniorthon_teams_json(v.id) end,
    'teams_revealed', v.teams_revealed_at is not null);
end;
$$;

-- A JUNIORTHON's teams, all at once: given (teams), made from the applications (draft), or
-- none (an empty teams). Applicants left out, and members who did not apply, are warned of.
create function ops.aikuthons_teams_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v public.aikuthons;
  v_draft boolean;
  v_given jsonb;
  v_refs jsonb;
  v_teams jsonb := '[]';
  v_team jsonb;
  v_ids uuid[];
  v_all uuid[] := '{}';
  v_ref text;
  v_member uuid;
  v_team_id uuid;
  v_names text;
  i integer;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'teams', 'draft', 'dry_run');
  v := ops.juniorthon_of(ops.arg_text(args, 'aikuthon'));
  v_draft := coalesce(ops.arg_bool(args, 'draft'), false);
  if v_draft = (args ? 'teams') then
    perform ops.fail('OPS_INVALID_ARGS',
      'teams(팀마다 회원 이름 목록)와 draft(신청자로 초안 구성) 중 하나를 지정해 주세요.');
  end if;

  if v_draft then
    v_teams := ops.juniorthon_draft(v.id);
  else
    v_given := ops.arg_teams(args);
    for v_refs in select * from jsonb_array_elements(v_given) loop
      v_ids := '{}';
      for v_ref in select * from jsonb_array_elements_text(v_refs) loop
        begin
          v_member := ops.resolve_member_ref(v_ref, null);
        exception when sqlstate 'P0002' then
          perform ops.fail('OPS_NOT_FOUND', format(
            '명단에서 %s을(를) 찾지 못했습니다. 팀에는 명단에 있는 학회원만 지정할 수 있습니다.', v_ref));
        end;
        if v_member = any (v_all) then
          perform ops.fail('OPS_INVALID_ARGS', format('%s이(가) 두 팀 이상에 들어 있습니다.',
            (select m.name from public.members m where m.id = v_member)));
        end if;
        v_all := array_append(v_all, v_member);
        v_ids := array_append(v_ids, v_member);
      end loop;
      v_teams := v_teams || jsonb_build_array(to_jsonb(v_ids));
    end loop;
  end if;

  perform ops.begin_write(p_actor, format('aikuthons.teams_set: %s 팀 %s개', v.name, jsonb_array_length(v_teams)));
  delete from public.aikuthon_teams t where t.aikuthon_id = v.id;
  i := 0;
  for v_team in select * from jsonb_array_elements(v_teams) loop
    i := i + 1;
    insert into public.aikuthon_teams (aikuthon_id, number) values (v.id, i) returning id into v_team_id;
    insert into public.aikuthon_team_members (team_id, aikuthon_id, member_id, sort_order)
    select v_team_id, v.id, u.id::uuid, u.o - 1
    from jsonb_array_elements_text(v_team) with ordinality as u(id, o);
  end loop;

  select string_agg(m.name, ', ' order by m.name) into v_names
  from public.aikuthon_team_members tm join public.members m on m.id = tm.member_id
  where tm.aikuthon_id = v.id
    and not exists (select 1 from public.aikuthon_applications x where x.aikuthon_id = v.id and x.member_id = tm.member_id);
  if v_names is not null then
    perform ops.warn(format('참가 신청하지 않은 학회원이 팀에 있습니다: %s', v_names));
  end if;
  if jsonb_array_length(v_teams) > 0 then
    select string_agg(m.name, ', ' order by m.name) into v_names
    from public.aikuthon_applications x join public.members m on m.id = x.member_id
    where x.aikuthon_id = v.id
      and not exists (select 1 from public.aikuthon_team_members tm where tm.aikuthon_id = v.id and tm.member_id = x.member_id);
    if v_names is not null then
      perform ops.warn(format('팀에 배정되지 않은 신청자가 있습니다: %s', v_names));
    end if;
  end if;
  return ops.finish_write(args, ops.juniorthon_json(v.id));
end;
$$;

-- Reveals a contest's task (part task, the default) or its teams (part teams); hide takes
-- it back.
create or replace function ops.aikuthons_reveal(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_id uuid;
  v_hide boolean;
  v_part text;
  v_name text;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'part', 'hide', 'dry_run');
  v_id := ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  v_hide := coalesce(ops.arg_bool(args, 'hide'), false);
  v_part := coalesce(ops.arg_text(args, 'part'), 'task');
  if v_part not in ('task', 'teams') then
    perform ops.fail('OPS_INVALID_ARGS', 'part에 task(주제) 또는 teams(팀)를 지정해 주세요.');
  end if;
  select a.name into v_name from public.aikuthons a where a.id = v_id;
  if v_part = 'teams' and not v_hide
     and not exists (select 1 from public.aikuthon_teams t where t.aikuthon_id = v_id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s에 공개할 팀이 없습니다. aikuthons_teams_set으로 먼저 팀을 구성해 주세요.', v_name));
  end if;
  perform ops.begin_write(p_actor, format('aikuthons.reveal: %s %s %s', v_name,
    case when v_part = 'teams' then '팀' else '주제' end, case when v_hide then '비공개' else '공개' end));
  if v_part = 'teams' then
    update public.aikuthons a
    set teams_revealed_at = case when v_hide then null else coalesce(a.teams_revealed_at, now()) end
    where a.id = v_id;
  else
    update public.aikuthons a
    set task_revealed_at = case when v_hide then null else coalesce(a.task_revealed_at, now()) end
    where a.id = v_id;
  end if;
  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', ops.aikuthon_json(v_id, true),
    'teams_revealed', (select a.teams_revealed_at is not null from public.aikuthons a where a.id = v_id)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: the helpers to no one, the operations to aiku_agent.

revoke all on function ops.juniorthon_application_json(public.aikuthon_applications) from public;
revoke all on function ops.juniorthon_teams_json(uuid) from public;
revoke all on function ops.juniorthon_json(uuid) from public;
revoke all on function ops.juniorthon_draft(uuid) from public;
revoke all on function ops.arg_teams(jsonb) from public;
revoke all on function ops.juniorthon_of(text) from public;
revoke all on function ops.aikuthons_apply(uuid, jsonb) from public;
revoke all on function ops.aikuthons_teams(uuid, jsonb) from public;
revoke all on function ops.aikuthons_teams_set(uuid, jsonb) from public;
grant execute on function ops.aikuthons_apply(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_teams(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_teams_set(uuid, jsonb) to aiku_agent;
