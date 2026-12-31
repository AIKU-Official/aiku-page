-- An AIKUTHON's schedule around the day itself, so the site can announce a
-- coming contest and follow it through: announced, applications open, closed,
-- the day, results, then the results shown for a while.
--
--   aikuthons (… starts_on, ends_on,
--              announced_from, apply_opens_on, apply_closes_on, apply_url,
--              results_on, announced_until)
--
-- Every new column is a Korean date (or the link) and may be empty; the
-- contests of the past keep them empty. In order:
--   announced_from ≤ apply_opens_on ≤ apply_closes_on ≤ starts_on
--   ≤ ends_on ≤ results_on ≤ announced_until
-- The two application days go together, and the link only with them. Left
-- empty, announced_from reads as a week before applications open (or before
-- the day, when there are none), and announced_until as a week after the
-- results (or after the day); the site and the operations work those out,
-- nothing is filled in here. A contest known only by its month has none.
--
-- Who may read and write: as before. Anyone may read; writes go through
-- ops.aikuthons_add / _update (aikuthons:write) and the admin canvas. The
-- operations below are replaced in place, so their grants stay.

alter table public.aikuthons
  add column announced_from date,
  add column apply_opens_on date,
  add column apply_closes_on date,
  add column apply_url text,
  add column results_on date,
  add column announced_until date,
  add constraint aikuthons_schedule_ordered check (
    (apply_opens_on is null) = (apply_closes_on is null)
    and (apply_url is null or apply_opens_on is not null)
    and (apply_opens_on is null or (apply_opens_on <= apply_closes_on and apply_closes_on <= starts_on))
    and (announced_from is null or announced_from <= coalesce(apply_opens_on, starts_on))
    and (results_on is null or results_on >= coalesce(ends_on, starts_on))
    and (announced_until is null or announced_until >= coalesce(results_on, ends_on, starts_on))
  ),
  add constraint aikuthons_schedule_by_day check (
    date_precision = 'day'
    or num_nulls(announced_from, apply_opens_on, apply_closes_on, results_on, announced_until) = 5
  );

comment on column public.aikuthons.announced_from is
  'First day the site announces the contest; null: a week before apply_opens_on (or starts_on).';
comment on column public.aikuthons.apply_opens_on is
  'First day of applications (Korean date); null with apply_closes_on when there are none.';
comment on column public.aikuthons.apply_closes_on is
  'Last day of applications, through 23:59; on or before starts_on.';
comment on column public.aikuthons.apply_url is
  'Where to apply (http(s)://), only with the application days.';
comment on column public.aikuthons.results_on is
  'Day the results are announced, on or after the contest; null: at its end.';
comment on column public.aikuthons.announced_until is
  'Last day the site shows the contest; null: a week after results_on (or the contest).';

create or replace function ops.aikuthon_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['edition', 'kind', 'format', 'name', 'starts_on', 'date_precision', 'ends_on',
                   'venue', 'mode', 'overnight', 'team_size_min', 'team_size_max', 'platform',
                   'task_title', 'task_description', 'metric', 'competition_url',
                   'announced_from', 'apply_opens_on', 'apply_closes_on', 'apply_url',
                   'results_on', 'announced_until',
                   'tags', 'tracks', 'co_hosts', 'supervisors', 'sponsors'] $$;

