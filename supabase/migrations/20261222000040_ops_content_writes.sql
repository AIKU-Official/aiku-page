-- Writes for session talks, projects and tags through the ops schema, so an
-- officer manages them from the aiku command or an MCP client in one line.
--
--   activity_sessions ── run_id ──> program_runs ──< program_run_tracks >── tags   (a run's tracks)
--     └──< session_talks (track_tag_id >── tags)
--            ├──< session_talk_speakers >── members      (or a plain name: guests)
--            ├──< session_talk_files                     (PDFs in R2; never written here)
--            └──< session_reviews                        (members' reviews; personal)
--   seasons ──< projects
--                ├──< project_members >── members        (or a plain name: guests)
--                └──< project_tags >── tags ──< aikuthon_tags
--
--   talks.list (sessions:read)       talks.add / talks.update / talks.remove (sessions:write)
--   projects.add / projects.update / projects.remove                        (projects:write)
--   tags.list (tags:read)            tags.rename / tags.merge / tags.remove   (tags:write)
--
-- Each write runs between ops.begin_write and ops.finish_write
-- (20261222000010_ops_writes.sql): every row it changes, cascades included, is
-- logged in its batch, so history.undo takes the whole command back, and
-- dry_run answers with the plan and keeps nothing.
--
-- People: speakers and participants are roster members (`speakers`, `members`:
-- names as "이찬" or "이찬(7)", or ids). People who are not on the roster
-- (another society's participants, members who withdrew) are kept as plain
-- names only when given apart, as `guests`, so a mistyped member is refused
-- instead of being saved as a stranger. A guest whose name a roster member
-- also has is kept, with a warning in the answer.
--
-- Files: these operations neither upload nor write file keys; slides and
-- pictures are uploaded on the site. Removing a talk or a project that has
-- files needs `force`: its file rows (and keys) go with it, and the nightly
-- storage GC (scripts/storage-gc.ts) then deletes the objects nothing
-- references, so history.undo restores the rows but brings the files back
-- only before that run.
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent
-- executes the operations granted at the end of this file and nothing else; the
-- helpers are granted to no one. sessions, projects and tags are public areas
-- (20261221000030_access_levels.sql): every member reads them, and root,
-- president and tech write them. Two writes also touch personal records and
-- need their area as well: removing talks that have reviews (reviews:write) and
-- setting, changing or removing an awarded project, which counts as points
-- (points:write). Neither is open to tech.
--
-- Also: set_project_tags and set_aikuthon_tags clear away tags nothing uses;
-- they now spare a run's named tracks too, which program_run_tracks holds with
-- ON DELETE RESTRICT (a new run's tracks have no talks yet).

-- ---------------------------------------------------------------------------
-- Tag clean-up spares tracks.

create or replace function public.set_project_tags(p_project_id uuid, p_names text[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.tags (name)
  select distinct btrim(n) from unnest(p_names) as n where btrim(n) <> ''
  on conflict (name) do nothing;

  delete from public.project_tags where project_id = p_project_id;
  insert into public.project_tags (project_id, tag_id, sort_order)
  select p_project_id, tg.id, min(u.ord)
  from unnest(p_names) with ordinality as u(name, ord)
  join public.tags tg on tg.name = btrim(u.name)
  group by tg.id;

  -- Tags nothing uses any more go; a track, named or given, is a use too.
  delete from public.tags tg
  where not exists (select 1 from public.project_tags x where x.tag_id = tg.id)
    and not exists (select 1 from public.aikuthon_tags x where x.tag_id = tg.id)
    and not exists (select 1 from public.session_talks x where x.track_tag_id = tg.id)
    and not exists (select 1 from public.program_run_tracks x where x.tag_id = tg.id);
end;
$$;

create or replace function public.set_aikuthon_tags(p_aikuthon_id uuid, p_names text[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.tags (name)
  select distinct btrim(n) from unnest(p_names) as n where btrim(n) <> ''
  on conflict (name) do nothing;

  delete from public.aikuthon_tags where aikuthon_id = p_aikuthon_id;
  insert into public.aikuthon_tags (aikuthon_id, tag_id, sort_order)
  select p_aikuthon_id, tg.id, min(u.ord)
  from unnest(p_names) with ordinality as u(name, ord)
  join public.tags tg on tg.name = btrim(u.name)
  group by tg.id;

  -- Tags nothing uses any more go; a track, named or given, is a use too.
  delete from public.tags tg
  where not exists (select 1 from public.project_tags x where x.tag_id = tg.id)
    and not exists (select 1 from public.aikuthon_tags x where x.tag_id = tg.id)
    and not exists (select 1 from public.session_talks x where x.track_tag_id = tg.id)
    and not exists (select 1 from public.program_run_tracks x where x.tag_id = tg.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers. Not granted to anyone; the operations call them as their owner.

-- Ids given as one (p_one) or as a list (p_many); null when neither is given.
create function ops.id_list(p_args jsonb, p_one text, p_many text)
returns uuid[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  items text[];
  bad text;
begin
  if p_args ? p_one and p_args ? p_many then
    perform ops.fail('OPS_INVALID_ARGS', format('%s와 %s 중 하나만 주세요.', p_one, p_many));
  end if;
  items := case when p_args ? p_one then array[ops.arg_text(p_args, p_one)]
                else ops.arg_list(p_args, p_many) end;
  items := array_remove(items, null);
  if items is null or cardinality(items) = 0 then
    return null;
  end if;
  select string_agg(i, ', ') into bad from unnest(items) as i
  where i !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  if bad is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 id(uuid)를 넣어 주세요: %s.', p_many, bad));
  end if;
  -- Without repeats, in the order given.
  return (select array_agg(d.id order by d.first_seen)
          from (select i::uuid as id, min(o) as first_seen
                from unnest(items) with ordinality as u(i, o) group by i::uuid) d);
end;
$$;

-- A program session by id, or by season, kind and number; refused unless its
-- program has talks. The season is the day's season or the run's (a Momentum
-- run is named by its break, 26-겨울).
create function ops.talk_session(p_args jsonb)
returns public.activity_sessions
language plpgsql
stable
set search_path = ''
as $$
declare
  v_id uuid := ops.arg_uuid(p_args, 'session');
  v_kind text;
  v_number integer;
  v_season public.seasons;
  matches uuid[];
  found public.activity_sessions;
begin
  if v_id is null then
    v_kind := ops.resolve_kind(ops.arg_text(p_args, 'kind'));
    v_number := ops.arg_int(p_args, 'number');
    if v_kind is null or v_number is null then
      perform ops.fail('OPS_INVALID_ARGS',
        'session(id), 또는 season·kind·number로 회차를 알려 주세요. 예: season 26-2, kind 세미나, number 12.');
    end if;
    v_season := ops.resolve_season(ops.arg_text(p_args, 'season'));
    select array_agg(distinct s.id) into matches
    from public.activity_sessions s
    left join public.program_runs r on r.id = s.run_id
    where s.kind = v_kind and s.number = v_number
      and (s.season_id = v_season.id or r.season_id = v_season.id);
    if matches is null then
      perform ops.fail('OPS_NOT_FOUND', format(
        '%s 시즌에 그 회차가 없습니다. sessions_list로 확인해 보세요.', v_season.name));
    end if;
    if cardinality(matches) > 1 then
      perform ops.fail('OPS_AMBIGUOUS', format(
        '그 회차가 %s개입니다. sessions_list에서 id를 골라 session으로 알려 주세요.', cardinality(matches)));
    end if;
    v_id := matches[1];
  end if;
  select * into found from public.activity_sessions s where s.id = v_id;
  if found.id is null then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 일정이 없습니다. sessions_list로 확인해 보세요.');
  end if;
  if not (select k.has_talks from public.session_kinds k where k.code = found.kind) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s 일정에는 발표가 없습니다. 세미나, 모멘텀, DeepIntoDeep 회차를 골라 주세요.',
      (select k.label from public.session_kinds k where k.code = found.kind)));
  end if;
  return found;
end;
$$;

-- The tracks a session's run names, as the answers list them.
create function ops.run_tracks_label(p_run uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select string_agg(t.name || coalesce(' (' || t.abbreviation || ')', ''), ', ' order by rt.sort_order, t.name)
  from public.program_run_tracks rt
  join public.tags t on t.id = rt.tag_id
  where rt.run_id = p_run
$$;

-- The track a talk of this session goes in, by the tag's name or abbreviation
-- (any case) or id. Required where the run names tracks, refused where it does
-- not, as the site and check_run_tracks hold it.
create function ops.resolve_track(p_session public.activity_sessions, p_ref text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := nullif(btrim(coalesce(p_ref, '')), '');
  tracks text := ops.run_tracks_label(p_session.run_id);
  v_tag uuid;
begin
  if tracks is null then
    if ref is not null then
      perform ops.fail('OPS_INVALID_ARGS', '이 회차에는 트랙이 없습니다. track을 빼 주세요.');
    end if;
    return null;
  end if;
  if ref is null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '이 회차는 트랙별로 발표합니다. track에 다음 중 하나를 주세요: %s.', tracks));
  end if;
  select rt.tag_id into v_tag
  from public.program_run_tracks rt
  join public.tags t on t.id = rt.tag_id
  where rt.run_id = p_session.run_id
    and (lower(t.name) = lower(ref) or lower(t.abbreviation) = lower(ref) or t.id::text = lower(ref));
  if v_tag is null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s은(는) 이 회차의 트랙이 아닙니다. 다음 중 하나를 주세요: %s.', ref, tracks));
  end if;
  return v_tag;
end;
$$;

-- A member reference, or null when it names no single member (then it may be a
-- plain name). Used to find a person already on a project.
create function ops.member_or_null(p_ref text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  return ops.resolve_member_ref(p_ref, null);
exception when sqlstate 'P0002' or sqlstate 'P0003' or sqlstate '22023' then
  return null;
end;
$$;

/*
 * The people of a talk or project, in the order given: roster members first
 * (`members`, each resolved like ops.resolve_member_ref, and refused when not
 * found), then plain names (`guests`). on_roster marks a guest whose name a
 * roster member has, for a warning. Refuses a name twice.
 */
create function ops.resolve_people(p_members text[], p_guests text[])
returns table (person uuid, person_name text, on_roster boolean, place integer)
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text;
  v_id uuid;
  ids uuid[] := '{}';
  names text[] := '{}';
  flags boolean[] := '{}';
  twice text;
begin
  foreach ref in array coalesce(p_members, '{}') loop
    begin
      v_id := ops.resolve_member_ref(ref, null);
    exception when sqlstate 'P0002' then
      perform ops.fail('OPS_NOT_FOUND', format(
        '명단에서 %s을(를) 찾지 못했습니다. members_find로 찾아보고, 명단에 없는 사람(다른 동아리 참가자, 탈회한 사람)이면 guests에 이름으로 넣어 주세요.',
        ref));
    end;
    if v_id = any (ids) then
      continue;
    end if;
    ids := array_append(ids, v_id);
    names := array_append(names, (select m.name from public.members m where m.id = v_id));
    flags := array_append(flags, false);
  end loop;
  foreach ref in array coalesce(p_guests, '{}') loop
    ref := btrim(ref);
    if ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform ops.fail('OPS_INVALID_ARGS', 'guests에는 id가 아니라 이름을 적어 주세요. 회원이면 members(speakers)에 넣습니다.');
    end if;
    ids := array_append(ids, null::uuid);
    names := array_append(names, ref);
    flags := array_append(flags, exists (select 1 from public.members m where m.name = ref));
  end loop;
  select string_agg(d.n, ', ') into twice
  from (select n from unnest(names) as n group by n having count(*) > 1) d;
  if twice is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '같은 이름이 두 번 들어 있습니다: %s. 한 발표나 프로젝트에는 한 이름을 한 번만 적을 수 있습니다.', twice));
  end if;
  return query
    select u.id, u.n, u.f, u.o::integer
    from unnest(ids, names, flags) with ordinality as u(id, n, f, o);
end;
$$;

-- The warning for guests who share a name with a roster member, as an object
-- to add to an answer ({} when there is none).
create function ops.guest_warnings(p_names text[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when cardinality(coalesce(p_names, '{}')) = 0 then '{}'::jsonb
    else jsonb_build_object('warnings', jsonb_build_array(format(
      '명단에 같은 이름의 회원이 있는데 guests로 넣었습니다: %s. 그 회원이 맞다면 회원으로 다시 넣어 주세요.',
      array_to_string(p_names, ', ')))) end
$$;

-- A talk's keywords: a list, without repeats, within the site's limits.
-- Mirrors TALK_LIMITS in src/lib/studio/session-page.ts; change both together.
create function ops.talk_keywords(p_args jsonb, p_key text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  items text[] := ops.arg_list(p_args, p_key);
  kept text[];
begin
  if items is null then
    return case when p_args ? p_key then '{}'::text[] end;
  end if;
  select array_agg(k order by first_seen) into kept
  from (select k, min(o) as first_seen from unnest(items) with ordinality as u(k, o) group by k) d;
  if exists (select 1 from unnest(kept) as k where char_length(k) > 40) then
    perform ops.fail('OPS_INVALID_ARGS', '키워드는 하나에 40자까지 넣을 수 있습니다.');
  end if;
  if cardinality(kept) > 8 then
    perform ops.fail('OPS_INVALID_ARGS', '키워드는 8개까지 넣을 수 있습니다.');
  end if;
  return kept;
end;
$$;

-- A talk's title, within the site's limit (TALK_LIMITS.title).
create function ops.talk_title(p_args jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := btrim(coalesce(p_args ->> 'title', ''));
begin
  if char_length(value) > 200 then
    perform ops.fail('OPS_INVALID_ARGS', '발표 제목은 200자까지 넣을 수 있습니다.');
  end if;
  return value;
end;
$$;

-- One session as the talk answers show it.
create function ops.talk_session_json(p_session uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'season', coalesce(rs.name, se.name),
    'kind', s.kind,
    'kind_label', k.label,
    'number', s.number,
    'held_on', s.held_on,
    'tracks', (select jsonb_agg(t.name order by rt.sort_order, t.name)
               from public.program_run_tracks rt join public.tags t on t.id = rt.tag_id
               where rt.run_id = s.run_id))
  from public.activity_sessions s
  join public.session_kinds k on k.code = s.kind
  join public.seasons se on se.id = s.season_id
  left join public.program_runs r on r.id = s.run_id
  left join public.seasons rs on rs.id = r.season_id
  where s.id = p_session
$$;

-- One talk as the answers show it.
create function ops.talk_json(p_talk uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'keywords', to_jsonb(t.keywords),
    'track', tg.name,
    'speakers', (select coalesce(jsonb_agg(jsonb_build_object('name', sp.name, 'member_id', sp.member_id)
                   order by sp.sort_order, sp.name), '[]')
                 from public.session_talk_speakers sp where sp.talk_id = t.id),
    'files', (select count(*) from public.session_talk_files f where f.talk_id = t.id))
  from public.session_talks t
  left join public.tags tg on tg.id = t.track_tag_id
  where t.id = p_talk
$$;

-- The files a project holds keys to, as the storage GC counts them
-- (referencedPaths and storageKeyPattern in scripts/storage-gc.ts).
create function ops.project_files(p_project uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select (p.presentation_path is not null)::integer
       + coalesce(cardinality(p.image_paths), 0)
       + regexp_count(p.markdown, '(?:projects|members|talks)/[^\s)>"'']+')
  from public.projects p
  where p.id = p_project
$$;

-- One project as the answers show it (projects.get without the long text).
create function ops.project_json(p_project uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'title', p.title, 'one_line', p.one_line, 'season', s.name,
    'award_rank', p.award_rank, 'github_url', p.github_url,
    'markdown_chars', char_length(p.markdown),
    'files', ops.project_files(p.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', pm.name, 'role', pm.role,
                  'member_id', pm.member_id) order by pm.sort_order, pm.name), '[]')
                from public.project_members pm where pm.project_id = p.id),
    'tags', (select coalesce(jsonb_agg(t.name order by pt.sort_order, t.name), '[]')
             from public.project_tags pt join public.tags t on t.id = pt.tag_id
             where pt.project_id = p.id))
  from public.projects p
  join public.seasons s on s.id = p.season_id
  where p.id = p_project
$$;

-- A project's link: http(s) or nothing.
create function ops.project_link(p_args jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, 'github_url');
begin
  if value is not null and value !~* '^https?://' then
    perform ops.fail('OPS_INVALID_ARGS', 'github_url은 https://로 시작하는 주소로 주세요. 지우려면 빈 글("")을 주세요.');
  end if;
  return value;
end;
$$;

-- A placing (1, 2, 3) free in the season, or null.
create function ops.project_award(p_args jsonb, p_season uuid, p_project uuid)
returns smallint
language plpgsql
stable
set search_path = ''
as $$
declare
  value integer := ops.arg_int(p_args, 'award_rank');
  holder text;
begin
  if value is null then
    return null;
  end if;
  if value not between 1 and 3 then
    perform ops.fail('OPS_INVALID_ARGS', 'award_rank는 1, 2, 3 중 하나로 주세요. 지우려면 null을 주세요.');
  end if;
  select p.title into holder from public.projects p
  where p.season_id = p_season and p.award_rank = value and p.id is distinct from p_project;
  if holder is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '그 시즌의 %s등은 이미 「%s」입니다. 그 프로젝트의 award_rank를 먼저 바꿔 주세요.', value, holder));
  end if;
  return value;
end;
$$;

-- A tag by id, exact name, or name or abbreviation in any case.
create function ops.resolve_tag(p_ref text)
returns public.tags
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := btrim(coalesce(p_ref, ''));
  found public.tags;
  matches uuid[];
begin
  if ref = '' then
    perform ops.fail('OPS_INVALID_ARGS', '태그 이름을 알려 주세요.');
  end if;
  select * into found from public.tags t where t.name = ref or t.id::text = lower(ref);
  if found.id is not null then
    return found;
  end if;
  select array_agg(t.id) into matches from public.tags t
  where lower(t.name) = lower(ref) or lower(t.abbreviation) = lower(ref);
  if matches is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s 태그가 없습니다. tags_list로 이름을 확인해 주세요.', ref));
  end if;
  if cardinality(matches) > 1 then
    perform ops.fail('OPS_AMBIGUOUS', format(
      '%s에 맞는 태그가 %s개입니다. tags_list에서 정확한 이름을 골라 주세요.', ref, cardinality(matches)));
  end if;
  select * into found from public.tags t where t.id = matches[1];
  return found;
end;
$$;

-- Tag names as stored: a name matching an existing tag in any case, or its
-- abbreviation, becomes that tag's name; anything else is a new tag. No repeats.
create function ops.resolve_tag_names(p_names text[])
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(r.resolved order by r.first_seen), '{}')
  from (
    select x.resolved, min(x.o) as first_seen
    from (
      select coalesce(
               (select t.name from public.tags t where t.name = btrim(u.n)),
               (select t.name from public.tags t
                where lower(t.name) = lower(btrim(u.n)) or lower(t.abbreviation) = lower(btrim(u.n))
                order by lower(t.name) = lower(btrim(u.n)) desc, t.name
                limit 1),
               btrim(u.n)) as resolved,
             u.o
      from unnest(p_names) with ordinality as u(n, o)
      where btrim(u.n) <> ''
    ) x
    group by x.resolved
  ) r
$$;

-- A project's tag names, in order.
create function ops.project_tag_names(p_project uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(t.name order by pt.sort_order, t.name), '{}')
  from public.project_tags pt join public.tags t on t.id = pt.tag_id
  where pt.project_id = p_project
$$;

-- Whether a project's person is the one a reference names: the member it
-- resolves to, or the same plain name.
create function ops.project_person_is(p_row public.project_members, p_ref text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_row.name = btrim(p_ref)
      or (p_row.member_id is not null and p_row.member_id = ops.member_or_null(p_ref))
$$;

-- Adds people to a project after those it has, as participants. Answers the
-- names it skipped because they were there already.
create function ops.project_people_add(p_project uuid, p_members text[], p_guests text[])
returns text[]
language plpgsql
set search_path = ''
as $$
declare
  ids uuid[];
  names text[];
  skipped text[];
  v_next integer;
begin
  select array_agg(r.person order by r.place), array_agg(r.person_name order by r.place)
    into ids, names
  from ops.resolve_people(p_members, p_guests) r;
  select array_agg(u.n order by u.o) into skipped
  from unnest(ids, names) with ordinality as u(id, n, o)
  where exists (select 1 from public.project_members pm
                where pm.project_id = p_project and (pm.name = u.n or pm.member_id = u.id));
  select coalesce(max(pm.sort_order), -1) + 1 into v_next
  from public.project_members pm where pm.project_id = p_project;
  insert into public.project_members (project_id, member_id, name, role, sort_order)
  select p_project, u.id, u.n, 'member', v_next + (row_number() over (order by u.o))::integer - 1
  from unnest(ids, names) with ordinality as u(id, n, o)
  where u.n <> all (coalesce(skipped, '{}'));
  return skipped;
end;
$$;

-- Removes the people the references name from a project; refuses a reference
-- that names nobody on it.
create function ops.project_people_remove(p_project uuid, p_refs text[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  ref text;
  matched uuid[];
begin
  foreach ref in array coalesce(p_refs, '{}') loop
    select array_agg(pm.id) into matched from public.project_members pm
    where pm.project_id = p_project and ops.project_person_is(pm, ref);
    if matched is null then
      perform ops.fail('OPS_NOT_FOUND', format('프로젝트에 %s이(가) 없습니다. projects_get으로 참여자를 확인해 주세요.', ref));
    end if;
    delete from public.project_members pm where pm.id = any (matched);
  end loop;
end;
$$;

-- Makes exactly the people the references name a project's leaders.
create function ops.project_leaders_set(p_project uuid, p_refs text[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_ref text;
begin
  foreach v_ref in array coalesce(p_refs, '{}') loop
    if not exists (select 1 from public.project_members pm
                   where pm.project_id = p_project and ops.project_person_is(pm, v_ref)) then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s은(는) 이 프로젝트의 참여자가 아닙니다. 리더(leaders)는 참여자 중에서 골라 주세요.', v_ref));
    end if;
  end loop;
  update public.project_members pm
  set role = r.role
  from (select x.id, case when exists (select 1 from unnest(coalesce(p_refs, '{}')) as l(given)
                                        where ops.project_person_is(x, l.given))
                          then 'leader' else 'member' end as role
        from public.project_members x where x.project_id = p_project) r
  where pm.id = r.id and pm.role <> r.role;
end;
$$;

revoke all on function ops.id_list(jsonb, text, text) from public;
revoke all on function ops.talk_session(jsonb) from public;
revoke all on function ops.run_tracks_label(uuid) from public;
revoke all on function ops.resolve_track(public.activity_sessions, text) from public;
revoke all on function ops.member_or_null(text) from public;
revoke all on function ops.resolve_people(text[], text[]) from public;
revoke all on function ops.guest_warnings(text[]) from public;
revoke all on function ops.talk_keywords(jsonb, text) from public;
revoke all on function ops.talk_title(jsonb) from public;
revoke all on function ops.talk_session_json(uuid) from public;
revoke all on function ops.talk_json(uuid) from public;
revoke all on function ops.project_files(uuid) from public;
revoke all on function ops.project_json(uuid) from public;
revoke all on function ops.project_link(jsonb) from public;
revoke all on function ops.project_award(jsonb, uuid, uuid) from public;
revoke all on function ops.resolve_tag(text) from public;
revoke all on function ops.resolve_tag_names(text[]) from public;
revoke all on function ops.project_tag_names(uuid) from public;
revoke all on function ops.project_person_is(public.project_members, text) from public;
revoke all on function ops.project_people_add(uuid, text[], text[]) from public;
revoke all on function ops.project_people_remove(uuid, text[]) from public;
revoke all on function ops.project_leaders_set(uuid, text[]) from public;

-- ---------------------------------------------------------------------------
-- Talks.

/*
 * talks.list (sessions:read): the talks of one session (session id, or season,
 * kind and number), or of every session of a kind in a season (no number),
 * with their ids for talks.update and talks.remove.
 */
create function ops.talks_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_sessions uuid[];
  v_season public.seasons;
  v_kind text;
  with_reviews boolean;
begin
  perform ops.require(p_actor, 'sessions:read');
  args := ops.args(p_args, 'session', 'season', 'kind', 'number');
  if args ?| array['session', 'number'] then
    v_sessions := array[(ops.talk_session(args)).id];
  else
    v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
    if v_kind is null then
      perform ops.fail('OPS_INVALID_ARGS', 'kind(예: 세미나)를 알려 주세요. 한 회차만 보려면 number도 줍니다.');
    end if;
    if not (select k.has_talks from public.session_kinds k where k.code = v_kind) then
      perform ops.fail('OPS_INVALID_ARGS', '그 일정에는 발표가 없습니다. 세미나, 모멘텀, DeepIntoDeep 중에서 골라 주세요.');
    end if;
    v_season := ops.resolve_season(ops.arg_text(args, 'season'));
    select array_agg(s.id order by s.number, s.held_on) into v_sessions
    from public.activity_sessions s
    left join public.program_runs r on r.id = s.run_id
    where s.kind = v_kind and (s.season_id = v_season.id or r.season_id = v_season.id);
  end if;
  -- Reviews are personal: only their count, and only for those who may read them.
  with_reviews := ops.actor_can(p_actor, 'reviews:read');
  return jsonb_build_object('sessions', (
    select coalesce(jsonb_agg(ops.talk_session_json(u.id) || jsonb_build_object('talks', (
        select coalesce(jsonb_agg(ops.talk_json(t.id) || case when with_reviews then jsonb_build_object(
                 'reviews', (select count(*) from public.session_reviews r where r.talk_id = t.id))
               else '{}'::jsonb end order by t.sort_order), '[]')
        from public.session_talks t where t.session_id = u.id))
      order by u.o), '[]')
    from unnest(coalesce(v_sessions, '{}')) with ordinality as u(id, o)));
end;
$$;

/*
 * talks.add (sessions:write): adds a talk to a session, after its last one,
 * given by `speakers` (members) and `guests` (plain names), with an optional
 * title and keywords, in a `track` where the run has tracks. With `each`, one
 * talk per person instead, for them to fill in on the site.
 */
create function ops.talks_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'session', 'season', 'kind', 'number', 'speakers', 'guests',
    'each', 'title', 'keywords', 'track', 'dry_run');
  v_session public.activity_sessions;
  v_track uuid;
  v_title text := ops.talk_title(args);
  v_keywords text[] := coalesce(ops.talk_keywords(args, 'keywords'), '{}');
  v_each boolean := coalesce(ops.arg_bool(args, 'each'), false);
  v_ids uuid[];
  v_names text[];
  v_guests text[];
  v_next integer;
  v_talk uuid;
  v_talks uuid[] := '{}';
  i integer;
begin
  perform ops.require(p_actor, 'sessions:write');
  v_session := ops.talk_session(args);
  v_track := ops.resolve_track(v_session, ops.arg_text(args, 'track'));
  select array_agg(r.person order by r.place), array_agg(r.person_name order by r.place),
         array_agg(r.person_name order by r.place) filter (where r.on_roster)
    into v_ids, v_names, v_guests
  from ops.resolve_people(ops.arg_list(args, 'speakers'), ops.arg_list(args, 'guests')) r;
  if v_names is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '발표자를 speakers(회원 이름 목록)로 알려 주세요. 명단에 없는 사람은 guests에 이름으로 넣습니다.');
  end if;
  if v_each and (v_title <> '' or cardinality(v_keywords) > 0) then
    perform ops.fail('OPS_INVALID_ARGS',
      'each로 한 사람에 하나씩 만들 때는 title과 keywords를 주지 않습니다. 발표자가 사이트에서 채우거나, 만든 뒤 talks_update로 하나씩 채워 주세요.');
  end if;

  perform ops.begin_write(p_actor, format('talks.add: %s 시즌 %s %s회 발표 %s개',
    (ops.talk_session_json(v_session.id) ->> 'season'),
    (select k.label from public.session_kinds k where k.code = v_session.kind), v_session.number,
    case when v_each then cardinality(v_names) else 1 end));
  select coalesce(max(t.sort_order), -1) + 1 into v_next
  from public.session_talks t where t.session_id = v_session.id;
  if v_each then
    for i in 1 .. cardinality(v_names) loop
      insert into public.session_talks (session_id, track_tag_id, sort_order)
      values (v_session.id, v_track, v_next + i - 1)
      returning id into v_talk;
      insert into public.session_talk_speakers (talk_id, member_id, name, sort_order)
      values (v_talk, v_ids[i], v_names[i], 0);
      v_talks := array_append(v_talks, v_talk);
    end loop;
  else
    insert into public.session_talks (session_id, track_tag_id, title, keywords, sort_order)
    values (v_session.id, v_track, v_title, v_keywords, v_next)
    returning id into v_talk;
    insert into public.session_talk_speakers (talk_id, member_id, name, sort_order)
    select v_talk, u.id, u.n, u.o - 1
    from unnest(v_ids, v_names) with ordinality as u(id, n, o);
    v_talks := array[v_talk];
  end if;
  -- The deferred track check, now, so that a preview or an error says so here.
  perform public.check_run_tracks(v_session.run_id);

  return ops.finish_write(args, jsonb_build_object(
    'session', ops.talk_session_json(v_session.id),
    'count', cardinality(v_talks),
    'talks', (select jsonb_agg(ops.talk_json(u.id) order by u.o)
              from unnest(v_talks) with ordinality as u(id, o)))
    || ops.guest_warnings(v_guests));
end;
$$;

/*
 * talks.update (sessions:write): changes one talk (`talk`) or several (`talks`):
 * keywords and track for any number; title and the speakers (`speakers` and
 * `guests` together replace them) for one talk at a time.
 */
create function ops.talks_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'talk', 'talks', 'title', 'keywords', 'track', 'speakers',
    'guests', 'dry_run');
  v_ids uuid[] := ops.id_list(args, 'talk', 'talks');
  v_title text := ops.talk_title(args);
  v_keywords text[] := ops.talk_keywords(args, 'keywords');
  v_people boolean := args ?| array['speakers', 'guests'];
  v_talk uuid;
  v_session public.activity_sessions;
  v_track uuid;
  v_runs uuid[] := '{}';
  v_run uuid;
  v_ids_people uuid[];
  v_names text[];
  v_guests text[];
begin
  perform ops.require(p_actor, 'sessions:write');
  if v_ids is null then
    perform ops.fail('OPS_INVALID_ARGS', 'talk(발표 id)나 talks(id 목록)를 주세요. talks_list에서 얻습니다.');
  end if;
  if (select count(*) from public.session_talks t where t.id = any (v_ids)) < cardinality(v_ids) then
    perform ops.fail('OPS_NOT_FOUND', '없는 발표 id가 있습니다. talks_list로 다시 확인해 주세요.');
  end if;
  if not (args ?| array['title', 'keywords', 'track', 'speakers', 'guests']) then
    perform ops.fail('OPS_INVALID_ARGS', '바꿀 것을 알려 주세요: title, keywords, track, speakers, guests.');
  end if;
  if cardinality(v_ids) > 1 and (args ? 'title' or v_people) then
    perform ops.fail('OPS_INVALID_ARGS', '제목과 발표자는 발표 하나씩(talk) 바꿔 주세요. 여러 발표에는 keywords와 track만 함께 바꿀 수 있습니다.');
  end if;
  if v_people then
    select array_agg(r.person order by r.place), array_agg(r.person_name order by r.place),
           array_agg(r.person_name order by r.place) filter (where r.on_roster)
      into v_ids_people, v_names, v_guests
    from ops.resolve_people(ops.arg_list(args, 'speakers'), ops.arg_list(args, 'guests')) r;
    if v_names is null then
      perform ops.fail('OPS_INVALID_ARGS', '발표자를 비울 수는 없습니다. 발표를 지우려면 talks_remove를 쓰세요.');
    end if;
  end if;

  perform ops.begin_write(p_actor, format('talks.update: 발표 %s개 (%s)', cardinality(v_ids),
    (select string_agg(k, ', ') from unnest(array['title', 'keywords', 'track', 'speakers', 'guests']) as k
     where args ? k)));
  foreach v_talk in array v_ids loop
    select s.* into v_session from public.activity_sessions s
    join public.session_talks t on t.session_id = s.id where t.id = v_talk;
    v_track := case when args ? 'track' then ops.resolve_track(v_session, ops.arg_text(args, 'track')) end;
    update public.session_talks t set
      title = case when args ? 'title' then v_title else t.title end,
      keywords = coalesce(v_keywords, t.keywords),
      track_tag_id = case when args ? 'track' then v_track else t.track_tag_id end
    where t.id = v_talk
      and (t.title, t.keywords, t.track_tag_id) is distinct from (
        case when args ? 'title' then v_title else t.title end,
        coalesce(v_keywords, t.keywords),
        case when args ? 'track' then v_track else t.track_tag_id end);
    if v_people then
      delete from public.session_talk_speakers sp where sp.talk_id = v_talk;
      insert into public.session_talk_speakers (talk_id, member_id, name, sort_order)
      select v_talk, u.id, u.n, u.o - 1
      from unnest(v_ids_people, v_names) with ordinality as u(id, n, o);
    end if;
    if v_session.run_id is not null and not v_session.run_id = any (v_runs) then
      v_runs := array_append(v_runs, v_session.run_id);
    end if;
  end loop;
  foreach v_run in array v_runs loop
    perform public.check_run_tracks(v_run);
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(v_ids),
    'talks', (select jsonb_agg(ops.talk_json(u.id) order by u.o)
              from unnest(v_ids) with ordinality as u(id, o)))
    || ops.guest_warnings(v_guests));
end;
$$;

/*
 * talks.remove (sessions:write): deletes talks with their speakers. A talk that
 * has slides or reviews goes only with `force`, and one with reviews only for
 * an actor who may change reviews; see the header on files.
 */
create function ops.talks_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'talk', 'talks', 'force', 'dry_run');
  v_ids uuid[] := ops.id_list(args, 'talk', 'talks');
  v_files integer;
  v_reviews integer;
  v_removed jsonb;
begin
  perform ops.require(p_actor, 'sessions:write');
  if v_ids is null then
    perform ops.fail('OPS_INVALID_ARGS', 'talks에 지울 발표 id를 주세요. talks_list에서 얻습니다.');
  end if;
  if (select count(*) from public.session_talks t where t.id = any (v_ids)) < cardinality(v_ids) then
    perform ops.fail('OPS_NOT_FOUND', '없는 발표 id가 있습니다. talks_list로 다시 확인해 주세요.');
  end if;
  select count(*) into v_files from public.session_talk_files f where f.talk_id = any (v_ids);
  select count(*) into v_reviews from public.session_reviews r where r.talk_id = any (v_ids);
  if (v_files > 0 or v_reviews > 0) and not coalesce(ops.arg_bool(args, 'force'), false) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '지울 발표에 발표자료 %s개와 리뷰 %s개가 딸려 있어 함께 지워집니다. 정말 지우려면 force를 true로 주세요. 발표자료 파일은 다음 밤 저장소 정리 때 지워지므로, history_undo로 되돌려도 그 뒤에는 파일이 돌아오지 않습니다.',
      v_files, v_reviews));
  end if;
  if v_reviews > 0 then
    -- Reviews are members' own records: tech may not delete them.
    perform ops.require(p_actor, 'reviews:write');
  end if;
  select jsonb_agg(ops.talk_json(u.id) || jsonb_build_object('session', ops.talk_session_json(t.session_id))
           order by u.o)
    into v_removed
  from unnest(v_ids) with ordinality as u(id, o)
  join public.session_talks t on t.id = u.id;

  perform ops.begin_write(p_actor, format('talks.remove: 발표 %s개', cardinality(v_ids)));
  delete from public.session_talks t where t.id = any (v_ids);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(v_ids),
    'files_removed', v_files,
    'reviews_removed', v_reviews,
    'talks', v_removed));
end;
$$;

-- ---------------------------------------------------------------------------
-- Projects.

/*
 * projects.add (projects:write): a project in a season with its title,
 * one-line summary, description (Markdown), link, participants (`members`,
 * `guests`, with `leaders` among them), tags and placing (`award_rank`, which
 * also needs points:write). Slides and pictures are added on the site.
 */
create function ops.projects_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'season', 'title', 'one_line', 'markdown', 'github_url',
    'award_rank', 'members', 'guests', 'leaders', 'tags', 'dry_run');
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
    perform ops.fail('OPS_INVALID_ARGS', '프로젝트의 시즌(season)을 알려 주세요. 예: 26-1.');
  end if;
  v_season := ops.resolve_season(ops.arg_text(args, 'season'));
  if v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', '프로젝트 제목(title)을 알려 주세요.');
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
  if args ? 'leaders' then
    perform ops.project_leaders_set(v_project, ops.arg_list(args, 'leaders'));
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

