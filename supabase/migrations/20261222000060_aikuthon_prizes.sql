-- AIKUTHON prizes by name, several teams to a rank, and the institutions that
-- oversaw an event (주관).
--
--   aikuthons ──< aikuthon_partners   role: co_host (주최, with AIKU)
--             │                             supervisor (주관, e.g. a university's AI 사업단)
--             │                             sponsor (후원)
--             └─< aikuthon_awards     rank 1–3 (medal colour), prize (대상, 최우수상, …),
--                   │                 team_name, sort_order among the teams of one rank
--                   └─< aikuthon_award_members >── members (or a plain name)
--
-- Who may read and write is unchanged: everyone reads (the public AIKUTHON
-- page), admins write on the canvas, and aiku_agent writes through
-- ops.aikuthons_update and ops.aikuthons_awards_set (aikuthons:write).
--
-- HAIKUTHON gave 대상 to one team, 최우수상 to three and 우수상 to three, so a rank
-- now holds teams in order, told apart by team name, and the prize keeps its
-- own name; an empty prize is shown as 1등, 2등, 3등 as before.

alter table public.aikuthon_partners
  drop constraint aikuthon_partners_role_valid,
  add constraint aikuthon_partners_role_valid check (role in ('co_host', 'supervisor', 'sponsor'));

comment on column public.aikuthon_partners.role is
  'co_host ran it with AIKU (주최); supervisor oversaw it for an institution (주관); sponsor gave space, money or prizes (후원).';

alter table public.aikuthon_awards
  add column prize text not null default ''
    constraint aikuthon_awards_prize_trimmed check (prize = btrim(prize)),
  add column sort_order integer not null default 0;

comment on column public.aikuthon_awards.prize is
  'The prize''s own name (대상, 최우수상); empty means it is called by its rank (1등).';

drop index public.aikuthon_awards_event_rank_idx;
create unique index aikuthon_awards_event_rank_team_idx
  on public.aikuthon_awards (aikuthon_id, rank, team_name);

-- ---------------------------------------------------------------------------
-- ops: partners with supervisors, awards with prize names and ties.

create or replace function ops.aikuthon_json(p_id uuid, p_full boolean)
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
    'supervisors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                    from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'supervisor'),
    'sponsors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'sponsor'),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object(
                   'rank', w.rank, 'prize', w.prize, 'team_name', w.team_name,
                   'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'member_id', m.member_id)
                                 order by m.sort_order), '[]')
                               from public.aikuthon_award_members m where m.award_id = w.id))
                 order by w.rank, w.sort_order, w.team_name), '[]')
               from public.aikuthon_awards w where w.aikuthon_id = a.id),
    'organizers', (select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'member_id', o.member_id)
                     order by o.sort_order), '[]')
                   from public.aikuthon_organizers o where o.aikuthon_id = a.id))
    || case when p_full then jsonb_build_object('task_description', a.task_description) else '{}'::jsonb end
  from public.aikuthons a
  join public.seasons s on s.id = a.season_id
  where a.id = p_id
$$;

-- An AIKUTHON's lists, each replaced when its argument is given: tags (through
-- set_aikuthon_tags), tracks, and partners (co_hosts, supervisors, sponsors;
-- the roles not given keep their names).
create or replace function ops.aikuthon_set_lists(p_id uuid, p_args jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  names text[];
  partners jsonb;
  twice text;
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

  if p_args ?| array['co_hosts', 'supervisors', 'sponsors'] then
    -- One row per partner, in role order (주최, 주관, 후원), each role from its
    -- argument or else from what is stored.
    select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'role', x.role)
                    order by x.role_order, x.ord), '[]')
    into partners
    from (select r.role, r.role_order, u.name, u.ord
          from (values ('co_host', 'co_hosts', 1), ('supervisor', 'supervisors', 2),
                       ('sponsor', 'sponsors', 3)) as r (role, arg, role_order)
          cross join lateral unnest(
            case when p_args ? r.arg then ops.list_distinct(ops.arg_list(p_args, r.arg))
              else (select coalesce(array_agg(p.name order by p.sort_order), '{}')
                    from public.aikuthon_partners p where p.aikuthon_id = p_id and p.role = r.role) end
          ) with ordinality as u (name, ord)) x;
    select string_agg(distinct p ->> 'name', ', ') into twice
    from jsonb_array_elements(partners) p
    where (select count(*) from jsonb_array_elements(partners) q where q ->> 'name' = p ->> 'name') > 1;
    if twice is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '주최(co_hosts), 주관(supervisors), 후원(sponsors) 중 두 곳에 있습니다: %s. 한 곳에만 넣어 주세요.', twice));
    end if;
    delete from public.aikuthon_partners p
    where p.aikuthon_id = p_id
      and p.name <> all (array(select q ->> 'name' from jsonb_array_elements(partners) q));
    insert into public.aikuthon_partners as p (aikuthon_id, name, role, sort_order)
    select p_id, q.value ->> 'name', q.value ->> 'role', q.ord - 1
    from jsonb_array_elements(partners) with ordinality as q (value, ord)
    on conflict (aikuthon_id, name) do update set role = excluded.role, sort_order = excluded.sort_order
      where (p.role, p.sort_order) is distinct from (excluded.role, excluded.sort_order);
  end if;
