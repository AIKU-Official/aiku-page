-- Junior Momentum gets the same attendance points as Senior Momentum: the
-- officers decided it on 2026-12-22 (20261222000003 left it without rules).
--
--   session_kinds ──< point_rules ──< point_events
--     momentum        시니어 모멘텀 무단결석, 무단지각
--     juniormomentum  주니어 모멘텀 무단결석, 무단지각 (new, the same points)
--
-- Points for attendance are worked out from the rules when they are read (the
-- view over attendance), so nothing else has to change.
--
-- Who may read and write: as before, point_rules is public to read and written
-- only by the server (secret key) and admins.

-- Junior Momentum comes just before Senior Momentum, as in session_kinds.
update public.point_rules set sort_order = sort_order + 2
  where session_kind is not null
    and sort_order >= (select min(sort_order) from public.point_rules where session_kind = 'momentum');

insert into public.point_rules (code, label, points, session_kind, attendance_status, sort_order)
select 'junior' || code, replace(label, '시니어', '주니어'), points, 'juniormomentum',
       attendance_status, sort_order - 2
from public.point_rules
where session_kind = 'momentum';