/*
 * projects.update (projects:write): changes one project (`project`) or several
 * (`projects`). For several: season, tags, add_tags, remove_tags. For one, also
 * title, one_line, markdown, github_url, award_rank (null takes it away; needs
 * points:write), the participants (`members` and `guests` together replace
 * them; add_members, add_guests and remove_members edit them) and `leaders`
 * (exactly these lead). `tags` replaces the tags; add_tags and remove_tags edit them.
 */
create function ops.projects_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'project', 'projects', 'season', 'title', 'one_line', 'markdown',
    'github_url', 'award_rank', 'members', 'guests', 'add_members', 'add_guests', 'remove_members',
    'leaders', 'tags', 'add_tags', 'remove_tags', 'dry_run');
  v_ids uuid[] := ops.id_list(args, 'project', 'projects');
  one_only text[] := array['title', 'one_line', 'markdown', 'github_url', 'award_rank', 'members',
    'guests', 'add_members', 'add_guests', 'remove_members', 'leaders'];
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
  v_old_leader_ids uuid[];
  v_old_leader_names text[];
  ref text;
begin
  perform ops.require(p_actor, 'projects:write');
  if v_ids is null then
    perform ops.fail('OPS_INVALID_ARGS', 'project(프로젝트 id)나 projects(id 목록)를 주세요. projects_list에서 얻습니다.');
  end if;
  if (select count(*) from public.projects p where p.id = any (v_ids)) < cardinality(v_ids) then
    perform ops.fail('OPS_NOT_FOUND', '없는 프로젝트 id가 있습니다. projects_list로 다시 확인해 주세요.');
  end if;
  if not (args ?| (one_only || array['season', 'tags', 'add_tags', 'remove_tags'])) then
    perform ops.fail('OPS_INVALID_ARGS', '바꿀 것을 알려 주세요. 예: title, tags, add_members, award_rank.');
  end if;
  if cardinality(v_ids) > 1 and args ?| one_only then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '여러 프로젝트에는 season, tags, add_tags, remove_tags만 함께 바꿀 수 있습니다. %s은(는) 프로젝트 하나씩(project) 바꿔 주세요.',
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
      perform ops.fail('OPS_INVALID_ARGS', '프로젝트의 시즌은 비울 수 없습니다. 옮길 시즌을 주세요. 예: 26-1.');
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
        into v_old_leader_ids, v_old_leader_names
      from public.project_members pm where pm.project_id = v_project and pm.role = 'leader';
      delete from public.project_members pm where pm.project_id = v_project;
      perform ops.project_people_add(v_project, ops.arg_list(args, 'members'), ops.arg_list(args, 'guests'));
      update public.project_members pm set role = 'leader'
      where pm.project_id = v_project
        and (pm.member_id = any (coalesce(v_old_leader_ids, '{}'))
          or pm.name = any (coalesce(v_old_leader_names, '{}')));
    end if;
    if args ? 'remove_members' then
      perform ops.project_people_remove(v_project, ops.arg_list(args, 'remove_members'));
    end if;
    if args ?| array['add_members', 'add_guests'] then
      v_skipped := v_skipped || coalesce(ops.project_people_add(v_project, ops.arg_list(args, 'add_members'),
        ops.arg_list(args, 'add_guests')), '{}');
    end if;
    if args ? 'leaders' then
      perform ops.project_leaders_set(v_project, ops.arg_list(args, 'leaders'));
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

