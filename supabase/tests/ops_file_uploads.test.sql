-- The ops writes that attach files (20261222000070_ops_file_uploads.sql): the
-- keys a dry run makes, what a real run refuses and keeps, removing by id and
-- by name, who may run them, and taking a command back with history.undo. Run
-- with `pnpm db:test` against the local stack. Everything happens in one
-- transaction that is rolled back; the fixtures are made-up people in made-up
-- generations (98기, 99기) and seasons (2098), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(46);

-- A write's dry run raises its plan; this answers with the plan instead.
create function pg_temp.plan_of(p_sql text) returns jsonb language plpgsql as $$
declare
  detail text;
begin
  execute p_sql;
  return null;
exception when sqlstate 'AK001' then
  get stacked diagnostics detail = pg_exception_detail;
  return detail::jsonb;
end;
$$;

-- The plan kept by the last set_config('test.plan', …).
create function pg_temp.plan(out p jsonb) language sql stable as $$
  select current_setting('test.plan')::jsonb
$$;

-- ---------------------------------------------------------------------------
-- Privileges.

select set_eq($$
  select p.proname::text from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and p.proname in ('talks_files_add', 'talks_files_remove', 'projects_files_set')
    and p.prosecdef
    and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
$$, array['talks_files_add', 'talks_files_remove', 'projects_files_set'],
  'aiku_agent executes the three file operations, each security definer');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and p.proname in ('file_extension', 'ascii_base_name', 'upload_key', 'upload_extensions',
                      'upload_items', 'talk_files_json', 'project_files_json')
    and (p.prosecdef or has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
      or has_function_privilege('public', p.oid, 'EXECUTE'))
$$, 'the helpers are neither security definer nor executable by aiku_agent or PUBLIC');

-- Keys as createObjectKey (src/lib/storage/keys.ts) makes them.
select is(ops.file_extension('발표 자료.PDF'), '.pdf', 'an extension is lower-cased');
select is(ops.file_extension('.hidden'), '', 'a leading dot is no extension');
select is(ops.ascii_base_name('my deck (final).Pdf'), 'my-deck-final', 'other characters become dashes, trimmed');
select is(ops.ascii_base_name('슬라이드.pdf'), 'file', 'a name with no ASCII left is "file"');
select matches(ops.upload_key('talks', '00000000-0000-4000-8000-0000000000b1', '발표 NeRF.pdf'),
  '^talks/00000000-0000-4000-8000-0000000000b1/[0-9]{13}-[0-9a-f]{16}-NeRF\.pdf$',
  'a key is <scope>/<id>/<ms>-<16 hex>-<ascii name><ext>');

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so its officers are current.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000a1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a3', '99기', '테스트기술', 'junior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

insert into public.member_positions (member_id, generation_number, title)
select '00000000-0000-4000-8000-0000000000a1'::uuid, number, '회장' from public.generations where name = '99기'
union all
select '00000000-0000-4000-8000-0000000000a3'::uuid, number, '기술학술부장' from public.generations where name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

-- Seminar 1회 of 98-2 with one talk that has one file; a project of 98-2 with
-- slides and two pictures.
insert into public.activity_sessions (kind, title, held_on) values ('seminar', '1회', '2098-09-08');
insert into public.session_talks (id, session_id, title)
select '00000000-0000-4000-8000-0000000000b1', s.id, '파일 있는 발표'
from public.activity_sessions s where s.kind = 'seminar' and s.held_on = '2098-09-08';
insert into public.session_talk_speakers (talk_id, member_id, name) values
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', '테스트회원');
insert into public.session_talk_files (id, talk_id, path, name, bytes) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000b1',
   'talks/00000000-0000-4000-8000-0000000000b1/1797000000000-0123456789abcdef-old.pdf', '예전 자료.pdf', 100);
insert into public.projects (id, season_id, title, presentation_path, presentation_name, image_paths)
select '00000000-0000-4000-8000-0000000000c1', s.id, '테스트프로젝트',
  'projects/00000000-0000-4000-8000-0000000000c1/1797000000000-0123456789abcdef-deck.pdf', 'deck.pdf',
  array['projects/00000000-0000-4000-8000-0000000000c1/1797000000000-aaaaaaaaaaaaaaaa-one.png',
        'projects/00000000-0000-4000-8000-0000000000c1/1797000000000-bbbbbbbbbbbbbbbb-two.png']
