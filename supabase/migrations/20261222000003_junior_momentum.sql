-- Momentum splits into Junior Momentum and Senior Momentum. Every Momentum
-- held so far was the seniors', so the existing kind becomes Senior Momentum
-- (its code stays momentum, which its sessions, runs, tracks and point rules
-- already use) and Junior Momentum is a new kind of its own, run in the same
-- breaks, with its own runs, sessions and talks.
--
--   session_kinds ──< program_runs ──< activity_sessions ──< session_talks
--     momentum        시니어 모멘텀 (has tracks: CV, NLP, RL …)
--     juniormomentum  주니어 모멘텀 (no tracks yet)
--
-- Junior Momentum's pages are written by members as Senior Momentum's are
-- (members_write). It has no point rules yet: the officers decide them.
--
-- Who may read and write: session_kinds and point_rules are public to read and
-- written only by the server (secret key) and admins, as before.

update public.session_kinds set sort_order = sort_order + 1 where sort_order >= 2;

insert into public.session_kinds
  (code, label, takes_attendance, has_talks, has_tracks, runs_in, sort_order, members_write)
values
  ('juniormomentum', '주니어 모멘텀', true, true, false, 'break', 2, true);

update public.session_kinds set label = '시니어 모멘텀' where code = 'momentum';

update public.point_rules set label = '시니어 ' || label
  where session_kind = 'momentum' and label not like '시니어 %';
