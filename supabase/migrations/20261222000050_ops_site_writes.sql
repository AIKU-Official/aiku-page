-- Writes through the ops schema for what the public site shows: news,
-- recruiting rounds, seasons and AIKUTHONs, so an officer can change them from
-- the aiku command or an MCP client in one line.
--
--   ops.news_list / news_add / news_update / news_remove ──> news
--   ops.recruitments_add / _update / _remove ──────────────> recruitments (by generation_number)
--   ops.seasons_add ───────────────────────────────────────> seasons (name only; the
--        seasons_derive_term trigger stores the name in its one form and works out the dates)
--   ops.aikuthons_list / aikuthons_add / aikuthons_update ─> aikuthons ─┬─< aikuthon_tags >── tags
--        (season from starts_on, by the aikuthons_derive_season trigger) ├─< aikuthon_tracks
--                                                                        └─< aikuthon_partners
--   ops.aikuthons_awards_set ──> aikuthon_awards ──< aikuthon_award_members >── members (or a plain name)
--   ops.aikuthons_organizers_set ──> aikuthon_organizers >── members (or a plain name)
--
-- Every write goes through ops.begin_write / ops.finish_write
-- (20261222000010_ops_writes.sql): each changed row is logged in the batch, so
-- history.undo takes the whole command back, and dry_run returns the plan
-- without keeping anything. Lists replace what is stored, as one statement
-- would; rows that stay the same are left untouched, so the log holds only
-- real changes. Files (posters, logos) are not handled here: they are uploaded
-- through the site.
--
-- People in an award or among the organizers are roster members, named in
-- `members` (a name several members share is refused until a generation picks
-- one, "이름(8)"; a name nobody on the roster has is refused, so a typo never
-- becomes a stranger). People who are not on the roster (participants from
-- other societies, members who withdrew) are named apart in `guests` and kept
-- as plain names; the answer lists them (`unlinked`). The same rule as
-- projects and talks (20261222000040_ops_content_writes.sql).
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent
-- executes the operations granted at the end of this file and nothing else;
-- the helpers are granted to no one. Writes need news:write,
-- recruitments:write, seasons:write or aikuthons:write (root, president and
-- tech levels, 20261221000030_access_levels.sql). News joins the areas any
-- member may read (ops.public_areas), as the home page shows it to everyone.

-- ---------------------------------------------------------------------------
-- News is public on the site, so any member may read it through ops too.

create or replace function ops.public_areas()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['seasons', 'sessions', 'projects', 'aikuthons', 'recruitments',
                   'tags', 'calendar', 'news'] $$;

-- ---------------------------------------------------------------------------
-- Helpers. Not granted to anyone; the operations call them as their owner.

-- Inserts one row of a table from column values; the columns left out take
-- their defaults. The keys come from the operations, never from the caller.
create function ops.insert_values(p_table regclass, p_values jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  cols text;
  v_id uuid;
begin
  select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(p_values) as k;
  execute format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, $1) returning id',
    p_table, cols, cols, p_table)
    into v_id using p_values;
  return v_id;
end;
$$;

-- Sets the given columns of one row, only those whose value differs, and
-- answers with the ones it changed ({} when none).
create function ops.update_values(p_table regclass, p_id uuid, p_values jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  current jsonb;
  changed jsonb;
  cols text;
begin
  execute format('select to_jsonb(t) from %s t where t.id = $1', p_table) into current using p_id;
  select coalesce(jsonb_object_agg(v.key, v.value), '{}'::jsonb) into changed
  from jsonb_each(p_values) as v
  where current -> v.key is distinct from v.value;
  if changed = '{}'::jsonb then
    return changed;
  end if;
  select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(changed) as k;
  execute format('update %s set (%s) = (select %s from jsonb_populate_record(null::%s, $1)) where id = $2',
    p_table, cols, cols, p_table)
    using changed, p_id;
  return changed;
end;
$$;

-- One value from a fixed set, typed as its code or one of its names:
-- p_choices maps every accepted spelling (lower case, no spaces) to its code.
create function ops.arg_choice(p_args jsonb, p_key text, p_choices jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := lower(regexp_replace(coalesce(ops.arg_text(p_args, p_key), ''), '\s+', '', 'g'));
  code text;
begin
  if value = '' then
    return null;
  end if;
  code := p_choices ->> value;
  if code is null then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에 넣을 수 있는 값: %s.', p_key,
      (select string_agg(c.key, ', ') from jsonb_each_text(p_choices) as c)));
  end if;
  return code;
end;
$$;

-- A link: http(s) only, or also a path on the site ("/contact") when p_relative.
create function ops.arg_url(p_args jsonb, p_key text, p_relative boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  value text := ops.arg_text(p_args, p_key);
begin
  if value is not null and value !~* (case when p_relative then '^(https?://|/)' else '^https?://' end) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s에는 %s 주소를 넣어 주세요.', p_key,
      case when p_relative then 'http(s)://로 시작하는 주소나 /로 시작하는 사이트 안' else 'http(s)://로 시작하는' end));
  end if;
  return value;
end;
$$;

-- A list without repeats, in the order first given; {} for none.
create function ops.list_distinct(p_items text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(u.item order by u.ord), '{}')
  from (select item, min(ord) as ord
        from unnest(p_items) with ordinality as x(item, ord)
        group by item) u
$$;

/*
 * The people a list names, as [{member_id, name}] in order: a roster member
 * when the entry is one ("이름", "이름(8)", or an id), else the entry as a
 * plain name. An id or a name with a generation that matches nobody is
 * refused, as is a name several members share; a person given twice counts once.
 */