/*
 * projects.remove (projects:write): deletes projects with their participants
 * and tag links. One with slides or pictures goes only with `force` (see the
 * header on files); an awarded one only for an actor who may change points.
 */
create function ops.projects_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'project', 'projects', 'force', 'dry_run');
  v_ids uuid[] := ops.id_list(args, 'project', 'projects');
  v_files integer;
  v_removed jsonb;
begin
  perform ops.require(p_actor, 'projects:write');
  if v_ids is null then
    perform ops.fail('OPS_INVALID_ARGS', 'projects에 지울 프로젝트 id를 주세요. projects_list에서 얻습니다.');
  end if;
  if (select count(*) from public.projects p where p.id = any (v_ids)) < cardinality(v_ids) then
    perform ops.fail('OPS_NOT_FOUND', '없는 프로젝트 id가 있습니다. projects_list로 다시 확인해 주세요.');
  end if;
  select coalesce(sum(ops.project_files(i)), 0) into v_files from unnest(v_ids) as i;
  if v_files > 0 and not coalesce(ops.arg_bool(args, 'force'), false) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '지울 프로젝트에 발표자료·사진 파일 %s개가 딸려 있습니다. 정말 지우려면 force를 true로 주세요. 파일은 다음 밤 저장소 정리 때 지워지므로, history_undo로 되돌려도 그 뒤에는 파일이 돌아오지 않습니다.',
      v_files));
  end if;
  if exists (select 1 from public.projects p where p.id = any (v_ids) and p.award_rank is not null) then
    -- A placing counts as its members' points.
    perform ops.require(p_actor, 'points:write');
  end if;
  select jsonb_agg(ops.project_json(u.id) order by u.o) into v_removed
  from unnest(v_ids) with ordinality as u(id, o);

  perform ops.begin_write(p_actor, format('projects.remove: %s',
    (select string_agg(p.title, ', ') from public.projects p where p.id = any (v_ids))));
  delete from public.projects p where p.id = any (v_ids);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(v_ids),
    'files_removed', v_files,
    'projects', v_removed));
