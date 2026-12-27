-- The day a recruiting round announces who was accepted, so that once
-- applications close the card can say when the results come.
--
--   recruitments (generation_number, announced_from, opens_on, closes_on,
--                 results_on, announced_until, apply_url)
--     · results_on is 최종 합격자 발표일, a Korean date, empty while not decided.
--
-- The days still run in order, the new one between the close and the end:
--   announced_from ≤ opens_on ≤ closes_on ≤ results_on ≤ announced_until
-- Left empty, announced_until is now results_on when there is one (else
-- closes_on as before), so the card stays up until the announcement.
--
-- Who may read and write: as before. Anyone may read; writes go through
-- ops.recruitments_add / _update (recruitments:write) and the admin canvas.
-- The operations below are replaced in place, so their grants stay.

alter table public.recruitments add column results_on date;
comment on column public.recruitments.results_on is
  '최종 합격자 발표일 (Korean date); null while not decided. closes_on ≤ results_on ≤ announced_until.';

alter table public.recruitments
  drop constraint recruitments_days_ordered,
  add constraint recruitments_days_ordered check (
    announced_from <= opens_on and opens_on <= closes_on and closes_on <= announced_until
    and (results_on is null or (closes_on <= results_on and results_on <= announced_until))
  );

create or replace function public.recruitments_fill_announcement()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.announced_from := coalesce(new.announced_from, new.opens_on);
  new.announced_until := coalesce(new.announced_until, new.results_on, new.closes_on);
  return new;
end;
$$;

-- A recruiting round as the operations answer it.
create or replace function ops.recruitment_json(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'generation_number', r.generation_number,
    'announced_from', r.announced_from, 'opens_on', r.opens_on, 'closes_on', r.closes_on,
    'results_on', r.results_on, 'announced_until', r.announced_until, 'apply_url', r.apply_url)
  from public.recruitments r where r.id = p_id
$$;

-- The recruiting fields the arguments give, checked, as column values. An
-- empty announced_from or announced_until goes back to its default (the
-- recruitments_fill_announcement trigger); an empty results_on is undecided.
create or replace function ops.recruitment_values(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
begin
  foreach k in array array['announced_from', 'opens_on', 'closes_on', 'results_on', 'announced_until'] loop
    if p_args ? k then
      if k in ('opens_on', 'closes_on') and ops.arg_date(p_args, k) is null then
        perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 비울 수 없습니다.', k));
      end if;
      v := v || jsonb_build_object(k, ops.arg_date(p_args, k));
    end if;
  end loop;
  if p_args ? 'apply_url' then
    if ops.arg_text(p_args, 'apply_url') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'apply_url(지원 링크)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('apply_url', ops.arg_url(p_args, 'apply_url', false));
  end if;
  return v;
end;
$$;

-- The days of a round run in order (recruitments_days_ordered), said plainly.
create or replace function ops.recruitment_check(p_row public.recruitments)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  announced_from date := coalesce(p_row.announced_from, p_row.opens_on);
  announced_until date := coalesce(p_row.announced_until, p_row.results_on, p_row.closes_on);
begin
  if p_row.opens_on is null or p_row.closes_on is null then
    perform ops.fail('OPS_INVALID_ARGS', 'opens_on(지원 시작일)과 closes_on(지원 마감일)을 주세요.');
  end if;
  if p_row.apply_url is null then
    perform ops.fail('OPS_INVALID_ARGS', 'apply_url(지원 링크)을 주세요.');
  end if;
  if p_row.opens_on > p_row.closes_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '지원 시작일(opens_on %s)이 마감일(closes_on %s)보다 늦습니다. 날짜를 확인해 주세요.',
      p_row.opens_on, p_row.closes_on));
  end if;
  if announced_from > p_row.opens_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 시작일(announced_from %s)이 지원 시작일(opens_on %s)보다 늦습니다. announced_from을 그 전으로 주거나 비워 주세요(비우면 지원 시작일).',
      announced_from, p_row.opens_on));
  end if;
  if p_row.results_on < p_row.closes_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '합격자 발표일(results_on %s)이 마감일(closes_on %s)보다 이릅니다. 날짜를 확인해 주세요.',
      p_row.results_on, p_row.closes_on));
  end if;
  if p_row.closes_on > announced_until then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 종료일(announced_until %s)이 마감일(closes_on %s)보다 이릅니다. announced_until을 그 뒤로 주거나 비워 주세요(비우면 발표일, 없으면 마감일).',
      announced_until, p_row.closes_on));
  end if;
  if p_row.results_on > announced_until then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 종료일(announced_until %s)이 합격자 발표일(results_on %s)보다 이릅니다. announced_until을 발표일 이후로 주거나 비워 주세요(비우면 발표일).',
      announced_until, p_row.results_on));
  end if;
