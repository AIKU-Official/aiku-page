-- A member's TODO, and AIKU's calendar in their own calendar app.
--
--   members ──< session_talk_speakers >── session_talks >── activity_sessions
--      └── access.calendar_feeds (one key per member)
--
-- TODO has no table: public.member_todos works it out from what is stored.
--   slides   a coming talk of theirs that has no slides yet
--   session  a session or event in the coming seven days that takes attendance
-- Sessions are asked of 주니어 and 시니어 only: 활동 OB are outside attendance and
-- points.
--
-- access.calendar_feeds holds the key in the address a calendar app reads,
-- https://aiku.kr/calendar/<key>.ics. An app cannot sign in, so the key is the
-- whole permission, and it opens only what a member's Dashboard calendar shows.
-- It is kept readable, not hashed, because the address is shown again whenever
-- the member asks. Every member has one from the start; a new one ends the old.
--
-- Who may read and write: the table is closed to every API role. The site's
-- server (service_role) reads it through the public functions below, for the
-- signed-in member or for a key; members through ops.calendar_link and
-- ops.calendar_renew, for themselves only (me:read, me:write).

create table access.calendar_feeds (
  member_id uuid primary key references public.members (id) on delete cascade,
  key text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
    constraint calendar_feeds_key_format check (key ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table access.calendar_feeds enable row level security;
revoke all on access.calendar_feeds from public, anon, authenticated;
comment on table access.calendar_feeds is
  'The key in each member''s calendar address (/calendar/<key>.ics).';

insert into access.calendar_feeds (member_id) select id from public.members;

create function public.members_add_calendar_feed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into access.calendar_feeds (member_id) values (new.id) on conflict (member_id) do nothing;
  return null;
end;
$$;
revoke all on function public.members_add_calendar_feed() from public, anon, authenticated;
create trigger members_add_calendar_feed after insert on public.members
  for each row execute function public.members_add_calendar_feed();

create function public.calendar_feed_key(p_member uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select f.key from access.calendar_feeds f where f.member_id = p_member $$;

-- Ends the address in use and answers with the new key.
create function public.calendar_feed_renew(p_member uuid)
returns text
language sql
security definer
set search_path = ''
as $$
  update access.calendar_feeds f
  set key = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), created_at = now()
  where f.member_id = p_member
  returning f.key
$$;

-- Whose calendar a key opens; null for a key that opens none.
create function public.calendar_feed_member(p_key text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$ select f.member_id from access.calendar_feeds f where f.key = p_key $$;

-- The one Momentum a junior or a senior does not see (dashboardPrograms in
-- src/lib/studio/programs.ts); null for everyone else.
create function public.other_grade_kind(p_grade text)
returns text
language sql
immutable
set search_path = ''
as $$ select case p_grade when 'junior' then 'momentum' when 'senior' then 'juniormomentum' end $$;

create function public.member_todos(p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Seoul')::date as day),
  me as (
    select m.id, m.grade in ('junior', 'senior') as active, public.other_grade_kind(m.grade) as hidden
    from public.members m where m.id = p_member and m.grade in ('junior', 'senior', 'active_ob')),
  sessions as (
    select s.id, s.kind, k.label as kind_label, s.number, s.title, s.held_on, s.ends_on,
           k.members_write, k.takes_attendance,
           me.active and s.kind is distinct from me.hidden as asked
    from me cross join public.activity_sessions s join public.session_kinds k on k.code = s.kind),
  items as (
    select 1 as place, s.held_on, s.number, s.id, jsonb_build_object('type', 'slides', 'talk', t.id) as item
    from sessions s
    join public.session_talks t on t.session_id = s.id
    cross join today
    where s.members_write and coalesce(s.ends_on, s.held_on) >= today.day
      and exists (select 1 from public.session_talk_speakers p where p.talk_id = t.id and p.member_id = p_member)
      and not exists (select 1 from public.session_talk_files f where f.talk_id = t.id)
    union all
    select 2, s.held_on, s.number, s.id, jsonb_build_object('type', 'session')
    from sessions s cross join today
    where s.asked and s.takes_attendance
      and s.held_on <= today.day + 6 and coalesce(s.ends_on, s.held_on) >= today.day)
  select coalesce(jsonb_agg(i.item || jsonb_build_object('session', s.id, 'kind', s.kind,
           'kind_label', s.kind_label, 'number', s.number, 'title', s.title, 'date', s.held_on)
         order by i.place, i.held_on, i.number, i.id, i.item ->> 'talk'), '[]'::jsonb)
  from items i join sessions s on s.id = i.id
$$;

revoke all on function public.calendar_feed_key(uuid) from public, anon, authenticated;
revoke all on function public.calendar_feed_renew(uuid) from public, anon, authenticated;
revoke all on function public.calendar_feed_member(text) from public, anon, authenticated;
revoke all on function public.other_grade_kind(text) from public, anon, authenticated;
revoke all on function public.member_todos(uuid) from public, anon, authenticated;
grant execute on function public.calendar_feed_key(uuid) to service_role;
grant execute on function public.calendar_feed_renew(uuid) to service_role;
grant execute on function public.calendar_feed_member(text) to service_role;
grant execute on function public.member_todos(uuid) to service_role;

-- todo.list (me:read): what the member behind the command has to do.
create function ops.todo_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  items jsonb;
begin
  perform ops.require(p_actor, 'me:read');
  perform ops.args(p_args, variadic '{}'::text[]);
  items := public.member_todos(p_actor);
  return jsonb_build_object('count', jsonb_array_length(items), 'items', items);
end;
$$;

create function ops.calendar_address(p_key text)
returns jsonb
language sql
immutable
set search_path = ''
as $$ select jsonb_build_object('url', 'https://aiku.kr/calendar/' || p_key || '.ics') $$;

-- calendar.link (me:read): the member's own calendar address.
create function ops.calendar_link(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform ops.require(p_actor, 'me:read');
  perform ops.args(p_args, variadic '{}'::text[]);
  return ops.calendar_address(public.calendar_feed_key(p_actor));
end;
$$;

-- calendar.renew (me:write): a new address, which ends the old one for good. A
-- key is not content, so this makes no batch in the change history.
create function ops.calendar_renew(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  note constant text := '기존 주소로 구독한 캘린더는 더 이상 갱신되지 않습니다. 새 주소로 다시 구독해야 합니다.';
begin
  perform ops.require(p_actor, 'me:write');
  args := ops.args(p_args, 'dry_run');
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = jsonb_build_object('tables', '[]'::jsonb, 'note', note, 'dry_run', true)::text;
  end if;
  return ops.calendar_address(public.calendar_feed_renew(p_actor))
    || jsonb_build_object('tables', '[]'::jsonb, 'note', note, 'dry_run', false);
end;
$$;

revoke all on function ops.calendar_address(text) from public;
revoke all on function ops.todo_list(uuid, jsonb) from public;
revoke all on function ops.calendar_link(uuid, jsonb) from public;
revoke all on function ops.calendar_renew(uuid, jsonb) from public;
grant execute on function ops.todo_list(uuid, jsonb) to aiku_agent;
grant execute on function ops.calendar_link(uuid, jsonb) to aiku_agent;
grant execute on function ops.calendar_renew(uuid, jsonb) to aiku_agent;