end;
$$;

create or replace function ops.aikuthon_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['edition', 'kind', 'format', 'name', 'starts_on', 'date_precision', 'ends_on',
                   'venue', 'mode', 'overnight', 'team_size_min', 'team_size_max', 'platform',
                   'task_title', 'task_description', 'metric', 'competition_url',
                   'tags', 'tracks', 'co_hosts', 'supervisors', 'sponsors'] $$;

-- aikuthons.update (aikuthons:write): changes the fields and lists given.
create or replace function ops.aikuthons_update(p_actor uuid, p_args jsonb)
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
  if v = '{}'::jsonb and not (args ?| array['tags', 'tracks', 'co_hosts', 'supervisors', 'sponsors']) then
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
 * aikuthons.awards_set (aikuthons:write): one winning team of an AIKUTHON and
 * its people, given as one list that replaces the stored one.
 *
 * A rank (1, 2, 3: the medal) may hold several teams. Without add, the call
 * changes the rank's one team, or the one named by team when there are
 * several, and makes it when the rank has none; add: true puts another team
 * at that rank (a tie, or HAIKUTHON's three 최우수상), named by team_name.
 * team_name renames the team, prize names the rank's prize for all its teams
 * (대상, 최우수상; "" goes back to 1등), and remove: true takes the team away.
 */
create or replace function ops.aikuthons_awards_set(p_actor uuid, p_args jsonb)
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
  v_add boolean;
  v_team text;
  v_name text;
  v_prize text;
  at_rank integer;
  names_at_rank text;
  people jsonb;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'rank', 'prize', 'team', 'team_name', 'add', 'members', 'guests',
                   'remove', 'dry_run');
  select * into v_aikuthon from public.aikuthons a where a.id = ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  rank_text := (regexp_match(coalesce(ops.arg_text(args, 'rank'), ''), '^([1-3])\s*등?$'))[1];
  if rank_text is null then
    perform ops.fail('OPS_INVALID_ARGS', 'rank에 1, 2, 3 중 하나를 주세요(1등이면 1). 상 이름은 prize에 줍니다.');
  end if;
  v_rank := rank_text::smallint;
  v_add := coalesce(ops.arg_bool(args, 'add'), false);
  v_team := case when args ? 'team' then btrim(coalesce(ops.arg_text(args, 'team'), '')) end;
  v_name := case when args ? 'team_name' then btrim(coalesce(ops.arg_text(args, 'team_name'), '')) end;
  v_prize := case when args ? 'prize' then btrim(coalesce(ops.arg_text(args, 'prize'), '')) end;

  select count(*), string_agg(nullif(w.team_name, ''), ', ' order by w.sort_order)
  into at_rank, names_at_rank
  from public.aikuthon_awards w where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank;

  -- Which team: a new one (add), the one named, or the rank's only one.
  if v_add then
    if v_team is not null or coalesce(ops.arg_bool(args, 'remove'), false) then
      perform ops.fail('OPS_INVALID_ARGS', 'add는 새 팀을 넣을 때만 씁니다. team이나 remove와 함께 주지 않습니다.');
    end if;
    if coalesce(v_name, '') = '' then
      perform ops.fail('OPS_INVALID_ARGS', '같은 순위에 팀을 하나 더 넣을 때는 team_name으로 팀 이름을 주세요.');
    end if;
    if exists (select 1 from public.aikuthon_awards w
               where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank and w.team_name = v_name) then
      perform ops.fail('OPS_INVALID_ARGS', format('%s %s등에 이미 %s 팀이 있습니다.', v_aikuthon.name, v_rank, v_name));
    end if;
  elsif v_team is not null then
    select * into v_award from public.aikuthon_awards w
    where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank and w.team_name = v_team;
    if v_award.id is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s %s등에 %s 팀이 없습니다. 있는 팀: %s.',
        v_aikuthon.name, v_rank, v_team, coalesce(names_at_rank, '없음')));
    end if;
  elsif at_rank > 1 then
    perform ops.fail('OPS_INVALID_ARGS', format('%s %s등에는 팀이 %s개 있습니다. team으로 어느 팀인지 알려 주세요: %s.',
      v_aikuthon.name, v_rank, at_rank, coalesce(names_at_rank, '이름 없음')));
  else
    select * into v_award from public.aikuthon_awards w where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank;
  end if;

  if coalesce(ops.arg_bool(args, 'remove'), false) then
    if args ?| array['members', 'guests', 'team_name', 'prize'] then
      perform ops.fail('OPS_INVALID_ARGS', 'remove와 members·guests·team_name·prize를 함께 주지 않습니다.');
    end if;
    if v_award.id is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s에 %s등 상이 없습니다.', v_aikuthon.name, v_rank));
    end if;
    perform ops.begin_write(p_actor, format('aikuthons.awards_set: %s %s등 %s 삭제',
      v_aikuthon.name, v_rank, coalesce(nullif(v_award.team_name, ''), '팀')));
    -- The people first, so an undo puts the prize back before them.
    delete from public.aikuthon_award_members m where m.award_id = v_award.id;
    delete from public.aikuthon_awards w where w.id = v_award.id;
    return ops.finish_write(args, jsonb_build_object('aikuthon', v_aikuthon.name, 'rank', v_rank,
      'team_name', v_award.team_name, 'removed', true));
  end if;

  people := ops.people_list(ops.arg_list(args, 'members'), ops.arg_list(args, 'guests'));
  if jsonb_array_length(people) = 0 and (v_award.id is null or args ?| array['members', 'guests']) then
    perform ops.fail('OPS_INVALID_ARGS',
      'members에 수상한 회원을, guests에 명단에 없는 사람을 주세요. 상을 없애려면 remove를 true로 주세요.');
  end if;
  if v_name is not null and v_award.id is not null and v_name <> v_award.team_name and exists (
      select 1 from public.aikuthon_awards w
      where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank and w.team_name = v_name) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s %s등에 이미 %s 팀이 있습니다.', v_aikuthon.name, v_rank, v_name));
  end if;

  perform ops.begin_write(p_actor, format('aikuthons.awards_set: %s %s등 %s',
    v_aikuthon.name, v_rank, coalesce(nullif(coalesce(v_name, v_award.team_name), ''), '팀')));
  if v_award.id is null then
    insert into public.aikuthon_awards (aikuthon_id, rank, prize, team_name, sort_order)
    values (v_aikuthon.id, v_rank,
            -- A new team at a rank wears the rank's prize unless one is given.
            coalesce(v_prize, (select w.prize from public.aikuthon_awards w
                               where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank
                               order by w.sort_order limit 1), ''),
            coalesce(v_name, ''),
            coalesce((select max(w.sort_order) + 1 from public.aikuthon_awards w
                      where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank), 0))
    returning * into v_award;
  elsif v_name is not null and v_name <> v_award.team_name then
    update public.aikuthon_awards w set team_name = v_name where w.id = v_award.id;
  end if;
  if v_prize is not null then
    update public.aikuthon_awards w set prize = v_prize
    where w.aikuthon_id = v_aikuthon.id and w.rank = v_rank and w.prize <> v_prize;
  end if;
  if args ?| array['members', 'guests'] or jsonb_array_length(people) > 0 then
    delete from public.aikuthon_award_members m
    where m.award_id = v_award.id
      and m.name <> all (array(select p ->> 'name' from jsonb_array_elements(people) p));
    insert into public.aikuthon_award_members as m (award_id, member_id, name, sort_order)
    select v_award.id, (p.value ->> 'member_id')::uuid, p.value ->> 'name', p.ord - 1
    from jsonb_array_elements(people) with ordinality as p(value, ord)
    on conflict (award_id, name) do update set member_id = excluded.member_id, sort_order = excluded.sort_order
      where (m.member_id, m.sort_order) is distinct from (excluded.member_id, excluded.sort_order);
  end if;

  return ops.finish_write(args, jsonb_build_object(
    'aikuthon', v_aikuthon.name,
    'rank', v_rank,
    'prize', (select w.prize from public.aikuthon_awards w where w.id = v_award.id),
    'team_name', (select w.team_name from public.aikuthon_awards w where w.id = v_award.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'member_id', m.member_id)
                  order by m.sort_order), '[]')
                from public.aikuthon_award_members m where m.award_id = v_award.id),
    'unlinked', (select coalesce(jsonb_agg(p ->> 'name'), '[]')
                 from jsonb_array_elements(people) p where p ->> 'member_id' is null)));
end;
$$;

-- create or replace keeps the grants made in 20261222000050; aikuthon_json,
-- aikuthon_set_lists and aikuthon_keys stay helpers only the ops functions call.
