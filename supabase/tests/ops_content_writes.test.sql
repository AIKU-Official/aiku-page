-- The ops writes for session talks, projects and tags
-- (20261222000040_ops_content_writes.sql): what each does, its dry run, who is
-- refused, and taking a command back with history.undo. Run with `pnpm db:test`
-- against the local stack. Everything happens in one transaction that is rolled
-- back; the fixtures are made-up people in made-up generations (98기, 99기),
-- seasons (2098) and tags, never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(73);

-- ---------------------------------------------------------------------------
-- Privileges.

select set_eq($$
  select p.proname::text from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and p.proname in ('talks_list', 'talks_add', 'talks_update', 'talks_remove', 'projects_add',
                      'projects_update', 'projects_remove', 'tags_list', 'tags_rename', 'tags_merge',
                      'tags_remove')
    and p.prosecdef
    and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
$$, array['talks_list', 'talks_add', 'talks_update', 'talks_remove', 'projects_add',
          'projects_update', 'projects_remove', 'tags_list', 'tags_rename', 'tags_merge', 'tags_remove'],
  'aiku_agent executes the eleven content operations, each security definer');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'ops'::regnamespace
    and p.proname in ('id_list', 'talk_session', 'run_tracks_label', 'resolve_track', 'member_or_null',
                      'resolve_people', 'guest_warnings', 'talk_keywords', 'talk_title', 'talk_session_json',
                      'talk_json', 'project_files', 'project_json', 'project_link', 'project_award',
                      'resolve_tag', 'resolve_tag_names', 'project_tag_names', 'project_person_is',
                      'project_people_add', 'project_people_remove', 'project_leads_set')
    and (p.prosecdef or has_function_privilege('aiku_agent', p.oid, 'EXECUTE')
      or has_function_privilege('public', p.oid, 'EXECUTE'))
$$, 'the helpers are neither security definer nor executable by aiku_agent or PUBLIC');

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so its officers are current.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000a1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000a3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000a4', '99기', '테스트동명', 'junior'),
  ('00000000-0000-4000-8000-0000000000a5', '98기', '테스트동명', 'senior')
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

-- Seminar 1회 and 2회 in 98-2; Senior Momentum 1회 in 98-여름, whose run has three tracks.
insert into public.activity_sessions (kind, title, held_on) values
  ('seminar', '1회', '2098-09-08'),
  ('seminar', '2회', '2098-09-15'),
  ('momentum', '1회', '2098-07-10');
insert into public.tags (name, abbreviation) values
  ('테스트CV', 'TCV'), ('테스트NLP', 'TNLP'), ('테스트RL', null);
insert into public.program_run_tracks (run_id, tag_id, sort_order)
select s.run_id, t.id, row_number() over (order by t.name)
from public.activity_sessions s, public.tags t
where s.kind = 'momentum' and s.held_on = '2098-07-10' and t.name in ('테스트CV', '테스트NLP', '테스트RL');

-- Seminar 2회 already has two talks: one with slides, one without.
insert into public.session_talks (id, session_id, title, sort_order)
select x.id::uuid, s.id, x.title, x.sort_order
from (values ('00000000-0000-4000-8000-0000000000b1', '슬라이드 있는 발표', 0),
             ('00000000-0000-4000-8000-0000000000b2', '슬라이드 없는 발표', 1)) as x (id, title, sort_order)
cross join public.activity_sessions s
where s.kind = 'seminar' and s.held_on = '2098-09-15';
insert into public.session_talk_speakers (talk_id, member_id, name) values
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', '테스트회원'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', '테스트동명');
insert into public.session_talk_files (talk_id, path, name) values
  ('00000000-0000-4000-8000-0000000000b1',
   'talks/00000000-0000-4000-8000-0000000000b1/slides.pdf', 'slides.pdf');

-- ---------------------------------------------------------------------------
-- As aiku_agent.

grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- Talks: adding.

select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a2',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트회원"}') $$,
  '42501', 'OPS_FORBIDDEN', 'talks.add: a plain member is refused');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트회원","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'talks.add: a dry run answers with the plan');