create function ops.people_list(p_refs text[], p_guests text[] default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text;
  v_member uuid;
  people jsonb := '[]'::jsonb;
  clash text;
begin
  foreach ref in array coalesce(p_refs, '{}') loop
    begin
      v_member := ops.resolve_member_ref(ref, null);
    exception when sqlstate 'P0002' then
      perform ops.fail('OPS_NOT_FOUND', format(
        '명단에 없는 이름입니다: %s. 명단에 없는 사람(다른 학회 참가자, 탈회한 사람)이면 guests에 넣으세요.',
        btrim(ref)));
    end;
    people := people || jsonb_build_array(jsonb_build_object(
      'member_id', v_member,
      'name', (select m.name from public.members m where m.id = v_member)));
  end loop;
  foreach ref in array coalesce(p_guests, '{}') loop
    people := people || jsonb_build_array(jsonb_build_object('member_id', null, 'name', btrim(ref)));
  end loop;
  -- One entry per person, first place kept.
  select coalesce(jsonb_agg(p.person order by p.ord), '[]'::jsonb) into people
  from (select distinct on (coalesce(e.value ->> 'member_id', e.value ->> 'name')) e.value as person, e.ord
        from jsonb_array_elements(people) with ordinality as e(value, ord)
        order by coalesce(e.value ->> 'member_id', e.value ->> 'name'), e.ord) p;
  select string_agg(d.name, ', ') into clash
  from (select x.value ->> 'name' as name
        from jsonb_array_elements(people) x
        group by x.value ->> 'name'
        having count(*) > 1) d;
  if clash is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '같은 이름의 두 사람을 한 목록에 넣을 수 없습니다: %s. 한 명만 남겨 주세요.', clash));
  end if;
  return people;
end;
$$;

-- One news item as the operations answer it.
create function ops.news_json(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', n.id, 'published_on', n.published_on, 'title', n.title,
    'summary', n.summary, 'link_url', n.link_url, 'link_label', n.link_label)
  from public.news n where n.id = p_id
$$;

-- The news fields the arguments give, checked, as column values.
create function ops.news_values(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := '{}'::jsonb;
begin
  if p_args ? 'title' then
    if ops.arg_text(p_args, 'title') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'title(제목)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('title', ops.arg_text(p_args, 'title'));
  end if;
  if p_args ? 'summary' then
    v := v || jsonb_build_object('summary', coalesce(ops.arg_text(p_args, 'summary'), ''));
  end if;
  if p_args ? 'published_on' then
    v := v || jsonb_build_object('published_on', ops.arg_date(p_args, 'published_on'));
  end if;
  if p_args ? 'link_url' then
    v := v || jsonb_build_object('link_url', ops.arg_url(p_args, 'link_url', true));
  end if;
  -- An empty label keeps the one stored (or the table's default).
  if ops.arg_text(p_args, 'link_label') is not null then
    v := v || jsonb_build_object('link_label', ops.arg_text(p_args, 'link_label'));
  end if;
  return v;
end;
$$;

-- A recruiting round as the operations answer it.
create function ops.recruitment_json(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'generation_number', r.generation_number,
    'announced_from', r.announced_from, 'opens_on', r.opens_on, 'closes_on', r.closes_on,
    'announced_until', r.announced_until, 'apply_url', r.apply_url)
  from public.recruitments r where r.id = p_id
$$;

-- The recruiting fields the arguments give, checked, as column values. An
-- empty announced_from or announced_until goes back to opens_on or closes_on
-- (the recruitments_fill_announcement trigger).
create function ops.recruitment_values(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
begin
  foreach k in array array['announced_from', 'opens_on', 'closes_on', 'announced_until'] loop
    if p_args ? k then
      if k in ('opens_on', 'closes_on') and ops.arg_date(p_args, k) is null then
        perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 비울 수 없습니다.', k));
      end if;
      v := v || jsonb_build_object(k, ops.arg_date(p_args, k));
    end if;
  end loop;
  if p_args ? 'apply_url' then
    if ops.arg_text(p_args, 'apply_url') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'apply_url(지원 링크)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('apply_url', ops.arg_url(p_args, 'apply_url', false));
  end if;
  return v;
end;
$$;

-- The days of a round run in order (recruitments_days_ordered), said plainly.
create function ops.recruitment_check(p_row public.recruitments)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  announced_from date := coalesce(p_row.announced_from, p_row.opens_on);
  announced_until date := coalesce(p_row.announced_until, p_row.closes_on);
begin
  if p_row.opens_on is null or p_row.closes_on is null then
    perform ops.fail('OPS_INVALID_ARGS', 'opens_on(지원 시작일)과 closes_on(지원 마감일)을 주세요.');
  end if;
  if p_row.apply_url is null then
    perform ops.fail('OPS_INVALID_ARGS', 'apply_url(지원 링크)을 주세요.');
  end if;
  if p_row.opens_on > p_row.closes_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '지원 시작일(opens_on %s)이 마감일(closes_on %s)보다 늦습니다. 날짜를 확인해 주세요.',
      p_row.opens_on, p_row.closes_on));
  end if;
  if announced_from > p_row.opens_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 시작일(announced_from %s)이 지원 시작일(opens_on %s)보다 늦습니다. announced_from을 그 전으로 주거나 비워 주세요(비우면 지원 시작일).',
      announced_from, p_row.opens_on));
  end if;
  if p_row.closes_on > announced_until then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 종료일(announced_until %s)이 마감일(closes_on %s)보다 이릅니다. announced_until을 그 뒤로 주거나 비워 주세요(비우면 마감일).',
      announced_until, p_row.closes_on));
  end if;
