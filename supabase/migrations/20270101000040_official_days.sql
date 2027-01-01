-- Every official day has one name, and the rules are said in those names.
--
--   official_days (code)                       what each day is called and which it follows
--     recruiting_start_day, recruiting_close_day, recruiting_final_day   entered: recruitments
--     ot_day                                                             entered: activity_sessions
--     shared_rights_day   = recruiting_start_day                         worked out
--     handover_day        = recruiting_final_day + 1                     worked out
--     season_start_day    = ot_day                                       worked out
--
--   generations <-- (number) -- recruitments --> official_days_of(generation) --> generation_terms
--        |                                                                              |
--     members --> member_access (a right, for the term of a generation) --> member_levels
--
-- What it changes:
--   * the columns of recruitments that hold these days are called by their names;
--   * from shared_rights_day to recruiting_final_day the 회장단 and 기술학술부장 of both the
--     generation in office and the next have their rights in full, and from handover_day the
--     next one's alone. Nobody enters a handover day: generation_handovers and
--     generations.handover are gone;
--   * the right 리크루팅 is gone with them: recruiting is the work of 기술학술부장 and above;
--   * a position is named with the generation that holds it, president:9 9기 회장, in every
--     answer and command: the same before, during and after its time in office;
--   * every position, department and right is called by its full name, 기술학술부장;
--   * the site names the next generation's officers from shared_rights_day (public_positions),
--     and not only from the day they take office. The members of departments stay unnamed.
--
-- Who may read official_days: root, 회장단 and 기술학술부장, with days.list. Who may write: the
-- root, on the admin canvas, for it decides who has power when. Closed to the API roles.

-- ---------------------------------------------------------------------------
-- The names
-- ---------------------------------------------------------------------------

create table public.official_days (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z]+(_[a-z]+)*_day$'),
  label text not null unique,
  -- A day that is worked out: so many days after another. Null for one that is entered.
  follows text references public.official_days (code) on update cascade,
  days_after smallint,
  -- A day that is entered in the calendar: the kind of its entry.
  session_kind text references public.session_kinds (code) on update cascade,
  sort_order smallint not null unique,
  created_at timestamptz not null default now(),
  constraint official_days_worked_out check ((follows is null) = (days_after is null)),
  constraint official_days_one_source check (follows is null or session_kind is null),
  constraint official_days_not_itself check (follows <> code)
);
comment on table public.official_days is
  'The name of every official day, without a generation in it, and for those worked out which day they follow.';
alter table public.official_days enable row level security;
revoke all on public.official_days from anon, authenticated;
grant select, insert, update, delete on public.official_days to service_role;
select public.admin_track('official_days');

insert into public.official_days (code, label, follows, days_after, session_kind, sort_order) values
  ('recruiting_start_day', '리크루팅 시작일', null, null, null, 1),
  ('recruiting_close_day', '리크루팅 마감일', null, null, null, 2),
  ('recruiting_final_day', '최종합격자 발표일', null, null, null, 3),
  ('ot_day', 'OT', null, null, 'ot', 4),
  ('shared_rights_day', '공동 권한 시작일', 'recruiting_start_day', 0, null, 5),
  ('handover_day', '권한 전환일', 'recruiting_final_day', 1, null, 6),
  ('season_start_day', '시즌 시작일', 'ot_day', 0, null, 7);

-- The names are what the functions below ask for: only what a day follows, and by how many
-- days, is changed. A day stays entered or worked out, as it is, so that none can come to
-- follow itself by way of another.
create function public.official_days_guard()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if tg_op <> 'UPDATE' or new.code <> old.code or (new.follows is null) <> (old.follows is null) then
    raise exception 'OFFICIAL_DAY_FIXED' using errcode = '23514',
      detail = '공식 일정은 추가하거나 삭제할 수 없으며, 기준 일정(follows)과 일수(days_after)만 변경할 수 있습니다.';
  end if;
  return new;
end;
$$;
revoke all on function public.official_days_guard() from public, anon, authenticated;
create trigger official_days_guard before insert or update or delete on public.official_days
  for each row execute function public.official_days_guard();

alter table public.recruitments rename column opens_on to recruiting_start_day;
alter table public.recruitments rename column closes_on to recruiting_close_day;
alter table public.recruitments rename column results_on to recruiting_final_day;
comment on column public.recruitments.recruiting_final_day is
  '최종합격자 발표일 (Korean date); null while not decided, and while it is the rights do not pass.';

-- The change history keeps whole rows, which are found again by their columns when undone.
update public.admin_change_log l
  set old_row = (select jsonb_object_agg(coalesce(n.now, r.key), r.value) from jsonb_each(l.old_row) r
        left join (values ('opens_on', 'recruiting_start_day'), ('closes_on', 'recruiting_close_day'),
          ('results_on', 'recruiting_final_day')) as n (before, now) on n.before = r.key),
      new_row = (select jsonb_object_agg(coalesce(n.now, r.key), r.value) from jsonb_each(l.new_row) r
        left join (values ('opens_on', 'recruiting_start_day'), ('closes_on', 'recruiting_close_day'),
          ('results_on', 'recruiting_final_day')) as n (before, now) on n.before = r.key)
  where l.table_name = 'recruitments';

create or replace function public.recruitments_fill_announcement()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  new.announced_from := coalesce(new.announced_from, new.recruiting_start_day);
  new.announced_until := coalesce(new.announced_until, new.recruiting_final_day, new.recruiting_close_day);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The days of a season and of a generation
-- ---------------------------------------------------------------------------

-- The calendar's first entry of a kind about the start of a winter or summer.
create function public.season_event_day(p_kind text, p_year integer, p_term text)
returns date
language sql
stable
set search_path to ''
as $$
  select min(s.held_on)
  from public.activity_sessions s,
    (select make_date(p_year, case p_term when 'winter' then 1 else 7 end, 1) as day) as first
  where s.kind = p_kind
    and s.held_on >= first.day - interval '1 month' and s.held_on < first.day + interval '2 months'
$$;

-- season_start_day of a winter or summer; the first of its month while what it follows is not entered.
create or replace function public.season_opens(p_year integer, p_term text)
returns date
language sql
stable
set search_path to ''
as $$
  select coalesce(
    (select public.season_event_day(base.session_kind, p_year, p_term) + start.days_after
     from public.official_days start join public.official_days base on base.code = start.follows
     where start.code = 'season_start_day'),
    make_date(p_year, case p_term when 'winter' then 1 else 7 end, 1))
$$;

create or replace function public.activity_sessions_settle()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return null;
  end if;
  if tg_op = 'UPDATE' and (old.kind, old.held_on) = (new.kind, new.held_on) then
    return null;
  end if;
  if exists (select 1 from public.official_days start join public.official_days base on base.code = start.follows
             where start.code = 'season_start_day'
               and base.session_kind in (case when tg_op <> 'INSERT' then old.kind end,
                                         case when tg_op <> 'DELETE' then new.kind end)) then
    perform public.settle_seasons();
  end if;
  return null;
end;
$$;

