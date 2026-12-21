-- Momentum's session pages are written by members, as Seminar's are: each
-- presenter adds and fills in their own talk (in one of the run's tracks,
-- where the run has tracks) and every member reviews the others' talks.
--
--   session_kinds (members_write) ──< activity_sessions ──< session_talks ──< session_reviews
--
-- Only the flag changes; the rules that read it (session_reviews_kind_check,
-- the Dashboard's presentersWrite) already apply to every kind that sets it.
--
-- Who may read and write: session_kinds is read by everyone and written only
-- by the server (secret key) and admins, as before.

update public.session_kinds set members_write = true where code = 'momentum';
