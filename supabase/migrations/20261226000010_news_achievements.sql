-- News holds members' papers, listed on /publications, and awards, listed on /news.
--
--   news (kind: paper, award, notice; venue → venue_name; published_precision; people_count)
--     ──< news_members (author_position, author_equal) >── members
--
-- `published_on` is the day a paper was presented or an award was won. Where
-- only the month or the year is known it holds the first day of it, and
-- `published_precision` says so; commands and the site then give 2024-10 or 2024.
-- `venue` is the conference, journal or host, and of a paper `venue_name` is the
-- conference alone ("CVPR 2026 Highlight" gives "CVPR"), which /publications
-- filters and counts by; a journal is not a conference and has none. The people are roster members: one
-- renamed takes the new name here too (members_rename_people), and one removed
-- from the roster stays as a plain name, which the site does not show.
-- `people_count` is everyone on the paper or the team, members or not: the site
-- names the members and says how many others there were, so that one member among
-- five authors does not look like the only one. `author_position` is which
-- author of a paper a member is: the place printed, except that those who
-- contributed equally share one (`author_equal`), so every co-first author is 1.
-- It sets the order of the names and is not shown on the site. Commands write the
-- two together, as 1* or 3.
-- The site and news.list read the newest first.
--
-- Who may read and write: anyone may read. The server writes from the admin
-- canvas, and officers through ops.news_add and ops.news_update (news:write).

alter table public.news
  add column kind text not null default 'notice'
    constraint news_kind_known check (kind in ('paper', 'award', 'notice')),
  add column venue text not null default '',
  add column venue_name text,
  add column published_precision text not null default 'day'
    constraint news_published_precision_known check (published_precision in ('day', 'month', 'year')),
  add column people_count integer
    constraint news_people_count_positive check (people_count > 0),
  add constraint news_published_first_day check (published_precision = 'day'
    or published_on is not null
      and published_on = date_trunc(published_precision, published_on::timestamp)::date);

comment on column public.news.kind is 'paper (논문), award (수상) or notice (소식).';
comment on column public.news.published_precision is
  'How much of published_on is known: day, month or year; for the last two it is the first day of the period.';
comment on column public.news.people_count is
  'Everyone on the paper or the winning team, on the roster or not; null when not known.';
comment on column public.news.venue is 'Where a paper appears or who gave an award, as shown: "EMNLP 2026".';
comment on column public.news.venue_name is
  'The conference of a paper without its year and track: "EMNLP". Null for journals and other kinds. Kept by news_derive.';

-- A trigger and not a generated column, which an undo could not write back.
create function public.news_derive()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_name text := nullif(btrim(regexp_replace(new.venue, '\s*\m(19|20)[0-9]{2}\M.*$', '')), '');
begin
  -- Journals are told by their name, those known by initials one by one.
  new.venue_name := case when new.kind = 'paper'
    and v_name !~* '논문지|학회지|저널|journal|transactions|letters|^(IEEE )?(TPAMI|TIP|TNNLS|TASLP|RA-L|IJCV|JMLR|TMLR|TACL)$'
    then v_name end;
  return new;
end;
$$;
revoke all on function public.news_derive() from public, anon, authenticated;
create trigger news_derive before insert or update on public.news
  for each row execute function public.news_derive();

