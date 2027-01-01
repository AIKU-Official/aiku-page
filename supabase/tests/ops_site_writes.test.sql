-- The ops writes for what the public site shows: news, recruiting rounds,
-- seasons and AIKUTHONs (20261222000050_ops_site_writes.sql). Run with
-- `pnpm db:test` against the local stack. Everything happens in one
-- transaction that is rolled back; the fixtures are made-up people in made-up
-- generations (98기, 99기) and seasons (2098, 2099), never real members.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(151);

-- ---------------------------------------------------------------------------
-- Fixtures: 99기 is newer than any real generation, so its officers are current.

insert into public.generations (name) values ('98기'), ('99기');

insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, x.grade
from (values
  ('00000000-0000-4000-8000-0000000000b1', '99기', '테스트임원', 'junior'),
  ('00000000-0000-4000-8000-0000000000b2', '99기', '테스트회원', 'junior'),
  ('00000000-0000-4000-8000-0000000000b3', '99기', '테스트기술', 'junior'),
  ('00000000-0000-4000-8000-0000000000b4', '99기', '테스트동명', 'junior'),
  ('00000000-0000-4000-8000-0000000000b5', '98기', '테스트동명', 'senior')
) as x (id, generation, name, grade)
join public.generations g on g.name = x.generation;

insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values
  ('00000000-0000-4000-8000-0000000000b1', '회장'),
  ('00000000-0000-4000-8000-0000000000b3', '기술학술부장')
) as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);

-- Whatever news and rounds this database holds are out of the way until the rollback.
delete from public.news;
delete from public.recruitments;

grant usage on schema extensions to aiku_agent;
grant execute on all functions in schema extensions to aiku_agent;
grant aiku_agent to postgres;
set local role aiku_agent;

-- ---------------------------------------------------------------------------
-- News.

select lives_ok($$ select ops.news_list('00000000-0000-4000-8000-0000000000b2', '{}') $$,
  'any member may read the news, as the home page shows it');
