-- generations.handover: the day the rights pass to the next generation, where the
-- society chooses another than the first day of its season.
--
--   generation number ── generation_handovers      (this table, one row at most)
--
-- By number, not generations.id: the day is chosen while the generation is still
-- being recruited and has no row. It lives apart from recruitments, which everyone
-- may read and whoever runs the recruiting may write: with it the next officers
-- could bring their own rights forward.
--
-- Who may read: positions:read, with positions.list, and access:read. Who may
-- write: positions:write (root, president). The table is closed to API roles.

create table public.generation_handovers (
  id uuid primary key default gen_random_uuid(),
  generation_number integer not null unique check (generation_number > 0),
  handover_on date not null,
  created_at timestamptz not null default now()
);
comment on table public.generation_handovers is
  'The day a generation takes office, where it is not the first day of its first season.';
alter table public.generation_handovers enable row level security;
revoke all on public.generation_handovers from anon, authenticated;
grant select, insert, update, delete on public.generation_handovers to service_role;
select public.admin_track('generation_handovers');

create or replace function public.generation_terms()
returns table (number integer, starts_on date, seated boolean, begun boolean)
language sql
stable
security definer
set search_path to ''
as $$
  with seated as (
    select g.number, s.starts_on, true as seated
    from public.generations g left join public.seasons s on s.id = g.season_id
    where g.number is not null
  ), known as (
    select * from seated
    union all
    select n.number + 1, (n.starts_on + interval '6 months')::date, false
    from seated n
    where n.number = (select max(x.number) from seated x)
      and exists (select 1 from public.recruitments r where r.generation_number = n.number + 1)
  ), dated as (
    select k.number, coalesce(h.handover_on, k.starts_on) as starts_on, k.seated
    from known k left join public.generation_handovers h on h.generation_number = k.number
  )
  select d.number, d.starts_on, d.seated,
    coalesce(d.starts_on <= (now() at time zone 'Asia/Seoul')::date, d.seated)
  from dated d
$$;

create function ops.generations_handover(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_office integer := public.generation_in_office();
  v_number integer;
  v_day date;
  v_before date;
  v_after date;
  level_before text := public.member_access_level(p_actor);
  result jsonb;
begin
  perform ops.require(p_actor, 'positions:write');
  args := ops.args(p_args, 'generation', 'day', 'dry_run');
  if not args ? 'day' then
    perform ops.fail('OPS_INVALID_ARGS', 'day에 권한 전환일을 지정해 주세요. 예: 2027-01-09. 빈 값("")은 첫 시즌의 시작일을 적용합니다.');
  end if;
  v_day := ops.arg_date(args, 'day');
  v_number := coalesce(ops.arg_int(args, 'generation'), v_office + 1);
  if v_number <> v_office + 1
     or not exists (select 1 from public.generation_terms() t where t.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '권한 전환일은 현재 %s기의 차기 기수에만 지정할 수 있습니다. 차기 기수의 리크루팅 회차 또는 기수를 먼저 등록해 주세요.', v_office));
  end if;

  select t.starts_on into v_before from public.generation_terms() t where t.number = v_number;
  if v_day is distinct from (select h.handover_on from public.generation_handovers h where h.generation_number = v_number) then
    perform ops.begin_write(p_actor, format('generations.handover: %s기 %s', v_number, coalesce(v_day::text, '시즌 시작일')));
    if v_day is null then
      delete from public.generation_handovers h where h.generation_number = v_number;
    else
      insert into public.generation_handovers (generation_number, handover_on) values (v_number, v_day)
      on conflict (generation_number) do update set handover_on = excluded.handover_on;
    end if;
  end if;
  select t.starts_on into v_after from public.generation_terms() t where t.number = v_number;

  result := jsonb_build_object(
    'generation', v_number || '기',
    'before', v_before,
    'handover_on', v_after,
    -- True when the day has come: the rights pass at once.
    'in_office', public.generation_in_office() = v_number);
  if public.member_access_level(p_actor) is distinct from level_before then
    result := result || jsonb_build_object('your_access',
      jsonb_build_object('before', level_before, 'after', public.member_access_level(p_actor)));
  end if;
  return ops.finish_write(args, result);
end;
$$;
revoke all on function ops.generations_handover(uuid, jsonb) from public;
grant execute on function ops.generations_handover(uuid, jsonb) to aiku_agent;

-- The day the rights pass, not always the season's.
do $migration$
declare
  definition text := pg_get_functiondef('ops.generations_add(uuid,jsonb)'::regprocedure);
begin
  definition := replace(definition, '%s기의 첫 시즌이 시작되는 %s에 종료됩니다.', '%s기의 권한 전환일인 %s에 종료됩니다.');
  definition := replace(definition, '%s기는 시즌이 이미 시작되어, 생성하는 즉시', '%s기는 권한 전환일이 지나, 생성하는 즉시');
  if position('권한 전환일인' in definition) = 0 or position('권한 전환일이 지나' in definition) = 0 then
    raise exception 'ops.generations_add does not say when the rights pass';
  end if;
  execute definition;
end;
$migration$;
