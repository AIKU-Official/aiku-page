-- Who ran each AIKUTHON: the people who made the task and the dataset and ran
-- the day, listed on the event's card and on their own profiles.
--
--   aikuthons ──< aikuthon_organizers >── members
--
-- An organizer is stored by name and linked to a roster member when one
-- matches, as award winners are: a linked person takes the member's roster
-- name (people_take_member_name), also after a rename (members_rename_people).
-- People from other societies at a joint event stay as plain names.
--
-- Who may read and write: anyone may read; only the server (secret key)
-- writes, from the admin canvas and the import scripts.

create table public.aikuthon_organizers (
  id uuid primary key default gen_random_uuid(),
  aikuthon_id uuid not null references public.aikuthons (id) on delete cascade,
  -- SET NULL: removing someone from the roster keeps their name on the event.
  member_id uuid references public.members (id) on delete set null,
  name text not null constraint aikuthon_organizers_name_present check (btrim(name) <> ''),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint aikuthon_organizers_unique_person unique (aikuthon_id, name)
);

create index aikuthon_organizers_event_idx on public.aikuthon_organizers (aikuthon_id, sort_order);
create index aikuthon_organizers_member_idx on public.aikuthon_organizers (member_id);
create unique index aikuthon_organizers_unique_member on public.aikuthon_organizers (aikuthon_id, member_id)
  where member_id is not null;

create trigger aikuthon_organizers_take_member_name before insert or update of member_id on public.aikuthon_organizers
  for each row execute function public.people_take_member_name();

-- A renamed member's name follows on every people table, this one included.
create or replace function public.members_rename_people()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.project_members set name = new.name where member_id = new.id;
  update public.aikuthon_award_members set name = new.name where member_id = new.id;
  update public.aikuthon_organizers set name = new.name where member_id = new.id;
  update public.session_talk_speakers set name = new.name where member_id = new.id;
  return null;
end;
$$;

revoke all on function public.members_rename_people() from public, anon, authenticated;

alter table public.aikuthon_organizers enable row level security;
create policy "Anyone can read AIKUTHON organizers" on public.aikuthon_organizers
  for select to anon, authenticated using (true);
grant select on public.aikuthon_organizers to anon, authenticated;
revoke insert, update, delete, truncate on public.aikuthon_organizers from anon, authenticated;

-- Admin saves and undos reach this table too.
select public.admin_track('aikuthon_organizers');