create table public.news_members (
  id uuid primary key default gen_random_uuid(),
  news_id uuid not null references public.news (id) on delete cascade,
  -- SET NULL: removing someone from the roster keeps their name on the record.
  member_id uuid references public.members (id) on delete set null,
  name text not null constraint news_members_name_present check (btrim(name) <> ''),
  author_position integer constraint news_members_author_position_positive check (author_position > 0),
  author_equal boolean not null default false
    constraint news_members_author_equal_placed check (not author_equal or author_position is not null),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
comment on column public.news_members.author_position is
  'Which author of the paper they are, from 1; null when not known or not a paper.';
comment on column public.news_members.author_equal is
  'They share that place with others who contributed equally: with 1, a co-first author.';

create index news_members_news_idx on public.news_members (news_id, sort_order);
create index news_members_member_idx on public.news_members (member_id);
create unique index news_members_unique_member on public.news_members (news_id, member_id)
  where member_id is not null;

create trigger news_members_take_member_name before insert or update of member_id on public.news_members
  for each row execute function public.people_take_member_name();

alter table public.news_members enable row level security;
create policy "Anyone can read news members" on public.news_members
  for select to anon, authenticated using (true);
grant select on public.news_members to anon, authenticated;
revoke insert, update, delete, truncate on public.news_members from anon, authenticated;

select public.admin_track('news_members');

-- Renaming and removing a member reach this table as they do the other lists of people.
do $do$
declare
  edits constant text[][] := array[
    ['public.members_rename_people', '  return null;
', '  update public.news_members set name = new.name where member_id = new.id;
  return null;
'],
    ['ops.members_remove', '        ''aikuthon_awards'', (select', '        ''news'', (select count(*) from public.news_members n where n.member_id = m.id),
        ''aikuthon_awards'', (select'],
    ['ops.members_remove', '·AIKUTHON 기록은', '·소식·AIKUTHON 기록은']];
  edit text[];
  body text;
begin
  foreach edit slice 1 in array edits loop
    body := pg_get_functiondef(edit[1]::regproc);
    if position(edit[2] in body) = 0 then
      raise exception '% no longer has: %', edit[1], edit[2];
    end if;
    execute replace(body, edit[2], edit[3]);
  end loop;
end
$do$;

create or replace function ops.news_json(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'kind', n.kind,
    'published_on', to_char(n.published_on, case n.published_precision
      when 'year' then 'YYYY' when 'month' then 'YYYY-MM' else 'YYYY-MM-DD' end), 'title', n.title,
    'venue', n.venue, 'venue_name', n.venue_name, 'summary', n.summary, 'link_url', n.link_url, 'link_label', n.link_label,
    'people_count', n.people_count,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'member_id', p.member_id,
                    'author_position', p.author_position || case when p.author_equal then '*' else '' end)
                  order by p.sort_order, p.name), '[]')
                from public.news_members p where p.news_id = n.id))
  from public.news n where n.id = p_id
$$;

-- Whether `venue` is one of the names, whole words from its start and in any
-- case: "CVPR" is every year of it, "CVPR 2026" that year's tracks too. No
-- names is any venue.
create function ops.news_at_venue(p_venue text, p_names text[])
returns boolean language sql immutable set search_path = '' as $$
  select p_names is null or exists (
    select 1 from unnest(p_names) name where starts_with(lower(p_venue) || ' ', lower(name) || ' '))
$$;