-- A rule changed by the root moves the seasons as an OT does.
create function public.official_days_settle()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    perform public.settle_seasons();
  end if;
  return null;
end;
$$;
revoke all on function public.official_days_settle() from public, anon, authenticated;
create trigger zzz_settle_seasons after update on public.official_days
  for each statement execute function public.official_days_settle();

-- Every official day of a generation that is known, by its name.
create function public.official_days_of(p_generation integer)
returns table (code text, day date)
language sql
stable
security definer
set search_path to ''
as $$
  with recursive season as (
    select s.year, s.term
    from public.generations g join public.seasons s on s.id = g.season_id
    where g.number = p_generation
    union all
    -- Of the next generation, which has no row yet, the winter or summer after.
    select b.year, b.term
    from public.generations g join public.seasons s on s.id = g.season_id
    cross join lateral public.next_break(s.year, s.term) b
    where g.number = p_generation - 1
      and not exists (select 1 from public.generations n where n.number = p_generation)
  ), entered as (
    select d.code, (to_jsonb(r) ->> d.code)::date as day
    from public.recruitments r join public.official_days d on to_jsonb(r) ? d.code
    where r.generation_number = p_generation
    union all
    select d.code, public.season_event_day(d.session_kind, season.year, season.term)
    from public.official_days d, season
    where d.session_kind is not null and season.term in ('winter', 'summer')
    union all
    -- Known without what it follows too: the first of its month.
    select 'season_start_day', (select w.starts_on from public.season_days(season.year, season.term) w) from season
  ), known as (
    select e.code, e.day from entered e where e.day is not null
    union all
    select d.code, k.day + d.days_after
    from known k join public.official_days d on d.follows = k.code and d.code <> 'season_start_day'
  )
  select k.code, k.day from known k
$$;
revoke all on function public.official_days_of(integer) from public, anon, authenticated;
grant execute on function public.official_days_of(integer) to service_role;
revoke all on function public.season_event_day(text, integer, text) from public, anon, authenticated;
grant execute on function public.season_event_day(text, integer, text) to service_role;

-- ---------------------------------------------------------------------------
-- The term of a generation
-- ---------------------------------------------------------------------------

drop function ops.generations_handover(uuid, jsonb);
drop function public.generation_terms();
drop table public.generation_handovers;

-- Each generation's term: the rights of its officers count from shared_rights_day (open), and
-- from handover_day it is the one in office (begun). A generation that was never recruited
-- here has neither and begins with its season.
create function public.generation_terms()
returns table (number integer, shared_rights_day date, handover_day date, seated boolean, open boolean, begun boolean)
language sql
stable
security definer
set search_path to ''
as $$
  with known as (
    select g.number::integer as number, true as seated, s.starts_on
    from public.generations g left join public.seasons s on s.id = g.season_id
    where g.number is not null
    union all
    -- The one being recruited, known by its round alone until its members join.
    select r.generation_number, false, null
    from public.recruitments r
    where r.generation_number = (select max(g.number) + 1 from public.generations g)
  ), dated as (
    select k.number, k.seated, r.id is not null as recruited,
      case when r.id is null then k.starts_on else days.shared_rights_day end as shared_rights_day,
      case when r.id is null then k.starts_on else days.handover_day end as handover_day
    from known k
    left join public.recruitments r on r.generation_number = k.number
    left join lateral (
      select max(o.day) filter (where o.code = 'shared_rights_day') as shared_rights_day,
        max(o.day) filter (where o.code = 'handover_day') as handover_day
      from public.official_days_of(k.number) o where r.id is not null) days on true
  ), today as (
    select (now() at time zone 'Asia/Seoul')::date as day
  )
  select d.number, d.shared_rights_day, d.handover_day, d.seated,
    coalesce(d.shared_rights_day <= today.day, d.seated and not d.recruited),
    -- Without a final day the rights do not pass.
    coalesce(d.handover_day <= today.day, d.seated and not d.recruited)
  from dated d, today
$$;
revoke all on function public.generation_terms() from public, anon, authenticated;
grant execute on function public.generation_terms() to service_role;

-- The generations whose officers have their rights today: the one in office, and from its
-- shared_rights_day the next one with it.
create function public.open_terms()
returns setof integer
language sql
stable
security definer
set search_path to ''
as $$
  -- Asked with every check of a right, so worked out once and not for every generation.
  with office as materialized (select public.generation_in_office() as number)
  select t.number from public.generation_terms() t, office
  where t.number = office.number or (t.open and t.number > office.number)
$$;
revoke all on function public.open_terms() from public, anon, authenticated;
grant execute on function public.open_terms() to service_role;

-- ---------------------------------------------------------------------------
-- Whose positions are public: from shared_rights_day, as their rights
-- ---------------------------------------------------------------------------

-- The generations whose officers the site names: the present and the former ones, and from
-- its shared_rights_day the next one.
create function public.public_generations()
returns setof integer
language sql
stable
security definer
set search_path to ''
as $$
  select t.number from public.generation_terms() t where t.open or t.begun
$$;
comment on function public.public_generations() is
  'The generations whose officers are public: those whose shared_rights_day has come.';
revoke all on function public.public_generations() from public;
grant execute on function public.public_generations() to anon, authenticated, service_role;

drop policy "Anyone can read the positions the site shows" on public.member_positions;
create policy "Anyone can read the positions the site shows" on public.member_positions
  for select to anon, authenticated
  using (title not like '%부원' and generation_id in (
    select g.id from public.generations g where g.number in (select public.public_generations())));

-- Until the members of the next generation join, its officers are kept with its round, which
-- stays closed to the public; this gives those of them whose day has come.
create function public.public_next_officers()
returns table (member_id uuid, generation text, title text)
language sql
stable
security definer
set search_path to ''
as $$
  select o.member_id, r.generation_number || '기', o.title
  from public.recruitment_officers o join public.recruitments r on r.id = o.recruitment_id
  where o.title not like '%부원' and r.generation_number in (select public.public_generations())
$$;
revoke all on function public.public_next_officers() from public;
grant execute on function public.public_next_officers() to anon, authenticated, service_role;

-- What every page that names people reads, also through the site's server, which Row Level
-- Security does not hold.
create view public.public_positions with (security_invoker = true) as
  select p.member_id, g.name as generation, p.title
  from public.member_positions p join public.generations g on g.id = p.generation_id
  where p.title not like '%부원' and g.number in (select public.public_generations())
  union all
  select o.member_id, o.generation, o.title from public.public_next_officers() o;
comment on view public.public_positions is
  'The positions the site shows, each with its generation: not the members of a department, and none before the shared_rights_day of the generation.';
revoke all on public.public_positions from public, anon, authenticated, service_role;
grant select on public.public_positions to anon, authenticated, service_role;

-- A member's, by which the API joins them to members. Without a search_path of its own, so
-- that it is read as part of the query and not once for every member.
create function public.public_positions(member public.members)
returns setof public.public_positions
language sql
stable
as $$
  select p.* from public.public_positions p where p.member_id = member.id
$$;
revoke all on function public.public_positions(public.members) from public;
grant execute on function public.public_positions(public.members) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Five rights
-- ---------------------------------------------------------------------------