end;
$$;

-- A round by the generation it recruits.
create function ops.resolve_recruitment(p_generation integer)
returns public.recruitments
language plpgsql
stable
set search_path = ''
as $$
declare
  v_row public.recruitments;
begin
  if p_generation is null then
    perform ops.fail('OPS_INVALID_ARGS', 'generation에 모집하는 기수 번호를 주세요. 9기 모집이면 9.');
  end if;
  select * into v_row from public.recruitments r where r.generation_number = p_generation;
  if v_row.id is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s기 모집 회차가 없습니다. recruitments_add로 만들어 주세요.', p_generation));
  end if;
  return v_row;
end;
$$;

-- An AIKUTHON by id, by edition number ("13", "제13회") or by its exact name.
create function ops.resolve_aikuthon(p_ref text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  ref text := btrim(coalesce(p_ref, ''));
  v_edition text := (regexp_match(ref, '^(?:제\s*)?([0-9]{1,3})\s*회?$'))[1];
  found uuid;
begin
  if ref = '' then
    perform ops.fail('OPS_INVALID_ARGS',
      'aikuthon에 대회 id, 회차 번호(예: 13), 또는 이름을 주세요. aikuthons_list에서 찾을 수 있습니다.');
  end if;
  if ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select a.id into found from public.aikuthons a where a.id = ref::uuid;
  elsif v_edition is not null then
    select a.id into found from public.aikuthons a where a.edition = v_edition::smallint;
  else
    select a.id into found from public.aikuthons a where lower(a.name) = lower(ref);
  end if;
  if found is null then
    perform ops.fail('OPS_NOT_FOUND', format('그런 AIKUTHON이 없습니다: %s. aikuthons_list로 확인해 보세요.', ref));
  end if;
  return found;
end;
$$;

-- One AIKUTHON with everything it owns; the task's description only in full.
create function ops.aikuthon_json(p_id uuid, p_full boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'edition', a.edition, 'kind', a.kind, 'format', a.format, 'name', a.name,
    'season', s.name, 'starts_on', a.starts_on, 'date_precision', a.date_precision,
    'ends_on', a.ends_on, 'venue', a.venue, 'mode', a.mode, 'overnight', a.overnight,
    'team_size_min', a.team_size_min, 'team_size_max', a.team_size_max,
    'platform', a.platform, 'task_title', a.task_title, 'metric', a.metric,
    'competition_url', a.competition_url,
    'tags', (select coalesce(jsonb_agg(t.name order by x.sort_order), '[]')
             from public.aikuthon_tags x join public.tags t on t.id = x.tag_id
             where x.aikuthon_id = a.id),
    'tracks', (select coalesce(jsonb_agg(t.name order by t.sort_order), '[]')
               from public.aikuthon_tracks t where t.aikuthon_id = a.id),
    'co_hosts', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'co_host'),
    'sponsors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'sponsor'),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object(
                   'rank', w.rank, 'team_name', w.team_name,
                   'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'member_id', m.member_id)
                                 order by m.sort_order), '[]')
                               from public.aikuthon_award_members m where m.award_id = w.id))
                 order by w.rank), '[]')
               from public.aikuthon_awards w where w.aikuthon_id = a.id),
    'organizers', (select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'member_id', o.member_id)
                     order by o.sort_order), '[]')
                   from public.aikuthon_organizers o where o.aikuthon_id = a.id))
    || case when p_full then jsonb_build_object('task_description', a.task_description) else '{}'::jsonb end
  from public.aikuthons a
  join public.seasons s on s.id = a.season_id
  where a.id = p_id
$$;

-- The AIKUTHON fields the arguments give, checked, as column values.
create function ops.aikuthon_values(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
begin
  if p_args ? 'edition' then
    if ops.arg_int(p_args, 'edition') < 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'edition(회차)은 1 이상으로 주세요.');
    end if;
    v := v || jsonb_build_object('edition', ops.arg_int(p_args, 'edition'));
  end if;
  if p_args ? 'kind' then
    v := v || jsonb_build_object('kind', ops.arg_choice(p_args, 'kind',
      '{"edition": "edition", "정기": "edition", "joint": "joint", "연합": "joint"}'));
  end if;
  if p_args ? 'format' then
    v := v || jsonb_build_object('format', ops.arg_choice(p_args, 'format',
      '{"datathon": "datathon", "데이터톤": "datathon", "hackathon": "hackathon", "해커톤": "hackathon"}'));
  end if;
  if p_args ? 'mode' then
    v := v || jsonb_build_object('mode', ops.arg_choice(p_args, 'mode',
      '{"offline": "offline", "오프라인": "offline", "online": "online", "온라인": "online"}'));
  end if;
  if p_args ? 'date_precision' then
    v := v || jsonb_build_object('date_precision', ops.arg_choice(p_args, 'date_precision',
      '{"day": "day", "일": "day", "month": "month", "월": "month"}'));
  end if;
  foreach k in array array['kind', 'format', 'mode', 'date_precision'] loop
    if v ? k and v ->> k is null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 비울 수 없습니다.', k));
    end if;
  end loop;
  if p_args ? 'name' then
    if ops.arg_text(p_args, 'name') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'name(대회 이름)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('name', ops.arg_text(p_args, 'name'));
  end if;
  if p_args ? 'starts_on' then
    if ops.arg_date(p_args, 'starts_on') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'starts_on(시작일)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('starts_on', ops.arg_date(p_args, 'starts_on'));
  end if;
  if p_args ? 'ends_on' then
    v := v || jsonb_build_object('ends_on', ops.arg_date(p_args, 'ends_on'));
  end if;
  if p_args ? 'overnight' then
    v := v || jsonb_build_object('overnight', ops.arg_bool(p_args, 'overnight'));
  end if;
  foreach k in array array['team_size_min', 'team_size_max'] loop
    if p_args ? k then
      if ops.arg_int(p_args, k) < 1 then
        perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 1 이상으로 주세요.', k));
      end if;
      v := v || jsonb_build_object(k, ops.arg_int(p_args, k));
    end if;
  end loop;
  foreach k in array array['venue', 'platform', 'task_title', 'task_description', 'metric'] loop
    if p_args ? k then
      v := v || jsonb_build_object(k, coalesce(ops.arg_text(p_args, k), ''));
    end if;
  end loop;
  if p_args ? 'competition_url' then
    v := v || jsonb_build_object('competition_url', ops.arg_url(p_args, 'competition_url', false));
  end if;
  return v;
