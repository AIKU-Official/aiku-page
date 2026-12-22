-- The change history in pages, and a way to empty it.
--
--   admin_change_batches (reverts → itself) ──< admin_change_log
--
-- ops.history_list takes a `page` and says how many there are. ops.history_clear
-- deletes every batch and its logged rows, so that everything changed so far
-- stays as it is for good: nothing before it can be undone, and neither can the
-- clearing, which is why it makes no batch of its own.
--
-- Who may read and write: as before, history:read and history:write (root,
-- president); the tables themselves only by the server and these functions.

create or replace function ops.history_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb;
  max_rows integer;
  v_page integer;
  v_total integer;
begin
  perform ops.require(p_actor, 'history:read');
  args := ops.args(p_args, 'limit', 'page');
  max_rows := coalesce(ops.arg_int(args, 'limit'), 20);
  if max_rows not between 1 and 100 then
    perform ops.fail('OPS_INVALID_ARGS', 'limit은 1에서 100 사이로 넣어 주세요.');
  end if;
  v_page := coalesce(ops.arg_int(args, 'page'), 1);
  if v_page not between 1 and 100000 then
    perform ops.fail('OPS_INVALID_ARGS', 'page는 1 이상으로 넣어 주세요.');
  end if;
  select count(*) into v_total from public.admin_change_batches;
  return jsonb_build_object(
    'total', v_total,
    'page', v_page,
    'pages', greatest(1, ceil(v_total::numeric / max_rows)::integer),
    'batches', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id,
        'at_kst', to_char(b.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
        'by', (select m.name from public.members m where m.id = b.member_id),
        'summary', b.summary,
        'reverts', b.reverts,
        'changes', (select jsonb_object_agg(c.table_name || ' ' || c.op, c.n)
                    from (select l.table_name, l.op, count(*) as n
                          from public.admin_change_log l where l.batch_id = b.id
                          group by l.table_name, l.op) c))
      order by b.created_at desc, b.id), '[]')
    from (select * from public.admin_change_batches order by created_at desc, id
          limit max_rows offset (v_page - 1) * max_rows) b));
end;
$$;

-- history.clear (history:write): forgets every change so far, for good.
create function ops.history_clear(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  result jsonb;
begin
  perform ops.require(p_actor, 'history:write');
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

revoke all on function ops.history_clear(uuid, jsonb) from public;
grant execute on function ops.history_clear(uuid, jsonb) to aiku_agent;
