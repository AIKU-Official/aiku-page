-- One name for every program session: a numbered DeepIntoDeep, Momentum or
-- Seminar session is called "12회", whatever it was called where it came from
-- ("26-2 Seminar 12회", "Momentum 12회"), and a remark in brackets after it
-- ("… 3회 (뒤풀이)") moves to its own column.
--
--   seasons ──< program_runs (kind, season) ──< activity_sessions
--                                                 (run_id, number, title = "N회", note)
--
-- activity_sessions.note: a short remark on one session ("뒤풀이", "스터디 점검").
-- Read and written as the rest of activity_sessions: everyone reads, admins
-- write from the admin canvas and the import scripts with the secret key.
--
-- The trigger that already derives a session's season, run and number now also
-- shapes the title, so the import scripts and the admin canvas store the same form:
--   * numbered: title = number || '회' (the number is the record; the title follows it);
--   * unnumbered (OT, 개강총회): the name without the season in front ("26-1 OT" → "OT"),
--     since the season is stored;
--   * other kinds of entry (events, notices …) keep their titles as written.

alter table public.activity_sessions
  add column note text check (note is null or btrim(note) <> '');

create or replace function public.activity_sessions_derive()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  run_kind text;
  bare text;
begin
  new.season_id := public.season_for_date(new.held_on, true);
  if new.run_id is null then
    new.run_id := public.program_run_for(new.kind, new.held_on);
  else
    select kind into run_kind from public.program_runs where id = new.run_id;
    if run_kind is distinct from new.kind then
      raise exception 'SESSION_RUN_KIND' using errcode = '23514',
        hint = 'A session belongs to a run of its own program.';
    end if;
  end if;
  if new.run_id is null then
    new.number := null;
    return new;
  end if;

  -- A remark in brackets at the end of the title becomes the note (unless one is set).
  if new.note is null then
    new.note := nullif(btrim((regexp_match(new.title, '\(([^)]*)\)\s*$'))[1]), '');
  end if;
  bare := btrim(regexp_replace(new.title, '\s*\([^)]*\)\s*$', ''));
  if new.number is null then
    new.number := (regexp_match(bare, '(\d+)\s*(?:회|강)\s*$'))[1]::smallint;
  end if;
  if new.number is not null then
    new.title := new.number || '회';
  else
    -- Without the season in front ("26-1 ", "2025-2 ") and the break's name ("겨울 OT").
    new.title := coalesce(
      nullif(btrim(regexp_replace(bare, '^(?:(?:20)?\d{2}-\S+\s+)?(?:겨울|여름)?\s*', '')), ''),
      bare
    );
  end if;
  return new;
end;
$$;

-- Program sessions already stored take the new form.
update public.activity_sessions set title = title where run_id is not null;