end;
$$;

-- What an AIKUTHON row must hold, said plainly before the table's checks would.
create function ops.aikuthon_check(p_row public.aikuthons)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_row.starts_on is null then
    perform ops.fail('OPS_INVALID_ARGS', 'starts_on(시작일)을 주세요.');
  end if;
  if coalesce(p_row.kind, 'edition') = 'edition' and p_row.edition is null then
    perform ops.fail('OPS_INVALID_ARGS',
      'edition(회차)을 주세요. 회차 없는 연합 대회라면 kind를 joint로 주세요.');
  end if;
  if p_row.name is null then
    perform ops.fail('OPS_INVALID_ARGS', 'name(대회 이름)을 주세요.');
  end if;
  if p_row.edition is not null and exists (
    select 1 from public.aikuthons a
    where a.edition = p_row.edition and a.id is distinct from p_row.id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '제%s회 AIKUTHON이 이미 있습니다. 고치려면 aikuthons_update를 쓰세요.', p_row.edition));
  end if;
  if p_row.ends_on < p_row.starts_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '종료일(ends_on %s)이 시작일(starts_on %s)보다 이릅니다.', p_row.ends_on, p_row.starts_on));
  end if;
  if p_row.team_size_max < p_row.team_size_min then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '팀 인원 최대(team_size_max %s)가 최소(team_size_min %s)보다 작습니다.',
      p_row.team_size_max, p_row.team_size_min));
  end if;
  if p_row.date_precision = 'month' and extract(day from p_row.starts_on) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS',
      'date_precision이 month(달만 앎)이면 starts_on은 그달 1일로 주세요.');
  end if;
end;
$$;

-- An AIKUTHON's lists, each replaced when its argument is given: tags (through
-- set_aikuthon_tags), tracks, and partners (co_hosts, sponsors).
create function ops.aikuthon_set_lists(p_id uuid, p_args jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  names text[];
  co_hosts text[];
  sponsors text[];
  both_roles text;
begin
  if p_args ? 'tags' then
    names := ops.list_distinct(ops.arg_list(p_args, 'tags'));
    if names is distinct from (
      select coalesce(array_agg(t.name order by x.sort_order), '{}')
      from public.aikuthon_tags x join public.tags t on t.id = x.tag_id
      where x.aikuthon_id = p_id) then
      perform public.set_aikuthon_tags(p_id, names);
    end if;
  end if;

  if p_args ? 'tracks' then
    names := ops.list_distinct(ops.arg_list(p_args, 'tracks'));
    delete from public.aikuthon_tracks t where t.aikuthon_id = p_id and t.name <> all (names);
    insert into public.aikuthon_tracks as t (aikuthon_id, name, sort_order)
    select p_id, u.name, u.ord - 1 from unnest(names) with ordinality as u(name, ord)
    on conflict (aikuthon_id, name) do update set sort_order = excluded.sort_order
      where t.sort_order is distinct from excluded.sort_order;
  end if;

  if p_args ? 'co_hosts' or p_args ? 'sponsors' then
    co_hosts := case when p_args ? 'co_hosts' then ops.list_distinct(ops.arg_list(p_args, 'co_hosts'))
      else (select coalesce(array_agg(p.name order by p.sort_order), '{}') from public.aikuthon_partners p
            where p.aikuthon_id = p_id and p.role = 'co_host') end;
    sponsors := case when p_args ? 'sponsors' then ops.list_distinct(ops.arg_list(p_args, 'sponsors'))
      else (select coalesce(array_agg(p.name order by p.sort_order), '{}') from public.aikuthon_partners p
            where p.aikuthon_id = p_id and p.role = 'sponsor') end;
    select string_agg(n, ', ') into both_roles from unnest(co_hosts) n where n = any (sponsors);
    if both_roles is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '공동 주최(co_hosts)와 후원(sponsors)에 모두 있습니다: %s. 한쪽에만 넣어 주세요.', both_roles));
    end if;
    delete from public.aikuthon_partners p
    where p.aikuthon_id = p_id and p.name <> all (co_hosts || sponsors);
    insert into public.aikuthon_partners as p (aikuthon_id, name, role, sort_order)
    select p_id, x.name, x.role, x.ord
    from (select u.name, 'co_host' as role, u.ord - 1 as ord
          from unnest(co_hosts) with ordinality as u(name, ord)
          union all
          select u.name, 'sponsor', cardinality(co_hosts) + u.ord - 1
          from unnest(sponsors) with ordinality as u(name, ord)) x
    on conflict (aikuthon_id, name) do update set role = excluded.role, sort_order = excluded.sort_order
      where (p.role, p.sort_order) is distinct from (excluded.role, excluded.sort_order);
  end if;