select throws_ok($$ select ops.news_add('00000000-0000-4000-8000-0000000000b2', '{"title":"테스트 소식"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not add news');
select throws_ok($$ select ops.news_add('00000000-0000-4000-8000-0000000000b1',
                    '{"title":"테스트 소식","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of news.add answers with its plan');
select is((select count(*)::integer from jsonb_array_elements(
            ops.news_list('00000000-0000-4000-8000-0000000000b1', '{"limit":100}') -> 'news') n
          where n ->> 'title' = '테스트 소식'), 0, 'the dry run kept nothing');
select throws_ok($$ select ops.news_add('00000000-0000-4000-8000-0000000000b1',
                    '{"title":"테스트 소식","link_url":"javascript:alert(1)"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a link that is neither http(s) nor a site path is refused');
select ok(set_config('test.news', ops.news_add('00000000-0000-4000-8000-0000000000b1',
            '{"title":"테스트 소식","summary":"요약","link_url":"/contact"}') -> 'news' ->> 'id', true) is not null,
  'news.add stores a news item');
select is(ops.news_list('00000000-0000-4000-8000-0000000000b1', '{"limit":1}') -> 'news' -> 0 ->> 'id',
  current_setting('test.news'), 'the new item comes first, as on the home page');
select is(ops.news_list('00000000-0000-4000-8000-0000000000b1', '{"limit":1}') -> 'news' -> 0 ->> 'published_on',
  ((now() at time zone 'Asia/Seoul')::date)::text, 'published_on defaults to today in Korea');
select is((select string_agg(ops.news_update('00000000-0000-4000-8000-0000000000b1',
              jsonb_build_object('news', current_setting('test.news'), 'published_on', d)) -> 'news' ->> 'published_on', ' ' order by o)
            from unnest(array['2098', '2098-10', '2098-10-19']) with ordinality as t(d, o)), '2098 2098-10 2098-10-19',
  'published_on may be a year, a month or a day, and is given back as it was given');
select throws_ok($$ select ops.news_update('00000000-0000-4000-8000-0000000000b1',
                    jsonb_build_object('news', current_setting('test.news'), 'published_on', '2098-13')) $$,
  '22023', 'OPS_INVALID_ARGS', 'a month that does not exist is refused');
select is(ops.news_update('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('news', current_setting('test.news'), 'title', '고친 소식', 'summary', '요약'))
          -> 'changed', '["title"]'::jsonb,
  'news.update changes only the fields that differ');
select is(ops.news_update('00000000-0000-4000-8000-0000000000b3',
            jsonb_build_object('news', current_setting('test.news'), 'link_url', ''))
          -> 'news' -> 'link_url', 'null'::jsonb,
  'the 기술학술부장 may write news, and an empty link clears it');
select is((ops.news_remove('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('news', jsonb_build_array(current_setting('test.news')))) ->> 'count')::integer,
  1, 'news.remove deletes the items it is given');

-- Papers and awards, with the members concerned.
select ok(set_config('test.paper', ops.publications_add('00000000-0000-4000-8000-0000000000b1',
            '{"title":"테스트 논문","venue":"TEST 2099","published_on":"2099-05-01","members":["테스트회원","테스트동명(98)"]}')
          -> 'publication' ->> 'id', true) is not null, 'publications.add takes a paper with its members');
select is(ops.publications_list('00000000-0000-4000-8000-0000000000b2', '{"limit":1}') -> 'publications' -> 0 -> 'members',
  '[{"name":"테스트회원","member_id":"00000000-0000-4000-8000-0000000000b2","author_position":null},
    {"name":"테스트동명","member_id":"00000000-0000-4000-8000-0000000000b5","author_position":null}]'::jsonb,
  'publications.list gives the members in the order named, and any member may read it');
select is((ops.publications_list('00000000-0000-4000-8000-0000000000b2', '{"member":"테스트회원"}') ->> 'count')::integer, 1,
  'publications.list narrows to one member');
select is((ops.news_list('00000000-0000-4000-8000-0000000000b2', '{"member":"테스트회원"}') ->> 'count')::integer, 0,
  'news.list does not give papers');
select throws_ok($$ select ops.news_list('00000000-0000-4000-8000-0000000000b2', '{"kind":"paper"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a paper is not a kind of news');
select throws_ok($$ select ops.publications_add('00000000-0000-4000-8000-0000000000b2', '{"title":"테스트 논문"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not add papers');
select throws_ok(format($$ select ops.%s('00000000-0000-4000-8000-0000000000b1', %L::jsonb) $$, op,
                   jsonb_build_object(key, current_setting('test.paper'), 'title', '테스트')
                   - case when op like '%remove' then 'title' else '' end), 'P0002', 'OPS_NOT_FOUND', why)
from (values ('news_update', 'news', 'news.update refuses a paper'), ('news_remove', 'news', 'news.remove refuses a paper')) t(op, key, why);
select is(ops.publications_update('00000000-0000-4000-8000-0000000000b1', jsonb_build_object('publication', current_setting('test.paper'),
            'arxiv_url', 'https://arxiv.org/abs/2601.00001', 'huggingface_url', 'https://huggingface.co/papers/2601.00001',
            'github_url', 'https://github.com/test/test', 'project_url', 'https://test.example/')) -> 'changed',
  '["arxiv_url", "github_url", "huggingface_url", "project_url"]'::jsonb, 'a paper keeps its four links');
select is(ops.publications_update('00000000-0000-4000-8000-0000000000b1', jsonb_build_object('publication', current_setting('test.paper'),
            'arxiv_url', '')) -> 'publication' -> 'arxiv_url', 'null'::jsonb, 'an empty address clears a link');
select throws_ok(format($$ select ops.publications_update('00000000-0000-4000-8000-0000000000b1', %L::jsonb) $$,
                   jsonb_build_object('publication', current_setting('test.paper'), key, 'https://test.example/github.com/')),
  '22023', 'OPS_INVALID_ARGS', key || ' is refused on another site')
from unnest(array['arxiv_url', 'huggingface_url', 'github_url']) key;
select throws_ok($$ select ops.news_add('00000000-0000-4000-8000-0000000000b1',
                    '{"kind":"award","title":"테스트 수상","members":["명단에없는사람"]}') $$,
  'P0002', 'OPS_NOT_FOUND', 'someone not on the roster is refused');
select is(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('publication', current_setting('test.paper'), 'members', '["테스트동명(99)","테스트동명(98)"]'::jsonb))
          -> 'changed', '["members"]'::jsonb, 'publications.update replaces the members, two of one name included');
select is((select string_agg(p ->> 'member_id', ' ') from jsonb_array_elements(
             ops.publications_list('00000000-0000-4000-8000-0000000000b1', '{"limit":1}') -> 'publications' -> 0 -> 'members') p),
  '00000000-0000-4000-8000-0000000000b4 00000000-0000-4000-8000-0000000000b5', 'publications.update: exactly those named, in order');
reset role;
update public.members set name = '테스트개명' where id = '00000000-0000-4000-8000-0000000000b4';
select is((select p.name from public.news_members p where p.member_id = '00000000-0000-4000-8000-0000000000b4'),
  '테스트개명', 'a renamed member takes the new name in the news');
update public.members set name = '테스트동명' where id = '00000000-0000-4000-8000-0000000000b4';
set local role aiku_agent;
select is(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('publication', current_setting('test.paper'), 'people_count', 5)) -> 'publication' -> 'people_count', '5'::jsonb,
  'people_count keeps everyone on a paper, members or not');
select throws_ok($$ select ops.publications_update('00000000-0000-4000-8000-0000000000b1',
                    jsonb_build_object('publication', current_setting('test.paper'), 'people_count', 1)) $$,
  '22023', 'OPS_INVALID_ARGS', 'fewer people than the members named is refused');
select throws_ok($$ select ops.publications_add('00000000-0000-4000-8000-0000000000b1',
                    '{"title":"테스트 논문","members":["테스트회원","테스트동명(98)"],"people_count":1}') $$,
  '22023', 'OPS_INVALID_ARGS', 'publications.add refuses it too');
select is((select string_agg(p ->> 'member_id' || ' ' || (p ->> 'author_position'), ', ')
           from jsonb_array_elements(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
             jsonb_build_object('publication', current_setting('test.paper'), 'members', '["테스트동명(99)","테스트동명(98)"]'::jsonb,
               'author_positions', '[4, 1]'::jsonb)) -> 'publication' -> 'members') p),
  '00000000-0000-4000-8000-0000000000b5 1, 00000000-0000-4000-8000-0000000000b4 4',
  'author_positions follow members, who are kept in author order');
select is((select string_agg(p ->> 'member_id' || ' ' || (p ->> 'author_position'), ', ')
           from jsonb_array_elements(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
             jsonb_build_object('publication', current_setting('test.paper'), 'members', '["테스트동명(99)","테스트동명(98)"]'::jsonb,
               'author_positions', '["1*", "1*"]'::jsonb)) -> 'publication' -> 'members') p),
  '00000000-0000-4000-8000-0000000000b4 1*, 00000000-0000-4000-8000-0000000000b5 1*',
  'co-first authors share the first place, in the order listed');
select is((select string_agg(coalesce(p ->> 'author_position', '-'), ', ')
           from jsonb_array_elements(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
             jsonb_build_object('publication', current_setting('test.paper'), 'members', '["테스트회원","테스트동명(99)"]'::jsonb))
             -> 'publication' -> 'members') p), '1*, -', 'a member who stays keeps their place');
select throws_ok(format($$ select ops.publications_update('00000000-0000-4000-8000-0000000000b1', %L::jsonb) $$,
                    jsonb_build_object('publication', current_setting('test.paper')) || args), '22023', 'OPS_INVALID_ARGS', why)
from (values
  ('{"author_positions":[1]}'::jsonb, 'author_positions without members is refused'),
  ('{"members":["테스트회원","테스트동명(99)"],"author_positions":[1]}', 'a place for each member, or none'),
  ('{"members":["테스트회원","테스트동명(99)"],"author_positions":[2,2]}', 'one place cannot be two members'''),
  ('{"members":["테스트회원","테스트동명(99)"],"author_positions":["1*",1]}', 'a sole first author beside a co-first one is refused'),
  ('{"members":["테스트회원"],"author_positions":[6]}', 'a place past people_count is refused')) t(args, why);
select is(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('publication', current_setting('test.paper'), 'people_count', 0)) -> 'publication' -> 'people_count', 'null'::jsonb,
  'people_count 0 clears it');
select is(ops.publications_update('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('publication', current_setting('test.paper'), 'members', '[]'::jsonb, 'venue', ''))
          -> 'changed', '["members", "venue"]'::jsonb, 'an empty list clears the members, an empty venue the venue');
select is((ops.publications_remove('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('publications', current_setting('test.paper'))) ->> 'count')::integer, 1, 'publications.remove takes one id too');

-- A paper's conference, and how many a year.
select is((select string_agg(coalesce(ops.publications_add('00000000-0000-4000-8000-0000000000b1',
              jsonb_build_object('title', '테스트 집계', 'venue', v, 'published_on', d, 'members', m))
              -> 'publication' ->> 'venue_name', '-'), ', ' order by o)
            from (values (1, 'TCONF 2096 Highlight', '2096', '["테스트회원"]'::jsonb),
                         (2, 'TCONF 2098', '2098-06', '[]'), (3, '테스트논문지', '2098', '[]'),
                         (4, 'TTCONF 2098', '', '[]'))
              as t(o, v, d, m)),
  'TCONF, TCONF, -, TTCONF', 'a paper''s venue_name is its conference without year and track; a journal has none');
select is(ops.news_add('00000000-0000-4000-8000-0000000000b1', '{"kind":"award","title":"테스트 집계","venue":"TCONF 2098"}')
          -> 'news' ?| array['venue_name', 'arxiv_url', 'author_position'], false, 'news.add takes an award, which has none of a paper''s fields');
select is(ops.publications_stats('00000000-0000-4000-8000-0000000000b2', '{}'),
  '{"count":4,"years":[{"year":2096,"count":1},{"year":2097,"count":0},{"year":2098,"count":2}],
    "venues":[{"venue_name":"TCONF","count":2,"years":[{"year":2096,"count":1},{"year":2098,"count":1}]},
              {"venue_name":"TTCONF","count":1,"years":[]},
              {"venue_name":"테스트논문지","count":1,"years":[{"year":2098,"count":1}]}]}'::jsonb,
  'publications.stats counts papers by year, empty years too, and by conference; the undated are in the totals only');
select is(ops.publications_stats('00000000-0000-4000-8000-0000000000b2', '{"venues":"tconf","member":"테스트회원"}') -> 'years',
  '[{"year":2096,"count":1}]'::jsonb, 'publications.stats narrows by conference and member together');
select is(ops.publications_stats('00000000-0000-4000-8000-0000000000b2', '{"venues":["NONE"]}'),
  '{"count":0,"years":[],"venues":[]}'::jsonb, 'publications.stats of nothing is empty');
select is((select string_agg(ops.publications_list('00000000-0000-4000-8000-0000000000b2',
              jsonb_build_object('venues', v)) ->> 'count', ' ' order by o)
            from unnest(array['tconf', 'TCONF 2096', 'TCONF 209', 'TCONF, 테스트논문지']) with ordinality as t(v, o)),
  '2 1 0 3', 'publications.list finds venues by whole words from the start, in any case, any of several');

-- ---------------------------------------------------------------------------
-- Recruiting rounds.

select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b2',
                    '{"generation":100,"recruiting_start_day":"2098-03-02","recruiting_close_day":"2098-03-09","apply_url":"https://example.com"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not add a recruiting round');
select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":99,"recruiting_start_day":"2098-03-02","recruiting_close_day":"2098-03-09","apply_url":"https://example.com"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'the generation in office is given no round still to come, which would end its term');
select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_start_day":"2098-03-10","recruiting_close_day":"2098-03-01","apply_url":"https://example.com"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a round that closes before it opens is refused');
select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_start_day":"2098-03-02","recruiting_close_day":"2098-03-09","apply_url":"example.com"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an apply link without http(s) is refused');
select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_start_day":"2098-02-30","recruiting_close_day":"2098-03-09","apply_url":"https://example.com"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a day the calendar lacks is refused');
select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_start_day":"2098-03-02","recruiting_close_day":"2098-03-09","apply_url":"https://example.com","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of recruitments.add answers with its plan');
select is(ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
            '{"generation":100,"recruiting_start_day":"2098-03-02","recruiting_close_day":"2098-03-09","apply_url":"https://example.com"}')
          -> 'round' ->> 'announced_from', '2098-03-02',
  'recruitments.add stores a round; announced_from defaults to recruiting_start_day');
select throws_ok($$ select ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_start_day":"2098-03-02","recruiting_close_day":"2098-03-09","apply_url":"https://example.com"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a second round for the same generation is refused');
select throws_ok($$ select ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"announced_from":"2098-03-05"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an announcement that starts after applications open is refused');
select throws_ok($$ select ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":97,"recruiting_close_day":"2098-03-12"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a round that does not exist is not found');
select throws_ok($$ select ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_close_day":"2098-03-12","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of recruitments.update answers with its plan');
select is((ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
            '{"generation":100,"recruiting_close_day":"2098-03-12","announced_until":"2098-03-20"}') -> 'round')
          - 'id' - 'apply_url' - 'shared_rights_day' - 'handover_day',
  '{"generation_number": 100, "announced_from": "2098-03-02", "recruiting_start_day": "2098-03-02",
    "recruiting_close_day": "2098-03-12", "recruiting_final_day": null, "announced_until": "2098-03-20"}'::jsonb,
  'recruitments.update moves the days it is given');
select throws_ok($$ select ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_final_day":"2098-03-10"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'results announced before applications close are refused');
select throws_ok($$ select ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
                    '{"generation":100,"recruiting_final_day":"2098-03-25"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'results announced after the announcement ends are refused');
select is(ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
            '{"generation":100,"recruiting_final_day":"2098-03-16"}') -> 'round' ->> 'recruiting_final_day', '2098-03-16',
  'recruitments.update sets the results day; a set announcement end stays');
select is(ops.recruitment_current('00000000-0000-4000-8000-0000000000b1', '{}') -> 'round' ->> 'recruiting_final_day',
  '2098-03-16', 'recruitment.current answers with the results day');
select is(ops.recruitments_add('00000000-0000-4000-8000-0000000000b1',
            '{"generation":98,"recruiting_start_day":"2097-03-02","recruiting_close_day":"2097-03-09","recruiting_final_day":"2097-03-13","apply_url":"https://example.com"}')
          -> 'round' ->> 'announced_until', '2097-03-13',
  'recruitments.add: an empty announcement end is the results day');
select is(ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
            '{"generation":98,"recruiting_final_day":"2097-03-15"}') -> 'round' ->> 'announced_until', '2097-03-15',
  'recruitments.update: an announcement end at its default moves with the results day');
select is(ops.recruitments_update('00000000-0000-4000-8000-0000000000b1',
            '{"generation":98,"recruiting_final_day":""}') -> 'round' ->> 'announced_until', '2097-03-09',
  'recruitments.update: clearing the results day brings a default announcement end back to the close');
select lives_ok($$ select ops.recruitments_remove('00000000-0000-4000-8000-0000000000b1', '{"generation":98}') $$,
  'the second test round is removed');
select is(ops.recruitments_remove('00000000-0000-4000-8000-0000000000b1', '{"generation":100}')
          -> 'removed' ->> 'generation_number', '100', 'recruitments.remove deletes the round');

-- ---------------------------------------------------------------------------
-- Seasons.

select throws_ok($$ select ops.seasons_add('00000000-0000-4000-8000-0000000000b2', '{"seasons":"2099-1"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not add seasons');
select throws_ok($$ select ops.seasons_add('00000000-0000-4000-8000-0000000000b1', '{"seasons":"2099-1, 99-3"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a malformed season name is refused, and nothing is added');
select throws_ok($$ select ops.seasons_resolve('00000000-0000-4000-8000-0000000000b1', '{"season":"99-1"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'the refused command added none of its seasons');
select throws_ok($$ select ops.seasons_add('00000000-0000-4000-8000-0000000000b1',
                    '{"seasons":["2099-W"],"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of seasons.add answers with its plan');
select is((select jsonb_agg(s - 'id') from jsonb_array_elements(
            ops.seasons_add('00000000-0000-4000-8000-0000000000b1', '{"seasons":["2099-W", "2099-1", "99-1"]}')
            -> 'added') s),
  '[{"name": "99-겨울", "starts_on": "2099-01-01", "ends_on": "2099-02-28"},
    {"name": "99-1", "starts_on": "2099-03-01", "ends_on": "2099-06-30"}]'::jsonb,
  'seasons.add stores each season once, in its one form, with the term''s days');
select is(ops.seasons_add('00000000-0000-4000-8000-0000000000b1', '{"seasons":"99-S, 2099-W"}') - 'added'
          - 'batch' - 'tables' - 'rows_changed' - 'dry_run',
  '{"already": ["99-겨울"]}'::jsonb, 'a season already stored is named, not added again');

-- ---------------------------------------------------------------------------
-- AIKUTHONs.

select throws_ok($$ select ops.aikuthons_add('00000000-0000-4000-8000-0000000000b2',
                    '{"edition":99,"starts_on":"2098-05-16"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not add an AIKUTHON');
select throws_ok($$ select ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
                    '{"starts_on":"2098-05-16"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an edition without its number is refused');
select throws_ok($$ select ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
                    '{"edition":99,"starts_on":"2098-05-16","ends_on":"2098-05-15"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an AIKUTHON that ends before it starts is refused');
select throws_ok($$ select ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
                    '{"edition":99,"starts_on":"2098-05-16","format":"마라톤"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a format outside the fixed set is refused');
select throws_ok($$ select ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
                    '{"edition":99,"starts_on":"2098-05-16","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of aikuthons.add answers with its plan');
select is((ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
            '{"edition":99,"starts_on":"2098-05-16","mode":"온라인","format":"해커톤",
              "tags":["테스트태그A","테스트태그B","테스트태그A"],"tracks":"테스트트랙1, 테스트트랙2",
              "co_hosts":["테스트학회"],"sponsors":["테스트후원"]}') -> 'aikuthon')
          - 'id' - 'task_description' - 'awards' - 'organizers',
  '{"edition": 99, "kind": "edition", "format": "hackathon", "name": "제99회 AIKUTHON", "season": "98-1",
    "starts_on": "2098-05-16", "date_precision": "day", "ends_on": null, "venue": "", "mode": "online",
    "overnight": null, "team_size_min": null, "team_size_max": null, "platform": "", "task_title": "",
    "metric": "", "competition_url": null, "announced_from": null, "apply_start_day": null,
    "apply_close_day": null, "apply_url": null, "announced_until": null, "task_reveal": "contest_day", "task_revealed": false,
    "tags": ["테스트태그A", "테스트태그B"],
    "tracks": ["테스트트랙1", "테스트트랙2"], "co_hosts": ["테스트학회"], "supervisors": [],
    "sponsors": ["테스트후원"]}'::jsonb,
  'aikuthons.add stores the event, names the edition, finds its season and sets its lists');
select throws_ok($$ select ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
                    '{"edition":99,"starts_on":"2098-08-16"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a second AIKUTHON with the same edition is refused');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"제99회","sponsors":["테스트학회"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a partner cannot be both co-host and sponsor');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","venue":"테스트장소","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of aikuthons.update answers with its plan');
select is(ops.aikuthons_update('00000000-0000-4000-8000-0000000000b3',
            '{"aikuthon":"99","venue":"테스트장소","team_size_min":2,"team_size_max":4,
              "sponsors":["테스트후원2"],"tags":"테스트태그B"}')
          -> 'aikuthon' -> 'venue', '"테스트장소"'::jsonb,
  'the 기술학술부장 may update an AIKUTHON, found by its edition');
select is(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b2', '{"aikuthon":"제99회 AIKUTHON"}')
          -> 'aikuthons' -> 0 -> 'sponsors' || (ops.aikuthons_list('00000000-0000-4000-8000-0000000000b2',
          '{"aikuthon":"99"}') -> 'aikuthons' -> 0 -> 'co_hosts') || (ops.aikuthons_list(
          '00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}') -> 'aikuthons' -> 0 -> 'tags'),
  '["테스트후원2", "테스트학회", "테스트태그B"]'::jsonb,
  'any member may list AIKUTHONs; sponsors were replaced, co-hosts kept, tags replaced (seen by those who keep the page while the task is hidden)');
-- Clearing a list is tried in a savepoint, so the partners above stay for the tests below.
savepoint cleared;
select is(ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","sponsors":[],"tracks":[],"tags":[]}')
          -> 'aikuthon' -> 'sponsors', '[]'::jsonb,
  'an empty list takes every sponsor away');
rollback to savepoint cleared;
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","team_size_max":1}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a team size range upside down is refused');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"98","venue":"어딘가"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'an AIKUTHON that does not exist is not found');
select is(jsonb_array_length(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"season":"98-1"}')
          -> 'aikuthons'), 1, 'aikuthons.list narrows to a season');

-- The schedule around the day (2098-05-16): announced, applications, the end of it.
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","apply_start_day":"2098-05-01"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an application start without its close is refused');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","apply_start_day":"2098-05-01","apply_close_day":"2098-05-20"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'applications closing after the contest starts are refused');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","apply_url":"https://example.com/apply"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an application link without application days is refused');
select is((select jsonb_build_object('announced_from', a -> 'announced_from',
             'apply_start_day', a -> 'apply_start_day', 'apply_close_day', a -> 'apply_close_day',
             'apply_url', a -> 'apply_url', 'announced_until', a -> 'announced_until')
           from (select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
             '{"aikuthon":"99","apply_start_day":"2098-05-01","apply_close_day":"2098-05-10",
               "apply_url":"https://example.com/apply"}') -> 'aikuthon' a) x),
  '{"announced_from": null, "apply_start_day": "2098-05-01", "apply_close_day": "2098-05-10",
    "apply_url": "https://example.com/apply", "announced_until": null}'::jsonb,
  'aikuthons.update sets the schedule, leaving the announcement days to their defaults');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","announced_until":"2098-05-15"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an announcement ending before the contest is refused');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","announced_from":"2098-05-05"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'an announcement starting after applications open is refused');
select is((select jsonb_build_array(a -> 'apply_start_day', a -> 'apply_close_day', a -> 'apply_url')
           from (select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
             '{"aikuthon":"99","apply_start_day":"","apply_close_day":"","apply_url":"",
               "announced_until":"2098-05-20"}') -> 'aikuthon' a) x),
  '[null, null, null]'::jsonb,
  'the application days and link are emptied together');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","date_precision":"month","starts_on":"2098-05-01"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a contest known by its month cannot keep an announcement day');

-- The task of a coming contest stays hidden until it is revealed.
select lives_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","task_title":"테스트 과제","metric":"F1"}') $$,
  'a coming contest''s task is entered ahead');
select is((select (ops.aikuthons_list('00000000-0000-4000-8000-0000000000b2', '{"aikuthon":"99"}')
                   -> 'aikuthons' -> 0) ->> 'task_title'),
  '', 'a member without aikuthons:write does not see a hidden task');
select is((select (ops.aikuthons_list('00000000-0000-4000-8000-0000000000b2', '{"aikuthon":"99"}')
                   -> 'aikuthons' -> 0) -> 'tags'),
  '[]'::jsonb, 'nor its field tags');
select isnt((select (ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
                     -> 'aikuthons' -> 0) ->> 'task_title'),
  '', 'those who keep the page see it before it is revealed');
select throws_ok($$ select ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000b2', '{"aikuthon":"99"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not reveal a task');
select is((ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
           -> 'aikuthon' ->> 'task_revealed')::boolean,
  true, 'aikuthons.reveal shows the task');
select isnt((select (ops.aikuthons_list('00000000-0000-4000-8000-0000000000b2', '{"aikuthon":"99"}')
                     -> 'aikuthons' -> 0) ->> 'task_title'),
  '', 'every member sees it once revealed');
select is((ops.aikuthons_reveal('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99","when":"contest_day"}')
           -> 'aikuthon' ->> 'task_revealed')::boolean,
  false, 'and leaves it to the day again when told to');
select is((ops.aikuthons_add('00000000-0000-4000-8000-0000000000b1',
             '{"edition":97,"starts_on":"2001-05-01","task_title":"지난 과제"}')
           -> 'aikuthon' ->> 'task_revealed')::boolean,
  true, 'a contest entered after its day is public by its day');
reset role;
set local role anon;
select throws_ok($$ select task_title from public.aikuthons limit 1 $$,
  '42501', 'permission denied for table aikuthons', 'a visitor cannot read a task from the table');
reset role;
set local role aiku_agent;

-- Awards.
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b2',
                    '{"aikuthon":"99","rank":1,"members":["테스트회원"]}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not give prizes');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":4,"members":["테스트회원"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a rank other than 1, 2 or 3 is refused');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":1,"members":["테스트동명"]}') $$,
  'P0003', 'OPS_AMBIGUOUS', 'a name two members share is refused, not guessed');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":1,"members":["테스트없음(97)"]}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a name with a generation that matches nobody is refused');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":1,"members":["테스트외부인"]}') $$,
  'P0002', 'OPS_NOT_FOUND', 'a name nobody on the roster has is refused in members, not kept as a guess');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":"1등","members":["테스트회원"],"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of aikuthons.awards_set answers with its plan');
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":"1등","team_name":"테스트팀",
              "members":"테스트회원, 테스트동명(98), 테스트회원", "guests":"테스트외부인"}')
    - 'batch' - 'tables' - 'rows_changed',
  '{"aikuthon": "제99회 AIKUTHON", "rank": 1, "prize": "", "team_name": "테스트팀",
    "members": [{"name": "테스트회원", "member_id": "00000000-0000-4000-8000-0000000000b2"},
                {"name": "테스트동명", "member_id": "00000000-0000-4000-8000-0000000000b5"},
                {"name": "테스트외부인", "member_id": null}],
    "unlinked": ["테스트외부인"], "dry_run": false}'::jsonb,
  'aikuthons.awards_set gives a prize to several people at once: roster members linked, guests kept as names');
