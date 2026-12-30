-- One English term for every position, grade and right, none of them used twice.
--
--   ops.terms() (kind, code, label) ──> what the aiku command and the MCP server take and answer
--        ├── position ── members of the roster by position: member_positions, recruitment_officers
--        ├── grade ───── members.grade
--        └── access ──── member_access.level, access.roots
--   project_members.role, point_rules.code ── 팀장 and 스터디장 are lead
--
-- Until now external, tech and president each meant a right and a position. The positions
-- are now said with what they are (president, vice_president, tech_lead, tech_member,
-- 대외협력 being relations), and the right 회장단 is presidency: its rows are renamed, also
-- in the change history, so that an older change can still be undone. Whoever leads is a
-- lead everywhere: of a department, a project or a study. 기획부 is stored and
-- shown by its full name, 기획집행부. What is stored and shown of a position stays Korean;
-- the answers have its code beside it.
--
-- No table is added. Who may read: everyone, through the operations' answers and refusals.
-- Nobody writes them: a new term is a migration.

create function ops.terms()
returns table (kind text, code text, label text)
language sql
immutable
set search_path to ''
as $$
  values
    ('position', 'president', '회장'), ('position', 'vice_president', '부회장'),
    ('position', 'planning_lead', '기획집행부장'), ('position', 'planning_member', '기획집행부원'),
    ('position', 'finance_lead', '재정총무부장'), ('position', 'finance_member', '재정총무부원'),
    ('position', 'relations_lead', '대외협력부장'), ('position', 'relations_member', '대외협력부원'),
    ('position', 'publicity_lead', '홍보전략부장'), ('position', 'publicity_member', '홍보전략부원'),
    ('position', 'tech_lead', '기술학술부장'), ('position', 'tech_member', '기술학술부원'),
    ('grade', 'junior', '주니어'), ('grade', 'senior', '시니어'),
    ('grade', 'active_ob', '활동 OB'), ('grade', 'ob', 'OB'),
    ('access', 'root', '루트'), ('access', 'presidency', '회장단'), ('access', 'tech', '기학부장'),
    ('access', 'recruiting', '리크루팅'), ('access', 'general', '일반'), ('access', 'external', '외부')
$$;

-- What a code is called, and the code of a position's title.
create function ops.term_label(p_kind text, p_code text)
returns text
language sql
immutable
set search_path to ''
as $$ select t.label from ops.terms() t where t.kind = p_kind and t.code = p_code $$;

create function ops.title_code(p_title text)
returns text
language sql
immutable
set search_path to ''
as $$ select t.code from ops.terms() t where t.kind = 'position' and t.label = p_title $$;
revoke all on function ops.terms(), ops.term_label(text, text), ops.title_code(text) from public;

create or replace function ops.position_title_codes()
returns jsonb
language sql
immutable
set search_path to ''
as $$ select jsonb_object_agg(t.code, t.label) from ops.terms() t where t.kind = 'position' $$;

-- ---------------------------------------------------------------------------
-- 기획부 is 기획집행부, by its full name
-- ---------------------------------------------------------------------------

alter table public.member_positions drop constraint member_positions_title_valid;
alter table public.recruitment_officers drop constraint recruitment_officers_title_check;
update public.member_positions set title = replace(title, '기획부', '기획집행부') where title like '기획부_';
update public.recruitment_officers set title = replace(title, '기획부', '기획집행부') where title like '기획부_';
alter table public.member_positions add constraint member_positions_title_valid check (title in (
  '회장', '부회장', '기획집행부장', '재정총무부장', '대외협력부장', '홍보전략부장', '기술학술부장',
  '기획집행부원', '재정총무부원', '대외협력부원', '홍보전략부원', '기술학술부원'));
alter table public.recruitment_officers add constraint recruitment_officers_title_check check (title in (
  '회장', '부회장', '기획집행부장', '재정총무부장', '대외협력부장', '홍보전략부장', '기술학술부장',
  '기획집행부원', '재정총무부원', '대외협력부원', '홍보전략부원', '기술학술부원'));

update public.admin_change_log l set
  old_row = case when l.old_row ->> 'title' like '기획부_' then l.old_row || jsonb_build_object('title', replace(l.old_row ->> 'title', '기획부', '기획집행부')) else l.old_row end,
  new_row = case when l.new_row ->> 'title' like '기획부_' then l.new_row || jsonb_build_object('title', replace(l.new_row ->> 'title', '기획부', '기획집행부')) else l.new_row end
