-- points.reset answers how many members it reaches as `count`, as every other
-- write does: `members` is a list of names there, so the released `aiku` left a
-- number under that name out of its preview. Its note says 출결, the site's word.
--
--   ops.points_reset(actor, args) -> { through, seasons, count, events_removed, note, ... }
--
-- Nothing else changes, nor who may run it (points:write).

do $$
declare
  def text := pg_get_functiondef('ops.points_reset(uuid, jsonb)'::regprocedure);
begin
  if strpos(def, '''members'', v_members') = 0 or strpos(def, '출석과 우수') = 0 then
    raise exception 'ops.points_reset has changed';
  end if;
  execute replace(replace(def, '''members'', v_members', '''count'', v_members'), '출석과 우수', '출결과 우수');
end;
$$;