-- `kind` as typed in a command, or null when it is not given.
create function ops.news_kind(p_args jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := lower(ops.arg_text(p_args, 'kind'));
begin
  if v is not null and v not in ('paper', 'award', 'notice') then
    perform ops.fail('OPS_INVALID_ARGS', 'kind는 paper, award, notice 중 하나로 넣어 주세요.');
  end if;
  return v;
end;
$$;

-- `published_on` as typed, a day, a month or a year, as the two columns that keep it.
create function ops.news_published(p_args jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v text := ops.arg_text(p_args, 'published_on');
  v_precision text := case length(v) when 4 then 'year' when 7 then 'month' else 'day' end;
begin
  if v is not null and v !~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$' then
    perform ops.fail('OPS_INVALID_ARGS',
      'published_on에는 날짜를 2026-12-22처럼, 날짜를 모르면 2026-12나 2026처럼 넣어 주세요.');
  end if;
  return jsonb_build_object('published_precision', v_precision, 'published_on', ops.arg_date(
    jsonb_build_object('published_on', v || case v_precision when 'year' then '-01-01' when 'month' then '-01' else '' end),
    'published_on'));
end;
$$;

-- The people of a news item become exactly these roster members (null keeps
-- them): in author order where it is known, else as listed. A member who stays
-- keeps their place unless one is given. Neither the members nor their places
-- may go past the item's people_count.
create function ops.news_people_set(p_news uuid, p_people jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  v_count integer := (select n.people_count from public.news n where n.id = p_news);
begin
  if p_people is not null then
    with wanted as (
      select p.ord, (p.value ->> 'member_id')::uuid as member_id, p.value ->> 'name' as name,
        case when p.value ? 'author_position' then nullif(rtrim(p.value ->> 'author_position', '*')::integer, 0)
          else o.author_position end as author_position,
        case when p.value ? 'author_position' then p.value ->> 'author_position' like '%*'
          else coalesce(o.author_equal, false) end as author_equal
      from jsonb_array_elements(p_people) with ordinality as p(value, ord)
      left join public.news_members o on o.news_id = p_news and o.member_id = (p.value ->> 'member_id')::uuid
    ), gone as (
      delete from public.news_members n
      where n.news_id = p_news and (n.member_id is null
        or n.member_id not in (select w.member_id from wanted w))
    )
    insert into public.news_members as n (news_id, member_id, name, author_position, author_equal, sort_order)
    select p_news, w.member_id, w.name, w.author_position, w.author_equal,
      row_number() over (order by w.author_position nulls last, w.ord) - 1
    from wanted w
    on conflict (news_id, member_id) where member_id is not null
      do update set sort_order = excluded.sort_order, author_position = excluded.author_position,
        author_equal = excluded.author_equal
      where (n.sort_order, n.author_position, n.author_equal)
        is distinct from (excluded.sort_order, excluded.author_position, excluded.author_equal);
  end if;
  if exists (select 1 from public.news_members n where n.news_id = p_news and n.author_position is not null
             group by n.author_position having count(*) > 1 and not bool_and(n.author_equal)) then
    perform ops.fail('OPS_INVALID_ARGS',
      'author_positions에 같은 순서를 두 번 넣을 수 없습니다. 공동 1저자라면 모두 1*로 넣어 주세요.');
  end if;
  if v_count < (select greatest(count(*), max(n.author_position)) from public.news_members n where n.news_id = p_news) then
    perform ops.fail('OPS_INVALID_ARGS',
      'people_count에는 학회원이 아닌 사람까지 더한 전체 인원을 넣어 주세요. members의 인원이나 author_positions의 순서보다 작을 수 없습니다.');
  end if;
end;
$$;

-- The roster members named in `members`, with their places in the author list
-- where `author_positions` gives them; two members of one name are both kept.
create function ops.news_people(p_args jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  ref text;
  v_id uuid;
  ids uuid[] := '{}';
  positions text[] := ops.arg_list(p_args, 'author_positions');
begin
  foreach ref in array coalesce(ops.arg_list(p_args, 'members'), '{}') loop
    v_id := ops.resolve_member_ref(ref, null);
    if v_id <> all (ids) then
      ids := array_append(ids, v_id);
    end if;
  end loop;
  if cardinality(positions) <> cardinality(ids) or array_to_string(positions, ' ') !~ '^(0|[1-9][0-9]{0,3}\*?)( (0|[1-9][0-9]{0,3}\*?))*$' then
    perform ops.fail('OPS_INVALID_ARGS',
      'author_positions에는 members와 같은 순서로 한 명씩 몇 저자인지 넣어 주세요. 공동 1저자는 1*, 모르면 0입니다.');
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('member_id', m.id, 'name', m.name)
              || case when positions is null then '{}' else jsonb_build_object('author_position', positions[u.o]) end
              order by u.o), '[]')
          from unnest(ids) with ordinality as u(id, o) join public.members m on m.id = u.id);
end;
$$;

revoke all on function ops.news_at_venue(text, text[]), ops.news_kind(jsonb), ops.news_published(jsonb), ops.news_people(jsonb),
  ops.news_people_set(uuid, jsonb) from public;

create or replace function ops.news_list(p_actor uuid, p_args jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  args jsonb;
  max_rows integer;
  v_kind text;
  v_member uuid;
  v_venues text[];
  ids uuid[];
begin
  perform ops.require(p_actor, 'news:read');
  args := ops.args(p_args, 'kind', 'venues', 'member', 'limit');
  max_rows := coalesce(ops.arg_int(args, 'limit'), 20);
  if max_rows not between 1 and 100 then
    perform ops.fail('OPS_INVALID_ARGS', 'limit은 1에서 100 사이로 넣어 주세요.');
  end if;
  v_kind := ops.news_kind(args);
  if ops.arg_text(args, 'member') is not null then
    v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  end if;
  v_venues := ops.arg_list(args, 'venues');
  select array_agg(n.id order by n.published_on desc nulls last, n.sort_order, n.created_at desc) into ids
  from public.news n
  where (v_kind is null or n.kind = v_kind)
    and ops.news_at_venue(n.venue, v_venues)
    and (v_member is null
      or exists (select 1 from public.news_members p where p.news_id = n.id and p.member_id = v_member));
  return jsonb_build_object(
    'count', coalesce(cardinality(ids), 0),
    'news', (select coalesce(jsonb_agg(ops.news_json(u.id) order by u.o), '[]')
             from unnest(ids[1:max_rows]) with ordinality as u(id, o)));
end;
$$;

-- How many a year, of all and at each venue, as the chart on /publications
-- draws them. A year with none in between counts 0; one without a date is in
-- the totals only.
create function ops.news_stats(p_actor uuid, p_args jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  args jsonb;
  v_kind text;
  v_member uuid;
  v_venues text[];
begin
  perform ops.require(p_actor, 'news:read');
  args := ops.args(p_args, 'kind', 'venues', 'member');
  v_kind := coalesce(ops.news_kind(args), 'paper');
  if ops.arg_text(args, 'member') is not null then
    v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  end if;
  v_venues := ops.arg_list(args, 'venues');
  return (
    with item as (
      select coalesce(n.venue_name, nullif(n.venue, '')) as venue_name,
        extract(year from n.published_on)::integer as year
      from public.news n
      where n.kind = v_kind
        and ops.news_at_venue(n.venue, v_venues)
        and (v_member is null
          or exists (select 1 from public.news_members p where p.news_id = n.id and p.member_id = v_member))
    ), venue_year as (
      select i.venue_name, i.year, count(*) as n from item i where i.venue_name is not null group by 1, 2
    ), venue as (
      select v.venue_name, sum(v.n)::integer as n,
        coalesce(jsonb_agg(jsonb_build_object('year', v.year, 'count', v.n) order by v.year)
          filter (where v.year is not null), '[]') as years
      from venue_year v group by 1
    )
    select jsonb_build_object(
      'kind', v_kind,
      'count', (select count(*) from item),
      'years', (select coalesce(jsonb_agg(jsonb_build_object('year', y,
                    'count', (select count(*) from item i where i.year = y)) order by y), '[]')
                from generate_series((select min(i.year) from item i), (select max(i.year) from item i)) y),
      'venues', (select coalesce(jsonb_agg(jsonb_build_object('venue_name', v.venue_name, 'count', v.n,
                    'years', v.years) order by v.n desc, v.venue_name), '[]') from venue v)));
end;
$$;
revoke all on function ops.news_stats(uuid, jsonb) from public;
grant execute on function ops.news_stats(uuid, jsonb) to aiku_agent;

create or replace function ops.news_add(p_actor uuid, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  args jsonb;
  v jsonb;
  people jsonb;
  v_id uuid;
begin
  perform ops.require(p_actor, 'news:write');
  args := ops.args(p_args, 'kind', 'title', 'venue', 'summary', 'published_on', 'link_url', 'link_label',
    'members', 'author_positions', 'people_count', 'dry_run');
  v := ops.news_values(args);
  if not v ? 'title' then
    perform ops.fail('OPS_INVALID_ARGS', 'title(제목)을 주세요.');
  end if;
  if not args ? 'published_on' then
    v := v || jsonb_build_object('published_on', ops.today());
  end if;
  people := ops.news_people(args);
  perform ops.begin_write(p_actor, format('news.add: %s', v ->> 'title'));
  v_id := ops.insert_values('public.news', v);
  perform ops.news_people_set(v_id, people);
  return ops.finish_write(args, jsonb_build_object('news', ops.news_json(v_id)));
end;
$$;

create or replace function ops.news_update(p_actor uuid, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  args jsonb;
  v_id uuid;
  v jsonb;
  people jsonb;
  before jsonb;
  after jsonb;
begin
  perform ops.require(p_actor, 'news:write');
  args := ops.args(p_args, 'news', 'kind', 'title', 'venue', 'summary', 'published_on', 'link_url', 'link_label',
    'members', 'author_positions', 'people_count', 'dry_run');
  select n.id into v_id from public.news n where n.id = ops.arg_uuid(args, 'news');
  if v_id is null then
    perform ops.fail('OPS_NOT_FOUND', 'news에 소식의 id를 주세요. news_list에서 얻습니다.');
  end if;
  v := ops.news_values(args);
  if v = '{}'::jsonb and not args ? 'members' and not args ? 'author_positions' then
    perform ops.fail('OPS_INVALID_ARGS',
      '바꿀 값을 하나 이상 주세요: kind, title, venue, summary, published_on, link_url, link_label, members, author_positions, people_count.');
  end if;
  people := ops.news_people(args);
  before := ops.news_json(v_id);
  perform ops.begin_write(p_actor, format('news.update: %s', before ->> 'title'));
  if v <> '{}'::jsonb then
    perform ops.update_values('public.news', v_id, v);
  end if;
  perform ops.news_people_set(v_id, case when args ? 'members' then people end);
  after := ops.news_json(v_id);
  return ops.finish_write(args, jsonb_build_object(
    'news', after,
    'changed', (select coalesce(jsonb_agg(k order by k), '[]') from jsonb_object_keys(after) k
                where k <> 'venue_name' and after -> k is distinct from before -> k)));
end;
$$;

create or replace function ops.news_values(p_args jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v jsonb := '{}'::jsonb;
begin
  if ops.news_kind(p_args) is not null then
    v := v || jsonb_build_object('kind', ops.news_kind(p_args));
  end if;
  if p_args ? 'title' then
    if ops.arg_text(p_args, 'title') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'title(제목)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('title', ops.arg_text(p_args, 'title'));
  end if;
  if p_args ? 'venue' then
    v := v || jsonb_build_object('venue', coalesce(ops.arg_text(p_args, 'venue'), ''));
  end if;
  if p_args ? 'summary' then
    v := v || jsonb_build_object('summary', coalesce(ops.arg_text(p_args, 'summary'), ''));
  end if;
  if p_args ? 'published_on' then
    v := v || ops.news_published(p_args);
  end if;
  if p_args ? 'link_url' then
    v := v || jsonb_build_object('link_url', ops.arg_url(p_args, 'link_url', true));
  end if;
  -- 0 clears it.
  if p_args ? 'people_count' then
    if ops.arg_int(p_args, 'people_count') not between 0 and 1000 then
      perform ops.fail('OPS_INVALID_ARGS', 'people_count는 0에서 1000 사이로 넣어 주세요.');
    end if;
    v := v || jsonb_build_object('people_count', nullif(ops.arg_int(p_args, 'people_count'), 0));
  end if;
  -- An empty label keeps the one stored (or the table's default).
  if ops.arg_text(p_args, 'link_label') is not null then
    v := v || jsonb_build_object('link_label', ops.arg_text(p_args, 'link_label'));
  end if;
  return v;
end;
$$;