where l.table_name in ('member_positions', 'recruitment_officers')
  and (l.old_row ->> 'title' like '기획부_' or l.new_row ->> 'title' like '기획부_');

-- ---------------------------------------------------------------------------
-- 팀장 is lead: of a project, of a study, as of a department
-- ---------------------------------------------------------------------------

alter table public.project_members drop constraint project_members_role_valid;
update public.project_members set role = 'lead' where role = 'leader';
alter table public.project_members add constraint project_members_role_valid check (role in ('lead', 'member'));

alter table public.point_events drop constraint point_events_rule_code_fkey;
update public.point_rules set code = 'study_lead' where code = 'study_leader';
update public.point_events set rule_code = 'study_lead' where rule_code = 'study_leader';
alter table public.point_events add constraint point_events_rule_code_fkey
  foreign key (rule_code) references public.point_rules (code) on delete restrict;

update public.admin_change_log l set
  old_row = case when l.old_row ->> 'role' = 'leader' then l.old_row || '{"role": "lead"}' else l.old_row end,
  new_row = case when l.new_row ->> 'role' = 'leader' then l.new_row || '{"role": "lead"}' else l.new_row end
where l.table_name = 'project_members' and 'leader' in (l.old_row ->> 'role', l.new_row ->> 'role');
update public.admin_change_log l set
  old_row = case when l.old_row ->> 'rule_code' = 'study_leader' then l.old_row || '{"rule_code": "study_lead"}' else l.old_row end,
  new_row = case when l.new_row ->> 'rule_code' = 'study_leader' then l.new_row || '{"rule_code": "study_lead"}' else l.new_row end
where l.table_name = 'point_events' and 'study_leader' in (l.old_row ->> 'rule_code', l.new_row ->> 'rule_code');

drop function ops.project_leaders_set(uuid, text[]);
create function ops.project_leads_set(p_project uuid, p_refs text[])
returns void
language plpgsql
set search_path to ''
as $$
declare
  v_ref text;
begin
  if coalesce(cardinality(p_refs), 0) = 0 then
    perform ops.fail('OPS_INVALID_ARGS', '팀장(leads)을 한 명 이상 입력해 주세요.');
  end if;
  foreach v_ref in array coalesce(p_refs, '{}') loop
    if not exists (select 1 from public.project_members pm
                   where pm.project_id = p_project and ops.project_person_is(pm, v_ref)) then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s은(는) 이 프로젝트의 참여자가 아닙니다. 팀장(leads)는 참여자 중에서 선택해 주세요.', v_ref));
    end if;
  end loop;
  update public.project_members pm
  set role = r.role
  from (select x.id, case when exists (select 1 from unnest(coalesce(p_refs, '{}')) as l(given)
                                        where ops.project_person_is(x, l.given))
                          then 'lead' else 'member' end as role
        from public.project_members x where x.project_id = p_project) r
  where pm.id = r.id and pm.role <> r.role;
end;
$$;
revoke all on function ops.project_leads_set(uuid, text[]) from public;

create or replace function ops.projects_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, 'season', 'title', 'one_line', 'markdown', 'github_url',
    'award_rank', 'members', 'guests', 'leads', 'tags', 'dry_run');
  v_season public.seasons;
  v_title text := ops.arg_text(args, 'title');
  v_link text := ops.project_link(args);
  v_rank smallint;
  v_tags text[];
  v_new_tags text[];
  v_guests text[];
  v_project uuid;