from public.seasons s where s.name = '98-2';

-- ---------------------------------------------------------------------------
-- As aiku_agent.

grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- What talks.list and projects.get now show.
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,files}',
  '[{"id":"00000000-0000-4000-8000-0000000000f1","name":"예전 자료.pdf","bytes":100}]'::jsonb,
  'talks.list: each talk lists its files by id, name and bytes');
select is(ops.projects_get('00000000-0000-4000-8000-0000000000a1',
    '{"project":"00000000-0000-4000-8000-0000000000c1"}') ->> 'presentation_path',
  'projects/00000000-0000-4000-8000-0000000000c1/1797000000000-0123456789abcdef-deck.pdf',
  'projects.get: shows the key of the slides');
select is(jsonb_array_length(ops.projects_get('00000000-0000-4000-8000-0000000000a1',
    '{"project":"00000000-0000-4000-8000-0000000000c1"}') -> 'image_paths'), 2,
  'projects.get: and of each picture');

-- talks.files_add: who, and what a dry run answers.
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a2',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"a.pdf","bytes":10}],"dry_run":true}') $$,
  '42501', 'OPS_FORBIDDEN', 'talks.files_add: a plain member is refused');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"slides.pptx","bytes":10}],"dry_run":true}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: a file that is not a PDF is refused');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"a.pdf","bytes":0}],"dry_run":true}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: a size below one byte is refused');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b9","files":[{"name":"a.pdf","bytes":10}],"dry_run":true}') $$,
  'P0002', 'OPS_NOT_FOUND', 'talks.files_add: a talk that does not exist is not found');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"1.pdf","bytes":1},{"name":"2.pdf","bytes":1},
    {"name":"3.pdf","bytes":1},{"name":"4.pdf","bytes":1},{"name":"5.pdf","bytes":1}],"dry_run":true}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: more than five files to a talk are refused');

select set_config('test.plan', pg_temp.plan_of($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a3',
  '{"talk":"00000000-0000-4000-8000-0000000000b1",
    "files":[{"name":"발표 슬라이드.PDF","bytes":1234567},{"name":"paper.pdf","bytes":42}],"dry_run":true}') $$)::text, true)
  is not null as planned;
select is((select p -> 'dry_run' from pg_temp.plan()), 'true'::jsonb, 'talks.files_add: tech may run it; a dry run answers with the plan');
select is((select jsonb_array_length(p -> 'uploads') from pg_temp.plan()), 2, 'talks.files_add: one upload per file');
select is((select (p #> '{uploads,0}') - 'path' from pg_temp.plan()),
  '{"arg":"files","index":0,"name":"발표 슬라이드.PDF","bytes":1234567}'::jsonb,
  'talks.files_add: an upload names its argument, place, name and size');
select matches((select p #>> '{uploads,0,path}' from pg_temp.plan()),
  '^talks/00000000-0000-4000-8000-0000000000b1/[0-9]{13}-[0-9a-f]{16}-file\.pdf$',
  'talks.files_add: with a key in the talk''s folder');
select matches((select p #>> '{uploads,1,path}' from pg_temp.plan()),
  '^talks/00000000-0000-4000-8000-0000000000b1/[0-9]{13}-[0-9a-f]{16}-paper\.pdf$',
  'talks.files_add: each file its own key');
select is((select jsonb_array_length(p #> '{talk,files}') from pg_temp.plan()), 3,
  'talks.files_add: the plan shows the talk with its files after');
select is((select p -> 'tables' from pg_temp.plan()), '["session_talk_files"]'::jsonb,
  'talks.files_add: and the one table it changes');
select is(jsonb_array_length(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,files}'), 1,
  'talks.files_add: the dry run kept nothing');

-- talks.files_add: the real run.
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"a.pdf","bytes":10}]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: a real run without the path is refused');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"a.pdf","bytes":10,
    "path":"talks/00000000-0000-4000-8000-0000000000b9/1797000000000-0123456789abcdef-a.pdf"}]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: a path in another talk''s folder is refused');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"a.pdf","bytes":10,
    "path":"talks/00000000-0000-4000-8000-0000000000b1/../other.pdf"}]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: a path of another shape is refused');
select throws_ok($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"a.pdf","bytes":10,
    "path":"talks/00000000-0000-4000-8000-0000000000b1/1797000000000-0123456789abcdef-a.png"}]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: a path with another extension than the name''s is refused');