select is(jsonb_array_length(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks}'), 0,
  'talks.add: the dry run kept nothing');
select is((ops.talks_add('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"세미나","number":1,"speakers":["테스트회원","테스트동명(98)"],
      "guests":"외부발표자","title":"첫 발표","keywords":"트랜스포머, 어텐션, 트랜스포머"}') ->> 'count')::int, 1,
  'talks.add: a talk is added to a session found by season, kind and number');
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,speakers}',
  '[{"name":"테스트회원","member_id":"00000000-0000-4000-8000-0000000000a2"},
    {"name":"테스트동명","member_id":"00000000-0000-4000-8000-0000000000a5"},
    {"name":"외부발표자","member_id":null}]'::jsonb,
  'talks.add: members (a generation telling apart a shared name) and a guest by plain name, in order');
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks,0,keywords}',
  '["트랜스포머","어텐션"]'::jsonb, 'talks.add: keywords are kept once each, in order');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트없음"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'talks.add: a speaker not on the roster is refused, not kept as a plain name');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트동명"}') $$,
  'P0003', 'OPS_AMBIGUOUS', 'talks.add: a name two members share is refused');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트회원","guests":"테스트회원"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.add: the same name twice is refused');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-여름","kind":"momentum","number":1,"speakers":"테스트회원"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.add: a talk without a track is refused where the run has tracks');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-여름","kind":"momentum","number":1,"speakers":"테스트회원","track":"없는트랙"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.add: a track the run does not name is refused');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트회원","track":"TCV"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.add: a track is refused where the run has none');
select is(ops.talks_add('00000000-0000-4000-8000-0000000000a3',
    '{"season":"98-여름","kind":"momentum","number":1,"speakers":"테스트회원","track":"tcv"}') #>> '{talks,0,track}',
  '테스트CV', 'talks.add: tech may add talks; a track by its abbreviation, in any case');
select is((ops.talks_add('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트임원, 테스트기술","each":true}') ->> 'count')::int, 2,
  'talks.add: each makes one talk per speaker');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","kind":"세미나","number":1,"speakers":"테스트임원, 테스트기술","each":true,"title":"x"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.add: each takes no title');
select throws_ok($$ select ops.talks_add('00000000-0000-4000-8000-0000000000a1',
  '{"session":"00000000-0000-4000-8000-0000000000ff","speakers":"테스트임원"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'talks.add: an unknown session id is not found');

-- Talks: listing.

select is(jsonb_array_length(ops.talks_list('00000000-0000-4000-8000-0000000000a2',
    '{"season":"98-2","kind":"세미나"}') -> 'sessions'), 2,
  'talks.list: a member may list a kind''s sessions in a season');
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"세미나"}') #>> '{sessions,0,talks,2,speakers,0,name}', '테스트기술',
  'talks.list: the talks come in session order, the added ones after the others');
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-여름","kind":"시니어 모멘텀","number":1}') #> '{sessions,0,tracks}',
  '["테스트CV","테스트NLP","테스트RL"]'::jsonb, 'talks.list: a session shows its run''s tracks');

-- Talks: changing.

select throws_ok(format($$ select ops.talks_update('00000000-0000-4000-8000-0000000000a1', '%s') $$,
    jsonb_build_object('talks', jsonb_build_array(
      ops.talks_list('00000000-0000-4000-8000-0000000000a1', '{"season":"98-2","kind":"seminar","number":1}') #>> '{sessions,0,talks,0,id}',
      ops.talks_list('00000000-0000-4000-8000-0000000000a1', '{"season":"98-2","kind":"seminar","number":1}') #>> '{sessions,0,talks,1,id}'),
      'title', 'x')),
  '22023', 'OPS_INVALID_ARGS', 'talks.update: a title is changed one talk at a time');
select is((ops.talks_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'talk', ops.talks_list('00000000-0000-4000-8000-0000000000a1', '{"season":"98-2","kind":"seminar","number":1}') #>> '{sessions,0,talks,0,id}',
    'title', '고친 제목', 'speakers', '테스트임원')) #> '{talks,0}') - 'id' - 'files',
  '{"title":"고친 제목","keywords":["트랜스포머","어텐션"],"track":null,
    "speakers":[{"name":"테스트임원","member_id":"00000000-0000-4000-8000-0000000000a1"}]}'::jsonb,
  'talks.update: the title and the speakers of one talk change; its keywords stay');