end;
$$;

-- The argument names of an AIKUTHON's fields and lists, for ops.args.
create function ops.aikuthon_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['edition', 'kind', 'format', 'name', 'starts_on', 'date_precision', 'ends_on',
                   'venue', 'mode', 'overnight', 'team_size_min', 'team_size_max', 'platform',
                   'task_title', 'task_description', 'metric', 'competition_url',
                   'tags', 'tracks', 'co_hosts', 'sponsors'] $$;

-- ---------------------------------------------------------------------------
-- News.

-- news.list (news:read): the news as the home page orders it, newest first.
create function ops.news_list(p_actor uuid, p_args jsonb)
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
  perform ops.require(p_actor, 'news:read');
  args := ops.args(p_args, 'limit');
  max_rows := coalesce(ops.arg_int(args, 'limit'), 20);
  if max_rows not between 1 and 100 then
    perform ops.fail('OPS_INVALID_ARGS', 'limit은 1에서 100 사이로 넣어 주세요.');
  end if;
  return jsonb_build_object(
    'count', (select count(*) from public.news),
    'news', (select coalesce(jsonb_agg(ops.news_json(n.id) order by n.sort_order, n.created_at desc), '[]')
             from (select * from public.news order by sort_order, created_at desc limit max_rows) n));
end;
$$;

-- news.add (news:write): a news item, shown first on the home page.
create function ops.news_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v jsonb;
  v_id uuid;
begin
  perform ops.require(p_actor, 'news:write');
  args := ops.args(p_args, 'title', 'summary', 'published_on', 'link_url', 'link_label', 'dry_run');
  v := ops.news_values(args);
  if not v ? 'title' then
    perform ops.fail('OPS_INVALID_ARGS', 'title(제목)을 주세요.');
  end if;
  if not args ? 'published_on' then
    v := v || jsonb_build_object('published_on', ops.today());
  end if;
  perform ops.begin_write(p_actor, format('news.add: %s', v ->> 'title'));
  v_id := ops.insert_values('public.news', v);
  return ops.finish_write(args, jsonb_build_object('news', ops.news_json(v_id)));
end;
$$;

-- news.update (news:write): changes the fields given of one news item.
create function ops.news_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_id uuid;
  v jsonb;
  changed jsonb;
begin
  perform ops.require(p_actor, 'news:write');
  args := ops.args(p_args, 'news', 'title', 'summary', 'published_on', 'link_url', 'link_label', 'dry_run');
  select n.id into v_id from public.news n where n.id = ops.arg_uuid(args, 'news');
  if v_id is null then
    perform ops.fail('OPS_NOT_FOUND', 'news에 소식의 id를 주세요. news_list에서 얻습니다.');
  end if;
  v := ops.news_values(args);
  if v = '{}'::jsonb then
    perform ops.fail('OPS_INVALID_ARGS', '바꿀 값을 하나 이상 주세요: title, summary, published_on, link_url, link_label.');
  end if;
  perform ops.begin_write(p_actor, format('news.update: %s',
    (select n.title from public.news n where n.id = v_id)));
  changed := ops.update_values('public.news', v_id, v);
  return ops.finish_write(args, jsonb_build_object(
    'news', ops.news_json(v_id),
    'changed', (select coalesce(jsonb_agg(k order by k), '[]') from jsonb_object_keys(changed) k)));
end;
$$;

-- news.remove (news:write): deletes news items, one or several by id.
create function ops.news_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  refs text[];
  ids uuid[];
  removed jsonb;
begin
  perform ops.require(p_actor, 'news:write');
  args := ops.args(p_args, 'news', 'dry_run');
  refs := ops.arg_list(args, 'news');
  if refs is null then
    perform ops.fail('OPS_INVALID_ARGS', 'news에 지울 소식의 id를 주세요(여럿이면 목록). news_list에서 얻습니다.');
  end if;
  ids := array(select ops.arg_uuid(jsonb_build_object('news', r), 'news') from unnest(refs) r);
  if exists (select 1 from unnest(ids) i where not exists (select 1 from public.news n where n.id = i)) then
    perform ops.fail('OPS_NOT_FOUND', '없는 소식 id가 있습니다. news_list로 확인해 주세요.');
  end if;
  select jsonb_agg(ops.news_json(n.id) order by n.sort_order) into removed
  from public.news n where n.id = any (ids);
  perform ops.begin_write(p_actor, format('news.remove: %s건', jsonb_array_length(removed)));
  delete from public.news n where n.id = any (ids);
  return ops.finish_write(args, jsonb_build_object('count', jsonb_array_length(removed), 'removed', removed));
end;
$$;

-- ---------------------------------------------------------------------------
-- Recruiting rounds, each known by the generation it recruits.

