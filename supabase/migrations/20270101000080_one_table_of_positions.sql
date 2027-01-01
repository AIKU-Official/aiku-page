-- Positions, once each: what a position is in one table, and who holds it in one other.
--
--   positions (title) <-- member_positions (generation_number) --> members --> generations
--        |                        |
--        level, officer           +--> public_positions, what the site shows
--
-- What it changes:
--   * public.positions says of each position its code, its order, the right it brings and
--     whether it is an officer's or a department member's. That was told by the text of a
--     CHECK constraint, by two lists of titles and by names that end in 부원;
--   * member_positions names the generation by its number, as member_access does, so the next
--     generation's officers are kept there too, before it is on the roster. They were kept
--     apart in recruitment_officers and moved when the generation was added: that table, its
--     trigger and the functions that put the two together again are gone;
--   * a generation that is neither on the roster nor being recruited has no term, so its
--     positions and its rights go together with its round (drop_ended_term);
--   * the change history of both tables is kept, in the one table's form.
--
-- Who may read positions: everyone, it names offices and no people. Who may write: nobody,
-- for the site and the commands know the positions by name. member_positions is read by
-- everyone as far as the site shows it (an officer's, from their generation's
-- shared_rights_day) and written with positions.set and positions.remove by 회장단.

-- ---------------------------------------------------------------------------
-- What a position is
-- ---------------------------------------------------------------------------

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z]+(_[a-z]+)*$'),
  title text not null unique,
  -- The right that is given with it, for its generation's term. Null for none.
  level text check (level in ('tech', 'presidency')),
  -- 회장, 부회장 and whoever leads a department. The rest are a department's members, several
  -- to a position, whom only 운영자's organisation chart names.
  officer boolean not null,
  sort_order smallint not null unique,
  created_at timestamptz not null default now()
);
comment on table public.positions is
  'Every position of the society: its code, the right it brings and whether it is an officer''s.';
alter table public.positions enable row level security;
create policy "Anyone can read the positions there are" on public.positions
  for select to anon, authenticated using (true);
revoke all on public.positions from anon, authenticated;
grant select on public.positions to anon, authenticated;
grant select, insert, update, delete on public.positions to service_role;
select public.admin_track('positions');

insert into public.positions (code, title, level, officer, sort_order) values
  ('president', '회장', 'presidency', true, 1),
  ('vice_president', '부회장', 'presidency', true, 2),
  ('planning_lead', '기획집행부장', null, true, 3),
  ('finance_lead', '재정총무부장', null, true, 4),
  ('relations_lead', '대외협력부장', null, true, 5),
  ('publicity_lead', '홍보전략부장', null, true, 6),
  ('tech_lead', '기술학술부장', 'tech', true, 7),
  ('planning_member', '기획집행부원', null, false, 8),
  ('finance_member', '재정총무부원', null, false, 9),
  ('relations_member', '대외협력부원', null, false, 10),
  ('publicity_member', '홍보전략부원', null, false, 11),
  ('tech_member', '기술학술부원', null, false, 12);

create function public.positions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'POSITION_FIXED' using errcode = '23514',
    detail = '직책의 종류는 사이트와 명령이 함께 사용하므로 이 화면에서 변경할 수 없습니다.';
end;
$$;
revoke execute on function public.positions_guard() from public, anon, authenticated;
create trigger positions_guard before insert or update or delete on public.positions
  for each row execute function public.positions_guard();

-- The English terms, with the positions from their own table.
create or replace function ops.terms()
returns table (kind text, code text, label text)
language sql
stable
set search_path = ''
as $$
  select 'position', p.code, p.title from public.positions p
  union all
  values
    ('grade', 'junior', '주니어'), ('grade', 'senior', '시니어'),
    ('grade', 'active_ob', '활동 OB'), ('grade', 'ob', 'OB'),
    ('access', 'root', '루트'), ('access', 'presidency', '회장단'), ('access', 'tech', '기술학술부장'),
    ('access', 'general', '일반'), ('access', 'external', '외부')
$$;

create or replace function ops.term_label(p_kind text, p_code text)
returns text
language sql
stable
set search_path = ''
as $$
 select t.label from ops.terms() t where t.kind = p_kind and t.code = p_code 
$$;

create or replace function ops.title_code(p_title text)
returns text
language sql
stable
set search_path = ''
as $$
  select p.code from public.positions p where p.title = p_title