delete from public.member_access where level = 'recruiting';
alter table public.member_access drop constraint member_access_level_check;
alter table public.member_access add constraint member_access_level_check
  check (level in ('external', 'general', 'tech', 'presidency'));

create or replace function public.access_levels()
returns text[]
language sql
immutable
set search_path to ''
as $$ select array['root', 'presidency', 'tech', 'general', 'external'] $$;

create or replace function public.member_levels(p_members uuid[])
returns table (member_id uuid, level text)
language sql
stable
security definer
set search_path to ''
as $$
  with held as (
    select a.member_id, a.level from public.member_access a
    where a.member_id = any (p_members)
      and (a.generation_number is null or a.generation_number in (select public.open_terms()))
    union all
    select r.member_id, 'root' from access.roots r where r.member_id = any (p_members)
  )
  select m.id, coalesce((array_agg(h.level order by array_position(public.access_levels(), h.level)))[1], 'external')
  from public.members m left join held h on h.member_id = m.id
  where m.id = any (p_members)
  group by m.id
$$;

create or replace function ops.terms()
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
    ('access', 'root', '루트'), ('access', 'presidency', '회장단'), ('access', 'tech', '기술학술부장'),
    ('access', 'general', '일반'), ('access', 'external', '외부')
$$;

-- A position with the generation that holds it: president:9 in commands, 9기 회장 in words.
create function ops.position_label(p_title text, p_number integer)
returns text
language sql
immutable
set search_path to ''
as $$ select p_number || '기 ' || p_title $$;
create function ops.position_json(p_title text, p_number integer)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select jsonb_build_object('title', p_title, 'code', ops.title_code(p_title) || ':' || p_number, 'generation', p_number || '기')
$$;
revoke all on function ops.position_label(text, integer), ops.position_json(text, integer) from public;

-- Every position a member holds or held, the newest generation's first.
create function ops.positions_of(p_member uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(ops.position_json(o.title, o.generation_number)
    order by o.generation_number desc, array_position(ops.position_titles(), o.title)), '[]')
  from public.generation_officers() o where o.member_id = p_member
$$;
revoke all on function ops.positions_of(uuid) from public;

-- Which position a command names: president:9 is that of the 9기, president that of the
-- generation in office. Without a title, generation says whose positions are meant.
create function ops.position_named(p_args jsonb, out title text, out number integer)
language plpgsql
stable
set search_path to ''
as $$
declare
  ref text := regexp_replace(coalesce(ops.arg_text(p_args, 'title'), ''), '\s+', '', 'g');
  -- president:9, and 9기회장 as it is written.
  parts text[] := coalesce(regexp_match(ref, '^([^:]+):([0-9]{1,3})$'),
    (select array[m[2], m[1]] from regexp_match(ref, '^([0-9]{1,3})기(.+)$') as m));
  given integer := ops.arg_int(p_args, 'generation');
begin
  number := coalesce(parts[2]::integer, given, public.generation_in_office());
  if ref <> '' then
    title := ops.resolve_title(coalesce(parts[1], ref));
  end if;
  if given <> number then
    perform ops.fail('OPS_INVALID_ARGS', format('title은 %s기의 직책인데 generation은 %s기입니다. 하나만 지정해 주세요.', number, given));
  end if;
end;
$$;
revoke all on function ops.position_named(jsonb) from public;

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
  end;
end;
$$;

-- The generation whose term gives a member the right they have today; null for a right of no term.
create function ops.access_term(p_member uuid)
returns integer
language sql
stable
set search_path to ''
as $$
  select a.generation_number from public.member_access a
  where a.member_id = p_member and a.generation_number in (select public.open_terms())
    and a.level = public.member_access_level(p_member)
  order by a.generation_number desc limit 1
$$;
revoke all on function ops.access_term(uuid) from public;

create or replace function ops.access_json(p_level text, p_all boolean)
returns jsonb
language sql
stable
set search_path to ''
as $$
  with office as materialized (
    select public.generation_in_office() as number
  ), next as materialized (
    select t.* from public.generation_terms() t, office where t.number = office.number + 1
  ), leveled as materialized (
    select m.id, m.name, g.number, l.level
    from public.member_levels(array(select x.id from public.members x)) l
    join public.members m on m.id = l.member_id
    join public.generations g on g.id = m.generation_id
  )
  select jsonb_build_object(
    'generation', (select number || '기' from office),
    'next_generation', (select number || '기' from next),
    -- From the first both have their rights, from the second the next generation's alone.
    'shared_rights_day', (select next.shared_rights_day from next),
    'handover_day', (select next.handover_day from next),
    'counts', (select jsonb_object_agg(k.level, (select count(*) from leveled l where l.level = k.level))
      from unnest(public.access_levels()) as k (level)),
    'count', (select count(*) from leveled l
      where p_all or l.level = p_level or (p_level is null and l.level not in ('general', 'external'))),
    'members', (select coalesce(jsonb_agg(ops.member_brief(l.id) || jsonb_build_object(
          'level', l.level,
          'term', case when l.level in ('tech', 'presidency') then ops.access_term(l.id) || '기' end,
          -- Given beforehand, and not theirs before shared_rights_day.
          'next_level', (select a.level from public.member_access a, next
            where a.member_id = l.id and a.generation_number = next.number and not next.open),
          'positions', ops.positions_of(l.id))
        order by array_position(public.access_levels(), l.level), l.number desc, l.name), '[]')
      from leveled l
      where p_all or l.level = p_level or (p_level is null and l.level not in ('general', 'external'))))
$$;

create or replace function ops.access_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_members uuid[];
  v_level text;
  v_before jsonb;
  -- The generation in office, by number: it may have no row yet.
  v_number integer := public.generation_in_office();
  v_open integer[] := array(select public.open_terms());
  own_before text := public.member_access_level(p_actor);
  standing boolean;
  line text;
  result jsonb;