-- recruitments.add (recruitments:write): a recruiting round.
create function ops.recruitments_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_generation integer;
  v jsonb;
  v_id uuid;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'announced_from', 'opens_on', 'closes_on', 'announced_until',
    'apply_url', 'dry_run');
  v_generation := ops.arg_int(args, 'generation');
  if v_generation is null or v_generation < 1 then
    perform ops.fail('OPS_INVALID_ARGS', 'generation에 모집하는 기수 번호를 주세요. 9기 모집이면 9.');
  end if;
  if exists (select 1 from public.recruitments r where r.generation_number = v_generation) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기 모집 회차가 이미 있습니다. 고치려면 recruitments_update를 쓰세요.', v_generation));
  end if;
  v := ops.recruitment_values(args) || jsonb_build_object('generation_number', v_generation);
  perform ops.recruitment_check(jsonb_populate_record(null::public.recruitments, v));
  perform ops.begin_write(p_actor, format('recruitments.add: %s기 모집', v_generation));
  v_id := ops.insert_values('public.recruitments', v);
  return ops.finish_write(args, jsonb_build_object('round', ops.recruitment_json(v_id)));
end;
$$;

-- recruitments.update (recruitments:write): changes the days or link of a
-- round. An announcement day equal to the day applications open (or close)
-- moves with it unless it is given too.
create function ops.recruitments_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  merged public.recruitments;
  v jsonb;
  changed jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'announced_from', 'opens_on', 'closes_on', 'announced_until',
    'apply_url', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  v := ops.recruitment_values(args);
  if v = '{}'::jsonb then
    perform ops.fail('OPS_INVALID_ARGS',
      '바꿀 값을 하나 이상 주세요: announced_from, opens_on, closes_on, announced_until, apply_url.');
  end if;
  -- An announcement day left at its default (the day applications open or
  -- close) moves with that day, as it would have been filled in anew.
  if v ? 'opens_on' and not args ? 'announced_from' and v_row.announced_from = v_row.opens_on then
    v := v || jsonb_build_object('announced_from', v -> 'opens_on');
  end if;
  if v ? 'closes_on' and not args ? 'announced_until' and v_row.announced_until = v_row.closes_on then
    v := v || jsonb_build_object('announced_until', v -> 'closes_on');
  end if;
  merged := jsonb_populate_record(v_row, v);
  perform ops.recruitment_check(merged);
  perform ops.begin_write(p_actor, format('recruitments.update: %s기 모집', v_row.generation_number));
  changed := ops.update_values('public.recruitments', v_row.id, v);
  return ops.finish_write(args, jsonb_build_object(
    'round', ops.recruitment_json(v_row.id),
    'changed', (select coalesce(jsonb_agg(k order by k), '[]') from jsonb_object_keys(changed) k)));
end;
$$;

-- recruitments.remove (recruitments:write): deletes a round.
create function ops.recruitments_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  removed jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  removed := ops.recruitment_json(v_row.id);
  perform ops.begin_write(p_actor, format('recruitments.remove: %s기 모집', v_row.generation_number));
  delete from public.recruitments r where r.id = v_row.id;
  return ops.finish_write(args, jsonb_build_object('removed', removed));
end;
$$;

-- ---------------------------------------------------------------------------
-- Seasons.

/*
 * seasons.add (seasons:write): stores seasons ahead of time, by any accepted
 * name ("27-1", "2027-W", "27-S"). Their days come from the term rule in the
 * seasons_derive_term trigger; seasons already stored are named, not changed.
 * (A season a dated row needs is also made on its own, by season_for_date.)
 */
create function ops.seasons_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  refs text[];
  bad text;
  names text[];
  missing text[];
  existing text[];
begin
  perform ops.require(p_actor, 'seasons:write');
  args := ops.args(p_args, 'seasons', 'dry_run');
  refs := ops.arg_list(args, 'seasons');
  if refs is null then
    perform ops.fail('OPS_INVALID_ARGS', 'seasons에 만들 시즌을 주세요. 예: 27-겨울, 27-1.');
  end if;
  select string_agg(r, ', ') into bad from unnest(refs) r where (public.season_name_parts(r)).name is null;
  if bad is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '시즌을 읽지 못했습니다: %s. 26-1, 26-여름, 26-2, 26-겨울처럼 적어 주세요.', bad));
  end if;
  names := ops.list_distinct(array(select (public.season_name_parts(r)).name from unnest(refs) r));
  missing := array(select n from unnest(names) n
                   where not exists (select 1 from public.seasons s where s.name = n));
  existing := array(select n from unnest(names) n
                    where exists (select 1 from public.seasons s where s.name = n));
  if cardinality(missing) = 0 then
    return jsonb_build_object('added', '[]'::jsonb, 'already', to_jsonb(existing),
      'rows_changed', 0, 'tables', '[]'::jsonb,
      'dry_run', coalesce(ops.arg_bool(args, 'dry_run'), false));
  end if;
  perform ops.begin_write(p_actor, format('seasons.add: %s', array_to_string(missing, ', ')));
  insert into public.seasons (name) select n from unnest(missing) n;
  return ops.finish_write(args, jsonb_build_object(
    'added', (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name,
                'starts_on', s.starts_on, 'ends_on', s.ends_on) order by s.sort_order desc)
              from public.seasons s where s.name = any (missing)),
    'already', to_jsonb(existing)));
end;
$$;

-- ---------------------------------------------------------------------------
-- AIKUTHONs.

