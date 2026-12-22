-- Files through the ops schema: the aiku command and MCP clients attach a
-- talk's PDFs and a project's slides and pictures, which until now only the
-- site could upload.
--
--   session_talks ──< session_talk_files (path, name, bytes, sort_order)
--                       └─ path: talks/<talk id>/<ms>-<16 hex>-<ascii name>.pdf
--   projects (presentation_path, presentation_name, image_paths[])
--                       └─ paths: projects/<project id>/<ms>-<16 hex>-<ascii name>.<ext>
--
--   talks.files_add / talks.files_remove (sessions:write)
--   projects.files_set                    (projects:write)
--   talks.list now lists each talk's files as [{id, name, bytes}];
--   projects.get adds presentation_name, presentation_path and image_paths.
--
-- How a file travels (the contract shared with aiku-cli and aiku-mcp):
--   1. dry run with upload items {name, bytes}: the function checks the kind by
--      the name's extension, makes each object's key (the shape of
--      createObjectKey in src/lib/storage/keys.ts) and answers with
--      `uploads: [{arg, index, name, bytes, path}]`; the gateway
--      (src/lib/ops/gateway.ts) checks sizes and adds a signed PUT URL to each.
--   2. the client PUTs each file straight to the bucket (R2), never through
--      the site.
--   3. the same call with every item's `path` and dry_run false: the gateway
--      checks each object is there with exactly its bytes, and the function
--      refuses a path outside the entity's folder or of another shape, then
--      saves the rows as one undoable batch.
-- Removing only unlinks: the nightly storage GC (scripts/storage-gc.ts)
-- deletes objects nothing references once they are a day old, so
-- history.undo within the day brings a file back whole.
--
-- Who may read and write: as in 20261221000020_ops_schema.sql. aiku_agent
-- executes the three operations granted at the end of this file and nothing
-- else; the helpers are granted to no one. sessions and projects are public
-- areas (20261221000030_access_levels.sql): root, president and tech write
-- them, and a plain member is refused. session_talk_files and projects are
-- already tracked by admin_change_log (20261220000002_talk_files.sql and
-- 20261113000001_admin_change_log.sql), so every write here can be undone.

-- ---------------------------------------------------------------------------
-- Helpers. Not granted to anyone; the operations call them as their owner.

-- Lower-cased extension with its dot (".pdf"), or '' when there is none.
-- Mirrors fileExtension in src/lib/storage/keys.ts; change both together.
create function ops.file_extension(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when strpos(b.base, '.') > 0
                   and char_length(b.base) - strpos(reverse(b.base), '.') + 1 > 1
              then lower(right(b.base, strpos(reverse(b.base), '.')))
              else '' end
  from (select regexp_replace(coalesce(p_name, ''), '^.*[\\/]', '') as base) b
$$;

-- An ASCII form of a file's name without its extension, for object keys.
-- Mirrors asciiBaseName in src/lib/storage/keys.ts; change both together.
create function ops.ascii_base_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(left(regexp_replace(regexp_replace(
           left(b.base, char_length(b.base) - char_length(ops.file_extension(b.base))),
           '[^A-Za-z0-9_.-]+', '-', 'g'), '^-+|-+$', '', 'g'), 60), ''), 'file')
  from (select regexp_replace(coalesce(p_name, ''), '^.*[\\/]', '') as base) b
$$;

-- A new object key in an entity's folder: <scope>/<id>/<ms>-<16 hex>-<ascii name><ext>,
-- as createObjectKey makes it. The random part keeps keys of the public bucket
-- from being guessed.
create function ops.upload_key(p_scope text, p_entity uuid, p_name text)
returns text
language sql
volatile
set search_path = ''
as $$
  select format('%s/%s/%s-%s-%s%s', p_scope, p_entity,
    floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
    left(replace(gen_random_uuid()::text, '-', ''), 16),
    ops.ascii_base_name(p_name), ops.file_extension(p_name))
$$;