begin
  perform ops.require(p_actor, 'projects:write');
  if ops.arg_text(args, 'season') is null then
    perform ops.fail('OPS_INVALID_ARGS', '프로젝트의 시즌(season)을 지정해 주세요. 예: 26-1.');
  end if;
  v_season := ops.resolve_season(ops.arg_text(args, 'season'));
  if v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', '프로젝트 제목(title)을 지정해 주세요.');
  end if;
  if ops.arg_int(args, 'award_rank') is not null then
    -- A placing gives its members points.
    perform ops.require(p_actor, 'points:write');
    v_rank := ops.project_award(args, v_season.id, null);
  end if;
  if args ? 'tags' then
    v_tags := ops.resolve_tag_names(ops.arg_list(args, 'tags'));
    select array_agg(n) into v_new_tags from unnest(v_tags) as n
    where not exists (select 1 from public.tags t where t.name = n);
  end if;
  select array_agg(r.person_name order by r.place) filter (where r.on_roster) into v_guests
  from ops.resolve_people(ops.arg_list(args, 'members'), ops.arg_list(args, 'guests')) r;

  perform ops.begin_write(p_actor, format('projects.add: %s (%s)', v_title, v_season.name));
  insert into public.projects (season_id, title, one_line, markdown, github_url, award_rank)
  values (v_season.id, v_title, coalesce(btrim(args ->> 'one_line'), ''),
          coalesce(args ->> 'markdown', ''), v_link, v_rank)
  returning id into v_project;
  perform ops.project_people_add(v_project, ops.arg_list(args, 'members'), ops.arg_list(args, 'guests'));
  if args ? 'leads' then
    perform ops.project_leads_set(v_project, ops.arg_list(args, 'leads'));
  end if;
  if v_tags is not null then
    perform public.set_project_tags(v_project, v_tags);
  end if;

  return ops.finish_write(args, jsonb_build_object(
    'project', ops.project_json(v_project),
    'new_tags', to_jsonb(coalesce(v_new_tags, '{}')))
    || ops.guest_warnings(v_guests));
end;
$$;

create or replace function ops.projects_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, 'project', 'projects', 'season', 'title', 'one_line', 'markdown',
    'github_url', 'award_rank', 'members', 'guests', 'add_members', 'add_guests', 'remove_members',
    'leads', 'tags', 'add_tags', 'remove_tags', 'dry_run');
  v_ids uuid[] := ops.id_list(args, 'project', 'projects');
  one_only text[] := array['title', 'one_line', 'markdown', 'github_url', 'award_rank', 'members',
    'guests', 'add_members', 'add_guests', 'remove_members', 'leads'];
  v_season public.seasons;
  v_title text := ops.arg_text(args, 'title');
  v_link text := ops.project_link(args);
  v_rank smallint;
  v_project uuid;
  v_tags text[];
  v_add_tags text[];
  v_remove_tags text[];
  v_new_tags text[] := '{}';
  v_guests text[];
  v_skipped text[] := '{}';
  v_old_lead_ids uuid[];
  v_old_lead_names text[];
  ref text;