select is((select jsonb_agg(f - 'id') from jsonb_array_elements(ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
    jsonb_build_object('talk', '00000000-0000-4000-8000-0000000000b1', 'files', jsonb_build_array(
      jsonb_build_object('name', '발표 슬라이드.PDF', 'bytes', 1234567, 'path', (select p #>> '{uploads,0,path}' from pg_temp.plan())),
      jsonb_build_object('name', 'paper.pdf', 'bytes', 42, 'path', (select p #>> '{uploads,1,path}' from pg_temp.plan())))))
    -> 'added') f),
  '[{"name":"발표 슬라이드.PDF","bytes":1234567},{"name":"paper.pdf","bytes":42}]'::jsonb,
  'talks.files_add: the real run keeps the files under the paths of its dry run');
select is((select jsonb_agg(f ->> 'name') from jsonb_array_elements(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,files}') f),
  '["예전 자료.pdf","발표 슬라이드.PDF","paper.pdf"]'::jsonb,
  'talks.files_add: after the files the talk had');
select throws_ok(format($$ select ops.talks_files_add('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":[{"name":"paper.pdf","bytes":42,"path":"%s"}]}') $$,
    (select p #>> '{uploads,1,path}' from pg_temp.plan())),
  '22023', 'OPS_INVALID_ARGS', 'talks.files_add: the same path twice is refused');

-- talks.files_remove: by name and by id.
select throws_ok($$ select ops.talks_files_remove('00000000-0000-4000-8000-0000000000a2',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":["paper.pdf"]}') $$,
  '42501', 'OPS_FORBIDDEN', 'talks.files_remove: a plain member is refused');
select throws_ok($$ select ops.talks_files_remove('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1","files":["없는 파일.pdf"]}') $$,
  'P0002', 'OPS_NOT_FOUND', 'talks.files_remove: a file the talk does not have is not found');
select is(ops.talks_files_remove('00000000-0000-4000-8000-0000000000a3',
    '{"talk":"00000000-0000-4000-8000-0000000000b1","files":["paper.pdf","00000000-0000-4000-8000-0000000000f1"]}')
    -> 'removed',
  '[{"id":"00000000-0000-4000-8000-0000000000f1","name":"예전 자료.pdf","bytes":100}]'::jsonb
    || (select jsonb_agg(f) from jsonb_array_elements(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
          '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,files}') f where f ->> 'name' = 'paper.pdf'),
  'talks.files_remove: tech unlinks one file by name and one by id');
select is((select jsonb_agg(f ->> 'name') from jsonb_array_elements(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,files}') f),
  '["발표 슬라이드.PDF"]'::jsonb, 'talks.files_remove: the other file stays');
select is((ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
    (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":100}') -> 'batches') b where b ->> 'summary' like 'talks.files_remove:%' limit 1))) ->> 'undone')::int, 2,
  'history.undo: brings both file rows back');

-- projects.files_set.
select throws_ok($$ select ops.projects_files_set('00000000-0000-4000-8000-0000000000a2',
  '{"project":"00000000-0000-4000-8000-0000000000c1","presentation":null}') $$,
  '42501', 'OPS_FORBIDDEN', 'projects.files_set: a plain member is refused');
select throws_ok($$ select ops.projects_files_set('00000000-0000-4000-8000-0000000000a1',
  '{"project":"00000000-0000-4000-8000-0000000000c1","images_add":[{"name":"photo.pdf","bytes":10}],"dry_run":true}') $$,
  '22023', 'OPS_INVALID_ARGS', 'projects.files_set: a picture that is not an image is refused');
select throws_ok($$ select ops.projects_files_set('00000000-0000-4000-8000-0000000000a1',
  '{"project":"00000000-0000-4000-8000-0000000000c1","images_remove":["projects/x/1-y-z.png"],"dry_run":true}') $$,
  'P0002', 'OPS_NOT_FOUND', 'projects.files_set: removing a picture the project does not have is not found');

select set_config('test.plan', pg_temp.plan_of($$ select ops.projects_files_set('00000000-0000-4000-8000-0000000000a3',
  '{"project":"00000000-0000-4000-8000-0000000000c1","presentation":{"name":"새 발표.pdf","bytes":2048},
    "images_add":[{"name":"Team Photo.JPG","bytes":4096}],
    "images_remove":["projects/00000000-0000-4000-8000-0000000000c1/1797000000000-aaaaaaaaaaaaaaaa-one.png"],
    "dry_run":true}') $$)::text, true)
  is not null as planned;
select is((select jsonb_agg((u - 'path') || jsonb_build_object('ok', u ->> 'path' ~
    '^projects/00000000-0000-4000-8000-0000000000c1/[0-9]{13}-[0-9a-f]{16}-[A-Za-z0-9._-]+\.(pdf|jpg)$'))
    from jsonb_array_elements((select p -> 'uploads' from pg_temp.plan())) u),
  '[{"arg":"presentation","index":0,"name":"새 발표.pdf","bytes":2048,"ok":true},
    {"arg":"images_add","index":0,"name":"Team Photo.JPG","bytes":4096,"ok":true}]'::jsonb,
  'projects.files_set: tech may run it; the dry run gives the slides and the picture keys in the project''s folder');
select is((select p -> 'unlinked' from pg_temp.plan()),
  '["projects/00000000-0000-4000-8000-0000000000c1/1797000000000-0123456789abcdef-deck.pdf",
    "projects/00000000-0000-4000-8000-0000000000c1/1797000000000-aaaaaaaaaaaaaaaa-one.png"]'::jsonb,
  'projects.files_set: the plan names the slides and the picture it unlinks');
select is(ops.projects_get('00000000-0000-4000-8000-0000000000a1',
    '{"project":"00000000-0000-4000-8000-0000000000c1"}') ->> 'presentation_name', 'deck.pdf',
  'projects.files_set: the dry run kept nothing');
select is(ops.projects_files_set('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'project', '00000000-0000-4000-8000-0000000000c1',
    'presentation', jsonb_build_object('name', '새 발표.pdf', 'bytes', 2048,
      'path', (select p #>> '{uploads,0,path}' from pg_temp.plan())),
    'images_add', jsonb_build_array(jsonb_build_object('name', 'Team Photo.JPG', 'bytes', 4096,
      'path', (select p #>> '{uploads,1,path}' from pg_temp.plan()))),
    'images_remove', jsonb_build_array(
      'projects/00000000-0000-4000-8000-0000000000c1/1797000000000-aaaaaaaaaaaaaaaa-one.png'))) -> 'project',
  jsonb_build_object('id', '00000000-0000-4000-8000-0000000000c1', 'title', '테스트프로젝트',
    'presentation_name', '새 발표.pdf',
    'presentation_path', (select p #>> '{uploads,0,path}' from pg_temp.plan()),
    'image_paths', jsonb_build_array(
      'projects/00000000-0000-4000-8000-0000000000c1/1797000000000-bbbbbbbbbbbbbbbb-two.png',
      (select p #>> '{uploads,1,path}' from pg_temp.plan()))),
  'projects.files_set: the real run replaces the slides, drops one picture and adds the new one after the rest');
select throws_ok($$ select ops.projects_files_set('00000000-0000-4000-8000-0000000000a1',
  '{"project":"00000000-0000-4000-8000-0000000000c1","images_add":[{"name":"x.png","bytes":10,
    "path":"projects/00000000-0000-4000-8000-0000000000c9/1797000000000-0123456789abcdef-x.png"}]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'projects.files_set: a path in another project''s folder is refused');
select is(ops.projects_files_set('00000000-0000-4000-8000-0000000000a1',
    '{"project":"00000000-0000-4000-8000-0000000000c1","presentation":null}') #> '{project,presentation_path}',
  'null'::jsonb, 'projects.files_set: null takes the slides away');
select is((ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
    (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":100}') -> 'batches') b where b ->> 'summary' like 'projects.files_set:%발표자료 삭제' limit 1))) ->> 'undone')::int, 1,
  'history.undo: brings the slides back');
select is(ops.projects_get('00000000-0000-4000-8000-0000000000a1',
    '{"project":"00000000-0000-4000-8000-0000000000c1"}') ->> 'presentation_name', '새 발표.pdf',
  'history.undo: the project has its new slides again');

select * from finish();
rollback;
