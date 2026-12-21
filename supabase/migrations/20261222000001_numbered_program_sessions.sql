-- A program session is a numbered session, nothing else.
--
--   seasons ──< program_runs (kind, season) ──< activity_sessions (run_id, number, title = "N회")
--
-- DeepIntoDeep, Momentum and Seminar (session_kinds with runs_in) hold only their
-- numbered sessions, "12회". Gatherings such as OT and 개강총회 were stored as
-- unnumbered Seminar sessions; they are not sessions of the program and are deleted
-- here (none had attendance, talks or reviews). From now on the trigger that derives
-- a session's season, run and number refuses a program session without a number, so
-- neither the admin canvas nor an import can add one. Other kinds of calendar entry
-- (events, conferences, holidays, notices …) keep their titles as written.
--
-- Who reads and writes is unchanged: everyone reads activity_sessions; admins write
-- from the admin canvas and the import scripts with the secret key.

delete from public.activity_sessions s
using public.session_kinds k
where k.code = s.kind
  and k.runs_in is not null
  and s.number is null;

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
  if new.number is null then
    raise exception 'SESSION_NUMBER_REQUIRED' using errcode = '23514',
      hint = 'A DeepIntoDeep, Momentum or Seminar session has a number ("12회").';
  end if;
  new.title := new.number || '회';
  return new;
end;
$$;

revoke all on function public.activity_sessions_derive() from public, anon, authenticated;