begin
  perform ops.require(p_actor, 'projects:write');
  if v_ids is null then
    perform ops.fail('OPS_INVALID_ARGS', 'project(프로젝트 id)나 projects(id 목록)를 지정해 주세요. projects_list에서 얻습니다.');
  end if;
  if (select count(*) from public.projects p where p.id = any (v_ids)) < cardinality(v_ids) then
    perform ops.fail('OPS_NOT_FOUND', '존재하지 않는 프로젝트 id가 있습니다. projects_list로 다시 확인해 주세요.');
  end if;
  if not (args ?| (one_only || array['season', 'tags', 'add_tags', 'remove_tags'])) then
    perform ops.fail('OPS_INVALID_ARGS', '변경할 항목을 지정해 주세요. 예: title, tags, add_members, award_rank.');
  end if;
  if cardinality(v_ids) > 1 and args ?| one_only then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '여러 프로젝트에는 season, tags, add_tags, remove_tags만 함께 변경할 수 있습니다. %s은(는) 프로젝트 하나씩(project) 변경해 주세요.',
      (select string_agg(k, ', ') from unnest(one_only) as k where args ? k)));
  end if;
  if args ?| array['members', 'guests'] and args ?| array['add_members', 'add_guests', 'remove_members'] then
    perform ops.fail('OPS_INVALID_ARGS',
      '참여자를 통째로 바꾸기(members, guests)와 더하고 빼기(add_members, add_guests, remove_members)는 함께 쓰지 않습니다.');
  end if;
  if args ? 'tags' and args ?| array['add_tags', 'remove_tags'] then
    perform ops.fail('OPS_INVALID_ARGS', '태그를 통째로 바꾸기(tags)와 더하고 빼기(add_tags, remove_tags)는 함께 쓰지 않습니다.');
  end if;
  if args ? 'title' and v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', '프로젝트 제목은 비울 수 없습니다.');
  end if;
  if args ? 'season' then
    if ops.arg_text(args, 'season') is null then
      perform ops.fail('OPS_INVALID_ARGS', '프로젝트의 시즌은 비울 수 없습니다. 옮길 시즌을 지정해 주세요. 예: 26-1.');
    end if;
    v_season := ops.resolve_season(ops.arg_text(args, 'season'));
  end if;
  -- A placing counts as its members' points: changing it, or moving an awarded
  -- project to another season, needs points:write.
  if args ? 'award_rank'
     or (args ? 'season' and exists (select 1 from public.projects p
                                     where p.id = any (v_ids) and p.award_rank is not null)) then
    perform ops.require(p_actor, 'points:write');
  end if;
  if args ? 'award_rank' then
    v_rank := ops.project_award(args,
      coalesce(v_season.id, (select p.season_id from public.projects p where p.id = v_ids[1])), v_ids[1]);
  elsif v_season.id is not null and exists (
      select 1 from public.projects p join public.projects x
        on x.season_id = v_season.id and x.award_rank = p.award_rank and x.id <> all (v_ids)
      where p.id = any (v_ids)) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '옮길 시즌 %s에 같은 등수의 프로젝트가 이미 있습니다. award_rank를 먼저 정리해 주세요.', v_season.name));
  end if;
  if args ? 'tags' then
    v_tags := ops.resolve_tag_names(ops.arg_list(args, 'tags'));
    v_new_tags := v_tags;
  end if;
  if args ? 'add_tags' then
    v_add_tags := ops.resolve_tag_names(ops.arg_list(args, 'add_tags'));
    v_new_tags := v_add_tags;
  end if;
  if args ? 'remove_tags' then
    foreach ref in array coalesce(ops.arg_list(args, 'remove_tags'), '{}') loop
      v_remove_tags := array_append(v_remove_tags, (ops.resolve_tag(ref)).name);
    end loop;
  end if;
  select coalesce(array_agg(n), '{}') into v_new_tags from unnest(v_new_tags) as n
  where not exists (select 1 from public.tags t where t.name = n);
  -- The people are resolved before anything is written, so a name not found stops it here.
  if args ?| array['members', 'guests'] then
    select array_agg(r.person_name order by r.place) filter (where r.on_roster) into v_guests
    from ops.resolve_people(ops.arg_list(args, 'members'), ops.arg_list(args, 'guests')) r;
  elsif args ?| array['add_members', 'add_guests'] then
    select array_agg(r.person_name order by r.place) filter (where r.on_roster) into v_guests
    from ops.resolve_people(ops.arg_list(args, 'add_members'), ops.arg_list(args, 'add_guests')) r;
  end if;

  perform ops.begin_write(p_actor, format('projects.update: 프로젝트 %s개 (%s)', cardinality(v_ids),
    (select string_agg(k, ', ') from jsonb_object_keys(args) as k where k <> 'dry_run' and k not in ('project', 'projects'))));
  foreach v_project in array v_ids loop
    update public.projects p set
      season_id = coalesce(v_season.id, p.season_id),
      title = coalesce(v_title, p.title),
      one_line = case when args ? 'one_line' then coalesce(btrim(args ->> 'one_line'), '') else p.one_line end,
      markdown = case when args ? 'markdown' then coalesce(args ->> 'markdown', '') else p.markdown end,
      github_url = case when args ? 'github_url' then v_link else p.github_url end,
      award_rank = case when args ? 'award_rank' then v_rank else p.award_rank end
    where p.id = v_project
      and (p.season_id, p.title, p.one_line, p.markdown, p.github_url, p.award_rank) is distinct from (
        coalesce(v_season.id, p.season_id),
        coalesce(v_title, p.title),
        case when args ? 'one_line' then coalesce(btrim(args ->> 'one_line'), '') else p.one_line end,
        case when args ? 'markdown' then coalesce(args ->> 'markdown', '') else p.markdown end,
        case when args ? 'github_url' then v_link else p.github_url end,
        case when args ? 'award_rank' then v_rank else p.award_rank end);

    if args ?| array['members', 'guests'] then
      -- Replace: the people as given; those who led and stay still lead.
      select array_agg(pm.member_id) filter (where pm.member_id is not null), array_agg(pm.name)
        into v_old_lead_ids, v_old_lead_names
      from public.project_members pm where pm.project_id = v_project and pm.role = 'lead';
      delete from public.project_members pm where pm.project_id = v_project;
      perform ops.project_people_add(v_project, ops.arg_list(args, 'members'), ops.arg_list(args, 'guests'));
      update public.project_members pm set role = 'lead'
      where pm.project_id = v_project
        and (pm.member_id = any (coalesce(v_old_lead_ids, '{}'))
          or pm.name = any (coalesce(v_old_lead_names, '{}')));
    end if;
    if args ? 'remove_members' then
      perform ops.project_people_remove(v_project, ops.arg_list(args, 'remove_members'));
    end if;
    if args ?| array['add_members', 'add_guests'] then
      v_skipped := v_skipped || coalesce(ops.project_people_add(v_project, ops.arg_list(args, 'add_members'),
        ops.arg_list(args, 'add_guests')), '{}');
    end if;
    if args ? 'leads' then
      perform ops.project_leads_set(v_project, ops.arg_list(args, 'leads'));
    end if;

    if args ?| array['tags', 'add_tags', 'remove_tags'] then
      v_tags := case when args ? 'tags' then ops.resolve_tag_names(ops.arg_list(args, 'tags'))
        else (select coalesce(array_agg(n order by o), '{}')
              from unnest(ops.project_tag_names(v_project) || coalesce(v_add_tags, '{}')) with ordinality as u(n, o)
              where n <> all (coalesce(v_remove_tags, '{}'))) end;
      v_tags := ops.resolve_tag_names(v_tags);
      if v_tags is distinct from ops.project_tag_names(v_project) then
        perform public.set_project_tags(v_project, v_tags);
      end if;
    end if;
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(v_ids),
    'projects', (select jsonb_agg(ops.project_json(u.id) order by u.o)
                 from unnest(v_ids) with ordinality as u(id, o)),
    'new_tags', to_jsonb(v_new_tags))
    || case when cardinality(v_skipped) > 0 then jsonb_build_object('already_in', to_jsonb(v_skipped))
       else '{}'::jsonb end
    || ops.guest_warnings(v_guests));