begin
  perform ops.require(p_actor, 'access:write');
  args := ops.args(p_args, 'members', 'level', 'dry_run');
  if ops.arg_list(args, 'members') is null then
    perform ops.fail('OPS_INVALID_ARGS', 'members에 권한을 변경할 학회원의 이름을 지정해 주세요.');
  end if;
  v_members := ops.select_members(jsonb_build_object('members', args -> 'members'));
  v_level := lower(ops.arg_text(args, 'level'));
  if v_level = 'root' then
    perform ops.fail('OPS_INVALID_ARGS', '루트 권한은 루트만 roots_transfer로 이전할 수 있습니다.');
  end if;
  if v_level is null or not (v_level = any (public.access_levels())) then
    perform ops.fail('OPS_INVALID_ARGS', format('level에 %s 중 하나를 지정해 주세요.',
      array_to_string(array_remove(public.access_levels(), 'root'), ', ')));
  end if;
  standing := v_level in ('general', 'external');
  select jsonb_object_agg(m.id, public.member_access_level(m.id)) into v_before from unnest(v_members) as m (id);

  perform ops.watch(p_actor, v_members);
  -- What this choice in particular does not change, or takes with it.
  for line in
    select ops.name_list(array_agg(x.id)) || ': ' || x.said
    from (
      select m.id, case v_before ->> m.id::text
          when 'root' then '루트 권한이 그대로 유지됩니다.'
          when v_level then format('이미 %s 권한입니다.', ops.term_label('access', v_level)) end as said
      from unnest(v_members) as m (id)
      union all
      select a.member_id, format('%s기에 배정된 %s 권한이 함께 해제됩니다.', a.generation_number, ops.term_label('access', a.level))
      from public.member_access a
      where standing and a.member_id = any (v_members) and a.generation_number > v_number) x
    where x.said is not null
    group by x.said order by x.said
  loop
    perform ops.warn(line);
  end loop;

  -- What is theirs from now on: 외부 and 일반 leave nothing of a term behind, the next one's
  -- included. A right of a term takes the place of the one they have in it: in every term
  -- open today that gives them one, else in that of the generation in office.
  if exists (select 1 from unnest(v_members) as m (id)
      where not exists (select 1 from public.member_access a where a.member_id = m.id and a.level = v_level
          and (case when standing then a.generation_number is null else a.generation_number = any (v_open) end))
        or exists (select 1 from public.member_access a where a.member_id = m.id
          and (case when standing then a.generation_number >= v_number
            else a.generation_number = any (v_open) and a.level <> v_level end))) then
    perform ops.begin_write(p_actor, format('access.set: %s %s',
      (select string_agg(m.name, ', ' order by m.name) from public.members m where m.id = any (v_members)), v_level));
    if standing then
      delete from public.member_access a
      where a.member_id = any (v_members) and a.generation_number >= v_number;
    end if;
    insert into public.member_access (member_id, generation_number, level)
    select m.id, case when not standing then coalesce(a.generation_number, v_number) end, v_level
    from unnest(v_members) as m (id)
    left join public.member_access a on not standing and a.member_id = m.id and a.generation_number = any (v_open)
    on conflict (member_id, generation_number) do update set level = excluded.level
    where member_access.level <> excluded.level;
  end if;

  result := jsonb_build_object(
    'generation', v_number || '기',
    'level', v_level,
    'count', cardinality(v_members),
    -- The root keeps the root's rights whatever is set.
    'members', (select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
        'before', v_before ->> m.id::text, 'level', public.member_access_level(m.id),
        'term', case when not standing then ops.access_term(m.id) || '기' end))
      from unnest(v_members) as m (id)));
  if public.member_access_level(p_actor) is distinct from own_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', own_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

-- What does not fit the society's rules, now that two generations' officers may have rights at once.
create or replace function ops.member_conflicts(p_members uuid[])
returns table (member_id uuid, said text)
language sql
stable
set search_path to ''
as $$
  with office as materialized (
    select public.generation_in_office() as number, public.generation_on(ops.today()) as newest,
      array(select public.open_terms()) as open
  ), held as materialized (
    -- The positions of the generation in office and of the next one.
    select o.member_id, o.generation_number as number, o.title
    from public.generation_officers() o, office
    where o.member_id = any (p_members) and o.generation_number >= office.number
  ), subject as materialized (
    select m.id, m.grade, ops.term_label('grade', m.grade) as grade_name, g.number,
      l.level, ops.term_label('access', l.level) as level_name,
      office.newest - g.number as age, due.title, due.level as due
    from public.members m
    join public.generations g on g.id = m.generation_id
    join public.member_levels(p_members) l on l.member_id = m.id
    cross join office
    -- The position whose right they are due today.
    left join lateral (select ops.position_label(h.title, h.number) as title, ops.title_level(h.title) as level from held h
      where h.member_id = m.id and h.number = any (office.open) and ops.title_level(h.title) is not null
      order by array_position(public.access_levels(), ops.title_level(h.title)), h.number,
        array_position(ops.position_titles(), h.title) limit 1) due on true
  )
  -- The right: that of the position, else of the grade. The root's is above them all.
  select s.id, format('%s 권한은 현재 직책(%s)에 맞지 않습니다. 맞는 권한은 %s입니다.',
      s.level_name, s.title, ops.term_label('access', s.due))
    from subject s where s.level <> 'root' and s.level <> s.due
  union all
  select s.id, case s.level when 'presidency' then '회장단 권한은 현재 기수의 회장과 부회장, 공동 권한 기간에는 차기 기수의 회장과 부회장에게도 맞는 권한입니다.'
      else '기술학술부장 권한은 현재 기수의 기술학술부장, 공동 권한 기간에는 차기 기수의 기술학술부장에게도 맞는 권한입니다.' end
    from subject s where s.due is null and s.level in ('presidency', 'tech')
  union all
  select s.id, format('%s 권한은 OB 등급에 맞지 않습니다. 맞는 권한은 외부입니다.', s.level_name)
    from subject s where s.due is null and s.grade = 'ob' and s.level not in ('root', 'external')
  union all
  select s.id, format('외부 권한은 %s 등급에 맞지 않습니다. 맞는 권한은 일반입니다.', s.grade_name)
    from subject s where s.due is null and s.grade <> 'ob' and s.level = 'external'
  union all
  -- The grade: the newest generation of today is 주니어, the one before it 시니어, the rest OB.
  select s.id, format('%s 등급은 %s기에 맞지 않습니다. %s기는 현재 %s입니다.', s.grade_name, s.number, s.number,
      case s.age when 0 then '주니어' when 1 then '시니어' else 'OB' end)
    from subject s where s.age >= 0
      and not s.grade = any (case s.age when 0 then array['junior'] when 1 then array['senior'] else array['active_ob', 'ob'] end)
  union all
  -- The position.
  select s.id, format('OB 등급은 %s기 %s 직책에 맞지 않습니다.', h.number, h.title)
    from subject s join held h on h.member_id = s.id where s.grade = 'ob'
  union all
  select h.member_id, format('%s기 직책이 둘 이상입니다: %s.', h.number,
      string_agg(h.title, ', ' order by array_position(ops.position_titles(), h.title)))
    from held h group by h.member_id, h.number having count(*) > 1
$$;

create or replace function ops.positions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_office integer := public.generation_in_office();
  v_number integer;
  v_round public.recruitments;
  v_generation public.generations;