$$;

create or replace function ops.position_title_codes()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_object_agg(p.code, p.title) from public.positions p
$$;

create or replace function ops.position_json(p_title text, p_number integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('title', p_title, 'code', ops.title_code(p_title) || ':' || p_number, 'generation', p_number || '기')
$$;

-- The right a position brings, null for none.
create or replace function ops.title_level(p_title text)
returns text
language sql
stable
set search_path = ''
as $$
  select p.level from public.positions p where p.title = p_title
$$;

create or replace function ops.position_titles()
returns text[]
language sql
stable
set search_path = ''
as $$
  select array_agg(p.title order by p.sort_order) from public.positions p
$$;

-- ---------------------------------------------------------------------------
-- Who holds one
-- ---------------------------------------------------------------------------

drop policy "Anyone can read the positions the site shows" on public.member_positions;
drop trigger zzz_seat_officers on public.generations;
drop function public.generations_seat_officers();

alter table public.member_positions add column generation_number integer;
update public.member_positions p set generation_number = g.number
from public.generations g where g.id = p.generation_id;

-- What the site shows. Its server reads past the policy below, so the view says the same.
create or replace view public.public_positions with (security_invoker = true) as
  select p.member_id, p.generation_number || '기' as generation, p.title
  from public.member_positions p
  join public.positions kind on kind.title = p.title
  where kind.officer and p.generation_number in (select public.public_generations());
drop function public.public_next_officers();

alter table public.member_positions drop column generation_id;
-- The rows keep their ids, by which the change history knows them.
insert into public.member_positions (id, member_id, title, created_at, generation_number)
select o.id, o.member_id, o.title, o.created_at, r.generation_number
from public.recruitment_officers o join public.recruitments r on r.id = o.recruitment_id;

alter table public.member_positions
  alter column generation_number set not null,
  drop constraint member_positions_title_valid,
  add constraint member_positions_title_fkey foreign key (title) references public.positions (title) on update cascade,
  add constraint member_positions_member_generation_title_key unique (member_id, generation_number, title);
create index member_positions_generation_idx on public.member_positions (generation_number);
comment on table public.member_positions is
  'Who holds which position in which generation, the one in office, those before it and the next.';

create policy "Anyone can read the positions the site shows" on public.member_positions
  for select to anon, authenticated using (
    title in (select p.title from public.positions p where p.officer)
    and generation_number in (select public.public_generations()));

-- The change history in the same form, so that what was saved before can still be undone.
create function pg_temp.numbered(p_row jsonb) returns jsonb language sql as $$
  select (p_row - 'generation_id' - 'recruitment_id') || jsonb_build_object('generation_number', coalesce(
    (select g.number from public.generations g where g.id = (p_row ->> 'generation_id')::uuid),
    (select r.generation_number from public.recruitments r where r.id = (p_row ->> 'recruitment_id')::uuid),
    -- A round deleted since.
    (select (l.old_row ->> 'generation_number')::integer from public.admin_change_log l
     where l.table_name = 'recruitments' and l.op = 'delete' and l.old_row ->> 'id' = p_row ->> 'recruitment_id'
     order by l.id desc limit 1)))
$$;
update public.admin_change_log l
set table_name = 'member_positions', old_row = pg_temp.numbered(l.old_row), new_row = pg_temp.numbered(l.new_row)
where l.table_name in ('member_positions', 'recruitment_officers');
drop function pg_temp.numbered(jsonb);

drop table public.recruitment_officers;

-- A generation has a term while it is on the roster or being recruited.
drop trigger recruitments_drop_access on public.recruitments;
drop function public.recruitments_drop_access();
create function public.drop_ended_term()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer := (to_jsonb(old) ->> case tg_table_name when 'generations' then 'number' else 'generation_number' end)::integer;
begin
  if current_setting('aiku.admin_reverting', true) = 'on'
     or exists (select 1 from public.generations g where g.number = v_number)
     or exists (select 1 from public.recruitments r where r.generation_number = v_number) then
    return null;
  end if;
  delete from public.member_positions p where p.generation_number = v_number;
  delete from public.member_access a where a.generation_number = v_number;
  return null;
end;
$$;
revoke execute on function public.drop_ended_term() from public, anon, authenticated;
create trigger recruitments_drop_term after delete on public.recruitments
  for each row execute function public.drop_ended_term();
create trigger generations_drop_term after delete on public.generations
  for each row execute function public.drop_ended_term();

create or replace function public.member_titles(p_member uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with office as materialized (select public.generation_in_office() as number)
  select coalesce(array_agg(ops.position_label(o.title, o.generation_number)
    order by o.generation_number, array_position(ops.position_titles(), o.title)), '{}')
  from public.member_positions o, office
  where o.member_id = p_member and o.generation_number >= office.number
$$;

create or replace function ops.positions_of(p_member uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(ops.position_json(o.title, o.generation_number)
    order by o.generation_number desc, array_position(ops.position_titles(), o.title)), '[]')
  from public.member_positions o where o.member_id = p_member
$$;

create or replace function ops.follow_position(p_member uuid, p_generation integer, p_title text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_level text := ops.title_level(p_title);
  -- The highest right their positions of that generation bring now.
  due text := (select ops.title_level(o.title) from public.member_positions o
    where o.member_id = p_member and o.generation_number = p_generation and ops.title_level(o.title) is not null
    order by array_position(public.access_levels(), ops.title_level(o.title)) limit 1);
begin
  -- A generation of the past has no rights to give.
  if v_level is null or p_generation < public.generation_in_office() then
    return;
  end if;
  delete from public.member_access a
  where a.member_id = p_member and a.generation_number = p_generation and a.level = v_level
    and a.level is distinct from due;
  if due is not null then
    insert into public.member_access (member_id, generation_number, level) values (p_member, p_generation, due)
    on conflict (member_id, generation_number) do update set level = excluded.level
    where array_position(public.access_levels(), excluded.level)
      < array_position(public.access_levels(), member_access.level);
  end if;
end;
$$;

create or replace function ops.member_conflicts(p_members uuid[])
returns table (member_id uuid, said text)
language sql
stable
set search_path = ''
as $$
  with office as materialized (
    select public.generation_in_office() as number, public.generation_on(ops.today()) as newest,
      array(select public.open_terms()) as open
  ), held as materialized (
    -- The positions of the generation in office and of the next one.
    select o.member_id, o.generation_number as number, o.title
    from public.member_positions o, office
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

-- The officers' positions nobody holds, in the generation in office and the next.
create or replace function ops.vacancies()
returns setof text
language sql
stable
set search_path = ''
as $$
  select format('%s기 %s 직책이 공석이 됩니다.', n.number, k.title)
  from (select public.generation_in_office() + next as number from generate_series(0, 1) as next) n
  cross join public.positions k
  where k.officer
    and not exists (select 1 from public.member_positions p where p.generation_number = n.number and p.title = k.title)
  order by n.number, k.sort_order
$$;

-- Everyone with a position in a generation, in the order of the positions.
drop function ops.generation_positions(uuid);
drop function ops.round_officers(uuid);
create function ops.generation_positions(p_number integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(ops.position_json(p.title, p.generation_number) || jsonb_build_object('member', ops.member_brief(p.member_id))
      order by k.sort_order, m.name), '[]'::jsonb)
  from public.member_positions p
  join public.positions k on k.title = p.title
  join public.members m on m.id = p.member_id
  where p.generation_number = p_number
$$;
revoke execute on function ops.generation_positions(integer) from public;

-- Whether a generation is the one being recruited, and not on the roster yet; refused when it
-- is neither.
create function ops.is_upcoming(p_number integer)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if (ops.upcoming_round(p_number)).id is not null then
    return true;
  end if;
  perform ops.resolve_generation(p_number);
  return false;
end;
$$;
revoke execute on function ops.is_upcoming(integer) from public;

-- What a write says of the right of whoever made it, where it changed that.
create function ops.own_access(p_actor uuid, p_before text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when l.level is distinct from p_before
    then jsonb_build_object('your_access', jsonb_build_object('before', p_before, 'after', l.level)) else '{}' end
  from (select public.member_access_level(p_actor) as level) l
$$;
revoke execute on function ops.own_access(uuid, text) from public;

-- ---------------------------------------------------------------------------
-- The commands
-- ---------------------------------------------------------------------------

create or replace function ops.positions_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_office integer := public.generation_in_office();
  v_number integer;
  v_upcoming boolean;
begin
  perform ops.require(p_actor, 'positions:read');
  args := ops.args(p_args, 'generation');
  v_number := coalesce(ops.arg_int(args, 'generation'), v_office);
  v_upcoming := ops.is_upcoming(v_number);
  return jsonb_build_object(
    'generation', v_number || '기',
    'in_office', v_number is not distinct from v_office,
    -- Being recruited, and not on the roster yet.
    'upcoming', v_upcoming,
    -- Its officers have their rights from the first, and alone from the second.
    'shared_rights_day', (select t.shared_rights_day from public.generation_terms() t where t.number = v_number),
    'handover_day', (select t.handover_day from public.generation_terms() t where t.number = v_number),
    -- The one after the generation in office, once it is known.
    'next_generation', (select t.number || '기' from public.generation_terms() t where t.number = v_office + 1),
    -- The newest on the roster, by which the older ones become OB.
    'newest_number', (select max(g.number) from public.generations g),
    'titles', to_jsonb(ops.position_titles()),
    'positions', ops.generation_positions(v_number));
end;
$$;

create or replace function ops.positions_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_number integer;
  v_upcoming boolean;
  keep boolean;
  held boolean;
  replaced uuid[];
  own_before text := public.member_access_level(p_actor);
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'keep_others', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  select n.title, n.number into v_title, v_number from ops.position_named(args) n;
  if v_title is null then
    v_title := ops.resolve_title(null);
  end if;
  v_upcoming := ops.is_upcoming(v_number);
  -- A department has several members, and one lead unless it is said.
  keep := coalesce(ops.arg_bool(args, 'keep_others'), (select not k.officer from public.positions k where k.title = v_title));
  select coalesce(bool_or(p.member_id = v_member), false),
    array_agg(p.member_id) filter (where p.member_id <> v_member and not keep)
    into held, replaced
  from public.member_positions p
  where p.generation_number = v_number and p.title = v_title;

  perform ops.watch(p_actor, array[v_member] || coalesce(replaced, '{}'));
  if replaced is not null then
    perform ops.warn(format('%s: %s기 %s 직책이 해제됩니다.', ops.name_list(replaced), v_number, v_title));
  end if;
  if not held or replaced is not null then
    perform ops.begin_write(p_actor, format('positions.set: %s기 %s %s%s',
      v_number, v_title, (select m.name from public.members m where m.id = v_member),
      case when replaced is null then ''
        else ' (' || (select string_agg(m.name, ', ') from public.members m where m.id = any (replaced)) || ' 대신)' end));
    delete from public.member_positions p
    where p.generation_number = v_number and p.title = v_title and p.member_id = any (replaced);
    insert into public.member_positions (member_id, generation_number, title)
    values (v_member, v_number, v_title) on conflict do nothing;
    perform ops.follow_position(m.id, v_number, v_title)
    from unnest(array[v_member] || coalesce(replaced, '{}')) as m (id);
  end if;

  return ops.finish_write(args, ops.position_json(v_title, v_number) || jsonb_build_object(
    'upcoming', v_upcoming,
    'member', ops.member_brief(v_member),
    'already_held', held,
    -- The right given with it, for that generation's term.
    'access', ops.title_level(v_title),
    'replaced', ops.members_json(coalesce(replaced, '{}')),
    'positions', ops.generation_positions(v_number)) || ops.own_access(p_actor, own_before));
end;
$$;

create or replace function ops.positions_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_member uuid;
  v_title text;
  v_number integer;
  v_upcoming boolean;
  removed text[];
  own_before text := public.member_access_level(p_actor);
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'member', 'title', 'generation', 'dry_run');
  v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  select n.title, n.number into v_title, v_number from ops.position_named(args) n;
  v_upcoming := ops.is_upcoming(v_number);
  select array_agg(p.title order by k.sort_order) into removed
  from public.member_positions p join public.positions k on k.title = p.title
  where p.member_id = v_member and p.generation_number = v_number and (v_title is null or p.title = v_title);
  if removed is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s은(는) %s기에 %s 직책이 없습니다. positions_list로 확인해 주세요.',
      (select m.name from public.members m where m.id = v_member), v_number, coalesce(v_title, '맡은')));
  end if;

  perform ops.watch(p_actor, array[v_member]);
  perform ops.begin_write(p_actor, format('positions.remove: %s기 %s %s', v_number,
    (select m.name from public.members m where m.id = v_member), array_to_string(removed, ', ')));
  delete from public.member_positions p
  where p.member_id = v_member and p.generation_number = v_number and p.title = any (removed);
  perform ops.follow_position(v_member, v_number, t.title) from unnest(removed) as t (title);

  return ops.finish_write(args, jsonb_build_object(
    'generation', v_number || '기',
    'upcoming', v_upcoming,
    'member', ops.member_brief(v_member),
    'removed', to_jsonb(removed),
    'positions', ops.generation_positions(v_number)) || ops.own_access(p_actor, own_before));
end;
$$;

create or replace function ops.follow_days(p_actor uuid, p_generation integer, p_before jsonb)
returns jsonb
language plpgsql
set search_path = ''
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

  return ops.own_access(p_actor, p_before ->> 'own');
end;
$$;

create or replace function ops.recruitments_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
  -- Those of a generation on the roster stay with it.
  removed := ops.recruitment_json(v_row.id) || jsonb_build_object('officers',
    case when (ops.upcoming_round(v_row.generation_number)).id is null then '[]' else ops.generation_positions(v_row.generation_number) end);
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
set search_path = ''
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
  new_officers := ops.generation_positions(v_number);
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

create or replace function ops.members_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  refs text[];
  chosen uuid[];
  refused text;
  plan jsonb;
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, 'members', 'dry_run');
  refs := ops.arg_list(args, 'members');
  if refs is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '삭제할 회원을 members에 이름이나 id로 입력해 주세요. 같은 이름이 여럿이면 "이찬(7)"처럼 기수를 붙입니다. 조건으로 여러 명을 한꺼번에 삭제하지는 않습니다.');
  end if;
  select array_agg(distinct ops.resolve_member_ref(ref, null)) into chosen from unnest(refs) as ref;
  if p_actor = any (chosen) then
    perform ops.fail('OPS_INVALID_ARGS', '자기 자신은 명단에서 삭제할 수 없습니다. 다른 임원에게 요청해 주세요.');
  end if;
  select string_agg(m.name, ', ') into refused
  from access.roots r join public.members m on m.id = r.member_id
  where r.member_id = any (chosen);
  if refused is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'root 회원은 삭제할 수 없습니다: %s. 먼저 roots_transfer로 루트 권한을 이전해야 합니다.', refused));
  end if;

  -- What goes with each member, counted before anything is deleted.
  select jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
      'deleted', jsonb_build_object(
        'account', exists (select 1 from public.member_accounts a where a.member_id = m.id),
        'profile', exists (select 1 from public.member_profiles p where p.member_id = m.id),
        'positions', (select count(*) from public.member_positions p where p.member_id = m.id),
        'access', (select count(*) from public.member_access a where a.member_id = m.id and a.generation_number is not null),
        'attendance', (select count(*) from public.attendance a where a.member_id = m.id),
        'point_entries', (select count(*) from public.point_event_members e where e.member_id = m.id)),
      'kept_as_name', jsonb_build_object(
        'projects', (select count(*) from public.project_members p where p.member_id = m.id),
        'talks', (select count(*) from public.session_talk_speakers s where s.member_id = m.id),
        'news', (select count(*) from public.news_members n where n.member_id = m.id),
        'aikuthon_awards', (select count(*) from public.aikuthon_award_members a where a.member_id = m.id),
        'aikuthon_organizers', (select count(*) from public.aikuthon_organizers o where o.member_id = m.id)))
    order by g.number, m.sort_order)
    into plan
  from public.members m
  left join public.generations g on g.id = m.generation_id
  where m.id = any (chosen);

  perform ops.watch(p_actor, chosen);
  perform ops.begin_write(p_actor, format('members.remove: %s명 (%s)', cardinality(chosen),
    (select string_agg(m.name, ', ') from public.members m where m.id = any (chosen))));
  delete from public.members m where m.id = any (chosen);

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'members', plan,
    'note', '계정·학번·프로필·직책·권한·출결·활동 점수·캘린더 구독 주소는 함께 삭제되고, 프로젝트·발표·소식·AIKUTHON 기록은 이름만 남습니다. history_undo로 되돌리면 로그인 연결(CLI·MCP 승인)과 캘린더 구독 주소를 제외한 나머지가 복구되며, 캘린더는 새 주소로 다시 구독해야 합니다.'));
end;
$$;

drop function public.generation_officers();