end;
$$;

-- ---------------------------------------------------------------------------
-- Tags.

-- tags.list (tags:read): the field tags, with how often each is used.
create function ops.tags_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  query text;
  unused boolean;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'tags:read');
  args := ops.args(p_args, 'query', 'unused');
  query := ops.arg_text(args, 'query');
  unused := coalesce(ops.arg_bool(args, 'unused'), false);
  select coalesce(jsonb_agg(to_jsonb(c) order by c.name), '[]') into v_rows
  from (
    select t.id, t.name, t.abbreviation,
      (select count(*) from public.project_tags x where x.tag_id = t.id) as projects,
      (select count(*) from public.aikuthon_tags x where x.tag_id = t.id) as aikuthons,
      (select count(*) from public.program_run_tracks x where x.tag_id = t.id) as tracks,
      (select count(*) from public.session_talks x where x.track_tag_id = t.id) as talks
    from public.tags t
    where query is null
       or t.name ilike '%' || replace(replace(replace(query, '\', '\\'), '%', '\%'), '_', '\_') || '%'
       or lower(t.abbreviation) = lower(query)
  ) c
  where not unused or c.projects + c.aikuthons + c.tracks + c.talks = 0;
  return jsonb_build_object('count', jsonb_array_length(v_rows), 'tags', v_rows);
end;
$$;

-- tags.rename (tags:write): a tag's name and/or abbreviation ("" takes the
-- abbreviation away). A name another tag has is refused: that is tags.merge.
create function ops.tags_rename(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'tag', 'name', 'abbreviation', 'dry_run');
  v_tag public.tags;
  v_name text := ops.arg_text(args, 'name');
  v_abbreviation text := ops.arg_text(args, 'abbreviation');
begin
  perform ops.require(p_actor, 'tags:write');
  v_tag := ops.resolve_tag(ops.arg_text(args, 'tag'));
  if not (args ?| array['name', 'abbreviation']) then
    perform ops.fail('OPS_INVALID_ARGS', '새 이름(name)이나 줄임말(abbreviation)을 주세요.');
  end if;
  if args ? 'name' and v_name is null then
    perform ops.fail('OPS_INVALID_ARGS', '태그 이름은 비울 수 없습니다. 지우려면 tags_remove를 쓰세요.');
  end if;
  if exists (select 1 from public.tags t where t.name = v_name and t.id <> v_tag.id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s 태그가 이미 있습니다. 둘을 하나로 합치려면 tags_merge를 쓰세요.', v_name));
  end if;
  if exists (select 1 from public.tags t where t.abbreviation = v_abbreviation and t.id <> v_tag.id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '줄임말 %s은(는) 이미 %s 태그가 씁니다.', v_abbreviation,
      (select t.name from public.tags t where t.abbreviation = v_abbreviation)));
  end if;

  perform ops.begin_write(p_actor, format('tags.rename: %s → %s', v_tag.name, coalesce(v_name, v_tag.name)));
  update public.tags t set
    name = coalesce(v_name, t.name),
    abbreviation = case when args ? 'abbreviation' then v_abbreviation else t.abbreviation end
  where t.id = v_tag.id
    and (t.name, t.abbreviation) is distinct from (coalesce(v_name, t.name),
      case when args ? 'abbreviation' then v_abbreviation else t.abbreviation end);

  return ops.finish_write(args, jsonb_build_object(
    'before', jsonb_build_object('name', v_tag.name, 'abbreviation', v_tag.abbreviation),
    'tag', (select jsonb_build_object('id', t.id, 'name', t.name, 'abbreviation', t.abbreviation)
            from public.tags t where t.id = v_tag.id)));
end;
$$;

/*
 * tags.merge (tags:write): moves every use of the `tags` (projects, AIKUTHONs,
 * a run's tracks and its talks) to the tag `into`, made if there is none, and
 * deletes them. The target keeps its abbreviation, or takes the one a merged
 * tag had when only one had one.
 */
create function ops.tags_merge(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'tags', 'into', 'dry_run');
  v_into text := ops.arg_text(args, 'into');
  v_target public.tags;
  v_created boolean := false;
  v_sources uuid[];
  v_source_names text[];
  v_abbreviation text;
  v_runs uuid[];
  v_run uuid;
  ref text;
  moved jsonb;
begin
  perform ops.require(p_actor, 'tags:write');
  if v_into is null then
    perform ops.fail('OPS_INVALID_ARGS', 'into에 합칠 태그 이름을 주세요.');
  end if;
  foreach ref in array coalesce(ops.arg_list(args, 'tags'), '{}') loop
    v_sources := array_append(v_sources, (ops.resolve_tag(ref)).id);
  end loop;
  if v_sources is null then
    perform ops.fail('OPS_INVALID_ARGS', 'tags에 합쳐 없앨 태그 목록을 주세요.');
  end if;
  begin
    v_target := ops.resolve_tag(v_into);
  exception when sqlstate 'P0002' then
    v_created := true;
  end;
  select array_agg(distinct s) into v_sources from unnest(v_sources) as s
  where v_target.id is null or s <> v_target.id;
  if v_sources is null then
    perform ops.fail('OPS_INVALID_ARGS', '합칠 태그가 into와 같습니다. 다른 태그를 tags에 주세요.');
  end if;
  select array_agg(t.name order by t.name) into v_source_names from public.tags t where t.id = any (v_sources);
  select array_agg(distinct rt.run_id) into v_runs from public.program_run_tracks rt where rt.tag_id = any (v_sources);
  if (select count(t.abbreviation) from public.tags t where t.id = any (v_sources)) = 1 then
    select t.abbreviation into v_abbreviation from public.tags t
    where t.id = any (v_sources) and t.abbreviation is not null;
  end if;
  moved := jsonb_build_object(
    'projects', (select count(distinct x.project_id) from public.project_tags x where x.tag_id = any (v_sources)),
    'aikuthons', (select count(distinct x.aikuthon_id) from public.aikuthon_tags x where x.tag_id = any (v_sources)),
    'tracks', (select count(distinct x.run_id) from public.program_run_tracks x where x.tag_id = any (v_sources)),
    'talks', (select count(*) from public.session_talks x where x.track_tag_id = any (v_sources)));

  perform ops.begin_write(p_actor, format('tags.merge: %s → %s', array_to_string(v_source_names, ', '),
    coalesce(v_target.name, btrim(v_into))));
  if v_created then
    insert into public.tags (name) values (btrim(v_into)) returning * into v_target;
  end if;

  insert into public.project_tags (project_id, tag_id, sort_order)
  select x.project_id, v_target.id, min(x.sort_order)
  from public.project_tags x where x.tag_id = any (v_sources) group by x.project_id
  on conflict (project_id, tag_id) do nothing;
  insert into public.aikuthon_tags (aikuthon_id, tag_id, sort_order)
  select x.aikuthon_id, v_target.id, min(x.sort_order)
  from public.aikuthon_tags x where x.tag_id = any (v_sources) group by x.aikuthon_id
  on conflict (aikuthon_id, tag_id) do nothing;
  insert into public.program_run_tracks (run_id, tag_id, sort_order)
  select x.run_id, v_target.id, min(x.sort_order)
  from public.program_run_tracks x where x.tag_id = any (v_sources) group by x.run_id
  on conflict (run_id, tag_id) do nothing;
  update public.session_talks x set track_tag_id = v_target.id where x.track_tag_id = any (v_sources);
  delete from public.project_tags x where x.tag_id = any (v_sources);
  delete from public.aikuthon_tags x where x.tag_id = any (v_sources);
  delete from public.program_run_tracks x where x.tag_id = any (v_sources);
  delete from public.tags t where t.id = any (v_sources);
  if v_target.abbreviation is null and v_abbreviation is not null then
    update public.tags t set abbreviation = v_abbreviation where t.id = v_target.id;
  end if;
  foreach v_run in array coalesce(v_runs, '{}') loop
    perform public.check_run_tracks(v_run);
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'merged', to_jsonb(v_source_names),
    'into', (select jsonb_build_object('id', t.id, 'name', t.name, 'abbreviation', t.abbreviation)
             from public.tags t where t.id = v_target.id),
    'created', v_created,
    'moved', moved));