-- The extensions a kind of upload takes. Mirrors PRESENTATION_EXTENSIONS and
-- IMAGE_EXTENSIONS in src/lib/storage/keys.ts; change both together.
create function ops.upload_extensions(p_kind text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_kind when 'pdf' then array['.pdf']
                     when 'image' then array['.gif', '.jpeg', '.jpg', '.png', '.webp'] end
$$;

/*
 * The upload items of one argument, checked, as [{arg, index, name, bytes, path}].
 * p_many: the argument is a list of items, else one item (or nothing). An item
 * is {name, bytes, path?}: the name's extension must suit p_kind ('pdf' or
 * 'image'). In a dry run an item without a path gets a new key in the entity's
 * folder; in a real run every item must bring the path its dry run gave, which
 * must lie in that folder, have that shape and end in the name's extension.
 * '[]' when the argument is absent, null or an empty list.
 */
create function ops.upload_items(p_args jsonb, p_key text, p_kind text, p_many boolean,
  p_scope text, p_entity uuid)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  value jsonb := p_args -> p_key;
  dry boolean := coalesce(ops.arg_bool(p_args, 'dry_run'), false);
  allowed text[] := ops.upload_extensions(p_kind);
  item jsonb;
  i integer := 0;
  v_name text;
  v_bytes bigint;
  v_ext text;
  v_path text;
  unknown text;
  items jsonb := '[]';
begin
  if value is null or value = 'null'::jsonb then
    return items;
  end if;
  if p_many and jsonb_typeof(value) <> 'array' then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s에는 올릴 파일의 목록을 [{"name": "slides.pdf", "bytes": 1234}]처럼 주세요.', p_key));
  end if;
  if not p_many then
    value := jsonb_build_array(value);
  end if;
  for item in select e from jsonb_array_elements(value) as e loop
    if jsonb_typeof(item) <> 'object' then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s의 파일은 {"name": "slides.pdf", "bytes": 1234}처럼 이름과 크기로 주세요.', p_key));
    end if;
    select string_agg(k, ', ') into unknown from jsonb_object_keys(item) as k
    where k not in ('name', 'bytes', 'path');
    if unknown is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s의 파일에 모르는 항목이 있습니다: %s. name, bytes, path만 받습니다.', p_key, unknown));
    end if;
    v_name := btrim(coalesce(item ->> 'name', ''));
    if jsonb_typeof(item -> 'name') is distinct from 'string' or v_name = '' then
      perform ops.fail('OPS_INVALID_ARGS', format('%s의 파일마다 확장자를 포함한 이름(name)을 주세요.', p_key));
    end if;
    if jsonb_typeof(item -> 'bytes') is distinct from 'number'
       or (item ->> 'bytes') !~ '^[0-9]{1,15}$' or (item ->> 'bytes')::bigint <= 0 then
      perform ops.fail('OPS_INVALID_ARGS', format('%s: 파일 크기(bytes)를 1 이상의 정수로 주세요.', v_name));
    end if;
    v_bytes := (item ->> 'bytes')::bigint;
    v_ext := ops.file_extension(v_name);
    if not v_ext = any (allowed) then
      perform ops.fail('OPS_INVALID_ARGS', case p_kind
        when 'pdf' then format('%s: 발표자료는 PDF로 올려 주세요.', v_name)
        else format('%s: 사진은 %s 파일로 올려 주세요.', v_name,
               array_to_string(array(select ltrim(x, '.') from unnest(allowed) as x), ', ')) end);
    end if;
    v_path := nullif(btrim(coalesce(item ->> 'path', '')), '');
    if v_path is null then
      if not dry then
        perform ops.fail('OPS_INVALID_ARGS', format(
          '%s: path가 없습니다. 먼저 dry_run으로 실행해 올릴 자리(path)를 받고, 파일을 올린 뒤 그 path를 넣어 다시 실행해 주세요.',
          v_name));
      end if;
      v_path := ops.upload_key(p_scope, p_entity, v_name);
    elsif v_path !~ ('^' || p_scope || '/' || p_entity::text || '/[0-9]{13}-[0-9a-f]{16}-[A-Za-z0-9._-]+$')
          or right(v_path, char_length(v_ext)) <> v_ext then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s: path가 이 파일의 자리가 아닙니다. dry_run이 준 path를 그대로 넣어 주세요.', v_name));
    end if;
    if items @> jsonb_build_array(jsonb_build_object('path', v_path)) then
      perform ops.fail('OPS_INVALID_ARGS', format('%s: 같은 path가 두 번 들어 있습니다.', v_name));
    end if;
    items := items || jsonb_build_array(jsonb_build_object(
      'arg', p_key, 'index', i, 'name', v_name, 'bytes', v_bytes, 'path', v_path));
    i := i + 1;
  end loop;
  return items;
end;
$$;

-- The files of a talk, in order, as talks.list shows them.
create function ops.talk_files_json(p_talk uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'bytes', f.bytes)
           order by f.sort_order, f.created_at, f.name), '[]')
  from public.session_talk_files f
  where f.talk_id = p_talk