begin
  perform ops.require(p_actor, 'positions:read');
  args := ops.args(p_args, 'generation');
  v_number := coalesce(ops.arg_int(args, 'generation'), v_office);
  v_round := ops.upcoming_round(v_number);
  if v_round.id is null then
    v_generation := ops.resolve_generation(v_number);
  end if;
  return jsonb_build_object(
    'generation', coalesce(v_generation.name, v_round.generation_number || '기'),
    'in_office', v_number is not distinct from v_office,
    -- Kept with the recruiting round until the generation is on the roster.
    'upcoming', v_round.id is not null,
    -- Its officers have their rights from the first, and alone from the second.
    'shared_rights_day', (select t.shared_rights_day from public.generation_terms() t where t.number = v_number),
    'handover_day', (select t.handover_day from public.generation_terms() t where t.number = v_number),
    -- The one after the generation in office, once it is known.
    'next_generation', (select t.number || '기' from public.generation_terms() t where t.number = v_office + 1),
    -- The newest on the roster, by which the older ones become OB.
    'newest_number', (select max(g.number) from public.generations g),
    'titles', to_jsonb(ops.position_titles()),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
end;
$$;

-- ---------------------------------------------------------------------------
-- Positions, each with its generation
-- ---------------------------------------------------------------------------

create or replace function ops.generation_positions(p_generation uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(ops.position_json(p.title, g.number) || jsonb_build_object('member', ops.member_brief(p.member_id))
      order by array_position(ops.position_titles(), p.title), m.name), '[]'::jsonb)
  from public.member_positions p
  join public.generations g on g.id = p.generation_id
  join public.members m on m.id = p.member_id
  where p.generation_id = p_generation
$$;

create or replace function ops.round_officers(p_round uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select coalesce(jsonb_agg(ops.position_json(o.title, r.generation_number) || jsonb_build_object('member', ops.member_brief(o.member_id))
      order by array_position(ops.position_titles(), o.title), m.name), '[]'::jsonb)
  from public.recruitment_officers o
  join public.recruitments r on r.id = o.recruitment_id
  join public.members m on m.id = o.member_id
  where o.recruitment_id = p_round
$$;

-- What a member is now: 8기 회장, and what they are named for next.
create or replace function public.member_titles(p_member uuid)
returns text[]
language sql
stable
security definer
set search_path to ''
as $$
  with office as materialized (select public.generation_in_office() as number)
  select coalesce(array_agg(ops.position_label(o.title, o.generation_number)
    order by o.generation_number, array_position(ops.position_titles(), o.title)), '{}')
  from public.generation_officers() o, office
  where o.member_id = p_member and o.generation_number between office.number and office.number + 1
$$;

create or replace function ops.members_roster(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_generation integer;
  v_grade text;
  include_ob boolean;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'members:read');
  args := ops.args(p_args, 'generation', 'grade', 'include_ob');
  v_generation := ops.arg_int(args, 'generation');
  v_grade := ops.resolve_grade(ops.arg_text(args, 'grade'));
  include_ob := coalesce(ops.arg_bool(args, 'include_ob'), v_grade is not null and ops.is_ob(v_grade));
  select coalesce(jsonb_agg(ops.member_brief(m.id) || jsonb_build_object('positions', ops.positions_of(m.id))
      order by g.number desc nulls last, m.sort_order, m.name), '[]')
    into v_rows
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where (v_generation is null or g.number = v_generation)
    and (v_grade is null or m.grade = v_grade)
    and (include_ob or not ops.is_ob(m.grade));
  return jsonb_build_object('count', jsonb_array_length(v_rows), 'members', v_rows);
end;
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
    'positions', ops.positions_of(member),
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

create or replace function ops.positions_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_number integer;
  v_round public.recruitments;
  v_generation public.generations;
  v_name text;
  keep boolean;
  held boolean;
  replaced uuid[];
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'keep_others', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  select n.title, n.number into v_title, v_number from ops.position_named(args) n;
  if v_title is null then
    v_title := ops.resolve_title(null);
  end if;
  keep := coalesce(ops.arg_bool(args, 'keep_others'), v_title like '%부원');
  -- The generation being recruited keeps its officers with its round.
  v_round := ops.upcoming_round(v_number);
  if v_round.id is null then
    v_generation := ops.resolve_generation(v_number);
    v_name := v_generation.name;
    select coalesce(bool_or(p.member_id = v_member), false),
      array_agg(p.member_id) filter (where p.member_id <> v_member and not keep)
      into held, replaced
    from public.member_positions p
    where p.generation_id = v_generation.id and p.title = v_title;
  else
    v_name := v_round.generation_number || '기';
    select coalesce(bool_or(o.member_id = v_member), false),
      array_agg(o.member_id) filter (where o.member_id <> v_member and not keep)
      into held, replaced
    from public.recruitment_officers o
    where o.recruitment_id = v_round.id and o.title = v_title;
  end if;

  perform ops.watch(p_actor, array[v_member] || coalesce(replaced, '{}'));
  if replaced is not null then
    perform ops.warn(format('%s: %s %s 직책이 해제됩니다.', ops.name_list(replaced), v_name, v_title));
  end if;
  if not held or replaced is not null then
    perform ops.begin_write(p_actor, format('positions.set: %s %s %s%s',
      v_name, v_title, (select m.name from public.members m where m.id = v_member),
      case when replaced is null then ''
        else ' (' || (select string_agg(m.name, ', ') from public.members m where m.id = any (replaced)) || ' 대신)' end));
    if v_round.id is null then
      delete from public.member_positions p
      where p.generation_id = v_generation.id and p.title = v_title and p.member_id = any (replaced);
      insert into public.member_positions (member_id, generation_id, title)
      values (v_member, v_generation.id, v_title) on conflict do nothing;
    else
      delete from public.recruitment_officers o
      where o.recruitment_id = v_round.id and o.title = v_title and o.member_id = any (replaced);
      insert into public.recruitment_officers (member_id, recruitment_id, title)
      values (v_member, v_round.id, v_title) on conflict do nothing;
    end if;
    perform ops.follow_position(m.id, coalesce(v_generation.number, v_round.generation_number), v_title)
    from unnest(array[v_member] || coalesce(replaced, '{}')) as m (id);
  end if;

  result := ops.position_json(v_title, v_number) || jsonb_build_object(
    'upcoming', v_round.id is not null,
    'member', ops.member_brief(v_member),
    'already_held', held,
    -- The right given with it, for that generation's term.
    'access', ops.title_level(v_title),
    'replaced', ops.members_json(coalesce(replaced, '{}')),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

create or replace function ops.positions_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_number integer;
  v_round public.recruitments;
  v_generation public.generations;
  v_name text;
  removed text[];
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'generation', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  select n.title, n.number into v_title, v_number from ops.position_named(args) n;
  v_round := ops.upcoming_round(v_number);
  if v_round.id is null then
    v_generation := ops.resolve_generation(v_number);
  end if;
  v_name := coalesce(v_generation.name, v_round.generation_number || '기');
  select array_agg(x.title order by array_position(ops.position_titles(), x.title)) into removed
  from (
    select p.title from public.member_positions p
    where p.member_id = v_member and p.generation_id = v_generation.id
    union all
    select o.title from public.recruitment_officers o
    where o.member_id = v_member and o.recruitment_id = v_round.id
  ) x
  where v_title is null or x.title = v_title;
  if removed is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s은(는) %s에 %s 직책이 없습니다. positions_list로 확인해 주세요.',
      (select m.name from public.members m where m.id = v_member), v_name, coalesce(v_title, '맡은')));
  end if;

  perform ops.watch(p_actor, array[v_member]);
  perform ops.begin_write(p_actor, format('positions.remove: %s %s %s', v_name,
    (select m.name from public.members m where m.id = v_member), array_to_string(removed, ', ')));
  delete from public.member_positions p
  where p.member_id = v_member and p.generation_id = v_generation.id and p.title = any (removed);
  delete from public.recruitment_officers o
  where o.member_id = v_member and o.recruitment_id = v_round.id and o.title = any (removed);
  perform ops.follow_position(v_member, coalesce(v_generation.number, v_round.generation_number), t.title)
  from unnest(removed) as t (title);

  result := jsonb_build_object(
    'generation', v_name,
    'upcoming', v_round.id is not null,
    'member', ops.member_brief(v_member),
    'removed', to_jsonb(removed),
    'positions', case when v_round.id is null then ops.generation_positions(v_generation.id)
      else ops.round_officers(v_round.id) end);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;

-- ---------------------------------------------------------------------------
-- Recruiting rounds, whose days decide the rights
-- ---------------------------------------------------------------------------

-- Who has which right today of those a term gives or may give, and when a generation takes
-- office: read before a round is written, for ops.follow_days to compare afterwards.
create function ops.term_state(p_actor uuid, p_generation integer)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select jsonb_build_object(
    'may', ops.actor_can(p_actor, 'access:write'),
    'own', public.member_access_level(p_actor),
    'office', public.generation_in_office(),
    'known', exists (select 1 from public.recruitments r where r.generation_number = p_generation),
    'handover_day', (select t.handover_day from public.generation_terms() t where t.number = p_generation),
    'levels', (select coalesce(jsonb_object_agg(l.member_id, l.level), '{}')
      from public.member_levels(array(select distinct a.member_id from public.member_access a where a.generation_number is not null)) l))
$$;
revoke all on function ops.term_state(uuid, integer) from public;

-- What a round's days did to the rights. 기술학술부장 write the days too, but whoever may not
-- change a right does not change one by a day: what alters anyone's today is for 회장단.
create function ops.follow_days(p_actor uuid, p_generation integer, p_before jsonb)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  line text;
  v_office integer := public.generation_in_office();
  v_day date := (select t.handover_day from public.generation_terms() t where t.number = p_generation);
  v_known boolean := exists (select 1 from public.recruitments r where r.generation_number = p_generation);
  v_moved jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'before', m.before, 'after', m.level)), '[]') into v_moved
  from (
    select l.member_id as id, coalesce(p_before -> 'levels' ->> l.member_id::text, 'general') as before, l.level
    from public.member_levels(array(select k::uuid from jsonb_object_keys(p_before -> 'levels') as k)) l) m
  where m.before <> m.level;
  if (v_moved <> '[]' or v_office <> (p_before ->> 'office')::integer) and not (p_before ->> 'may')::boolean then
    perform ops.fail('OPS_FORBIDDEN', '오늘 적용되는 권한이 변경되는 날짜는 회장단만 저장할 수 있습니다.');
  end if;

  for line in
    select format('%s: 권한이 변경됩니다 (%s → %s).', ops.name_list(array_agg((m ->> 'id')::uuid)),
      ops.term_label('access', m ->> 'before'), ops.term_label('access', m ->> 'after'))
    from jsonb_array_elements(v_moved) m group by m ->> 'before', m ->> 'after' order by 1
  loop
    perform ops.warn(line);
  end loop;
  if v_known and v_day is null and (not (p_before ->> 'known')::boolean or p_before ->> 'handover_day' is not null) then
    perform ops.warn(format('최종합격자 발표일(recruiting_final_day)을 지정하지 않으면 %s기로 권한이 전환되지 않습니다.', p_generation));
  elsif v_known and p_before ->> 'handover_day' is not null and v_day <> (p_before ->> 'handover_day')::date then
    perform ops.warn(format('%s기의 권한 전환일이 변경됩니다 (%s → %s).', p_generation, p_before ->> 'handover_day', v_day));
  end if;
  if v_office <> (p_before ->> 'office')::integer
     and not exists (select 1 from public.member_access a where a.generation_number = v_office and a.level = 'presidency') then
    perform ops.warn(format('%s기에 회장단 권한을 가진 학회원이 없어 회장단의 권한은 루트만 행사할 수 있게 됩니다.', v_office));
  end if;

  return case when public.member_access_level(p_actor) is distinct from p_before ->> 'own'
    then jsonb_build_object('your_access', jsonb_build_object('before', p_before ->> 'own', 'after', public.member_access_level(p_actor)))
    else '{}' end;
