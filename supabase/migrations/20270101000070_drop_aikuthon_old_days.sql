-- apply_opens_on, apply_closes_on, task_revealed_at and teams_revealed_at are gone:
--
--   aikuthons (apply_start_day, apply_close_day, task_reveal, teams_reveal)
--                                                  (20270101000060_aikuthon_rules.sql)
--
-- They stood beside the new columns only until the site read those. Who may read and write
-- aikuthons does not change.

alter table public.aikuthons
  drop column apply_opens_on,
  drop column apply_closes_on,
  drop column task_revealed_at,
  drop column teams_revealed_at;

-- A row deleted before a column was dropped still comes back when its deletion is undone,
-- without what that column held.
do $migration$
declare
  said constant text := 'from jsonb_object_keys(entry.old_row) as k;';
  definition text := pg_get_functiondef('public.admin_undo_entry'::regproc);
begin
  if position(said in definition) = 0 then
    raise exception 'admin_undo_entry names its columns another way';
  end if;
  execute replace(definition, said, 'from jsonb_object_keys(entry.old_row) as k
      where exists (select 1 from pg_catalog.pg_attribute a
                    where a.attrelid = format(''public.%I'', entry.table_name)::regclass
                      and a.attname = k and a.attnum > 0 and not a.attisdropped);');
end;
$migration$;