-- The fields the arguments give, checked, as column values. The schedule's
-- days and link may each be emptied with "".
create or replace function ops.aikuthon_values(p_args jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
begin
  if p_args ? 'edition' then
    if ops.arg_int(p_args, 'edition') < 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'edition(회차)은 1 이상으로 지정해 주세요.');
    end if;
    v := v || jsonb_build_object('edition', ops.arg_int(p_args, 'edition'));
  end if;
  if p_args ? 'kind' then
    v := v || jsonb_build_object('kind', ops.arg_choice(p_args, 'kind',
      '{"edition": "edition", "정기": "edition", "juniorthon": "juniorthon", "joint": "joint", "연합": "joint", "협업": "joint"}'));
  end if;
  if p_args ? 'format' then
    v := v || jsonb_build_object('format', ops.arg_choice(p_args, 'format',
      '{"datathon": "datathon", "데이터톤": "datathon", "hackathon": "hackathon", "해커톤": "hackathon"}'));
  end if;
  if p_args ? 'mode' then
    v := v || jsonb_build_object('mode', ops.arg_choice(p_args, 'mode',
      '{"offline": "offline", "오프라인": "offline", "online": "online", "온라인": "online"}'));
  end if;
  if p_args ? 'date_precision' then
    v := v || jsonb_build_object('date_precision', ops.arg_choice(p_args, 'date_precision',
      '{"day": "day", "일": "day", "month": "month", "월": "month"}'));
  end if;
  foreach k in array array['kind', 'format', 'mode', 'date_precision'] loop
    if v ? k and v ->> k is null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 비울 수 없습니다.', k));
    end if;
  end loop;
  if p_args ? 'name' then
    if ops.arg_text(p_args, 'name') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'name(대회 이름)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('name', ops.arg_text(p_args, 'name'));
  end if;
  if p_args ? 'starts_on' then
    if ops.arg_date(p_args, 'starts_on') is null then
      perform ops.fail('OPS_INVALID_ARGS', 'starts_on(시작일)은 비울 수 없습니다.');
    end if;
    v := v || jsonb_build_object('starts_on', ops.arg_date(p_args, 'starts_on'));
  end if;
  foreach k in array array['ends_on', 'announced_from', 'apply_opens_on', 'apply_closes_on',
                           'results_on', 'announced_until'] loop
    if p_args ? k then
      v := v || jsonb_build_object(k, ops.arg_date(p_args, k));
    end if;
  end loop;
  if p_args ? 'overnight' then
    v := v || jsonb_build_object('overnight', ops.arg_bool(p_args, 'overnight'));
  end if;
  foreach k in array array['team_size_min', 'team_size_max'] loop
    if p_args ? k then
      if ops.arg_int(p_args, k) < 1 then
        perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 1 이상으로 지정해 주세요.', k));
      end if;
      v := v || jsonb_build_object(k, ops.arg_int(p_args, k));
    end if;
  end loop;
  foreach k in array array['venue', 'platform', 'task_title', 'task_description', 'metric'] loop
    if p_args ? k then
      v := v || jsonb_build_object(k, coalesce(ops.arg_text(p_args, k), ''));
    end if;
  end loop;
  foreach k in array array['competition_url', 'apply_url'] loop
    if p_args ? k then
      v := v || jsonb_build_object(k, ops.arg_url(p_args, k, false));
    end if;
  end loop;
  return v;
end;
$$;

-- An AIKUTHON as it would be stored, said plainly where it does not hold
-- together (aikuthons_schedule_ordered and _by_day, and the rest as before).
create or replace function ops.aikuthon_check(p_row public.aikuthons)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  last_day date := coalesce(p_row.ends_on, p_row.starts_on);
begin
  if p_row.starts_on is null then
    perform ops.fail('OPS_INVALID_ARGS', 'starts_on(시작일)을 지정해 주세요.');
  end if;
  if coalesce(p_row.kind, 'edition') = 'edition' and p_row.edition is null then
    perform ops.fail('OPS_INVALID_ARGS',
      'edition(회차)을 지정해 주세요. 회차 없는 협업 대회라면 kind를 joint로 지정해 주세요.');
  end if;
  if p_row.name is null then
    perform ops.fail('OPS_INVALID_ARGS', 'name(대회 이름)을 지정해 주세요.');
  end if;
  if p_row.edition is not null and exists (
    select 1 from public.aikuthons a
    where a.edition = p_row.edition and a.id is distinct from p_row.id) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '제%s회 AIKUTHON이 이미 있습니다. 수정하려면 aikuthons_update를 사용해 주세요.', p_row.edition));
  end if;
  if p_row.ends_on < p_row.starts_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '종료일(ends_on %s)이 시작일(starts_on %s)보다 이릅니다.', p_row.ends_on, p_row.starts_on));
  end if;
  if p_row.team_size_max < p_row.team_size_min then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '팀 인원 최대(team_size_max %s)가 최소(team_size_min %s)보다 작습니다.',
      p_row.team_size_max, p_row.team_size_min));
  end if;
  if p_row.date_precision = 'month' and extract(day from p_row.starts_on) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS',
      'date_precision이 month(달만 앎)이면 starts_on은 그달 1일로 지정해 주세요.');
  end if;
  if p_row.date_precision = 'month' and num_nulls(p_row.announced_from, p_row.apply_opens_on,
       p_row.apply_closes_on, p_row.results_on, p_row.announced_until) < 5 then
    perform ops.fail('OPS_INVALID_ARGS',
      'date_precision이 month(달만 앎)인 대회에는 안내·신청·발표 날짜를 입력할 수 없습니다.');
  end if;
  if (p_row.apply_opens_on is null) <> (p_row.apply_closes_on is null) then
    perform ops.fail('OPS_INVALID_ARGS',
      'apply_opens_on(신청 시작일)과 apply_closes_on(신청 마감일)은 함께 지정해 주세요. 신청을 받지 않으면 둘 다 비워 주세요.');
  end if;
  if p_row.apply_url is not null and p_row.apply_opens_on is null then
    perform ops.fail('OPS_INVALID_ARGS',
      'apply_url(신청 링크)은 신청 기간(apply_opens_on, apply_closes_on)과 함께 지정해 주세요.');
  end if;
  if p_row.apply_opens_on > p_row.apply_closes_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '신청 시작일(apply_opens_on %s)이 신청 마감일(apply_closes_on %s)보다 늦습니다.',
      p_row.apply_opens_on, p_row.apply_closes_on));
  end if;
  if p_row.apply_closes_on > p_row.starts_on then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '신청 마감일(apply_closes_on %s)이 대회 시작일(starts_on %s)보다 늦습니다.',
      p_row.apply_closes_on, p_row.starts_on));
  end if;
  if p_row.announced_from > coalesce(p_row.apply_opens_on, p_row.starts_on) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 시작일(announced_from %s)이 %s보다 늦습니다. 그 이전 날짜를 지정하거나 비워 주세요(비우면 그 7일 전으로 간주합니다).',
      p_row.announced_from,
      case when p_row.apply_opens_on is null then format('대회 시작일(starts_on %s)', p_row.starts_on)
           else format('신청 시작일(apply_opens_on %s)', p_row.apply_opens_on) end));
  end if;
  if p_row.results_on < last_day then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '결과 발표일(results_on %s)이 대회 종료일(%s)보다 이릅니다.', p_row.results_on, last_day));
  end if;
  if p_row.announced_until < coalesce(p_row.results_on, last_day) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '안내 종료일(announced_until %s)이 %s보다 이릅니다. 그 이후 날짜를 지정하거나 비워 주세요(비우면 그 7일 뒤로 간주합니다).',
      p_row.announced_until,
      case when p_row.results_on is null then format('대회 종료일(%s)', last_day)
           else format('결과 발표일(results_on %s)', p_row.results_on) end));
  end if;