select ok(set_config('test.batch', ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":1,"members":["테스트임원"]}') ->> 'batch', true) is not null,
  'aikuthons.awards_set replaces the team''s people');
select is(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
          -> 'aikuthons' -> 0 -> 'awards' -> 0,
  '{"rank": 1, "prize": "", "team_name": "테스트팀",
    "members": [{"name": "테스트임원", "member_id": "00000000-0000-4000-8000-0000000000b1"}]}'::jsonb,
  'only the new list is left, and the team name is kept');
select is((ops.history_undo('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('batch', current_setting('test.batch'))) ->> 'undone')::integer, 4,
  'history.undo takes the replacement back row by row');
select is((select jsonb_agg(m ->> 'name') from jsonb_array_elements(
            ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
            -> 'aikuthons' -> 0 -> 'awards' -> 0 -> 'members') m),
  '["테스트회원", "테스트동명", "테스트외부인"]'::jsonb, 'after the undo the earlier team is back, in order');
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":1,"remove":true}') ->> 'removed', 'true',
  'remove takes a prize away');
select is(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
          -> 'aikuthons' -> 0 -> 'awards', '[]'::jsonb, 'the prize and its people are gone');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":1,"remove":true}') $$,
  'P0002', 'OPS_NOT_FOUND', 'removing a prize that is not there is not found');

