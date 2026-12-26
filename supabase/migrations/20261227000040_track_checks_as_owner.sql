-- session_talks, program_run_tracks, activity_sessions: the check that a run's
-- talks and its tracks agree (20261220000001_run_tracks.sql) works for writes
-- through ops too.
--
--   seasons → program_runs → program_run_tracks → tags
--                          ↘ activity_sessions → session_talks (track_tag_id)
--
-- The three triggers are deferred, so they run at commit, after the ops function
-- that wrote (security definer) has ended: as aiku_agent, which may not read the
-- tables. Every talk or track saved by the site's editors, the aiku command or an
-- MCP client was refused there with "permission denied". They now read as their
-- owner. They only look and refuse, change nothing, and are not callable by
-- themselves (trigger functions); who may read and write the tables is unchanged.

alter function public.session_talks_track_check() security definer;
alter function public.program_run_tracks_check() security definer;
alter function public.activity_sessions_track_check() security definer;

-- Only the triggers run them; that needs no grant.
revoke all on function public.session_talks_track_check(), public.program_run_tracks_check(),
  public.activity_sessions_track_check() from public, anon, authenticated;
