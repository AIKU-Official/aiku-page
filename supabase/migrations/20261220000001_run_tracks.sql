-- The tracks a program run is held in, so a Momentum talk can never be left
-- without one.
--
--   seasons ──< program_runs ──< program_run_tracks (run_id, tag_id) >── tags
--                    └──< activity_sessions ──< session_talks.track_tag_id ──> tags
--
-- A run of a program with tracks (session_kinds.has_tracks: Momentum) names
-- its tracks here, e.g. 26-여름 Momentum: CV and NLP. Then every talk of that
-- run has a track, and it is one of the run's. A run that names no tracks
-- (seasons before tracks were recorded) has talks without a track. The rule is
-- checked when the transaction commits, so tracks and talks can be changed
-- together in one save.
--
-- The tracks are read from the talks already stored; the three talks of
-- 26-여름 Momentum 1회 that had none get their speakers' track that season
-- (최윤수 CV, 전성진 CV, 여승민 NLP, as in their other talks of the run).
--
-- Who may read and write: like session_talks, only the server (secret key)
-- reads and writes; members see tracks through the Dashboard.

create table public.program_run_tracks (
  run_id uuid not null references public.program_runs (id) on delete cascade,
  -- RESTRICT: a field in use as a track cannot be deleted.
  tag_id uuid not null references public.tags (id) on delete restrict,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (run_id, tag_id)
);

alter table public.program_run_tracks enable row level security;
revoke all on public.program_run_tracks from anon, authenticated;

-- Only programs with tracks name tracks.
create function public.program_run_tracks_kind_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not (select k.has_tracks from public.program_runs r
            join public.session_kinds k on k.code = r.kind where r.id = new.run_id) then
    raise exception 'RUN_TRACK_KIND' using errcode = '23514',
      hint = 'Only programs with tracks (session_kinds.has_tracks) name tracks.';
  end if;
  return new;
end;
$$;

create trigger program_run_tracks_kind_check before insert or update on public.program_run_tracks
  for each row execute function public.program_run_tracks_kind_check();

-- Every talk of a run with tracks has one of them; a run without tracks has
-- talks without one.
create function public.check_run_tracks(run uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  named boolean;
  stray text;
begin
  if run is null then
    return;
  end if;
  named := exists (select 1 from public.program_run_tracks t where t.run_id = run);
  select coalesce(nullif(x.title, ''), x.id::text) into stray
  from public.session_talks x
  join public.activity_sessions s on s.id = x.session_id
  where s.run_id = run
    and case
      when named then x.track_tag_id is null or not exists (
        select 1 from public.program_run_tracks t where t.run_id = run and t.tag_id = x.track_tag_id)
      else x.track_tag_id is not null
    end
  limit 1;
  if stray is not null then
    raise exception 'TALK_TRACK_MISSING' using errcode = '23514',
      detail = stray,
      hint = case when named
        then 'Every talk of this run needs one of the run''s tracks (program_run_tracks).'
        else 'This run names no tracks, so its talks have none.' end;
  end if;
end;
$$;

create function public.session_talks_track_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'DELETE' then
    perform public.check_run_tracks((select s.run_id from public.activity_sessions s where s.id = new.session_id));
  end if;
  return null;
end;
$$;

create constraint trigger session_talks_track_check
  after insert or update of session_id, track_tag_id on public.session_talks
  deferrable initially deferred
  for each row execute function public.session_talks_track_check();

create function public.program_run_tracks_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then
    perform public.check_run_tracks(old.run_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.check_run_tracks(new.run_id);
  end if;
  return null;
end;
$$;

create constraint trigger program_run_tracks_check
  after insert or update or delete on public.program_run_tracks
  deferrable initially deferred
  for each row execute function public.program_run_tracks_check();

-- A session moving to another run takes its talks along.
create function public.activity_sessions_track_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.run_id is distinct from old.run_id then
    perform public.check_run_tracks(new.run_id);
  end if;
  return null;
end;
$$;

create constraint trigger activity_sessions_track_check
  after update of run_id on public.activity_sessions
  deferrable initially deferred
  for each row execute function public.activity_sessions_track_check();

-- The three untagged talks of 26-여름 Momentum 1회, by their Notion block.
update public.session_talks x
set track_tag_id = (select t.id from public.tags t where t.abbreviation = fix.track or t.name = fix.track limit 1)
from (values
  ('notion:665a7930-e09c-8300-885e-81dca30b24b8', 'CV'),  -- 최윤수, Mind the Gap
  ('notion:02ea7930-e09c-83b6-b2d0-010f91c7871f', 'CV'),  -- 전성진, DiffFNO
  ('notion:39fa7930-e09c-801e-87bd-ec9acd998247', 'NLP')  -- 여승민, StreamingLLM
) as fix (source_key, track)
where x.source_key = fix.source_key and x.track_tag_id is null;

-- Each run's tracks, from its talks: CV, NLP, then the rest by name.
insert into public.program_run_tracks (run_id, tag_id, sort_order)
select d.run_id, d.track_tag_id,
       row_number() over (partition by d.run_id order by
         case coalesce(t.abbreviation, t.name) when 'CV' then 0 when 'NLP' then 1 else 2 end, t.name)
from (select distinct s.run_id, x.track_tag_id
      from public.session_talks x join public.activity_sessions s on s.id = x.session_id
      where x.track_tag_id is not null and s.run_id is not null) d
join public.tags t on t.id = d.track_tag_id;

-- Admin saves and undos reach this table too.
select public.admin_track('program_run_tracks');