end;
$$;

-- An AIKUTHON as the operations answer it, now with its schedule.
create or replace function ops.aikuthon_json(p_id uuid, p_full boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'edition', a.edition, 'kind', a.kind, 'format', a.format, 'name', a.name,
    'season', s.name, 'starts_on', a.starts_on, 'date_precision', a.date_precision,
    'ends_on', a.ends_on, 'venue', a.venue, 'mode', a.mode, 'overnight', a.overnight,
    'team_size_min', a.team_size_min, 'team_size_max', a.team_size_max,
    'platform', a.platform, 'task_title', a.task_title, 'metric', a.metric,
    'competition_url', a.competition_url,
    'announced_from', a.announced_from, 'apply_opens_on', a.apply_opens_on,
    'apply_closes_on', a.apply_closes_on, 'apply_url', a.apply_url,
    'results_on', a.results_on, 'announced_until', a.announced_until,
    'tags', (select coalesce(jsonb_agg(t.name order by x.sort_order), '[]')
             from public.aikuthon_tags x join public.tags t on t.id = x.tag_id
             where x.aikuthon_id = a.id),
    'tracks', (select coalesce(jsonb_agg(t.name order by t.sort_order), '[]')
               from public.aikuthon_tracks t where t.aikuthon_id = a.id),
    'co_hosts', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'co_host'),
    'supervisors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                    from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'supervisor'),
    'sponsors', (select coalesce(jsonb_agg(p.name order by p.sort_order), '[]')
                 from public.aikuthon_partners p where p.aikuthon_id = a.id and p.role = 'sponsor'),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object(
                   'rank', w.rank, 'prize', w.prize, 'team_name', w.team_name,
                   'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'member_id', m.member_id)
                                 order by m.sort_order), '[]')
                               from public.aikuthon_award_members m where m.award_id = w.id))
                 order by w.rank, w.sort_order, w.team_name), '[]')
               from public.aikuthon_awards w where w.aikuthon_id = a.id),
    'organizers', (select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'member_id', o.member_id)
                     order by o.sort_order), '[]')
                   from public.aikuthon_organizers o where o.aikuthon_id = a.id))
    || case when p_full then jsonb_build_object('task_description', a.task_description) else '{}'::jsonb end
  from public.aikuthons a
  join public.seasons s on s.id = a.season_id
  where a.id = p_id
$$;
