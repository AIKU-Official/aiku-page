-- Every event of the society's must be attended.
--
--   activity_programs ──< session_kinds (takes_attendance) ──< point_rules
--
-- Homecoming Day, Conference and the Networking Days of no other kind took no
-- attendance; by the society's rule every kind under a program does. They get the
-- two rules the other events have (무단결석, 무단지각), with OT's points. What belongs to
-- no program (학사일정, 공휴일, 공지) still takes none.
--
-- Who may read and write: as before; no table changes.

insert into public.point_rules (code, label, points, session_kind, attendance_status, sort_order)
select k.code || '_' || r.attendance_status,
  k.label || case r.attendance_status when 'late' then ' 무단지각' else ' 무단결석' end,
  r.points, k.code, r.attendance_status, 1000 + r.sort_order
from public.session_kinds k
cross join public.point_rules r
where k.program is not null and not k.takes_attendance and r.session_kind = 'ot';

update public.session_kinds set takes_attendance = true where program is not null;

-- The rules of attendance in the kinds' order, 결석 before 지각, then those given by hand.
update public.point_rules r set sort_order = o.n * 10
from (
  select r2.code, row_number() over (
    order by k.sort_order nulls last, r2.attendance_status, r2.sort_order) as n
  from public.point_rules r2 left join public.session_kinds k on k.code = r2.session_kind) o
where o.code = r.code;