$$;

-- One talk as the answers show it: now with its files by id and name, so that
-- a caller can name the one to remove.
create or replace function ops.talk_json(p_talk uuid)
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
    'files', ops.talk_files_json(t.id))
  from public.session_talks t
  left join public.tags tg on tg.id = t.track_tag_id
  where t.id = p_talk
$$;

-- A project's files as projects.get and projects.files_set show them.
create function ops.project_files_json(p_project uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'presentation_name', p.presentation_name,
    'presentation_path', p.presentation_path,
    'image_paths', to_jsonb(coalesce(p.image_paths, '{}')))
  from public.projects p
  where p.id = p_project
$$;

revoke all on function ops.file_extension(text) from public;
revoke all on function ops.ascii_base_name(text) from public;
revoke all on function ops.upload_key(text, uuid, text) from public;
revoke all on function ops.upload_extensions(text) from public;
revoke all on function ops.upload_items(jsonb, text, text, boolean, text, uuid) from public;
revoke all on function ops.talk_files_json(uuid) from public;
revoke all on function ops.project_files_json(uuid) from public;

-- ---------------------------------------------------------------------------
-- Reads that name files.

-- projects.get (projects:read): one project in full, with the keys of its files.
create or replace function ops.projects_get(p_actor uuid, p_args jsonb)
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
    || ops.project_files_json(p.id)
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

-- ---------------------------------------------------------------------------
-- Talks.

/*
 * talks.files_add (sessions:write): adds PDFs to a talk, after its last file,
 * at most five to a talk as on the site (TALK_LIMITS.files in
 * src/lib/studio/session-page.ts). See the header for the dry run, upload and
 * real run.
 */
create function ops.talks_files_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'talk', 'files', 'dry_run');
  v_talk uuid := ops.arg_uuid(args, 'talk');
  v_title text;
  items jsonb;
  v_have integer;
  v_next integer;
  v_added uuid[];
  max_files constant integer := 5;
begin
  perform ops.require(p_actor, 'sessions:write');
  if v_talk is null then
    perform ops.fail('OPS_INVALID_ARGS', 'talk(발표 id)를 주세요. talks_list에서 얻습니다.');
  end if;
  select t.title into v_title from public.session_talks t where t.id = v_talk;
  if not found then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 발표가 없습니다. talks_list로 다시 확인해 주세요.');
  end if;
  items := ops.upload_items(args, 'files', 'pdf', true, 'talks', v_talk);
  if jsonb_array_length(items) = 0 then
    perform ops.fail('OPS_INVALID_ARGS', 'files에 올릴 PDF를 [{"name": "slides.pdf", "bytes": 1234}]처럼 주세요.');
  end if;
  select count(*) into v_have from public.session_talk_files f where f.talk_id = v_talk;
  if v_have + jsonb_array_length(items) > max_files then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '발표자료는 한 발표에 %s개까지 올릴 수 있습니다. 지금 %s개가 있습니다. talks_files_remove로 먼저 지워 주세요.',
      max_files, v_have));
  end if;
  if exists (select 1 from public.session_talk_files f
             join jsonb_array_elements(items) e on e ->> 'path' = f.path) then
    perform ops.fail('OPS_INVALID_ARGS', '이미 이 발표에 올린 파일입니다. 새로 올리려면 dry_run부터 다시 실행해 주세요.');
  end if;

  perform ops.begin_write(p_actor, format('talks.files_add: 「%s」 파일 %s개',
    coalesce(nullif(v_title, ''), '제목 없는 발표'), jsonb_array_length(items)));
  select coalesce(max(f.sort_order), -1) + 1 into v_next
  from public.session_talk_files f where f.talk_id = v_talk;
  with inserted as (
    insert into public.session_talk_files (talk_id, path, name, bytes, sort_order)
    select v_talk, e.value ->> 'path', e.value ->> 'name', (e.value ->> 'bytes')::bigint,
           v_next + (e.value ->> 'index')::integer
    from jsonb_array_elements(items) e
    returning id, sort_order)
  select array_agg(id order by sort_order) into v_added from inserted;

  return ops.finish_write(args, jsonb_build_object(
    'talk', ops.talk_json(v_talk),
    'added', (select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'bytes', f.bytes)
                order by f.sort_order)
              from public.session_talk_files f where f.id = any (v_added)))
    || case when coalesce(ops.arg_bool(args, 'dry_run'), false)
            then jsonb_build_object('uploads', items) else '{}'::jsonb end);
