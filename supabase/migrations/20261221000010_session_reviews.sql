-- Session pages that members write: presenters fill in their own talks, and
-- everyone writes a review of each talk, in its own box under it, while the
-- talks run.
--
--   session_kinds.members_write ── the kinds whose pages members write (Seminar)
--   activity_sessions ──< session_talks ──< session_reviews >── members  (one per talk and member)
--          │                  ├──< session_talk_speakers >── members    (a presenter adds their own talk)
--          │                  └──< session_talk_files                   (and its PDFs)
--          └──< session_reviews >── members                             (talk_id null: one per session,
--                                                                         the reviews kept from Notion)
--
-- A member has one review per talk; a presenter does not review their own
-- talk (the site does not offer it). On Notion each member wrote one review
-- per session, covering all its talks: those are kept as reviews of the
-- session, without a talk, and stay editable by their writer. A review always
-- names its session, so the session's rules apply to both.
--
-- The site saves a review every few seconds while it is typed
-- (POST /api/session-review), so a dropped connection or a
-- closed tab loses at most the last moment and the writing carries on from
-- any device. `revision` counts the saves: each save names the revision it
-- was written on and is refused when the stored one is newer, so a tab left
-- open on another device cannot overwrite what was written since.
--
-- Reviews imported from Notion (scripts/import-reviews.py) are keyed by their
-- Notion page (source_key) and keep the writer's name as written; like
-- project participants, they are linked to the roster member of that name
-- when exactly one matches, and a writer not on the roster stays a plain name.
--
-- Who may read and write: closed to anon and authenticated, like the rest of
-- activity_sessions. Only the server (secret key) reads and writes: a member
-- reads and saves their own review through the site, which works out the
-- member from their session and never from the request; admins see every
-- review on the admin canvas. No other member sees a review.

alter table public.session_kinds add column members_write boolean not null default false;

comment on column public.session_kinds.members_write is
  'Members write the page of each numbered session: presenters add and fill in their own talks, and everyone reviews each talk.';

update public.session_kinds set members_write = true where code = 'seminar';

create table public.session_reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.activity_sessions (id) on delete cascade,
  -- The talk reviewed; null for a review of the whole session (kept from Notion).
  talk_id uuid references public.session_talks (id) on delete cascade,
  -- SET NULL: removing someone from the roster keeps their name on the review.
  member_id uuid references public.members (id) on delete set null,
  name text not null constraint session_reviews_name_present check (btrim(name) <> ''),
  body text not null default ''
    constraint session_reviews_body_length check (char_length(body) <= 10000),
  revision integer not null default 1 constraint session_reviews_revision_positive check (revision > 0),
  -- Key of the Notion page it was imported from; null for a review written on the site.
  source_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index session_reviews_one_per_talk on public.session_reviews (talk_id, member_id)
  where talk_id is not null and member_id is not null;
create unique index session_reviews_one_per_session on public.session_reviews (session_id, member_id)
  where talk_id is null and member_id is not null;
create index session_reviews_member_idx on public.session_reviews (member_id);

create trigger session_reviews_set_updated_at before update on public.session_reviews
  for each row execute function public.set_updated_at();

-- A linked review shows the member's roster name, as speakers and participants do.
create trigger session_reviews_take_member_name before insert or update of member_id on public.session_reviews
  for each row execute function public.people_take_member_name();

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
  update public.session_reviews set name = new.name where member_id = new.id;
  return null;
end;
$$;

revoke all on function public.members_rename_people() from public, anon, authenticated;

-- Reviews belong to the kinds whose pages members write, and a talk's review
-- to the talk's session.
create function public.session_reviews_kind_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.activity_sessions s
      join public.session_kinds k on k.code = s.kind
      where s.id = new.session_id and k.members_write
  ) then
    raise exception 'REVIEW_KIND' using errcode = '23514',
      hint = 'Only sessions of kinds whose pages members write take reviews.';
  end if;
  if new.talk_id is not null and not exists (
    select 1 from public.session_talks t where t.id = new.talk_id and t.session_id = new.session_id
  ) then
    raise exception 'REVIEW_TALK' using errcode = '23514',
      hint = 'A review of a talk names the session the talk belongs to.';
  end if;
  return new;
end;
$$;

create trigger session_reviews_kind_check before insert or update of session_id, talk_id on public.session_reviews
  for each row execute function public.session_reviews_kind_check();

revoke all on function public.session_reviews_kind_check() from public, anon, authenticated;

alter table public.session_reviews enable row level security;
revoke all on public.session_reviews from anon, authenticated;

-- Admin saves and undos reach this table too.
select public.admin_track('session_reviews');
