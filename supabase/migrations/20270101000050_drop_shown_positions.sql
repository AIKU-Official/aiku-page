-- shown_positions and begun_generations, by which a generation's officers were public from the
-- day it took office, are gone:
--
--   member_positions ─┐
--                     ├─ public_positions ── members      (20270101000040_official_days.sql)
--   recruitment_officers ─┘
--
-- They stood beside public_positions only until the site read that one. Who may read and write
-- positions does not change.

drop view public.shown_positions;
drop function public.begun_generations();