end;
$$;
revoke all on function ops.follow_days(uuid, integer, jsonb) from public;

create or replace function ops.recruitment_json(p_id uuid)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select jsonb_build_object('id', r.id, 'generation_number', r.generation_number,
    'announced_from', r.announced_from, 'recruiting_start_day', r.recruiting_start_day,
    'recruiting_close_day', r.recruiting_close_day, 'recruiting_final_day', r.recruiting_final_day,
    'announced_until', r.announced_until, 'apply_url', r.apply_url,
    'shared_rights_day', (select o.day from public.official_days_of(r.generation_number) o where o.code = 'shared_rights_day'),
    'handover_day', (select o.day from public.official_days_of(r.generation_number) o where o.code = 'handover_day'))
  from public.recruitments r where r.id = p_id
$$;

-- What every member may read: nothing of the rights.
create or replace function ops.recruitment_current(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform ops.require(p_actor, 'recruitments:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object(
    'today', ops.today(),
    'round', (
      select jsonb_build_object('generation_number', r.generation_number,
        'announced_from', r.announced_from, 'recruiting_start_day', r.recruiting_start_day,
        'recruiting_close_day', r.recruiting_close_day, 'recruiting_final_day', r.recruiting_final_day,
        'announced_until', r.announced_until, 'apply_url', r.apply_url)
      from public.recruitments r
      where r.announced_until >= ops.today()
      order by r.announced_from
      limit 1));
end;
$$;

create or replace function ops.recruitment_values(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path to ''
as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
begin
  foreach k in array array['announced_from', 'recruiting_start_day', 'recruiting_close_day', 'recruiting_final_day', 'announced_until'] loop
    if p_args ? k then
      if k in ('recruiting_start_day', 'recruiting_close_day') and ops.arg_date(p_args, k) is null then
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

create or replace function ops.recruitment_check(p_row public.recruitments)
returns void
language plpgsql
immutable
set search_path to ''
as $$
declare
  announced_from date := coalesce(p_row.announced_from, p_row.recruiting_start_day);
  announced_until date := coalesce(p_row.announced_until, p_row.recruiting_final_day, p_row.recruiting_close_day);
begin
  if p_row.recruiting_start_day is null or p_row.recruiting_close_day is null then
    perform ops.fail('OPS_INVALID_ARGS',
      'recruiting_start_day(리크루팅 시작일)와 recruiting_close_day(리크루팅 마감일)를 지정해 주세요.');
  end if;
  if p_row.apply_url is null then
    perform ops.fail('OPS_INVALID_ARGS', 'apply_url(지원 링크)을 지정해 주세요.');
  end if;
  if p_row.recruiting_start_day > p_row.recruiting_close_day then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '리크루팅 시작일(recruiting_start_day %s)이 마감일(recruiting_close_day %s)보다 늦습니다. 날짜를 확인해 주세요.',
      p_row.recruiting_start_day, p_row.recruiting_close_day));
  end if;
  if announced_from > p_row.recruiting_start_day then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 시작일(announced_from %s)이 리크루팅 시작일(recruiting_start_day %s)보다 늦습니다. announced_from을 그 전으로 지정하거나 비워 주세요(비우면 리크루팅 시작일).',
      announced_from, p_row.recruiting_start_day));
  end if;
  if p_row.recruiting_final_day < p_row.recruiting_close_day then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '최종합격자 발표일(recruiting_final_day %s)이 마감일(recruiting_close_day %s)보다 이릅니다. 날짜를 확인해 주세요.',
      p_row.recruiting_final_day, p_row.recruiting_close_day));
  end if;
  if p_row.recruiting_close_day > announced_until then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 종료일(announced_until %s)이 마감일(recruiting_close_day %s)보다 이릅니다. announced_until을 그 뒤로 지정하거나 비워 주세요(비우면 발표일, 없으면 마감일).',
      announced_until, p_row.recruiting_close_day));
  end if;
  if p_row.recruiting_final_day > announced_until then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 종료일(announced_until %s)이 최종합격자 발표일(recruiting_final_day %s)보다 이릅니다. announced_until을 발표일 이후로 지정하거나 비워 주세요(비우면 발표일).',
      announced_until, p_row.recruiting_final_day));
  end if;