end;
$$;

-- ---------------------------------------------------------------------------
-- 회장단 is presidency
-- ---------------------------------------------------------------------------

alter table public.member_access drop constraint member_access_level_check;
update public.member_access set level = 'presidency' where level = 'president';
alter table public.member_access add constraint member_access_level_check
  check (level in ('external', 'general', 'recruiting', 'tech', 'presidency'));

update public.admin_change_log l set
  old_row = case when l.old_row ->> 'level' = 'president' then l.old_row || '{"level": "presidency"}' else l.old_row end,
  new_row = case when l.new_row ->> 'level' = 'president' then l.new_row || '{"level": "presidency"}' else l.new_row end
where l.table_name = 'member_access' and 'president' in (l.old_row ->> 'level', l.new_row ->> 'level');

create or replace function public.access_levels()
returns text[]
language sql
immutable
set search_path to ''
as $$ select array['root', 'presidency', 'tech', 'recruiting', 'general', 'external'] $$;

create or replace function ops.title_level(p_title text)
returns text
language sql
immutable
set search_path to ''
as $$
  select case when p_title in ('회장', '부회장') then 'presidency' when p_title = '기술학술부장' then 'tech' end
$$;

create or replace function ops.actor_can(p_actor uuid, p_capability text)
returns boolean
language plpgsql
stable
set search_path to ''
as $$
declare
  level text := public.member_access_level(p_actor);
  area text := split_part(coalesce(p_capability, ''), ':', 1);
  action text := split_part(coalesce(p_capability, ''), ':', 2);
begin
  if level is null or coalesce(p_capability, '') !~ '^[a-z][a-z0-9_]*:(read|write)$' then
    return false;
  end if;
  return case level
    when 'root' then true
    when 'presidency' then area <> 'roots' or action = 'read'
    when 'tech' then area <> 'roots'
      and not (area = any (ops.personal_areas()))
      and (action = 'read' or not (area = any (ops.roster_areas())))
    when 'external' then false
    else area = 'me' or (action = 'read' and area = any (ops.public_areas()))
      or (level = 'recruiting' and area in ('recruitments', 'recruiting'))
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- The answers name a position by its code too
-- ---------------------------------------------------------------------------