end;
$$;

/*
 * talks.files_remove (sessions:write): unlinks files from a talk, named by
 * their id or their name as talks.list shows them. A name two files share
 * must be given by id.
 */
create function ops.talks_files_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'talk', 'files', 'dry_run');
  v_talk uuid := ops.arg_uuid(args, 'talk');
  v_title text;
  refs text[];
  ref text;
  matched uuid[];
  v_ids uuid[] := '{}';
  v_removed jsonb;
begin
  perform ops.require(p_actor, 'sessions:write');
  if v_talk is null then
    perform ops.fail('OPS_INVALID_ARGS', 'talk(발표 id)를 주세요. talks_list에서 얻습니다.');
  end if;
  select t.title into v_title from public.session_talks t where t.id = v_talk;
  if not found then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 발표가 없습니다. talks_list로 다시 확인해 주세요.');
  end if;
  refs := ops.arg_list(args, 'files');
  if refs is null then
    perform ops.fail('OPS_INVALID_ARGS', 'files에 지울 파일의 id나 이름을 주세요. talks_list의 files에서 얻습니다.');
  end if;
  foreach ref in array refs loop
    select array_agg(f.id) into matched from public.session_talk_files f
    where f.talk_id = v_talk and (f.id::text = lower(ref) or f.name = ref);
    if matched is null then
      perform ops.fail('OPS_NOT_FOUND', format(
        '이 발표에 %s 파일이 없습니다. talks_list의 files에서 id나 이름을 확인해 주세요.', ref));
    end if;
    if cardinality(matched) > 1 then
      perform ops.fail('OPS_AMBIGUOUS', format(
        '이 발표에 %s 파일이 %s개 있습니다. talks_list의 files에서 id를 골라 주세요.', ref, cardinality(matched)));
    end if;
    if not matched[1] = any (v_ids) then
      v_ids := array_append(v_ids, matched[1]);
    end if;
  end loop;
  select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'bytes', f.bytes) order by f.sort_order)
    into v_removed
  from public.session_talk_files f where f.id = any (v_ids);

  perform ops.begin_write(p_actor, format('talks.files_remove: 「%s」 파일 %s개',
    coalesce(nullif(v_title, ''), '제목 없는 발표'), cardinality(v_ids)));
  delete from public.session_talk_files f where f.id = any (v_ids);

  return ops.finish_write(args, jsonb_build_object(
    'talk', ops.talk_json(v_talk),
    'removed', v_removed));
end;
$$;

-- ---------------------------------------------------------------------------
-- Projects.

/*
 * projects.files_set (projects:write): a project's slides and pictures.
 * `presentation`: one PDF upload item, which replaces the slides, or null,
 * which takes them away. `images_add`: pictures added after those it has.
 * `images_remove`: keys of pictures to drop, as projects.get lists them in
 * image_paths. The answer's `unlinked` names the keys no longer referenced.
 */
create function ops.projects_files_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'project', 'presentation', 'images_add', 'images_remove', 'dry_run');
  v_project public.projects;
  v_id uuid := ops.arg_uuid(args, 'project');
  presentation jsonb := '[]';
  images jsonb := '[]';
  v_drop text[];
  v_missing text;
  v_twice text;
  v_images text[];
  v_unlinked text[] := '{}';