end;
$$;

create or replace function ops.recruitments_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_generation integer;
  v_before jsonb;
  v jsonb;
  v_id uuid;
  v_own jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'announced_from', 'recruiting_start_day', 'recruiting_close_day',
    'recruiting_final_day', 'announced_until', 'apply_url', 'dry_run');
  v_generation := ops.arg_int(args, 'generation');
  if v_generation is null or v_generation < 1 then
    perform ops.fail('OPS_INVALID_ARGS', 'generation에 리크루팅 대상 기수 번호를 지정해 주세요. 9기 리크루팅이면 9.');
  end if;
  if exists (select 1 from public.recruitments r where r.generation_number = v_generation) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기 리크루팅 회차가 이미 있습니다. 수정하려면 recruitments_update를 사용해 주세요.', v_generation));
  end if;
  v := ops.recruitment_values(args) || jsonb_build_object('generation_number', v_generation);
  perform ops.recruitment_check(jsonb_populate_record(null::public.recruitments, v));
  v_before := ops.term_state(p_actor, v_generation);
  perform ops.begin_write(p_actor, format('recruitments.add: %s기 리크루팅', v_generation));
  v_id := ops.insert_values('public.recruitments', v);
  -- In office already, by its season: a round still to come would send the rights back.
  if public.generation_in_office() < (v_before ->> 'office')::integer then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기는 이미 현재 기수이므로 최종합격자 발표일이 지나지 않은 회차를 추가할 수 없습니다.', v_generation));
  end if;
  v_own := ops.follow_days(p_actor, v_generation, v_before);
  return ops.finish_write(args, jsonb_build_object('round', ops.recruitment_json(v_id)) || v_own);
end;
$$;

create or replace function ops.recruitments_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  merged public.recruitments;
  v_before jsonb;
  v jsonb;
  changed jsonb;
  v_own jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'announced_from', 'recruiting_start_day', 'recruiting_close_day',
    'recruiting_final_day', 'announced_until', 'apply_url', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  v := ops.recruitment_values(args);
  if v = '{}'::jsonb then
    perform ops.fail('OPS_INVALID_ARGS',
      '변경할 값을 하나 이상 지정해 주세요: announced_from, recruiting_start_day, recruiting_close_day, recruiting_final_day, announced_until, apply_url.');
  end if;
  merged := jsonb_populate_record(v_row, v);
  -- An announcement day left at its default moves with what it defaults to,
  -- as it would have been filled in anew.
  if v ? 'recruiting_start_day' and not args ? 'announced_from' and v_row.announced_from = v_row.recruiting_start_day then
    v := v || jsonb_build_object('announced_from', merged.recruiting_start_day);
  end if;
  if (v ? 'recruiting_close_day' or v ? 'recruiting_final_day') and not args ? 'announced_until'
     and v_row.announced_until = coalesce(v_row.recruiting_final_day, v_row.recruiting_close_day) then
    v := v || jsonb_build_object('announced_until', coalesce(merged.recruiting_final_day, merged.recruiting_close_day));
  end if;
  merged := jsonb_populate_record(v_row, v);
  perform ops.recruitment_check(merged);
  v_before := ops.term_state(p_actor, v_row.generation_number);
  perform ops.begin_write(p_actor, format('recruitments.update: %s기 리크루팅', v_row.generation_number));
  changed := ops.update_values('public.recruitments', v_row.id, v);
  v_own := ops.follow_days(p_actor, v_row.generation_number, v_before);
  return ops.finish_write(args, jsonb_build_object(
    'round', ops.recruitment_json(v_row.id),
    'changed', (select coalesce(jsonb_agg(k order by k), '[]') from jsonb_object_keys(changed) k)) || v_own);
end;
$$;

create or replace function ops.recruitments_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  v_before jsonb;
  removed jsonb;
  v_own jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  removed := ops.recruitment_json(v_row.id) || jsonb_build_object('officers', ops.round_officers(v_row.id));
  v_before := ops.term_state(p_actor, v_row.generation_number);
  -- The officers go with their round, and only those who may name them may end that.
  if removed -> 'officers' <> '[]'::jsonb and not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기 직책이 지정된 리크루팅 회차는 회장단만 삭제할 수 있습니다.', v_row.generation_number));
  end if;
  perform ops.begin_write(p_actor, format('recruitments.remove: %s기 리크루팅', v_row.generation_number));
  delete from public.recruitments r where r.id = v_row.id;
  -- A generation took office by the days of its round: without them the rights would go back.
  if public.generation_in_office() <> (v_before ->> 'office')::integer then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기는 리크루팅 회차의 최종합격자 발표일에 따라 권한이 전환된 현재 기수이므로 회차를 삭제할 수 없습니다.',
      v_row.generation_number));
  end if;
  v_own := ops.follow_days(p_actor, v_row.generation_number, v_before);
  return ops.finish_write(args, jsonb_build_object('removed', removed) || v_own);
end;
$$;

create or replace function ops.generations_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_number integer;
  newest_before integer := (select max(g.number) from public.generations g);
  office_before integer := public.generation_in_office();
  active_before uuid[];
  juniors_before uuid[];
  v_generation public.generations;
  v_handover date;
  promoted uuid[];
  retired uuid[];
  past_officers jsonb := '[]';
  new_officers jsonb;
