-- The society no longer writes session reviews. The operations stop reading
-- them; the table itself goes in the next migration.
--
--   activity_sessions ──< session_talks ──< session_talk_speakers, session_talk_files
--                                        └─ (session_reviews: no longer read here)
--   point_rules ── loses seminar_mvp (세미나 리뷰 MVP), under which no points were given
--
-- What changes: talks.list and the removals no longer count reviews; a talk is
-- moved whether or not it was reviewed, and removing one asks for `force` only
-- when it has slides; reviews are no longer one of the members' personal areas.
--
-- Who may read and write: as before. sessions:write for the talks and
-- sessions, members:write for the roster; no function is added.

create or replace function ops.personal_areas()
returns text[] language sql immutable set search_path = '' as
$$ select array['points', 'attendance', 'profiles', 'accounts', 'student_ids', 'signup_requests', 'history'] $$;

create or replace function ops.talk_contents(p_talk uuid)
returns text language sql stable set search_path = '' as $$
  select nullif(concat_ws(', ',
    case when t.title <> '' then '제목' end,
    case when cardinality(t.keywords) > 0 then '키워드' end,
    case when exists (select 1 from public.session_talk_files f where f.talk_id = t.id) then '발표자료' end), '')
  from public.session_talks t where t.id = p_talk
$$;

create or replace function public.members_rename_people()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.project_members set name = new.name where member_id = new.id;
  update public.aikuthon_award_members set name = new.name where member_id = new.id;
  update public.aikuthon_organizers set name = new.name where member_id = new.id;
  update public.session_talk_speakers set name = new.name where member_id = new.id;
  update public.news_members set name = new.name where member_id = new.id;
  return null;
end;
$$;

-- The longer functions keep everything but the lines about reviews.
do $do$
declare
  edits constant jsonb := jsonb_build_array(
    jsonb_build_array('ops.talks_list', '  with_reviews boolean;
', ''),
    jsonb_build_array('ops.talks_list', '  -- Reviews are personal: only their count, and only for those who may read them.
  with_reviews := ops.actor_can(p_actor, ''reviews:read'');
', ''),
    jsonb_build_array('ops.talks_list', 'ops.talk_json(t.id) || case when with_reviews then jsonb_build_object(
                 ''reviews'', (select count(*) from public.session_reviews r where r.talk_id = t.id))
               else ''{}''::jsonb end order by', 'ops.talk_json(t.id) order by'),
    jsonb_build_array('ops.talks_remove', '  v_reviews integer;
', ''),
    jsonb_build_array('ops.talks_remove', '  select count(*) into v_reviews from public.session_reviews r where r.talk_id = any (v_ids);
', ''),
    jsonb_build_array('ops.talks_remove', 'if (v_files > 0 or v_reviews > 0) and not', 'if v_files > 0 and not'),
    jsonb_build_array('ops.talks_remove', '발표자료 %s개와 리뷰 %s개가 딸려', '발표자료 %s개가 딸려'),
    jsonb_build_array('ops.talks_remove', '
      v_files, v_reviews));', '
      v_files));'),
    jsonb_build_array('ops.talks_remove', '  if v_reviews > 0 then
    -- Reviews are members'' own records: tech may not delete them.
    perform ops.require(p_actor, ''reviews:write'');
  end if;
', ''),
    jsonb_build_array('ops.talks_remove', '    ''reviews_removed'', v_reviews,
', ''),
    jsonb_build_array('ops.talks_move', '  reviewed text;
', ''),
    jsonb_build_array('ops.talks_move', '  select string_agg(ops.talk_label(u.talk), '' / '') into reviewed
  from unnest(array[v_talk.id, v_other.id]) as u(talk)
  where exists (select 1 from public.session_reviews r where r.talk_id = u.talk);
  if reviewed is not null and v_target <> v_talk.session_id then
    perform ops.fail(''OPS_INVALID_ARGS'', format(''이미 리뷰가 있어 다른 회차로 옮길 수 없는 발표입니다: %s.'', reviewed));
  end if;
', ''),
    jsonb_build_array('ops.schedule_set', '      if exists (select 1 from public.session_reviews r where r.talk_id = v_id) then
        perform ops.fail(''OPS_INVALID_ARGS'', format(''%s 발표에는 이미 리뷰가 있어 다른 회차로 옮길 수 없습니다.'', ops.talk_label(v_id)));
      end if;
', ''),
    jsonb_build_array('ops.sessions_remove', '  n_reviews integer;
', ''),
    jsonb_build_array('ops.sessions_remove', '  select count(*) into n_reviews from public.session_reviews r where r.session_id = any (chosen);
', ''),
    jsonb_build_array('ops.sessions_remove', '  if n_reviews > 0 then
    perform ops.require(p_actor, ''reviews:write'');
  end if;
', ''),
    jsonb_build_array('ops.sessions_remove', ', ''reviews'', n_reviews', ''),
    jsonb_build_array('ops.members_remove', '        ''reviews'', (select count(*) from public.session_reviews r where r.member_id = m.id),
', ''),
    jsonb_build_array('ops.members_remove', '프로젝트·발표·리뷰·소식', '프로젝트·발표·소식'));
  fn text;
  edit jsonb;
  body text;
begin
  -- Every edit of a function together: it is not valid halfway.
  for fn in select distinct e ->> 0 from jsonb_array_elements(edits) as e loop
    body := pg_get_functiondef(fn::regproc);
    for edit in select e from jsonb_array_elements(edits) as e where e ->> 0 = fn loop
      if position(edit ->> 1 in body) = 0 then
        raise exception '% no longer has: %', fn, edit ->> 1;
      end if;
      body := replace(body, edit ->> 1, edit ->> 2);
    end loop;
    execute body;
  end loop;
end
$do$;

delete from public.point_rules where code = 'seminar_mvp';

comment on column public.session_kinds.members_write is
  'Members write the page of each numbered session: presenters add and fill in their own talks.';