-- Named prizes and several teams at one rank (HAIKUTHON: 대상 1, 최우수상 3).
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":2,"prize":"최우수상","team_name":"가팀","members":["테스트회원"]}')
          ->> 'prize', '최우수상', 'a prize may carry its own name');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":2,"add":true,"guests":["테스트외부인"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'another team at a rank needs a team name');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":2,"add":true,"team_name":"가팀","guests":["테스트외부인"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'two teams at one rank may not share a name');
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":2,"add":true,"team_name":"나팀","guests":["테스트외부인"]}')
          ->> 'prize', '최우수상', 'add puts a second team at the rank, wearing the rank''s prize');
select throws_ok($$ select ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","rank":2,"members":["테스트임원"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'with several teams at a rank, which one must be named');
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":2,"team":"나팀","members":["테스트임원"],"guests":["테스트외부인"]}')
          -> 'members' -> 0 ->> 'name', '테스트임원', 'team picks one of the teams at a rank');
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":2,"team":"가팀","prize":"우수상"}') ->> 'prize', '우수상',
  'prize alone renames the rank''s prize without touching the team');
select is((select jsonb_agg(jsonb_build_array(a ->> 'prize', a ->> 'team_name', jsonb_array_length(a -> 'members')))
           from jsonb_array_elements(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1',
             '{"aikuthon":"99"}') -> 'aikuthons' -> 0 -> 'awards') a),
  '[["우수상", "가팀", 1], ["우수상", "나팀", 2]]'::jsonb,
  'both teams are listed in their order, with one prize name and their own people');