end;
$$;

/*
 * tags.remove (tags:write): deletes tags. One that projects or AIKUTHONs use
 * goes only with `force` (the links go with it); a track is never removed here,
 * as its talks need one: merge it into another track instead.
 */
create function ops.tags_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'tags', 'force', 'dry_run');
  v_ids uuid[];
  ref text;
  tracks text;
  used text;
  v_removed jsonb;
begin
  perform ops.require(p_actor, 'tags:write');
  foreach ref in array coalesce(ops.arg_list(args, 'tags'), '{}') loop
    v_ids := array_append(v_ids, (ops.resolve_tag(ref)).id);
  end loop;
  if v_ids is null then
    perform ops.fail('OPS_INVALID_ARGS', 'tags에 지울 태그 목록을 주세요.');
  end if;
  select string_agg(t.name, ', ') into tracks from public.tags t
  where t.id = any (v_ids)
    and (exists (select 1 from public.program_run_tracks x where x.tag_id = t.id)
      or exists (select 1 from public.session_talks x where x.track_tag_id = t.id));
  if tracks is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '발표 트랙으로 쓰이는 태그는 지울 수 없습니다: %s. tags_merge로 다른 트랙에 합쳐 주세요.', tracks));
  end if;
  select jsonb_agg(jsonb_build_object('name', t.name,
           'projects', (select count(*) from public.project_tags x where x.tag_id = t.id),
           'aikuthons', (select count(*) from public.aikuthon_tags x where x.tag_id = t.id)) order by t.name),
         string_agg(t.name, ', ') filter (where
           exists (select 1 from public.project_tags x where x.tag_id = t.id)
           or exists (select 1 from public.aikuthon_tags x where x.tag_id = t.id))
    into v_removed, used
  from public.tags t where t.id = any (v_ids);
  if used is not null and not coalesce(ops.arg_bool(args, 'force'), false) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '아직 쓰이는 태그입니다: %s. 연결까지 함께 지우려면 force를 true로 주세요. 다른 태그로 옮기려면 tags_merge를 쓰세요.', used));
  end if;

  perform ops.begin_write(p_actor, format('tags.remove: %s',
    (select string_agg(t.name, ', ') from public.tags t where t.id = any (v_ids))));
  delete from public.tags t where t.id = any (v_ids);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(v_ids),
    'tags', v_removed));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: each operation to aiku_agent, nothing to PUBLIC.

revoke all on function ops.talks_list(uuid, jsonb) from public;
revoke all on function ops.talks_add(uuid, jsonb) from public;
revoke all on function ops.talks_update(uuid, jsonb) from public;
revoke all on function ops.talks_remove(uuid, jsonb) from public;
revoke all on function ops.projects_add(uuid, jsonb) from public;
revoke all on function ops.projects_update(uuid, jsonb) from public;
revoke all on function ops.projects_remove(uuid, jsonb) from public;
revoke all on function ops.tags_list(uuid, jsonb) from public;
revoke all on function ops.tags_rename(uuid, jsonb) from public;
revoke all on function ops.tags_merge(uuid, jsonb) from public;
revoke all on function ops.tags_remove(uuid, jsonb) from public;
grant execute on function ops.talks_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.talks_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.talks_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.talks_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.projects_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.projects_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.projects_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.tags_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.tags_rename(uuid, jsonb) to aiku_agent;
grant execute on function ops.tags_merge(uuid, jsonb) to aiku_agent;
grant execute on function ops.tags_remove(uuid, jsonb) to aiku_agent;