begin
  perform ops.require(p_actor, 'generations:write');
  args := ops.args(p_args, 'number', 'dry_run');
  v_number := ops.arg_int(args, 'number');
  if v_number is null or v_number < 0 or v_number > 999 then
    perform ops.fail('OPS_INVALID_ARGS', '생성할 기수의 번호(number)를 지정해 주세요. 9기면 9.');
  end if;
  if exists (select 1 from public.generations g where g.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s기는 이미 있습니다.', v_number));
  end if;
  if v_number > newest_before + 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '최신 기수는 %s기입니다. %s기를 먼저 생성해 주세요.', newest_before, newest_before + 1));
  end if;

  select array_agg(m.id), array_agg(m.id) filter (where m.grade = 'junior') into active_before, juniors_before
  from public.members m where not ops.is_ob(m.grade);

  perform ops.begin_write(p_actor, format('generations.add: %s기', v_number));
  insert into public.generations (name) values (v_number || '기') returning * into v_generation;

  if not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기는 리크루팅 회차가 없고 첫 시즌이 시작되어, 생성하는 즉시 현재 기수에 배정된 권한이 종료되고 새 임원을 지정할 수 없게 됩니다. 루트에게 %s기 생성과 새 임원 지정을 함께 요청해 주세요.',
      v_number, v_number));
  end if;

  select t.handover_day into v_handover from public.generation_terms() t where t.number = v_number;
  new_officers := ops.generation_positions(v_generation.id);
  -- Whose rights end by this: of a generation without a round, whose season has begun.
  if public.generation_in_office() is distinct from office_before then
    select coalesce(jsonb_agg(ops.member_brief(a.member_id) || jsonb_build_object('level', a.level)
        order by array_position(public.access_levels(), a.level)), '[]')
      into past_officers
    from public.member_access a
    where a.generation_number = office_before;
  end if;

  select array_agg(m.id order by g.number, m.sort_order) into retired
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before) and ops.is_ob(m.grade);
  select array_agg(m.id order by m.sort_order) into promoted
  from public.members m where m.id = any (juniors_before) and m.grade = 'senior';

  return ops.finish_write(args, jsonb_build_object(
    'generation', jsonb_build_object('id', v_generation.id, 'name', v_generation.name,
      'number', v_generation.number,
      'season', (select s.name from public.seasons s where s.id = v_generation.season_id),
      'handover_day', v_handover),
    'newest', v_number > coalesce(newest_before, -1),
    'in_office', v_number = public.generation_in_office(),
    'promoted_to_senior', ops.members_json(coalesce(promoted, '{}')),
    'retired_to_ob', ops.members_json(coalesce(retired, '{}')),
    'access_ended', past_officers,
    'officers', new_officers,
    'next', case when v_number > coalesce(newest_before, -1) and new_officers = '[]'::jsonb then format(
      '%s기 임원을 positions_set으로 지정해 주세요.%s', v_number,
      case when v_handover > ops.today()
        then format(' 이전 기수에 배정된 권한은 %s기의 권한 전환일인 %s에 종료됩니다.', v_number, v_handover)
        else '' end) end));
end;
$$;

-- ---------------------------------------------------------------------------
-- days.list
-- ---------------------------------------------------------------------------

create function ops.days_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_number integer;
begin
  perform ops.require(p_actor, 'recruiting:read');
  args := ops.args(p_args, 'generation');
  -- The one being recruited, else the one in office.
  v_number := coalesce(ops.arg_int(args, 'generation'),
    (select max(t.number) from public.generation_terms() t where t.number >= public.generation_in_office()));
  if not exists (select 1 from public.generation_terms() t where t.number = v_number) then
    perform ops.fail('OPS_NOT_FOUND', format('%s기의 공식 일정이 없습니다. 기수 또는 리크루팅 회차가 등록된 기수를 지정해 주세요.', v_number));
  end if;
  return jsonb_build_object(
    'generation', v_number || '기',
    'today', ops.today(),
    'days', (select jsonb_agg(jsonb_build_object('code', d.code, 'label', d.label,
        -- The term of a generation never recruited here began with its season.
        'day', coalesce(o.day, (to_jsonb(t) ->> d.code)::date),
        'follows', d.follows, 'days_after', d.days_after) order by d.sort_order)
      from public.official_days d
      cross join (select * from public.generation_terms() x where x.number = v_number) t
      left join public.official_days_of(v_number) o on o.code = d.code));
end;
$$;
revoke all on function ops.days_list(uuid, jsonb) from public;
grant execute on function ops.days_list(uuid, jsonb) to aiku_agent;

-- ---------------------------------------------------------------------------
-- The change history of what is gone
-- ---------------------------------------------------------------------------

create or replace function ops.history_undo(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, 'batch', 'dry_run');
  v_batch public.admin_change_batches;
  result jsonb;
begin
  perform ops.require(p_actor, 'history:write');
  select * into v_batch from public.admin_change_batches b where b.id = ops.arg_uuid(args, 'batch');
  if v_batch.id is null then
    perform ops.fail('OPS_NOT_FOUND', 'batch에 되돌릴 변경의 id를 지정해 주세요. history_list에서 얻습니다.');
  end if;
  if exists (select 1 from public.admin_change_batches b where b.reverts = v_batch.id) then
    perform ops.fail('OPS_INVALID_ARGS', '이미 되돌린 변경입니다.');
  end if;
  if exists (select 1 from public.admin_change_log l
             where l.batch_id = v_batch.id and l.table_name = 'member_signup_requests' and l.op = 'delete'
               and not exists (select 1 from auth.users u where u.id = (l.old_row ->> 'user_id')::uuid)) then
    perform ops.fail('OPS_INVALID_ARGS', case when v_batch.summary like 'signups.reject:%'
      then 'AIKU ID 가입 요청을 거절한 변경은 로그인 계정이 함께 삭제되어 되돌릴 수 없습니다.'
      else '가입 요청의 로그인 계정이 이후 삭제되어 되돌릴 수 없습니다.' end);
  end if;
  -- Such as the handover days entered by hand, now worked out.
  if exists (select 1 from public.admin_change_log l
             where l.batch_id = v_batch.id and to_regclass(format('public.%I', l.table_name)) is null) then
    perform ops.fail('OPS_INVALID_ARGS', '이후 폐지된 항목의 변경이 포함되어 있어 되돌릴 수 없습니다.');
  end if;
  result := public.admin_revert_batch(v_batch.id, p_actor);
  update public.admin_change_batches set summary = format('history.undo: %s',
      coalesce(v_batch.summary, '관리 화면 저장 ' || to_char(v_batch.created_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI')))
    where id = (result ->> 'batch')::uuid;
  result := jsonb_build_object('reverts', v_batch.id, 'summary', v_batch.summary,
    'undone', result -> 'undone', 'batch', result -> 'batch',
    'tables', (select coalesce(jsonb_agg(distinct l.table_name), '[]'::jsonb)
                 from public.admin_change_log l where l.batch_id = (result ->> 'batch')::uuid));
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = (result - 'batch' || jsonb_build_object('dry_run', true))::text;
  end if;
  return result || jsonb_build_object('dry_run', false);
end;
$$;

-- The history says the full names too.
update public.admin_change_batches b
set summary = replace(regexp_replace(b.summary, '기획부(장|원)', '기획집행부\1', 'g'), '기학부장', '기술학술부장')
where b.summary ~ '기획부(장|원)|기학부장';