-- aikuthons.list (aikuthons:read): every AIKUTHON, newest first, or one in
-- full (aikuthon), with its tags, tracks, partners, awards and organizers.
create function ops.aikuthons_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  season public.seasons;
begin
  perform ops.require(p_actor, 'aikuthons:read');
  args := ops.args(p_args, 'season', 'aikuthon');
  if ops.arg_text(args, 'aikuthon') is not null then
    return jsonb_build_object('aikuthons',
      jsonb_build_array(ops.aikuthon_json(ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon')), true)));
  end if;
  if ops.arg_text(args, 'season') is not null then
    season := ops.resolve_season(ops.arg_text(args, 'season'));
  end if;
  return jsonb_build_object('aikuthons', (
    select coalesce(jsonb_agg(ops.aikuthon_json(a.id, false) order by a.starts_on desc), '[]')
    from public.aikuthons a
    where season.id is null or a.season_id = season.id));
end;
$$;

/*
 * aikuthons.add (aikuthons:write): an AIKUTHON with its fields and lists. Its
 * season follows starts_on. A numbered edition without a name is called
 * "제N회 AIKUTHON", as every edition so far.
 */
create function ops.aikuthons_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v jsonb;
  v_id uuid;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, variadic ops.aikuthon_keys() || array['dry_run']);
  v := ops.aikuthon_values(args);
  if not v ? 'name' and coalesce(v ->> 'kind', 'edition') = 'edition' and v ->> 'edition' is not null then
    v := v || jsonb_build_object('name', format('제%s회 AIKUTHON', v ->> 'edition'));
  end if;
  perform ops.aikuthon_check(jsonb_populate_record(null::public.aikuthons, v));
  perform ops.begin_write(p_actor, format('aikuthons.add: %s', v ->> 'name'));
  v_id := ops.insert_values('public.aikuthons', v);
  perform ops.aikuthon_set_lists(v_id, args);
  return ops.finish_write(args, jsonb_build_object('aikuthon', ops.aikuthon_json(v_id, true)));
end;
$$;

-- aikuthons.update (aikuthons:write): changes the fields and lists given.
create function ops.aikuthons_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_row public.aikuthons;
  v jsonb;
  changed jsonb;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, variadic ops.aikuthon_keys() || array['aikuthon', 'dry_run']);
  select * into v_row from public.aikuthons a where a.id = ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  v := ops.aikuthon_values(args);
  if v = '{}'::jsonb and not (args ?| array['tags', 'tracks', 'co_hosts', 'sponsors']) then
    perform ops.fail('OPS_INVALID_ARGS', format('바꿀 값을 하나 이상 주세요: %s.',
      array_to_string(ops.aikuthon_keys(), ', ')));
  end if;
  perform ops.aikuthon_check(jsonb_populate_record(v_row, v));
  perform ops.begin_write(p_actor, format('aikuthons.update: %s', v_row.name));
  changed := ops.update_values('public.aikuthons', v_row.id, v);
  perform ops.aikuthon_set_lists(v_row.id, args);
  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', ops.aikuthon_json(v_row.id, true),
    'changed', (select coalesce(jsonb_agg(k order by k), '[]') from jsonb_object_keys(changed) k)));
end;
$$;

/*
 * aikuthons.awards_set (aikuthons:write): one prize (rank 1, 2 or 3) of an
 * AIKUTHON and the people on that team, given as one list that replaces the
 * stored one; the prize is made when missing. remove: true takes the prize away.
 */
create function ops.aikuthons_awards_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_aikuthon public.aikuthons;
  rank_text text;
  v_rank smallint;
  v_award public.aikuthon_awards;
  people jsonb;
  v_team text;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'rank', 'team_name', 'members', 'guests', 'remove', 'dry_run');
  select * into v_aikuthon from public.aikuthons a where a.id = ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  rank_text := (regexp_match(coalesce(ops.arg_text(args, 'rank'), ''), '^([1-3])\s*등?$'))[1];
  if rank_text is null then
    perform ops.fail('OPS_INVALID_ARGS', 'rank에 1, 2, 3 중 하나를 주세요(1등이면 1).');
  end if;
  v_rank := rank_text::smallint;
  select * into v_award from public.aikuthon_awards w where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank;

  if coalesce(ops.arg_bool(args, 'remove'), false) then
    if args ?| array['members', 'guests', 'team_name'] then
      perform ops.fail('OPS_INVALID_ARGS', 'remove와 members·guests·team_name을 함께 주지 않습니다.');
    end if;
    if v_award.id is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s에 %s등 상이 없습니다.', v_aikuthon.name, v_rank));
    end if;
    perform ops.begin_write(p_actor, format('aikuthons.awards_set: %s %s등 삭제', v_aikuthon.name, v_rank));
    -- The people first, so an undo puts the prize back before them.
    delete from public.aikuthon_award_members m where m.award_id = v_award.id;
    delete from public.aikuthon_awards w where w.id = v_award.id;
    return ops.finish_write(args, jsonb_build_object('aikuthon', v_aikuthon.name, 'rank', v_rank,
      'removed', true));
  end if;

  people := ops.people_list(ops.arg_list(args, 'members'), ops.arg_list(args, 'guests'));
  if jsonb_array_length(people) = 0 then
    perform ops.fail('OPS_INVALID_ARGS',
      'members에 수상한 회원을, guests에 명단에 없는 사람을 주세요. 상을 없애려면 remove를 true로 주세요.');
  end if;
  v_team := case when args ? 'team_name' then coalesce(ops.arg_text(args, 'team_name'), '') end;

  perform ops.begin_write(p_actor, format('aikuthons.awards_set: %s %s등 %s명',
    v_aikuthon.name, v_rank, jsonb_array_length(people)));
  if v_award.id is null then
    insert into public.aikuthon_awards (aikuthon_id, rank, team_name)
    values (v_aikuthon.id, v_rank, coalesce(v_team, ''))
    returning * into v_award;
  elsif v_team is not null and v_team <> v_award.team_name then
    update public.aikuthon_awards w set team_name = v_team where w.id = v_award.id;
  end if;
  delete from public.aikuthon_award_members m
  where m.award_id = v_award.id
    and m.name <> all (array(select p ->> 'name' from jsonb_array_elements(people) p));
  insert into public.aikuthon_award_members as m (award_id, member_id, name, sort_order)
  select v_award.id, (p.value ->> 'member_id')::uuid, p.value ->> 'name', p.ord - 1
  from jsonb_array_elements(people) with ordinality as p(value, ord)
  on conflict (award_id, name) do update set member_id = excluded.member_id, sort_order = excluded.sort_order
    where (m.member_id, m.sort_order) is distinct from (excluded.member_id, excluded.sort_order);

  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', v_aikuthon.name,
    'rank', v_rank,
    'team_name', (select w.team_name from public.aikuthon_awards w where w.id = v_award.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'member_id', m.member_id)
                  order by m.sort_order), '[]')
                from public.aikuthon_award_members m where m.award_id = v_award.id),
    'unlinked', (select coalesce(jsonb_agg(p ->> 'name'), '[]')
                 from jsonb_array_elements(people) p where p ->> 'member_id' is null)));