select is(ops.aikuthons_awards_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","rank":2,"team":"가팀","remove":true}') ->> 'team_name', '가팀',
  'remove with team takes one team of a tie away');
select is(jsonb_array_length(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
          -> 'aikuthons' -> 0 -> 'awards'), 1, 'the other team stays');

-- 주관 (supervisors) next to 주최 and 후원.
select is(ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","supervisors":["테스트사업단"]}') -> 'aikuthon' -> 'supervisors',
  '["테스트사업단"]'::jsonb, 'aikuthons.update sets the institutions that oversaw an event');
select is((select jsonb_build_array(e -> 'co_hosts', e -> 'supervisors', e -> 'sponsors')
           from jsonb_array_elements(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1',
             '{"aikuthon":"99"}') -> 'aikuthons') e),
  '[["테스트학회"], ["테스트사업단"], ["테스트후원2"]]'::jsonb,
  'the other roles keep their names');
select throws_ok($$ select ops.aikuthons_update('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","supervisors":["테스트후원2"]}') $$,
  '22023', 'OPS_INVALID_ARGS', 'a partner cannot be both 주관 and 후원');

-- Organizers.
select throws_ok($$ select ops.aikuthons_organizers_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","members":["테스트임원"],"dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of aikuthons.organizers_set answers with its plan');
select is(ops.aikuthons_organizers_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","members":["테스트임원", "테스트기술"]}') -> 'organizers',
  '[{"name": "테스트임원", "member_id": "00000000-0000-4000-8000-0000000000b1"},
    {"name": "테스트기술", "member_id": "00000000-0000-4000-8000-0000000000b3"}]'::jsonb,
  'aikuthons.organizers_set sets the organizers');