begin
  perform ops.require(p_actor, 'projects:write');
  if v_id is null then
    perform ops.fail('OPS_INVALID_ARGS', 'project(프로젝트 id)를 주세요. projects_list에서 얻습니다.');
  end if;
  select * into v_project from public.projects p where p.id = v_id;
  if v_project.id is null then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 프로젝트가 없습니다. projects_list로 다시 확인해 주세요.');
  end if;
  if not (args ?| array['presentation', 'images_add', 'images_remove']) then
    perform ops.fail('OPS_INVALID_ARGS',
      '바꿀 것을 알려 주세요: presentation(발표자료 PDF, null이면 지움), images_add(더할 사진), images_remove(뺄 사진).');
  end if;
  presentation := ops.upload_items(args, 'presentation', 'pdf', false, 'projects', v_id);
  images := ops.upload_items(args, 'images_add', 'image', true, 'projects', v_id);
  v_drop := coalesce(ops.arg_list(args, 'images_remove'), '{}');
  select string_agg(k, ', ') into v_missing from unnest(v_drop) as k
  where not k = any (v_project.image_paths);
  if v_missing is not null then
    perform ops.fail('OPS_NOT_FOUND', format(
      '이 프로젝트에 없는 사진입니다: %s. projects_get의 image_paths에서 골라 주세요.', v_missing));
  end if;
  select string_agg(e ->> 'name', ', ') into v_twice from jsonb_array_elements(images) e
  where (e ->> 'path') = any (v_project.image_paths) or (e ->> 'path') = v_project.presentation_path;
  if v_twice is null then
    select string_agg(e ->> 'name', ', ') into v_twice from jsonb_array_elements(presentation) e
    where (e ->> 'path') = v_project.presentation_path or (e ->> 'path') = any (v_project.image_paths);
  end if;
  if v_twice is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '이미 이 프로젝트에 있는 파일입니다: %s. 새로 올리려면 dry_run부터 다시 실행해 주세요.', v_twice));
  end if;

  v_images := array(select k from unnest(v_project.image_paths) with ordinality as u(k, o)
                    where not k = any (v_drop) order by o)
           || array(select e.value ->> 'path' from jsonb_array_elements(images) with ordinality as e(value, o)
                    order by e.o);
  v_unlinked := array(select k from unnest(v_project.image_paths) as k where k = any (v_drop));
  if args ? 'presentation' and v_project.presentation_path is not null then
    v_unlinked := array_prepend(v_project.presentation_path, v_unlinked);
  end if;

  perform ops.begin_write(p_actor, format('projects.files_set: 「%s」%s%s%s', v_project.title,
    case when args ? 'presentation' then case when jsonb_array_length(presentation) > 0
         then ' 발표자료 교체' else ' 발표자료 지움' end else '' end,
    case when jsonb_array_length(images) > 0 then format(' 사진 %s개 추가', jsonb_array_length(images)) else '' end,
    case when cardinality(v_drop) > 0 then format(' 사진 %s개 뺌', cardinality(v_drop)) else '' end));
  update public.projects p set
    presentation_path = case when args ? 'presentation' then presentation #>> '{0,path}' else p.presentation_path end,
    presentation_name = case when args ? 'presentation' then presentation #>> '{0,name}' else p.presentation_name end,
    image_paths = v_images
  where p.id = v_id
    and (p.presentation_path, p.presentation_name, p.image_paths) is distinct from (
      case when args ? 'presentation' then presentation #>> '{0,path}' else p.presentation_path end,
      case when args ? 'presentation' then presentation #>> '{0,name}' else p.presentation_name end,
      v_images);

  return ops.finish_write(args, jsonb_build_object(
    'project', jsonb_build_object('id', v_id, 'title', v_project.title) || ops.project_files_json(v_id),
    'unlinked', to_jsonb(v_unlinked))
    || case when coalesce(ops.arg_bool(args, 'dry_run'), false)
            then jsonb_build_object('uploads', presentation || images) else '{}'::jsonb end);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: each operation to aiku_agent, nothing to PUBLIC. projects_get
-- keeps its grant through create or replace.

revoke all on function ops.talks_files_add(uuid, jsonb) from public;
revoke all on function ops.talks_files_remove(uuid, jsonb) from public;
revoke all on function ops.projects_files_set(uuid, jsonb) from public;
grant execute on function ops.talks_files_add(uuid, jsonb) to aiku_agent;
grant execute on function ops.talks_files_remove(uuid, jsonb) to aiku_agent;
grant execute on function ops.projects_files_set(uuid, jsonb) to aiku_agent;
