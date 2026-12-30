-- history.clear is for roots only.
--
--   admin_change_batches (reverts → itself) ──< admin_change_log
--
-- Nothing brings an emptied history back, and the officers undo their own saves
-- from it, so clearing it is no longer one of theirs: it asks for roots:write,
-- which ops.actor_can gives to root alone. The function is otherwise the one of
-- 20261223000040_history_pages_clear.sql, replaced in place, so its grants stay.
--
-- Who may read and undo: as before, history:read and history:write (root,
-- president).

create or replace function ops.history_clear(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  result jsonb;
begin
  perform ops.require(p_actor, 'roots:write');
  args := ops.args(p_args, 'dry_run');
  select jsonb_build_object(
      'count', count(*),
      'rows', (select count(*) from public.admin_change_log),
      'from', to_char(min(b.created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
      'to', to_char(max(b.created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
      'tables', '[]'::jsonb,
      'note', '지금까지의 변경은 모두 바뀐 상태 그대로 남고, 다시는 되돌릴 수 없습니다.')
    into result
  from public.admin_change_batches b;
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = (result || jsonb_build_object('dry_run', true))::text;
  end if;
  -- The logged rows go with their batch.
  delete from public.admin_change_batches where true;
  return result || jsonb_build_object('dry_run', false);
end;
$$;