end;
$$;

/*
 * aikuthons.organizers_set (aikuthons:write): the people who ran an AIKUTHON,
 * as one list that replaces the stored one (an empty list clears it).
 */
create function ops.aikuthons_organizers_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_aikuthon public.aikuthons;
  people jsonb;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'members', 'guests', 'dry_run');
  select * into v_aikuthon from public.aikuthons a where a.id = ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  if not args ?| array['members', 'guests'] then
    perform ops.fail('OPS_INVALID_ARGS', 'members에 운영진 이름 목록을 주세요. 모두 지우려면 빈 목록 []을 주세요.');
  end if;
  people := ops.people_list(ops.arg_list(args, 'members'), ops.arg_list(args, 'guests'));

  perform ops.begin_write(p_actor, format('aikuthons.organizers_set: %s %s명',
    v_aikuthon.name, jsonb_array_length(people)));
  delete from public.aikuthon_organizers o
  where o.aikuthon_id = v_aikuthon.id
    and o.name <> all (array(select p ->> 'name' from jsonb_array_elements(people) p));
  insert into public.aikuthon_organizers as o (aikuthon_id, member_id, name, sort_order)
  select v_aikuthon.id, (p.value ->> 'member_id')::uuid, p.value ->> 'name', p.ord - 1
  from jsonb_array_elements(people) with ordinality as p(value, ord)
  on conflict (aikuthon_id, name) do update set member_id = excluded.member_id, sort_order = excluded.sort_order
    where (o.member_id, o.sort_order) is distinct from (excluded.member_id, excluded.sort_order);

  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', v_aikuthon.name,
    'organizers', (select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'member_id', o.member_id)
                     order by o.sort_order), '[]')
                   from public.aikuthon_organizers o where o.aikuthon_id = v_aikuthon.id),
    'unlinked', (select coalesce(jsonb_agg(p ->> 'name'), '[]')
                 from jsonb_array_elements(people) p where p ->> 'member_id' is null)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: the helpers for no one, each operation to aiku_agent.

revoke all on function ops.insert_values(regclass, jsonb) from public;
revoke all on function ops.update_values(regclass, uuid, jsonb) from public;
revoke all on function ops.arg_choice(jsonb, text, jsonb) from public;
revoke all on function ops.arg_url(jsonb, text, boolean) from public;
revoke all on function ops.list_distinct(text[]) from public;
revoke all on function ops.people_list(text[], text[]) from public;
revoke all on function ops.news_json(uuid) from public;
revoke all on function ops.news_values(jsonb) from public;
revoke all on function ops.recruitment_json(uuid) from public;
revoke all on function ops.recruitment_values(jsonb) from public;
revoke all on function ops.recruitment_check(public.recruitments) from public;
revoke all on function ops.resolve_recruitment(integer) from public;
revoke all on function ops.resolve_aikuthon(text) from public;
revoke all on function ops.aikuthon_json(uuid, boolean) from public;
revoke all on function ops.aikuthon_values(jsonb) from public;
revoke all on function ops.aikuthon_check(public.aikuthons) from public;
revoke all on function ops.aikuthon_set_lists(uuid, jsonb) from public;
revoke all on function ops.aikuthon_keys() from public;

revoke all on function ops.news_list(uuid, jsonb) from public;
revoke all on function ops.news_add(uuid, jsonb) from public;
revoke all on function ops.news_update(uuid, jsonb) from public;
revoke all on function ops.news_remove(uuid, jsonb) from public;
revoke all on function ops.recruitments_add(uuid, jsonb) from public;
revoke all on function ops.recruitments_update(uuid, jsonb) from public;
revoke all on function ops.recruitments_remove(uuid, jsonb) from public;
revoke all on function ops.seasons_add(uuid, jsonb) from public;
revoke all on function ops.aikuthons_list(uuid, jsonb) from public;
revoke all on function ops.aikuthons_add(uuid, jsonb) from public;
revoke all on function ops.aikuthons_update(uuid, jsonb) from public;
revoke all on function ops.aikuthons_awards_set(uuid, jsonb) from public;
revoke all on function ops.aikuthons_organizers_set(uuid, jsonb) from public;

grant execute on function ops.news_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.news_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.news_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.news_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.recruitments_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.recruitments_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.recruitments_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.seasons_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_update(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_awards_set(uuid, jsonb) to aiku_agent;
grant execute on function ops.aikuthons_organizers_set(uuid, jsonb) to aiku_agent;