end;
$$;

-- recruitments.add (recruitments:write): a recruiting round.
create or replace function ops.recruitments_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_generation integer;
  v jsonb;
  v_id uuid;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'announced_from', 'opens_on', 'closes_on', 'results_on',
    'announced_until', 'apply_url', 'dry_run');
  v_generation := ops.arg_int(args, 'generation');
  if v_generation is null or v_generation < 1 then
    perform ops.fail('OPS_INVALID_ARGS', 'generation에 모집하는 기수 번호를 주세요. 9기 모집이면 9.');
  end if;
  if exists (select 1 from public.recruitments r where r.generation_number = v_generation) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기 모집 회차가 이미 있습니다. 고치려면 recruitments_update를 쓰세요.', v_generation));
  end if;
  v := ops.recruitment_values(args) || jsonb_build_object('generation_number', v_generation);
  perform ops.recruitment_check(jsonb_populate_record(null::public.recruitments, v));
  perform ops.begin_write(p_actor, format('recruitments.add: %s기 모집', v_generation));
  v_id := ops.insert_values('public.recruitments', v);
  return ops.finish_write(args, jsonb_build_object('round', ops.recruitment_json(v_id)));
end;
$$;

-- recruitments.update (recruitments:write): changes the days or link of a
-- round. An announcement day left at its default moves with what it defaults
-- to unless it is given too: announced_from with opens_on, announced_until
-- with results_on, or with closes_on while there is no results_on.
create or replace function ops.recruitments_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  merged public.recruitments;
  v jsonb;
  changed jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'announced_from', 'opens_on', 'closes_on', 'results_on',
    'announced_until', 'apply_url', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  v := ops.recruitment_values(args);
  if v = '{}'::jsonb then
    perform ops.fail('OPS_INVALID_ARGS',
      '바꿀 값을 하나 이상 주세요: announced_from, opens_on, closes_on, results_on, announced_until, apply_url.');
  end if;
  merged := jsonb_populate_record(v_row, v);
  -- An announcement day left at its default moves with what it defaults to,
  -- as it would have been filled in anew.
  if v ? 'opens_on' and not args ? 'announced_from' and v_row.announced_from = v_row.opens_on then
    v := v || jsonb_build_object('announced_from', merged.opens_on);
  end if;
  if (v ? 'closes_on' or v ? 'results_on') and not args ? 'announced_until'
     and v_row.announced_until = coalesce(v_row.results_on, v_row.closes_on) then
    v := v || jsonb_build_object('announced_until', coalesce(merged.results_on, merged.closes_on));
  end if;
  merged := jsonb_populate_record(v_row, v);
  perform ops.recruitment_check(merged);
  perform ops.begin_write(p_actor, format('recruitments.update: %s기 모집', v_row.generation_number));
  changed := ops.update_values('public.recruitments', v_row.id, v);
  return ops.finish_write(args, jsonb_build_object(
    'round', ops.recruitment_json(v_row.id),
    'changed', (select coalesce(jsonb_agg(k order by k), '[]') from jsonb_object_keys(changed) k)));
end;
$$;

-- recruitment.current (recruitments:read): the round announced now or next.
create or replace function ops.recruitment_current(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform ops.require(p_actor, 'recruitments:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return jsonb_build_object(
    'today', ops.today(),
    'round', (
      select jsonb_build_object('generation_number', r.generation_number,
        'announced_from', r.announced_from, 'opens_on', r.opens_on, 'closes_on', r.closes_on,
        'results_on', r.results_on, 'announced_until', r.announced_until, 'apply_url', r.apply_url)
      from public.recruitments r
      where r.announced_until >= ops.today()
      order by r.announced_from
      limit 1));
end;
$$;
