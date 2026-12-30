-- aikuthons.remove: one AIKUTHON deleted with everything it owns.
--
--   seasons → aikuthons → aikuthon_partners
--                       → aikuthon_tracks
--                       → aikuthon_tags        (the tags themselves stay)
--                       → aikuthon_awards → aikuthon_award_members
--                       → aikuthon_organizers
--
-- The rows below it go by their foreign keys (on delete cascade), and every
-- one is logged, so history.undo brings the whole event back. The calendar's
-- entry (activity_sessions) is a record of its own and stays.
--
-- Who may run it: aikuthons:write (root, president, tech), through aiku_agent.
-- Reading /aikuthon is for everyone, as before.

create function ops.aikuthons_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_id uuid;
  v_removed jsonb;
begin
  perform ops.require(p_actor, 'aikuthons:write');
  args := ops.args(p_args, 'aikuthon', 'dry_run');
  v_id := ops.resolve_aikuthon(ops.arg_text(args, 'aikuthon'));
  v_removed := ops.aikuthon_json(v_id, true);
  perform ops.begin_write(p_actor, format('aikuthons.remove: %s', v_removed ->> 'name'));
  delete from public.aikuthons a where a.id = v_id;
  return ops.finish_write(args, jsonb_build_object('removed', v_removed));
end;
$$;

revoke all on function ops.aikuthons_remove(uuid, jsonb) from public;
grant execute on function ops.aikuthons_remove(uuid, jsonb) to aiku_agent;