select is(ops.aikuthons_organizers_set('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99","members":[]}') -> 'organizers', '[]'::jsonb,
  'an empty list clears them');
select throws_ok($$ select ops.aikuthons_organizers_set('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'organizers_set without a list is refused, so nothing is cleared by accident');

-- Removing one, with everything it owns, and taking that back.
select throws_ok($$ select ops.aikuthons_remove('00000000-0000-4000-8000-0000000000b2', '{"aikuthon":"99"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a plain member may not remove an AIKUTHON');
select throws_ok($$ select ops.aikuthons_remove('00000000-0000-4000-8000-0000000000b1', '{}') $$,
  '22023', 'OPS_INVALID_ARGS', 'aikuthons.remove without an event is refused');
select throws_ok($$ select ops.aikuthons_remove('00000000-0000-4000-8000-0000000000b1',
                    '{"aikuthon":"99","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of aikuthons.remove answers with its plan');
select ok(set_config('test.event', (ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99"}') -> 'aikuthons' -> 0)::text, true) is not null,
  'after the dry run the event is still there');
select ok(set_config('test.batch', ops.aikuthons_remove('00000000-0000-4000-8000-0000000000b1',
            '{"aikuthon":"99"}') ->> 'batch', true) is not null,
  'aikuthons.remove deletes the event in one batch');
select throws_ok($$ select ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}') $$,
  'P0002', 'OPS_NOT_FOUND', 'the event is gone');
select ok(ops.history_undo('00000000-0000-4000-8000-0000000000b1',
            jsonb_build_object('batch', current_setting('test.batch'))) is not null,
  'history.undo takes the deletion back');
select is(ops.aikuthons_list('00000000-0000-4000-8000-0000000000b1', '{"aikuthon":"99"}')
            -> 'aikuthons' -> 0, current_setting('test.event')::jsonb,
  'the event is back whole, prizes, people and partners included');

-- ---------------------------------------------------------------------------
-- As the database owner: what the writes left behind.

reset role;

select is((select count(*)::integer from public.admin_change_batches b
           where b.member_id = '00000000-0000-4000-8000-0000000000b1' and b.summary ~ '^(news|publications)\.add:'), 7,
  'each command is one batch with a summary; dry runs and refusals leave none');
select is((select count(*)::integer from public.tags where name like '테스트태그%'), 1,
  'a tag no longer used is removed with set_aikuthon_tags');

select * from finish();
rollback;