select is((ops.talks_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'talks', (select jsonb_agg(t -> 'id') from jsonb_array_elements(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
      '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks}') t),
    'keywords', '["공통"]'::jsonb)) ->> 'count')::int, 3,
  'talks.update: keywords change on several talks at once');
select is((select count(*)::int from jsonb_array_elements(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":1}') #> '{sessions,0,talks}') t
    where t -> 'keywords' = '["공통"]'),
  3, 'talks.update: every one of them now has them');
select throws_ok(format($$ select ops.talks_update('00000000-0000-4000-8000-0000000000a1', '%s') $$,
    jsonb_build_object('talk', ops.talks_list('00000000-0000-4000-8000-0000000000a1',
      '{"season":"98-여름","kind":"momentum","number":1}') #>> '{sessions,0,talks,0,id}', 'track', '')),
  '22023', 'OPS_INVALID_ARGS', 'talks.update: a talk cannot lose its track where the run has tracks');
select is(ops.talks_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'talk', ops.talks_list('00000000-0000-4000-8000-0000000000a1', '{"season":"98-여름","kind":"momentum","number":1}') #>> '{sessions,0,talks,0,id}',
    'track', '테스트nlp')) #>> '{talks,0,track}',
  '테스트NLP', 'talks.update: a talk moves to another of its run''s tracks');
select throws_ok($$ select ops.talks_update('00000000-0000-4000-8000-0000000000a1',
  '{"talk":"00000000-0000-4000-8000-0000000000b1"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.update: nothing to change is refused');

-- Talks: removing, and taking it back.

select throws_ok($$ select ops.talks_remove('00000000-0000-4000-8000-0000000000a1',
  '{"talks":["00000000-0000-4000-8000-0000000000b1"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'talks.remove: a talk with slides is refused without force');
select throws_ok($$ select ops.talks_remove('00000000-0000-4000-8000-0000000000a3',
  '{"talks":["00000000-0000-4000-8000-0000000000b2"],"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'talks.remove: a talk without slides needs no force, and tech may remove it');
select throws_ok($$ select ops.talks_remove('00000000-0000-4000-8000-0000000000a1',
  '{"talks":["00000000-0000-4000-8000-0000000000b1"],"force":true,"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'talks.remove: a dry run answers with the plan');
select is((ops.talks_remove('00000000-0000-4000-8000-0000000000a1',
    '{"talks":["00000000-0000-4000-8000-0000000000b1"],"force":true}') ->> 'files_removed')::int, 1,
  'talks.remove: with force the talk goes, with its file row');
select is(jsonb_array_length(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":2}') #> '{sessions,0,talks}'), 1,
  'talks.remove: one talk is left');
-- Batches made in one transaction share created_at, so the batch is picked by its summary:
-- the newest of that one, whatever this database holds.
select is((ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
    (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":100}') -> 'batches') with ordinality as h (b, place)
      where b ->> 'summary' = 'talks.remove: 발표 1개' order by place limit 1))) ->> 'undone')::int, 3,
  'history.undo: takes back the talk, its speaker and its file row');
select is((ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","kind":"seminar","number":2}') #> '{sessions,0,talks,0}') - 'speakers' - 'keywords' - 'track'
    #- '{files,0,id}',
  '{"id":"00000000-0000-4000-8000-0000000000b1","title":"슬라이드 있는 발표","files":[{"name":"slides.pdf","bytes":null}]}'::jsonb,
  'history.undo: the talk is back where it was, with its file');

-- Projects: adding.

select throws_ok($$ select ops.projects_add('00000000-0000-4000-8000-0000000000a2',
  '{"season":"98-2","title":"테스트프로젝트1"}') $$,
  '42501', 'OPS_FORBIDDEN', 'projects.add: a plain member is refused');
select throws_ok($$ select ops.projects_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","title":"테스트프로젝트1","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'projects.add: a dry run answers with the plan');
select is(ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트"}') ->> 'count', '0',
  'projects.add: the dry run kept nothing');
select throws_ok($$ select ops.projects_add('00000000-0000-4000-8000-0000000000a1',
  '{"title":"테스트프로젝트1"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'projects.add: a project needs its season');
select throws_ok($$ select ops.projects_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","title":"테스트프로젝트1","members":"테스트없음"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'projects.add: a participant not on the roster is refused unless given as a guest');
select is(ops.projects_add('00000000-0000-4000-8000-0000000000a3',
    '{"season":"98-2","title":"테스트프로젝트1","one_line":"한 줄","github_url":"https://example.com/x",
      "members":"테스트회원, 테스트임원","guests":"외부참가자","leads":"테스트임원",
      "tags":["테스트태그A","테스트태그B"]}') #> '{project,members}',
  '[{"name":"테스트회원","role":"member","member_id":"00000000-0000-4000-8000-0000000000a2"},
    {"name":"테스트임원","role":"lead","member_id":"00000000-0000-4000-8000-0000000000a1"},
    {"name":"외부참가자","role":"member","member_id":null}]'::jsonb,
  'projects.add: tech adds a project; members, a guest by plain name and a lead among them');
select is(ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트1"}') #> '{projects,0,tags}',
  '["테스트태그A","테스트태그B"]'::jsonb, 'projects.add: its tags, through set_project_tags');
select is(ops.projects_add('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-2","title":"테스트프로젝트2","guests":"테스트회원","tags":"테스트태그a"}')
    - 'project' - 'rows_changed' - 'tables' - 'batch',
  '{"new_tags":[],"dry_run":false,"warnings":["명단에 같은 이름의 회원이 있으나 guests로 입력되었습니다: 테스트회원. 그 회원이 맞다면 회원으로 다시 입력해 주세요."]}'::jsonb,
  'projects.add: a guest named like a member is kept with a warning; a tag in another case is the existing one');

select throws_ok($$ select ops.projects_add('00000000-0000-4000-8000-0000000000a1',
  '{"season":"98-2","title":"테스트프로젝트3","members":"테스트회원","leads":[]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'projects.add: leads, when given, name at least one');

-- Projects: changing.

select is(ops.projects_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'project', ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트1"}') #>> '{projects,0,id}',
    'add_members', '테스트기술', 'remove_members', '외부참가자')) #> '{projects,0,members}',
  '[{"name":"테스트회원","role":"member","member_id":"00000000-0000-4000-8000-0000000000a2"},
    {"name":"테스트임원","role":"lead","member_id":"00000000-0000-4000-8000-0000000000a1"},
    {"name":"테스트기술","role":"member","member_id":"00000000-0000-4000-8000-0000000000a3"}]'::jsonb,
  'projects.update: add_members and remove_members edit the participants');
select is(ops.projects_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'projects', (select jsonb_agg(p -> 'id') from jsonb_array_elements(ops.projects_list(
      '00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트"}') -> 'projects') p),
    'add_tags', '테스트태그C')) - 'projects' - 'rows_changed' - 'tables' - 'batch',
  '{"count":2,"new_tags":["테스트태그C"],"dry_run":false}'::jsonb,
  'projects.update: add_tags on several projects at once, saying which tags are new');
select is((select count(*)::int from jsonb_array_elements(ops.projects_list('00000000-0000-4000-8000-0000000000a1',
    '{"query":"테스트프로젝트"}') -> 'projects') p where p -> 'tags' ? '테스트태그C'), 2,
  'projects.update: both projects have the tag');
select throws_ok(format($$ select ops.projects_update('00000000-0000-4000-8000-0000000000a1', '%s') $$,
    jsonb_build_object('projects', (select jsonb_agg(p -> 'id') from jsonb_array_elements(ops.projects_list(
      '00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트"}') -> 'projects') p), 'title', 'x')),
  '22023', 'OPS_INVALID_ARGS', 'projects.update: a title is changed one project at a time');
select throws_ok(format($$ select ops.projects_update('00000000-0000-4000-8000-0000000000a3', '%s') $$,
    jsonb_build_object('project', ops.projects_list('00000000-0000-4000-8000-0000000000a1',
      '{"query":"테스트프로젝트1"}') #>> '{projects,0,id}', 'award_rank', 1)),
  '42501', 'OPS_FORBIDDEN', 'projects.update: tech may not set a placing, which counts as points');
select is(ops.projects_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'project', ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트1"}') #>> '{projects,0,id}',
    'award_rank', 1)) #>> '{projects,0,award_rank}', '1',
  'projects.update: the president sets a placing');
select throws_ok(format($$ select ops.projects_update('00000000-0000-4000-8000-0000000000a1', '%s') $$,
    jsonb_build_object('project', ops.projects_list('00000000-0000-4000-8000-0000000000a1',
      '{"query":"테스트프로젝트2"}') #>> '{projects,0,id}', 'award_rank', 1)),
  '22023', 'OPS_INVALID_ARGS', 'projects.update: a placing another project of the season holds is refused');
select is((ops.projects_update('00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'project', ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트1"}') #>> '{projects,0,id}',
    'members', '테스트임원(99), 테스트동명(99)', 'remove_tags', '테스트태그c', 'github_url', '')) #> '{projects,0}')
    - 'id' - 'season' - 'files' - 'markdown_chars' - 'one_line' - 'title' - 'award_rank',
  '{"github_url":null,
    "members":[{"name":"테스트임원","role":"lead","member_id":"00000000-0000-4000-8000-0000000000a1"},
               {"name":"테스트동명","role":"member","member_id":"00000000-0000-4000-8000-0000000000a4"}],
    "tags":["테스트태그A","테스트태그B"]}'::jsonb,
  'projects.update: members replaces the participants (a lead who stays still leads), remove_tags and an empty link');

-- Projects: removing, and taking it back.

select throws_ok(format($$ select ops.projects_remove('00000000-0000-4000-8000-0000000000a3', '%s') $$,
    jsonb_build_object('projects', ops.projects_list('00000000-0000-4000-8000-0000000000a1',
      '{"query":"테스트프로젝트1"}') #>> '{projects,0,id}')),
  '42501', 'OPS_FORBIDDEN', 'projects.remove: tech may not remove an awarded project');
select is((ops.projects_remove('00000000-0000-4000-8000-0000000000a3', jsonb_build_object(
    'projects', ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트2"}') #>> '{projects,0,id}'))
    ->> 'count')::int, 1,
  'projects.remove: tech removes a project without a placing or files');
select is(ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트2"}') ->> 'count', '0',
  'projects.remove: it is gone');
select lives_ok($$ select ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
    (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":100}') -> 'batches') b where b ->> 'summary' = 'projects.remove: 테스트프로젝트2'))) $$,
  'history.undo: takes back the removal');
select is((ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트2"}') #> '{projects,0}')
    - 'id' - 'one_line' - 'season' - 'award_rank',
  '{"title":"테스트프로젝트2","members":["테스트회원"],"tags":["테스트태그A","테스트태그C"]}'::jsonb,
  'history.undo: the project is back with its participant and tags');

-- Tags.

select is((select jsonb_agg(t - 'id' order by t ->> 'name')
    from jsonb_array_elements(ops.tags_list('00000000-0000-4000-8000-0000000000a2', '{"query":"테스트태그"}') -> 'tags') t),
  '[{"name":"테스트태그A","abbreviation":null,"projects":2,"aikuthons":0,"tracks":0,"talks":0},
    {"name":"테스트태그B","abbreviation":null,"projects":1,"aikuthons":0,"tracks":0,"talks":0},
    {"name":"테스트태그C","abbreviation":null,"projects":1,"aikuthons":0,"tracks":0,"talks":0}]'::jsonb,
  'tags.list: a member may list the tags, each with how often it is used');
select is(ops.tags_list('00000000-0000-4000-8000-0000000000a1', '{"query":"tcv"}') #>> '{tags,0,tracks}', '1',
  'tags.list: a tag is also found by its abbreviation, and counts as a track');
select throws_ok($$ select ops.tags_rename('00000000-0000-4000-8000-0000000000a2',
  '{"tag":"테스트태그B","name":"테스트태그B2"}') $$,
  '42501', 'OPS_FORBIDDEN', 'tags.rename: a plain member is refused');
select throws_ok($$ select ops.tags_rename('00000000-0000-4000-8000-0000000000a1',
  '{"tag":"테스트태그B","name":"테스트태그C"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'tags.rename: a name another tag has is refused (that is a merge)');
select is((ops.tags_rename('00000000-0000-4000-8000-0000000000a3',
    '{"tag":"테스트태그B","name":"테스트태그B2","abbreviation":"TB2"}') -> 'tag') - 'id',
  '{"name":"테스트태그B2","abbreviation":"TB2"}'::jsonb, 'tags.rename: tech renames a tag and gives it an abbreviation');
select throws_ok($$ select ops.tags_merge('00000000-0000-4000-8000-0000000000a1',
  '{"tags":"tb2, 테스트태그C","into":"테스트태그A","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'tags.merge: a dry run answers with the plan');
select is(ops.tags_merge('00000000-0000-4000-8000-0000000000a1',
    '{"tags":"tb2, 테스트태그C","into":"테스트태그A"}') - 'rows_changed' - 'tables' - 'batch' - 'into',
  '{"merged":["테스트태그B2","테스트태그C"],"created":false,"dry_run":false,
    "moved":{"projects":2,"aikuthons":0,"tracks":0,"talks":0}}'::jsonb,
  'tags.merge: several tags merge into one (one by its abbreviation)');
select is((select jsonb_agg(t - 'id' order by t ->> 'name')
    from jsonb_array_elements(ops.tags_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트태그"}') -> 'tags') t),
  '[{"name":"테스트태그A","abbreviation":"TB2","projects":2,"aikuthons":0,"tracks":0,"talks":0}]'::jsonb,
  'tags.merge: only the target is left, with every link and the one abbreviation');
select is(ops.tags_merge('00000000-0000-4000-8000-0000000000a1',
    '{"tags":"테스트RL","into":"테스트CV"}') -> 'moved',
  '{"projects":0,"aikuthons":0,"tracks":1,"talks":0}'::jsonb,
  'tags.merge: a track merges into another track of its run');
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-여름","kind":"momentum","number":1}') #> '{sessions,0,tracks}',
  '["테스트CV","테스트NLP"]'::jsonb, 'tags.merge: the run names one track fewer');
select throws_ok($$ select ops.tags_remove('00000000-0000-4000-8000-0000000000a1',
  '{"tags":"테스트CV","force":true}') $$,
  '22023', 'OPS_INVALID_ARGS', 'tags.remove: a track is never removed, even with force');
select throws_ok($$ select ops.tags_remove('00000000-0000-4000-8000-0000000000a1',
  '{"tags":"테스트태그A"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'tags.remove: a tag still used is refused without force');
select is(ops.tags_remove('00000000-0000-4000-8000-0000000000a1',
    '{"tags":"테스트태그A","force":true}') -> 'tags',
  '[{"name":"테스트태그A","projects":2,"aikuthons":0}]'::jsonb,
  'tags.remove: with force the tag goes with its links');
select is(ops.projects_list('00000000-0000-4000-8000-0000000000a1', '{"query":"테스트프로젝트1"}') #> '{projects,0,tags}',
  '[]'::jsonb, 'tags.remove: the project has no tags left');
select lives_ok($$ select ops.history_undo('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('batch',
    (select b ->> 'id' from jsonb_array_elements(ops.history_list('00000000-0000-4000-8000-0000000000a1',
      '{"limit":100}') -> 'batches') b where b ->> 'summary' = 'tags.merge: 테스트RL → 테스트CV'))) $$,
  'history.undo: takes back the merge of a track');
select is(ops.talks_list('00000000-0000-4000-8000-0000000000a1',
    '{"season":"98-여름","kind":"momentum","number":1}') #> '{sessions,0,tracks}',
  '["테스트CV","테스트NLP","테스트RL"]'::jsonb, 'history.undo: the run names the merged track again');

select * from finish();
rollback;
