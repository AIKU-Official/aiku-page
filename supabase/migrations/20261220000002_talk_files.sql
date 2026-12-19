-- The slides of Seminar and Momentum talks, kept in Storage as PDF.
--
--   activity_sessions ──< session_talks ──< session_talk_files (path, name, bytes)
--                                              └─ path: an object in the aiku-uploads
--                                                 bucket, talks/<talk id>/<file>.pdf
--
-- A talk may have several files (its slides, a paper). The import keys a file
-- by its Notion block (source_key), so running it again replaces rather than
-- duplicates; a file uploaded on the site has no source_key. Deleting a talk
-- deletes its rows; the Storage objects left behind are removed by
-- scripts/storage-gc.ts.
--
-- Who may read and write: like session_talks, only the server (secret key);
-- members reach the files through the Dashboard. The bucket is public by URL,
-- with keys that cannot be guessed, as for project slides.

create table public.session_talk_files (
  id uuid primary key default gen_random_uuid(),
  talk_id uuid not null references public.session_talks (id) on delete cascade,
  -- In its own talk's folder, and a PDF.
  path text not null unique
    constraint session_talk_files_path_format check (
      path like 'talks/' || talk_id::text || '/%' and path ~ '^talks/[^/]+/[^/]+\.pdf$'),
  name text not null constraint session_talk_files_name_present check (btrim(name) <> ''),
  bytes bigint constraint session_talk_files_bytes_positive check (bytes is null or bytes > 0),
  sort_order integer not null default 0,
  source_key text unique,
  created_at timestamptz not null default now()
);

create index session_talk_files_talk_idx on public.session_talk_files (talk_id, sort_order);

alter table public.session_talk_files enable row level security;
revoke all on public.session_talk_files from anon, authenticated;

-- Admin saves and undos reach this table too.
select public.admin_track('session_talk_files');