create or replace function ops.generation_positions(p_generation uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', p.title, 'code', ops.title_code(p.title), 'member', ops.member_brief(p.member_id))
      order by array_position(ops.position_titles(), p.title), m.name), '[]'::jsonb)
  from public.member_positions p
  join public.members m on m.id = p.member_id
  where p.generation_id = p_generation
$$;

create or replace function ops.round_officers(p_round uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', o.title, 'code', ops.title_code(o.title), 'member', ops.member_brief(o.member_id))
      order by array_position(ops.position_titles(), o.title), m.name), '[]'::jsonb)
  from public.recruitment_officers o
  join public.members m on m.id = o.member_id
  where o.recruitment_id = p_round
$$;

create or replace function ops.members_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  member uuid;
begin
  perform ops.require(p_actor, 'members:read');
  args := ops.args(p_args, 'member', 'generation');
  member := ops.resolve_member_ref(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
  return ops.member_brief(member) || jsonb_build_object(
    'grade_pinned', (select m.grade_pinned from public.members m where m.id = member),
    'ob', ops.is_ob((select m.grade from public.members m where m.id = member)),
    'positions', (
      select coalesce(jsonb_agg(jsonb_build_object('generation', g.name, 'title', p.title,
          'code', ops.title_code(p.title))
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

create or replace function ops.access_json(p_level text, p_all boolean)
returns jsonb
language sql
stable
set search_path to ''
as $$
  with office as materialized (
    select public.generation_in_office() as number
  ), leveled as materialized (
    select m.id, m.name, g.number, l.level
    from public.member_levels(array(select x.id from public.members x)) l
    join public.members m on m.id = l.member_id
    join public.generations g on g.id = m.generation_id
  ), titled as materialized (
    select o.member_id, jsonb_agg(o.title order by array_position(ops.position_titles(), o.title)) as titles,
      jsonb_agg(ops.title_code(o.title) order by array_position(ops.position_titles(), o.title)) as codes
    from public.generation_officers() o, office where o.generation_number = office.number group by 1
  )
  select jsonb_build_object(
    'generation', (select number || '기' from office),
    'next_generation', (select t.number || '기' from public.generation_terms() t, office where t.number = office.number + 1),
    -- The day the rights of a term pass to the next generation.
    'handover_on', (select t.starts_on from public.generation_terms() t, office where t.number = office.number + 1),
    'counts', (select jsonb_object_agg(k.level, (select count(*) from leveled l where l.level = k.level))
      from unnest(public.access_levels()) as k (level)),
    'count', (select count(*) from leveled l
      where p_all or l.level = p_level or (p_level is null and l.level not in ('general', 'external'))),
    'members', (select coalesce(jsonb_agg(ops.member_brief(l.id) || jsonb_build_object(
          'level', l.level,
          -- Theirs from handover_on, given beforehand.
          'next_level', (select a.level from public.member_access a
            where a.member_id = l.id and a.generation_number = office.number + 1),
          'titles', coalesce((select t.titles from titled t where t.member_id = l.id), '[]'),
          'title_codes', coalesce((select t.codes from titled t where t.member_id = l.id), '[]'))
        order by array_position(public.access_levels(), l.level), l.number desc, l.name), '[]')
      from leveled l, office
      where p_all or l.level = p_level or (p_level is null and l.level not in ('general', 'external'))))
$$;

create or replace function ops.access_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_level text;
begin
  perform ops.require(p_actor, 'access:read');
  args := ops.args(p_args, 'level', 'all');
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level is not null and not (v_level = any (public.access_levels())) then
    perform ops.fail('OPS_INVALID_ARGS',
      format('level에 %s 중 하나를 지정해 주세요.', array_to_string(public.access_levels(), ', ')));
  end if;
  if v_level is not null and coalesce(ops.arg_bool(args, 'all'), false) then
    perform ops.fail('OPS_INVALID_ARGS', 'level과 all은 함께 지정할 수 없습니다.');
  end if;
  return ops.access_json(v_level, coalesce(ops.arg_bool(args, 'all'), false));
end;
$$;
