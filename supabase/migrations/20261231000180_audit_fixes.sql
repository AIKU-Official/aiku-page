-- What an audit of the database's functions found, put right.
--
--   auth.users --> member_accounts --> members --> generations --> seasons
--                        |                |             |
--          access.oauth_grants, tokens    |        recruitments (the next one's round)
--                                         |
--     project_members, session_talk_speakers, news_members, aikuthon_award_members,
--     aikuthon_organizers (each keeps the member's name), attendance, point_events
--
--   admin_change_batches --> admin_change_log: every change row by row, and its undoing
--
-- No table is added and no column changed. In short:
--   * undoing brings a removed or renamed member back, and a change that wrote a row twice;
--   * the root's login is linked by the root alone, and whoever loses a login loses the
--     sign-ins of the command and the MCP clients with it;
--   * with a new generation the 주니어 of the one before it become 시니어, and a grade given
--     by hand is pinned only where the OB rule would undo it;
--   * points go by the grade of their own season, never by today's;
--   * a generation in office keeps its office, and a handover to nobody is warned about.
--
-- Who may read and write is as before, but that program_runs and session_kinds, which
-- everyone reads, are no longer granted for writing to anon and authenticated (Row Level
-- Security refused them already). The operations ask for the same rights as they did; the
-- trigger functions are the database's own.

-- ---------------------------------------------------------------------------
-- Undoing a change
-- ---------------------------------------------------------------------------

-- Three triggers decided a value themselves while a change was being undone.

create or replace function public.people_take_member_name()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- A change being undone gives the row its own name back; its member may not be there yet.
  if new.member_id is not null and current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    select name into new.name from public.members where id = new.member_id;
  end if;
  return new;
end;
$$;

create or replace function public.members_rename_people()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- In a change being undone the names have entries of their own.
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return null;
  end if;
  update public.project_members set name = new.name where member_id = new.id;
  update public.aikuthon_award_members set name = new.name where member_id = new.id;
  update public.aikuthon_organizers set name = new.name where member_id = new.id;
  update public.session_talk_speakers set name = new.name where member_id = new.id;
  update public.news_members set name = new.name where member_id = new.id;
  return null;
end;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- A change being undone puts the stamp back too, for the entry before it is found by its whole row.
  if new.updated_at is not distinct from old.updated_at
     and current_setting('aiku.admin_reverting', true) is distinct from 'on' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.admin_revert_batch(p_batch uuid, p_member uuid)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  entries public.admin_change_log[];
  waiting public.admin_change_log[];
  entry public.admin_change_log;
  batch uuid;
  undone integer := 0;
  progress boolean;
  last_error text;
  named text;
begin
  if not exists (select 1 from public.admin_change_batches where id = p_batch) then
    raise exception 'ADMIN_BATCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.admin_change_batches where reverts = p_batch) then
    raise exception 'ADMIN_ALREADY_REVERTED' using errcode = '23505';
  end if;

  insert into public.admin_change_batches (member_id, reverts) values (p_member, p_batch) returning id into batch;
  perform set_config('aiku.admin_batch', batch::text, true);
  -- Rows go back exactly as they were: triggers that would otherwise decide
  -- a value themselves (sort order, the automatic OB rule) stand aside.
  perform set_config('aiku.admin_reverting', 'on', true);

  select coalesce(array_agg(l order by l.id desc), '{}') into entries
    from public.admin_change_log l where l.batch_id = p_batch;

  while cardinality(entries) > 0 loop
    waiting := '{}';
    progress := false;
    foreach entry in array entries loop
      begin
        perform public.admin_undo_entry(entry);
        undone := undone + 1;
        progress := true;
      exception when foreign_key_violation then
        waiting := waiting || entry;
        last_error := sqlerrm;
      end;
    end loop;
    if not progress then
      raise exception '%', last_error using errcode = '23503';
    end if;
    entries := waiting;
  end loop;

  perform set_config('aiku.admin_reverting', '', true);
  -- What came back from before a rename, or was added since one that is undone here, takes
  -- its member's name of now.
  foreach named in array array['project_members', 'aikuthon_award_members', 'aikuthon_organizers',
      'session_talk_speakers', 'news_members'] loop
    execute format('update public.%I p set name = m.name from public.members m where m.id = p.member_id and p.name <> m.name', named);
  end loop;
  -- A session that comes back may have been filed under seasons with other days.
  perform public.settle_seasons();
  perform set_config('aiku.admin_batch', '', true);
  return jsonb_build_object('batch', batch, 'undone', undone);
end;
$$;

-- An approval, too, cannot be undone once its login is gone.
create or replace function ops.history_undo(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, 'batch', 'dry_run');
  v_batch public.admin_change_batches;
  result jsonb;
begin
  perform ops.require(p_actor, 'history:write');
  select * into v_batch from public.admin_change_batches b where b.id = ops.arg_uuid(args, 'batch');
  if v_batch.id is null then
    perform ops.fail('OPS_NOT_FOUND', 'batch에 되돌릴 변경의 id를 지정해 주세요. history_list에서 얻습니다.');
  end if;
  if exists (select 1 from public.admin_change_batches b where b.reverts = v_batch.id) then
    perform ops.fail('OPS_INVALID_ARGS', '이미 되돌린 변경입니다.');
  end if;
  if exists (select 1 from public.admin_change_log l
             where l.batch_id = v_batch.id and l.table_name = 'member_signup_requests' and l.op = 'delete'
               and not exists (select 1 from auth.users u where u.id = (l.old_row ->> 'user_id')::uuid)) then
    perform ops.fail('OPS_INVALID_ARGS', case when v_batch.summary like 'signups.reject:%'
      then 'AIKU ID 가입 요청을 거절한 변경은 로그인 계정이 함께 삭제되어 되돌릴 수 없습니다.'
      else '가입 요청의 로그인 계정이 이후 삭제되어 되돌릴 수 없습니다.' end);
  end if;
  result := public.admin_revert_batch(v_batch.id, p_actor);
  update public.admin_change_batches set summary = format('history.undo: %s',
      coalesce(v_batch.summary, '관리 화면 저장 ' || to_char(v_batch.created_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI')))
    where id = (result ->> 'batch')::uuid;
  result := jsonb_build_object('reverts', v_batch.id, 'summary', v_batch.summary,
    'undone', result -> 'undone', 'batch', result -> 'batch',
    'tables', (select coalesce(jsonb_agg(distinct l.table_name), '[]'::jsonb)
                 from public.admin_change_log l where l.batch_id = (result ->> 'batch')::uuid));
  if coalesce(ops.arg_bool(args, 'dry_run'), false) then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = (result - 'batch' || jsonb_build_object('dry_run', true))::text;
  end if;
  return result || jsonb_build_object('dry_run', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Logins
-- ---------------------------------------------------------------------------

-- Linking a login to a member gives it all the member has.
create or replace function ops.signups_approve(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_request public.member_signup_requests;
  v_member uuid;
  v_same uuid[];
  v_name text;
  v_claimed text;
  v_listed text;
begin
  perform ops.require(p_actor, 'signup_requests:write');
  args := ops.args(p_args, 'request', 'member', 'dry_run');
  v_request := ops.resolve_signup(ops.arg_text(args, 'request'));
  if ops.arg_text(args, 'member') is not null then
    v_member := ops.resolve_member_ref(ops.arg_text(args, 'member'), null);
  else
    select array_agg(m.id) into v_same from public.members m
    where m.name = v_request.name and m.generation_id = v_request.generation_id;
    if cardinality(v_same) is distinct from 1 then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s님과 이름, 기수가 같은 학회원이 한 명이 아닙니다. member에 연결할 학회원을 지정해 주세요.', v_request.name));
    end if;
    v_member := v_same[1];
  end if;

  -- Whoever signs in as the root has the root's rights, which the root alone hands over.
  if exists (select 1 from access.roots r where r.member_id = v_member and r.member_id <> p_actor) then
    perform ops.fail('OPS_FORBIDDEN', '루트의 로그인 계정은 루트만 연결할 수 있습니다.');
  end if;
  select m.name, g.name || ' ' || m.name into v_name, v_listed
  from public.members m join public.generations g on g.id = m.generation_id where m.id = v_member;
  v_claimed := coalesce((select g.name from public.generations g where g.id = v_request.generation_id),
    '존재하지 않는 기수') || ' ' || v_request.name;
  if v_claimed <> v_listed then
    perform ops.warn(format('%s: 가입 요청(%s)과 명단(%s)의 이름이나 기수가 다릅니다.', v_name, v_claimed, v_listed));
  end if;
  if exists (select 1 from public.member_accounts a where a.member_id = v_member and a.user_id <> v_request.user_id) then
    perform ops.warn(format('%s: 연결된 로그인 계정이 이미 있습니다. 본인의 요청인지 확인해 주세요.', v_name));
  end if;

  perform ops.begin_write(p_actor, format('signups.approve: %s', v_name));
  insert into public.member_accounts (user_id, member_id) values (v_request.user_id, v_member)
  on conflict (user_id) do update set member_id = excluded.member_id;
  delete from public.member_signup_requests r where r.user_id = v_request.user_id;
  return ops.finish_write(args, jsonb_build_object(
    'request', jsonb_build_object('id', v_request.user_id, 'name', v_request.name),
    'member', ops.member_brief(v_member)));
end;
$$;

create or replace function ops.signups_reject(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_request public.member_signup_requests;
  v_login boolean;
begin
  perform ops.require(p_actor, 'signup_requests:write');
  args := ops.args(p_args, 'request', 'dry_run');
  v_request := ops.resolve_signup(ops.arg_text(args, 'request'));
  -- An AIKU ID goes with its request, unless a member signs in with it by now.
  v_login := coalesce(v_request.email like '%@id.aiku-page.vercel.app', false)
    and not exists (select 1 from public.member_accounts a where a.user_id = v_request.user_id);

  perform ops.begin_write(p_actor, format('signups.reject: %s', v_request.name));
  delete from public.member_signup_requests r where r.user_id = v_request.user_id;
  if v_login then
    delete from auth.users u where u.id = v_request.user_id;
  end if;
  return ops.finish_write(args, jsonb_build_object(
    'request', jsonb_build_object('id', v_request.user_id, 'name', v_request.name),
    'login_removed', v_login)) - 'batch';
end;
$$;

-- A login taken from a member ends what was opened with it: the sign-ins of the aiku command
-- and the MCP clients. They do not say by which login they were approved, so all of the
-- member's end, however the login went (by hand, by an operation, by undoing one).
create function access.end_sign_ins()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'UPDATE' and new.member_id = old.member_id then
    return null;
  end if;
  update access.oauth_grants g set revoked_at = now() where g.member_id = old.member_id and g.revoked_at is null;
  delete from access.oauth_tokens t using access.oauth_grants g where g.id = t.grant_id and g.member_id = old.member_id;
  -- And what was approved but not yet exchanged for a token.
  delete from access.oauth_codes c where c.member_id = old.member_id;
  delete from access.oauth_device_codes d where d.member_id = old.member_id;
  return null;
end;
$$;
revoke all on function access.end_sign_ins() from public;

create trigger member_accounts_end_sign_ins
  after delete or update of member_id on public.member_accounts
  for each row execute function access.end_sign_ins();

-- ---------------------------------------------------------------------------
-- Generations and grades
-- ---------------------------------------------------------------------------

-- A generation that joins makes the one before it 시니어, beside the rule that makes the
-- one before that OB (generations_retire_members). A pinned grade stays.
create function public.generations_promote_members()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return null;
  end if;
  update public.members m
    set grade = 'senior'
    from public.generations g
    where g.id = m.generation_id
      and not m.grade_pinned
      and m.grade = 'junior'
      and g.number = (select max(a.number) from added a) - 1
      and g.number = (select max(number) from public.generations) - 1;
  return null;
end;
$$;
revoke all on function public.generations_promote_members() from public, anon, authenticated;

create trigger generations_promote_members
  after insert on public.generations
  referencing new table as added
  for each statement execute function public.generations_promote_members();

-- Refuses a number that leaves one out, and names those who become 시니어.
create or replace function ops.generations_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_number integer;
  newest_before integer := (select max(g.number) from public.generations g);
  office_before integer := public.generation_in_office();
  active_before uuid[];
  juniors_before uuid[];
  v_generation public.generations;
  v_starts date;
  promoted uuid[];
  retired uuid[];
  past_officers jsonb := '[]';
  new_officers jsonb;
begin
  perform ops.require(p_actor, 'generations:write');
  args := ops.args(p_args, 'number', 'dry_run');
  v_number := ops.arg_int(args, 'number');
  if v_number is null or v_number < 0 or v_number > 999 then
    perform ops.fail('OPS_INVALID_ARGS', '생성할 기수의 번호(number)를 지정해 주세요. 9기면 9.');
  end if;
  if exists (select 1 from public.generations g where g.number = v_number) then
    perform ops.fail('OPS_INVALID_ARGS', format('%s기는 이미 있습니다.', v_number));
  end if;
  if v_number > newest_before + 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '최신 기수는 %s기입니다. %s기를 먼저 생성해 주세요.', newest_before, newest_before + 1));
  end if;

  select array_agg(m.id), array_agg(m.id) filter (where m.grade = 'junior') into active_before, juniors_before
  from public.members m where not ops.is_ob(m.grade);

  perform ops.begin_write(p_actor, format('generations.add: %s기', v_number));
  insert into public.generations (name) values (v_number || '기') returning * into v_generation;

  if not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기는 권한 전환일이 지나, 생성하는 즉시 현재 기수에 배정된 권한이 종료되고 새 임원을 지정할 수 없게 됩니다. root 회원에게 %s기 생성과 새 임원 지정을 함께 요청해 주세요.',
      v_number, v_number));
  end if;

  select t.starts_on into v_starts from public.generation_terms() t where t.number = v_number;
  new_officers := ops.generation_positions(v_generation.id);
  -- Whose rights end by this, its season having begun.
  if public.generation_in_office() is distinct from office_before then
    select coalesce(jsonb_agg(ops.member_brief(a.member_id) || jsonb_build_object('level', a.level)
        order by array_position(public.access_levels(), a.level)), '[]')
      into past_officers
    from public.member_access a
    where a.generation_number = office_before;
  end if;

  select array_agg(m.id order by g.number, m.sort_order) into retired
  from public.members m
  join public.generations g on g.id = m.generation_id
  where m.id = any (active_before) and ops.is_ob(m.grade);
  select array_agg(m.id order by m.sort_order) into promoted
  from public.members m where m.id = any (juniors_before) and m.grade = 'senior';

  return ops.finish_write(args, jsonb_build_object(
    'generation', jsonb_build_object('id', v_generation.id, 'name', v_generation.name,
      'number', v_generation.number,
      'season', (select s.name from public.seasons s where s.id = v_generation.season_id),
      'starts_on', v_starts),
    'newest', v_number > coalesce(newest_before, -1),
    'in_office', v_number = public.generation_in_office(),
    'promoted_to_senior', ops.members_json(coalesce(promoted, '{}')),
    'retired_to_ob', ops.members_json(coalesce(retired, '{}')),
    'access_ended', past_officers,
    'officers', new_officers,
    'next', case when v_number > coalesce(newest_before, -1) and new_officers = '[]'::jsonb then format(
      '%s기 임원을 positions_set으로 지정해 주세요.%s', v_number,
      case when v_starts > ops.today()
        then format(' 이전 기수에 배정된 권한은 %s기의 권한 전환일인 %s에 종료됩니다.', v_number, v_starts)
        else '' end) end));
end;
$$;

-- Warns when the generation that takes over has nobody with the right of 회장단.
create or replace function ops.generations_handover(p_actor uuid, p_args jsonb)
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
  v_vacant text;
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
  -- The day alone passes the rights on, whether or not anyone is there to have them.
  if not exists (select 1 from public.member_access a where a.generation_number = v_number and a.level = 'presidency') then
    select string_agg(t.title, ', ' order by t.place) into v_vacant
    from unnest(ops.position_titles()) with ordinality as t (title, place)
    where t.title not like '%부원'
      and not exists (select 1 from public.generation_officers() o where o.generation_number = v_number and o.title = t.title);
    perform ops.warn(concat_ws(' ', format('%s기에 회장단 권한을 가진 학회원이 없습니다.', v_number),
      case when public.generation_in_office() = v_number then '이 변경으로 회장단의 권한은 루트만 행사할 수 있게 됩니다.'
        else format('권한 전환일(%s) 전에 positions_set으로 임원을 지정해 주세요.', v_after) end,
      '공석인 직책: ' || v_vacant || '.'));
  end if;
  return ops.finish_write(args, result);
end;
$$;

create or replace function ops.recruitments_remove(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_row public.recruitments;
  removed jsonb;
begin
  perform ops.require(p_actor, 'recruitments:write');
  args := ops.args(p_args, 'generation', 'dry_run');
  v_row := ops.resolve_recruitment(ops.arg_int(args, 'generation'));
  removed := ops.recruitment_json(v_row.id) || jsonb_build_object('officers', ops.round_officers(v_row.id));
  -- Until its members join, a generation in office is known by its round alone: without it
  -- the rights would go back to the generation before.
  if exists (select 1 from public.generation_terms() t
             where t.number = v_row.generation_number and t.begun and not t.seated) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s기는 권한 전환일이 지난 현재 기수이므로 리크루팅 회차를 삭제할 수 없습니다. generations_add로 %s기를 먼저 생성해 주세요.',
      v_row.generation_number, v_row.generation_number));
  end if;
  -- The officers go with their round, and only those who may name them may end that.
  if removed -> 'officers' <> '[]'::jsonb and not ops.actor_can(p_actor, 'positions:write') then
    perform ops.fail('OPS_FORBIDDEN', format(
      '%s기 직책이 지정된 리크루팅 회차는 회장단만 삭제할 수 있습니다.', v_row.generation_number));
  end if;
  perform ops.begin_write(p_actor, format('recruitments.remove: %s기 리크루팅', v_row.generation_number));
  delete from public.recruitments r where r.id = v_row.id;
  return ops.finish_write(args, jsonb_build_object('removed', removed));
end;
$$;

create or replace function ops.members_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  chosen uuid[];
  v_grade text;
  v_pinned boolean;
  v_department text;
  v_name text;
  v_generation public.generations;
  taken text;
  v_before jsonb;
  changes jsonb;
  unchanged jsonb;
begin
  perform ops.require(p_actor, 'members:write');
  args := ops.args(p_args, variadic ops.member_selector_keys()
    || array['set_grade', 'set_grade_pinned', 'set_department', 'set_name', 'set_generation', 'dry_run']);
  v_grade := ops.resolve_grade(ops.arg_text(args, 'set_grade'));
  v_pinned := ops.arg_bool(args, 'set_grade_pinned');
  if args ? 'set_department' and jsonb_typeof(args -> 'set_department') <> 'null' then
    v_department := coalesce(ops.arg_text(args, 'set_department'), '');
  end if;
  if ops.arg_text(args, 'set_name') is not null then
    v_name := ops.check_member_name(ops.arg_text(args, 'set_name'));
  end if;
  if ops.arg_int(args, 'set_generation') is not null then
    v_generation := ops.resolve_generation(ops.arg_int(args, 'set_generation'));
  end if;
  if v_grade is null and v_pinned is null and v_department is null and v_name is null
     and v_generation.id is null then
    perform ops.fail('OPS_INVALID_ARGS',
      '변경할 값을 지정해 주세요: set_grade, set_grade_pinned, set_department, set_name, set_generation.');
  end if;

  chosen := ops.select_members(args);
  if v_name is not null and cardinality(chosen) <> 1 then
    perform ops.fail('OPS_INVALID_ARGS', format(
      'set_name은 한 명을 선택할 때만 사용할 수 있습니다. 현재 %s명이 선택되었습니다. members에 한 명만 입력해 주세요.',
      cardinality(chosen)));
  end if;

  -- After the change no two members may share a name within a generation.
  if v_name is not null or v_generation.id is not null then
    with after_change as (
      select m.id,
        case when m.id = any (chosen) then coalesce(v_name, m.name) else m.name end as name,
        case when m.id = any (chosen) then coalesce(v_generation.id, m.generation_id)
          else m.generation_id end as generation_id
      from public.members m
    )
    select string_agg(distinct a.name || ' (' || g.name || ')', ', ') into taken
    from after_change a
    join after_change b on b.name = a.name and b.generation_id = a.generation_id and b.id <> a.id
    join public.generations g on g.id = a.generation_id
    where a.id = any (chosen);
    if taken is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '변경하면 같은 기수에 같은 이름이 둘이 됩니다: %s. 이름이나 기수를 다르게 지정해 주세요.', taken));
    end if;
  end if;
  -- Nor may two people of one project, talk, award or team of organizers.
  if v_name is not null then
    select string_agg(x.record, ', ') into taken
    from (
      select '프로젝트 「' || p.title || '」' as record
      from public.project_members mine
      join public.project_members other on other.project_id = mine.project_id and other.name = v_name and other.id <> mine.id
      join public.projects p on p.id = mine.project_id
      where mine.member_id = chosen[1]
      union all
      select '발표 「' || ops.talk_label(mine.talk_id) || '」'
      from public.session_talk_speakers mine
      join public.session_talk_speakers other on other.talk_id = mine.talk_id and other.name = v_name and other.id <> mine.id
      where mine.member_id = chosen[1]
      union all
      select a.name || ' 수상'
      from public.aikuthon_award_members mine
      join public.aikuthon_award_members other on other.award_id = mine.award_id and other.name = v_name and other.id <> mine.id
      join public.aikuthon_awards w on w.id = mine.award_id
      join public.aikuthons a on a.id = w.aikuthon_id
      where mine.member_id = chosen[1]
      union all
      select a.name || ' 운영진'
      from public.aikuthon_organizers mine
      join public.aikuthon_organizers other on other.aikuthon_id = mine.aikuthon_id and other.name = v_name and other.id <> mine.id
      join public.aikuthons a on a.id = mine.aikuthon_id
      where mine.member_id = chosen[1]
    ) x;
    if taken is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '변경하면 같은 기록에 같은 이름이 둘이 됩니다: %s. 이름을 다르게 지정해 주세요.', taken));
    end if;
  end if;

  select jsonb_object_agg(id, ops.member_state(id)) into v_before from unnest(chosen) as id;

  perform ops.watch(p_actor, chosen);
  perform ops.begin_write(p_actor, format('members.update: %s명 (%s)', cardinality(chosen),
    concat_ws(', ',
      'grade=' || v_grade,
      'grade_pinned=' || v_pinned,
      'department=' || v_department,
      'name=' || v_name,
      'generation=' || v_generation.name)));
  update public.members m set
    grade = n.grade,
    grade_pinned = n.grade_pinned,
    department = n.department,
    name = n.name,
    generation_id = n.generation_id
  from (
    select x.id,
      coalesce(v_grade, x.grade) as grade,
      -- A grade is pinned by itself only where the OB rule would undo it, and stays pinned
      -- where it is given again; anywhere else it goes on with its generation.
      coalesce(v_pinned, case when v_grade is null then x.grade_pinned
        else (x.grade_pinned and x.grade = v_grade)
          or (v_grade in ('junior', 'senior')
            and coalesce(g.number <= (select max(l.number) from public.generations l) - 2, false)) end) as grade_pinned,
      coalesce(v_department, x.department) as department,
      coalesce(v_name, x.name) as name,
      g.id as generation_id
    from public.members x
    left join public.generations g on g.id = coalesce(v_generation.id, x.generation_id)
    where x.id = any (chosen)
  ) n
  where m.id = n.id
    and (m.grade, m.grade_pinned, m.department, m.name, m.generation_id)
      is distinct from (n.grade, n.grade_pinned, n.department, n.name, n.generation_id);

  -- Each member's changed fields, before and after (the OB rule may have had a say).
  with states as (
    select t.id, t.ord, v_before -> t.id::text as old_state, ops.member_state(t.id) as new_state
    from unnest(chosen) with ordinality as t(id, ord)
  ),
  diffs as (
    select s.id, s.ord, s.old_state, s.new_state,
      (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(s.new_state) as k
       where s.old_state -> k is distinct from s.new_state -> k) as keys
    from states s
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id,
        'name', d.new_state ->> 'name',
        'before', (select jsonb_object_agg(k, d.old_state -> k) from unnest(d.keys) as k),
        'after', (select jsonb_object_agg(k, d.new_state -> k) from unnest(d.keys) as k))
      order by d.ord) filter (where cardinality(d.keys) > 0), '[]'::jsonb),
    coalesce(jsonb_agg(d.new_state order by d.ord) filter (where cardinality(d.keys) = 0), '[]'::jsonb)
    into changes, unchanged
  from diffs d;

  return ops.finish_write(args, jsonb_build_object(
    'count', jsonb_array_length(changes),
    'changed', changes,
    'unchanged', unchanged));
end;
$$;

-- ---------------------------------------------------------------------------
-- Points and attendance
-- ---------------------------------------------------------------------------

-- By the grade in the period asked about (public.grades_in), as the site's list of points.
create or replace function ops.points_summary(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $$
declare
  args jsonb;
  member uuid;
  season public.seasons;
  period record;
  total numeric;
begin
  perform ops.require(p_actor, 'points:read');
  args := ops.args(p_args, 'member', 'generation', 'season');
  member := ops.resolve_member_ref(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  select * into period from ops.points_period(season);
  if ops.is_ob((select g.grade from public.grades_in(period.season_ids) g where g.member_id = member)) then
    return jsonb_build_object('member', ops.member_brief(member), 'ob', true,
      'period', period.label, 'note', '이 기간에 OB인 학회원은 출결과 활동 점수 대상이 아닙니다.');
  end if;
  select round(coalesce(sum(e.points), 0), 1) into total
  from public.member_point_entries e
  where e.member_id = member and e.season_id = any (period.season_ids);
  return jsonb_build_object(
    'member', ops.member_brief(member),
    'ob', false,
    'period', period.label,
    'threshold', ops.retake_threshold(),
    'total', total,
    'at_risk', total <= ops.retake_threshold(),
    'entries', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('held_on', e.held_on,
          'title', e.title, 'label', e.label, 'points', e.points, 'source', e.source,
          'event', e.event_id))
        order by e.held_on nulls last), '[]')
      from public.member_point_entries e
      where e.member_id = member and e.season_id = any (period.season_ids)));
end;
$$;

create or replace function ops.points_at_risk(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $$
declare
  args jsonb;
  season public.seasons;
  period record;
  v_kind text;
  within numeric;
  considered integer;
  v_rows jsonb;
begin
  perform ops.require(p_actor, 'points:read');
  args := ops.args(p_args, 'season', 'kind', 'within');
  season := ops.resolve_season(ops.arg_text(args, 'season'));
  select * into period from ops.points_period(season);
  v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
  within := coalesce(ops.arg_numeric(args, 'within'), 0);
  if within < 0 then
    perform ops.fail('OPS_INVALID_ARGS', 'within은 0 이상이어야 합니다.');
  end if;

  with
  active as (
    select a.member_id from public.attendance a
    join public.activity_sessions s on s.id = a.session_id
    where s.season_id = any (period.season_ids) and (v_kind is null or s.kind = v_kind)
    union
    select e.member_id from public.member_point_entries e
    where v_kind is null and e.season_id = any (period.season_ids)
  ),
  people as (
    select m.id, m.name
    from public.members m
    join active on active.member_id = m.id
    join public.grades_in(period.season_ids) in_period on in_period.member_id = m.id
    where in_period.grade in ('junior', 'senior')
  ),
  totals as (
    select p.id, p.name, round(coalesce(sum(e.points), 0), 1) as total
    from people p
    left join public.member_point_entries e
      on e.member_id = p.id and e.season_id = any (period.season_ids)
    group by p.id, p.name
  )
  select (select count(*) from people),
    coalesce(jsonb_agg(ops.member_brief(t.id) || jsonb_build_object(
        'total', t.total,
        'at_risk', t.total <= ops.retake_threshold(),
        'marks', case when v_kind is not null then (
          select coalesce(jsonb_object_agg(c.status, c.n), '{}')
          from (select a.status, count(*) as n from public.attendance a
                join public.activity_sessions s on s.id = a.session_id
                where a.member_id = t.id and s.kind = v_kind
                  and s.season_id = any (period.season_ids)
                group by a.status) c) end)
      order by t.total, t.name), '[]')
    into considered, v_rows
  from totals t
  where t.total <= ops.retake_threshold() + within;

  return jsonb_build_object(
    'period', period.label,
    'kind', (select k.label from public.session_kinds k where k.code = v_kind),
    'threshold', ops.retake_threshold(),
    'within', within,
    'considered', considered,
    'members', v_rows);
end;
$$;

create or replace function ops.points_add(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, variadic ops.member_selector_keys()
    || array['points', 'rule', 'quantity', 'title', 'date', 'dry_run']);
  chosen uuid[];
  amount numeric := ops.arg_numeric(args, 'points');
  rule_ref text := ops.arg_text(args, 'rule');
  v_quantity integer := ops.arg_int(args, 'quantity');
  v_title text := ops.arg_text(args, 'title');
  v_date date := coalesce(ops.arg_date(args, 'date'), ops.today());
  v_season uuid;
  rule public.point_rules;
  outside text;
  event uuid;
begin
  perform ops.require(p_actor, 'points:write');
  if v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', 'title에 이유를 입력해 주세요. 예: 12회 세미나 무단 불참.');
  end if;
  if (amount is null) = (rule_ref is null) then
    perform ops.fail('OPS_INVALID_ARGS', 'points(점수, 예: -1)와 rule(규칙) 중 하나만 지정해 주세요.');
  end if;
  if amount is not null then
    if amount = 0 or amount * 2 <> trunc(amount * 2) then
      perform ops.fail('OPS_INVALID_ARGS', 'points는 0이 아닌 0.5 단위로 지정해 주세요. 예: -1, 0.5, 2.');
    end if;
    if v_quantity is not null then
      perform ops.fail('OPS_INVALID_ARGS', 'points와 quantity는 함께 지정할 수 없습니다. quantity는 rule과 함께 사용합니다.');
    end if;
    rule := ops.resolve_rule(case when amount > 0 then 'manual_bonus' else 'manual_penalty' end);
    v_quantity := abs(amount * 2)::integer;
  else
    rule := ops.resolve_rule(rule_ref);
    if rule.session_kind is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s은(는) 출결로 매겨지는 규칙입니다. attendance_set으로 출결을 입력해 주세요.', rule.label));
    end if;
    v_quantity := coalesce(v_quantity, 1);
    if v_quantity < 1 then
      perform ops.fail('OPS_INVALID_ARGS', 'quantity는 1 이상으로 지정해 주세요.');
    end if;
  end if;
  v_season := public.season_for_date(v_date, false);
  if v_season is null then
    perform ops.fail('OPS_NOT_FOUND', format('%s이(가) 속한 시즌이 없습니다.', v_date));
  end if;
  if not (select s.counts_points from public.seasons s where s.id = v_season) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s 시즌은 활동 점수를 집계하지 않습니다. date를 점수를 집계하는 시즌의 날짜로 지정해 주세요.',
      (select s.name from public.seasons s where s.id = v_season)));
  end if;
  chosen := ops.select_members(args);
  -- By the grade of that day, not of today.
  select string_agg(m.name, ', ') into outside
  from public.members m
  where m.id = any (chosen) and coalesce(public.grade_on(m, v_date), '') not in ('junior', 'senior');
  if outside is not null then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '%s에 주니어나 시니어가 아닌 학회원에게는 활동 점수를 부여할 수 없습니다: %s.', v_date, outside));
  end if;

  perform ops.begin_write(p_actor, format('points.add: %s명 %s점 (%s)',
    cardinality(chosen), rule.points * v_quantity, v_title));
  insert into public.point_events (season_id, rule_code, title, held_on, quantity)
  values (v_season, rule.code, v_title, v_date, v_quantity)
  returning id into event;
  insert into public.point_event_members (event_id, member_id)
  select event, id from unnest(chosen) as id;

  return ops.finish_write(args, jsonb_build_object(
    'event', event,
    'rule', rule.label,
    'title', v_title,
    'date', v_date,
    'season', (select s.name from public.seasons s where s.id = v_season),
    'points_each', rule.points * v_quantity,
    'count', cardinality(chosen),
    'members', ops.members_json(chosen)));
end;
$$;

create or replace function ops.attendance_get(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $$
declare
  args jsonb;
  member uuid;
  v_session uuid;
  season public.seasons;
  period record;
  v_kind text;
  v_number integer;
  matches uuid[];
begin
  perform ops.require(p_actor, 'attendance:read');
  args := ops.args(p_args, 'member', 'generation', 'session', 'season', 'kind', 'number');

  if ops.arg_text(args, 'member') is not null then
    member := ops.resolve_member_ref(ops.arg_text(args, 'member'), ops.arg_int(args, 'generation'));
    season := ops.resolve_season(ops.arg_text(args, 'season'));
    select * into period from ops.points_period(season);
    return jsonb_build_object(
      'member', ops.member_brief(member),
      'ob', coalesce(ops.is_ob((select g.grade from public.grades_in(period.season_ids) g where g.member_id = member)), false),
      'period', period.label,
      'sessions', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'held_on', s.held_on, 'kind', s.kind, 'kind_label', k.label, 'title', s.title,
            'number', s.number, 'status', a.status, 'reason', a.reason)
          order by s.held_on, k.sort_order), '[]')
        from public.attendance a
        join public.activity_sessions s on s.id = a.session_id
        join public.session_kinds k on k.code = s.kind
        where a.member_id = member and s.season_id = any (period.season_ids)));
  end if;

  v_session := ops.arg_uuid(args, 'session');
  if v_session is null then
    v_kind := ops.resolve_kind(ops.arg_text(args, 'kind'));
    v_number := ops.arg_int(args, 'number');
    if v_kind is null or v_number is null then
      perform ops.fail('OPS_INVALID_ARGS',
        'member, 또는 session(id), 또는 season, kind, number로 일정을 지정해 주세요.');
    end if;
    season := ops.resolve_season(ops.arg_text(args, 'season'));
    select array_agg(s.id) into matches from public.activity_sessions s
    where s.season_id = season.id and s.kind = v_kind and s.number = v_number;
    if matches is null then
      perform ops.fail('OPS_NOT_FOUND', format('%s 시즌에 그 일정이 없습니다. sessions_list로 확인해 주세요.', season.name));
    end if;
    if cardinality(matches) > 1 then
      perform ops.fail('OPS_AMBIGUOUS', format(
        '그 일정이 %s개입니다. sessions_list에서 id를 선택해 session으로 지정해 주세요.', cardinality(matches)));
    end if;
    v_session := matches[1];
  end if;
  if not exists (select 1 from public.activity_sessions s where s.id = v_session) then
    perform ops.fail('OPS_NOT_FOUND', '그 id의 일정이 없습니다.');
  end if;

  return (
    select jsonb_build_object(
      'session', jsonb_build_object('id', s.id, 'held_on', s.held_on, 'kind', s.kind,
        'kind_label', k.label, 'title', s.title, 'number', s.number, 'season', se.name),
      'marks', (
        select coalesce(jsonb_agg(ops.member_brief(a.member_id)
            || jsonb_build_object('status', a.status, 'reason', a.reason,
              'asked', coalesce((select sh.expected from ops.attendance_sheet(s.id) sh
                                 where sh.member_id = a.member_id), false))
          order by a.status, m.name), '[]')
        from public.attendance a
        join public.members m on m.id = a.member_id
        where a.session_id = s.id),
      'taken', exists (select 1 from ops.attendance_sheet(s.id) sh where sh.expected and sh.status = 'present'),
      'unmarked', case when k.takes_attendance then (
        select coalesce(jsonb_agg(ops.member_brief(sh.member_id) order by m.name), '[]')
        from ops.attendance_sheet(s.id) sh
        join public.members m on m.id = sh.member_id
        where sh.status is null) else '[]'::jsonb end)
    from public.activity_sessions s
    join public.session_kinds k on k.code = s.kind
    join public.seasons se on se.id = s.season_id
    where s.id = v_session);
end;
$$;

create or replace function ops.attendance_set(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_sessions uuid[];
  v_members uuid[];
  v_status text;
  v_reason text;
  has_reason boolean;
  obs text;
  result jsonb;
  n_changed integer;
begin
  perform ops.require(p_actor, 'attendance:write');
  args := ops.args(p_args, variadic ops.session_selector_keys() || ops.member_selector_keys()
    || array['status', 'reason', 'dry_run']);
  v_status := ops.resolve_attendance_status(ops.arg_text(args, 'status'));
  has_reason := args ? 'reason';
  v_reason := coalesce(ops.arg_text(args, 'reason'), '');
  v_sessions := ops.select_sessions(args);
  perform ops.require_attendance_kind(v_sessions);
  v_members := ops.select_members(args);
  -- Each session's sheet is read once, not once for each member.
  with sheets as materialized (
    select s.id as session_id, sh.member_id
    from unnest(v_sessions) as s(id) cross join lateral ops.attendance_sheet(s.id) sh
  )
  select string_agg(case when cardinality(v_sessions) > 1
      then format('%s(%s)', ops.session_brief(x.session_id) ->> 'label', x.names) else x.names end,
      ', ' order by x.held_on, x.number) into obs
  from (
    select s.id as session_id, s.held_on, s.number, string_agg(m.name, ', ' order by m.name) as names
    from public.activity_sessions s cross join public.members m
    where s.id = any (v_sessions) and m.id = any (v_members)
      and not exists (select 1 from sheets sh where sh.session_id = s.id and sh.member_id = m.id)
    group by s.id, s.held_on, s.number) x;
  if obs is not null then
    perform ops.fail('OPS_INVALID_ARGS', format('이 일정의 출결 대상이 아닙니다: %s. 제외한 후 다시 실행해 주세요.', obs));
  end if;
  if v_status not in ('excused_absent', 'excused_late') and exists (
      select 1 from public.activity_sessions s where s.id = any (v_sessions) and s.held_on > ops.today()) then
    perform ops.fail('OPS_INVALID_ARGS',
      '진행 예정인 일정에는 excused_absent와 excused_late만 미리 기록할 수 있습니다.');
  end if;

  -- The answer is drawn before the write, from the marks as they were.
  with pairs as (
    select s.id as session_id, m.id as member_id, m.ord, a.status as before, a.reason as old_reason
    from unnest(v_sessions) as s(id)
    cross join unnest(v_members) with ordinality as m(id, ord)
    left join public.attendance a on a.session_id = s.id and a.member_id = m.id
  ),
  per_session as (
    select p.session_id,
      coalesce(jsonb_agg(jsonb_build_object('member', ops.member_brief(p.member_id),
          'from', p.before, 'to', v_status) order by p.ord)
        filter (where p.before is distinct from v_status
                   or (has_reason and p.old_reason is distinct from v_reason)), '[]') as changed,
      count(*) filter (where p.before is not distinct from v_status
                         and not (has_reason and p.old_reason is distinct from v_reason)) as unchanged
    from pairs p
    group by p.session_id
  )
  select jsonb_agg(jsonb_build_object('session', ops.session_brief(ps.session_id),
           'changed', ps.changed, 'unchanged', ps.unchanged)
         order by s.held_on, s.number),
    sum(jsonb_array_length(ps.changed))
    into result, n_changed
  from per_session ps
  join public.activity_sessions s on s.id = ps.session_id;

  perform ops.begin_write(p_actor, format('attendance.set: %s × %s명 → %s',
    (select string_agg(ops.session_brief(id) ->> 'label', ', ') from unnest(v_sessions) as id),
    cardinality(v_members), ops.attendance_status_labels() ->> v_status));
  insert into public.attendance (session_id, member_id, status, reason)
  select s.id, m.id, v_status, v_reason
  from unnest(v_sessions) as s(id) cross join unnest(v_members) as m(id)
  on conflict (session_id, member_id) do update set
    status = excluded.status,
    reason = case when has_reason or public.attendance.status <> excluded.status
                  then excluded.reason else public.attendance.reason end
  where public.attendance.status <> excluded.status
     or (has_reason and public.attendance.reason <> excluded.reason);

  return ops.finish_write(args, jsonb_build_object(
    'status', v_status,
    'status_label', ops.attendance_status_labels() ->> v_status,
    'changed', n_changed,
    'sessions', result));
end;
$$;

create or replace function public.seasons_derive_term()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  parsed record;
begin
  -- A change being undone puts the row back as it was (public.admin_revert_batch).
  if current_setting('aiku.admin_reverting', true) = 'on' then
    return new;
  end if;
  select * into parsed from public.season_name_parts(new.name);
  if parsed.name is null then
    raise exception 'SEASON_NAME_FORMAT' using errcode = '22023',
      hint = 'Season names look like 26-1, 26-summer (26-여름), 26-2 or 26-winter (26-겨울); the year may have four digits.';
  end if;
  new.year := parsed.year;
  new.term := parsed.term;
  new.name := parsed.name;
  -- Within a year: winter, 1st term, summer, 2nd term.
  -- Smaller sorts first, so the newest season comes first.
  new.sort_order := -(new.year * 10 + array_position(array['winter', '1', 'summer', '2'], new.term));
  select d.starts_on, d.ends_on into new.starts_on, new.ends_on from public.season_days(new.year, new.term) d;
  -- Points were set to zero up to a season (ops.points_reset): one stored later but
  -- lying before it is among them.
  if tg_op = 'INSERT' and exists (
      select 1 from public.seasons s where not s.counts_points and s.starts_on > new.starts_on) then
    new.counts_points := false;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sessions, talks and steps
-- ---------------------------------------------------------------------------

-- Answers with the season as it is once all have moved.
create or replace function ops.sessions_update(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  chosen uuid[];
  v_date date;
  v_shift integer;
  v_ends date;
  v_title text;
  v_number integer;
  v_note text;
  v_new public.session_kinds;
  v_session public.activity_sessions;
  v_kind public.session_kinds;
  new_date date;
  new_ends date;
  after public.activity_sessions;
  changes jsonb;
  results jsonb := '[]';
  earlier public.activity_sessions[] := '{}';
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, variadic ops.session_selector_keys()
    || array['date', 'shift_days', 'ends_on', 'title', 'new_number', 'new_kind', 'note', 'dry_run']);
  v_date := ops.arg_date(args, 'date');
  v_shift := ops.arg_int(args, 'shift_days');
  v_ends := ops.arg_date(args, 'ends_on');
  v_title := ops.arg_text(args, 'title');
  v_number := ops.arg_int(args, 'new_number');
  v_note := ops.arg_text(args, 'note');
  if not (args ?| array['date', 'shift_days', 'ends_on', 'title', 'new_number', 'new_kind', 'note']) then
    perform ops.fail('OPS_INVALID_ARGS',
      '변경할 항목을 지정해 주세요: date, shift_days, ends_on, title, new_number, new_kind, note.');
  end if;
  if v_date is not null and v_shift is not null then
    perform ops.fail('OPS_INVALID_ARGS', 'date와 shift_days 중 하나만 지정해 주세요.');
  end if;
  if args ? 'title' and v_title is null then
    perform ops.fail('OPS_INVALID_ARGS', 'title은 비울 수 없습니다.');
  end if;
  if v_number is not null and v_number < 1 then
    perform ops.fail('OPS_INVALID_ARGS', 'new_number는 1 이상으로 지정해 주세요.');
  end if;
  if args ? 'new_kind' then
    select * into v_new from public.session_kinds k where k.code = ops.resolve_kind(ops.arg_text(args, 'new_kind'));
    if v_new.code is null then
      perform ops.fail('OPS_INVALID_ARGS', 'new_kind는 비울 수 없습니다. session_kinds_list로 확인해 주세요.');
    end if;
  end if;
  chosen := ops.select_sessions(args);
  if cardinality(chosen) > 1 and (v_date is not null or args ? 'ends_on' or v_title is not null
      or v_number is not null) then
    perform ops.fail('OPS_INVALID_ARGS', format(
      '일정 %s개가 선택되었습니다. date, ends_on, title, new_number는 일정 하나에만 사용할 수 있습니다. 여러 일정을 옮기려면 shift_days를 사용해 주세요.',
      cardinality(chosen)));
  end if;

  perform ops.begin_write(p_actor, format('sessions.update: %s',
    (select string_agg(ops.session_brief(id) ->> 'label', ', ') from unnest(chosen) as id)));

  for v_session in
    select * from public.activity_sessions s where s.id = any (chosen) order by s.held_on, s.number
  loop
    select * into v_kind from public.session_kinds k where k.code = v_session.kind;
    if v_title is not null and v_kind.runs_in is not null then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s의 제목은 회차로 정해집니다. 회차를 변경하려면 new_number를, 추가 설명은 note를 사용해 주세요.', v_kind.label));
    end if;
    if v_new.code is not null and v_new.code <> v_kind.code then
      if v_kind.runs_in is not null or v_new.runs_in is not null then
        perform ops.fail('OPS_INVALID_ARGS',
          '회차가 있는 프로그램은 new_kind로 변경할 수 없습니다. sessions_remove로 삭제하고 sessions_add로 새로 추가해 주세요.');
      end if;
      if not v_new.takes_attendance and exists (
          select 1 from public.attendance a where a.session_id = v_session.id) then
        perform ops.fail('OPS_INVALID_ARGS', format(
          '출결 기록이 있는 일정입니다. %s은(는) 출결을 받지 않으니 attendance_clear로 먼저 삭제해 주세요.', v_new.label));
      end if;
    end if;
    if v_number is not null and v_kind.runs_in is null then
      perform ops.fail('OPS_INVALID_ARGS', format('%s은(는) 회차가 없는 일정입니다.', v_kind.label));
    end if;
    if v_number is not null and exists (select 1 from public.activity_sessions s
        where s.run_id = v_session.run_id and s.number = v_number and s.id <> v_session.id) then
      perform ops.fail('OPS_INVALID_ARGS', format('%s회는 이미 있습니다. 먼저 그 회차를 옮기거나 삭제해 주세요.', v_number));
    end if;

    new_date := coalesce(v_date, v_session.held_on + coalesce(v_shift, 0));
    new_ends := case when args ? 'ends_on' then v_ends
                     else v_session.ends_on + (new_date - v_session.held_on) end;
    if new_ends is not null and new_ends <= new_date then
      perform ops.fail('OPS_INVALID_ARGS', 'ends_on은 시작일보다 뒤여야 합니다. 하루 일정이면 ends_on을 ""로 비워 주세요.');
    end if;
    if v_session.run_id is not null and new_date <> v_session.held_on
        and public.program_run_for(v_session.kind, new_date) <> v_session.run_id then
      perform ops.fail('OPS_INVALID_ARGS', format(
        '%s을(를) %s로 옮기면 다른 시즌의 %s이 됩니다. sessions_remove로 삭제하고 그 시즌에 sessions_add로 새로 추가해 주세요.',
        ops.session_brief(v_session.id) ->> 'label', new_date, v_kind.label));
    end if;

    update public.activity_sessions s set
      held_on = new_date,
      ends_on = new_ends,
      title = coalesce(v_title, s.title),
      kind = coalesce(v_new.code, s.kind),
      number = coalesce(v_number, s.number),
      note = case when args ? 'note' then v_note else s.note end
    where s.id = v_session.id;
    earlier := earlier || v_session;
  end loop;

  -- Compared once all have moved: an OT takes the days of its season with it.
  foreach v_session in array earlier loop
    select * into after from public.activity_sessions s where s.id = v_session.id;
    select coalesce(jsonb_object_agg(f.key, jsonb_build_object('from', f.before, 'to', f.after)), '{}')
      into changes
    from (values
      ('held_on', to_jsonb(v_session.held_on), to_jsonb(after.held_on)),
      ('ends_on', to_jsonb(v_session.ends_on), to_jsonb(after.ends_on)),
      ('title', to_jsonb(v_session.title), to_jsonb(after.title)),
      ('kind', to_jsonb(v_session.kind), to_jsonb(after.kind)),
      ('number', to_jsonb(v_session.number), to_jsonb(after.number)),
      ('note', to_jsonb(v_session.note), to_jsonb(after.note)),
      ('season', to_jsonb((select se.name from public.seasons se where se.id = v_session.season_id)),
                 to_jsonb((select se.name from public.seasons se where se.id = after.season_id)))
    ) as f(key, before, after)
    where f.before is distinct from f.after;
    results := results || jsonb_build_array(jsonb_build_object(
      'session', ops.session_brief(v_session.id), 'changes', changes));
  end loop;

  return ops.finish_write(args, jsonb_build_object(
    'count', cardinality(chosen),
    'sessions', results));
end;
$$;

create or replace function ops.presenter_talk(p_run uuid, p_ref text, p_number integer, p_number_key text)
returns uuid
language plpgsql
stable
set search_path to ''
as $$
declare
  v_member uuid := ops.member_or_null(p_ref);
  v_talks uuid[];
  v_apart boolean;
begin
  select array_agg(t.id order by s.held_on, t.sort_order) into v_talks
  from public.session_talks t
  join public.activity_sessions s on s.id = t.session_id
  where s.run_id = p_run and (p_number is null or s.number = p_number)
    and exists (select 1 from public.session_talk_speakers sp where sp.talk_id = t.id
      and (sp.member_id = v_member or (v_member is null and sp.name = btrim(p_ref))));
  if v_talks is null then
    -- A name nobody or several have is said as such, rather than as "no talk".
    if v_member is null and not exists (select 1 from public.session_talk_speakers sp where sp.name = btrim(p_ref)) then
      perform ops.resolve_member_ref(p_ref, null);
    end if;
    perform ops.fail('OPS_NOT_FOUND', format('%s에 %s 발표가 없습니다. schedule_get으로 일정표를 확인해 주세요.',
      coalesce(p_number || '회', '이 시즌'), p_ref));
  end if;
  if cardinality(v_talks) > 1 then
    -- The number tells them apart only where they are in different sessions.
    select count(distinct t.session_id) > 1 into v_apart from public.session_talks t where t.id = any (v_talks);
    perform ops.fail('OPS_AMBIGUOUS', format('%s 발표가 여럿입니다: %s. %s', p_ref,
      (select string_agg(ops.talk_label(t.id)
           || case when v_apart then '' else coalesce(' 「' || nullif(t.title, '') || '」', '') || format(' (id %s)', t.id) end,
         ' / ' order by u.o)
       from unnest(v_talks) with ordinality as u(id, o) join public.session_talks t on t.id = u.id),
      case when v_apart then format('%s로 회차를 지정해 주세요.', p_number_key)
        when p_number_key = 'to' then 'talk에 그중 한 발표의 id를, swap_with에 맞바꿀 발표자를 지정해 주세요.'
        else 'season, kind, number, speaker 대신 talk에 발표의 id를 지정해 주세요.' end));
  end if;
  return v_talks[1];
end;
$$;

create or replace function ops.talks_move(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb;
  v_kind public.session_kinds;
  v_run uuid;
  v_to integer;
  v_talk public.session_talks;
  v_other public.session_talks;
  v_target uuid;
  before jsonb;
  after jsonb;
begin
  perform ops.require(p_actor, 'sessions:write');
  args := ops.args(p_args, 'talk', 'season', 'kind', 'number', 'speaker', 'to', 'swap_with', 'dry_run');
  v_to := ops.arg_int(args, 'to');
  if v_to is null and ops.arg_text(args, 'swap_with') is null then
    perform ops.fail('OPS_INVALID_ARGS', '옮길 회차(to)나 순서를 맞바꿀 발표자(swap_with)를 지정해 주세요.');
  end if;
  if args ? 'talk' then
    if args ?| array['season', 'kind', 'number', 'speaker'] then
      perform ops.fail('OPS_INVALID_ARGS', 'talk(id)으로 선택할 때는 season, kind, number, speaker를 함께 지정할 수 없습니다.');
    end if;
    select * into v_talk from public.session_talks t where t.id = ops.arg_uuid(args, 'talk');
    if v_talk.id is null then
      perform ops.fail('OPS_NOT_FOUND', '그 id의 발표가 없습니다. talks_list로 확인해 주세요.');
    end if;
    select s.run_id into v_run from public.activity_sessions s where s.id = v_talk.session_id;
  else
    v_kind := ops.schedule_kind(args);
    if ops.arg_text(args, 'speaker') is null then
      perform ops.fail('OPS_INVALID_ARGS', '누구의 발표를 옮길지 speaker(발표자)나 talk(발표 id)로 지정해 주세요.');
    end if;
    v_run := ops.find_run(v_kind.code, ops.arg_text(args, 'season'));
    select * into v_talk from public.session_talks t
    where t.id = ops.presenter_talk(v_run, ops.arg_text(args, 'speaker'), ops.arg_int(args, 'number'), 'number');
  end if;
  if args ? 'swap_with' then
    select * into v_other from public.session_talks t
    where t.id = ops.presenter_talk(v_run, ops.arg_text(args, 'swap_with'), v_to, 'to');
    if v_other.id = v_talk.id then
      perform ops.fail('OPS_INVALID_ARGS', '같은 발표끼리는 맞바꿀 수 없습니다.');
    end if;
    v_target := v_other.session_id;
  else
    select s.id into v_target from public.activity_sessions s where s.run_id = v_run and s.number = v_to;
    if v_target is null then
      perform ops.fail('OPS_NOT_FOUND', format('이 시즌에 %s회가 없습니다. schedule_get으로 일정표를 확인해 주세요.', v_to));
    end if;
    if v_target = v_talk.session_id then
      perform ops.fail('OPS_INVALID_ARGS', format('%s 발표는 이미 %s회에 있습니다.', ops.talk_label(v_talk.id), v_to));
    end if;
  end if;

  perform ops.begin_write(p_actor, format('talks.move: %s → %s', ops.talk_label(v_talk.id),
    case when v_other.id is not null then ops.talk_label(v_other.id) || '와 맞바꿈' else v_to || '회' end));
  before := ops.schedule_lines(v_run);
  update public.session_talks t set session_id = v_target, sort_order = ops.next_talk_place(v_target)
  where t.id = v_talk.id;
  if v_other.id is not null then
    update public.session_talks t set session_id = v_talk.session_id, sort_order = v_talk.sort_order where t.id = v_other.id;
    update public.session_talks t set sort_order = v_other.sort_order where t.id = v_talk.id;
  end if;
  after := ops.schedule_lines(v_run);

  return ops.finish_write(args, jsonb_build_object(
    'season', (select se.name from public.program_runs r join public.seasons se on se.id = r.season_id where r.id = v_run),
    'kind_label', (select k.label from public.program_runs r join public.session_kinds k on k.code = r.kind where r.id = v_run),
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('session', k || '회', 'from', before ->> k, 'to', after ->> k)
                  order by k::integer), '[]')
                from jsonb_object_keys(after) as k where (before ->> k) is distinct from (after ->> k)),
    'talks', (select jsonb_agg(ops.talk_json(id)) from unnest(array_remove(array[v_talk.id, v_other.id], null)) as id)));
end;
$$;

create or replace function ops.run_steps(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  args jsonb := ops.args(p_args, 'steps', 'accepted');
  step jsonb;
  answer jsonb;
  results jsonb := '[]';
  warnings jsonb;
begin
  if jsonb_typeof(coalesce(args -> 'steps', 'null')) <> 'array' or jsonb_array_length(args -> 'steps') not between 1 and 200 then
    perform ops.fail('OPS_INVALID_ARGS', 'steps에 실행할 연산을 지정해 주세요.');
  end if;
  perform set_config('aiku.together', 'on', true);
  for step in select jsonb_array_elements(args -> 'steps') loop
    -- These two write the change history itself, which the steps are to be one entry of.
    if step ->> 'function' in ('history_undo', 'history_clear') then
      perform ops.fail('OPS_INVALID_ARGS', '변경 기록의 되돌리기와 삭제는 다른 연산과 함께 실행할 수 없습니다.');
    end if;
    if not exists (select 1 from pg_catalog.pg_proc p
        where p.pronamespace = 'ops'::regnamespace and p.proname = step ->> 'function' and p.proname <> 'run_steps'
          and pg_catalog.oidvectortypes(p.proargtypes) = 'uuid, jsonb'
          and has_function_privilege('aiku_agent', p.oid, 'EXECUTE')) then
      perform ops.fail('OPS_INVALID_ARGS', format('존재하지 않는 연산입니다: %s.', step ->> 'function'));
    end if;
    execute format('select ops.%I($1, $2)', step ->> 'function') into answer
      using p_actor, coalesce(step -> 'args', '{}') - 'dry_run';
    results := results || jsonb_build_array(answer);
  end loop;
  perform set_config('aiku.together', '', true);
  perform set_config('aiku.admin_batch', '', true);

  select coalesce(jsonb_agg(w), '[]') into warnings
  from jsonb_array_elements_text(ops.take_warnings() || coalesce(
    (select jsonb_agg(w) from jsonb_array_elements(results) r, jsonb_array_elements(coalesce(r -> 'warnings', '[]')) w), '[]')) w
  where not coalesce(args -> 'accepted', '[]') ? w;
  if warnings <> '[]' then
    raise exception using message = 'OPS_DRY_RUN', errcode = 'AK001',
      detail = jsonb_build_object('results', '[]'::jsonb, 'warnings', warnings)::text;
  end if;
  return jsonb_build_object('results', results, 'warnings', '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on public.program_runs, public.session_kinds from anon, authenticated;
grant select on public.program_runs, public.session_kinds to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Wording
-- ---------------------------------------------------------------------------

-- The refusals still written as one speaks, in the formal register of the rest. Each function
-- is replaced with its own definition but for the phrase, so owners and grants stay; a phrase
-- that is not there stops the migration.
do $migration$
declare
  -- function, as it was, as it is
  words constant text[][] := array[
    ['aikuthons_awards_set',
     'add는 새 팀을 넣을 때만 씁니다. team이나 remove와 함께 주지 않습니다.',
     'add는 새 팀을 추가할 때만 사용할 수 있습니다. team이나 remove와 함께 지정할 수 없습니다.'],
    ['aikuthons_awards_set',
     '상 이름은 prize에 줍니다.',
     '상 이름은 prize에 입력해 주세요.'],
    ['aikuthons_awards_set',
     'remove와 members·guests·team_name·prize를 함께 주지 않습니다.',
     'remove와 members·guests·team_name·prize는 함께 지정할 수 없습니다.'],
    ['aikuthons_awards_set',
     '같은 순위에 팀을 하나 더 넣을 때는 team_name으로 팀 이름을 지정해 주세요.',
     '같은 순위에 팀을 추가할 때는 team_name에 팀 이름을 입력해 주세요.'],
    ['aikuthons_awards_set',
     '상을 없애려면',
     '상을 삭제하려면'],
    ['arg_choice',
     '%s에 넣을 수 있는 값: %s.',
     '%s에 입력할 수 있는 값: %s.'],
    ['args',
     '인자는 JSON 객체로 보내 주세요.',
     '인자는 JSON 객체로 입력해 주세요.'],
    ['attendance_take',
     '사유는 지각이나 결석인 사람에게만 적습니다: %s.',
     '사유는 지각이나 결석인 학회원에게만 입력할 수 있습니다: %s.'],
    ['attendance_take',
     '한 사람을 두 상태에 넣을 수 없습니다: %s (%s, %s).',
     '한 학회원에게 두 가지 출결을 입력할 수 없습니다: %s (%s, %s).'],
    ['guest_warnings',
     '명단에 같은 이름의 회원이 있는데 guests로 넣었습니다: %s. 그 회원이 맞다면 회원으로 다시 입력해 주세요.',
     '명단에 같은 이름의 회원이 있으나 guests로 입력되었습니다: %s. 그 회원이 맞다면 회원으로 다시 입력해 주세요.'],
    ['members_add',
     '같은 이름을 두 번 적었습니다: %s.',
     '같은 이름이 두 번 입력되었습니다: %s.'],
    ['news_people_set',
     '같은 순서를 두 번 넣을 수 없습니다.',
     '같은 순서를 두 번 입력할 수 없습니다.'],
    ['people_list',
     '같은 이름의 두 사람을 한 목록에 넣을 수 없습니다: %s. 한 명만 남겨 주세요.',
     '같은 이름의 두 사람을 한 목록에 입력할 수 없습니다: %s. 한 명만 입력해 주세요.'],
    ['points_remove',
     '고른 회원 중 이 항목을 받은 사람이 없습니다.',
     '선택한 회원 중 이 항목을 부여받은 사람이 없습니다.'],
    ['projects_files_set',
     ' 발표자료 지움',
     ' 발표자료 삭제'],
    ['projects_files_set',
     ' 사진 %s개 뺌',
     ' 사진 %s개 삭제'],
    ['projects_files_set',
     'null이면 지움), images_add(더할 사진), images_remove(뺄 사진)',
     'null이면 삭제), images_add(추가할 사진), images_remove(삭제할 사진)'],
    ['projects_files_set',
     '새로 올리려면',
     '새로 업로드하려면'],
    ['projects_update',
     '참여자를 통째로 바꾸기(members, guests)와 더하고 빼기(add_members, add_guests, remove_members)는 함께 쓰지 않습니다.',
     '참여자 전체 변경(members, guests)과 추가·삭제(add_members, add_guests, remove_members)는 함께 지정할 수 없습니다.'],
    ['projects_update',
     '태그를 통째로 바꾸기(tags)와 더하고 빼기(add_tags, remove_tags)는 함께 쓰지 않습니다.',
     '태그 전체 변경(tags)과 추가·삭제(add_tags, remove_tags)는 함께 지정할 수 없습니다.'],
    ['recruitment_check',
     'announced_from을 그 전으로 주거나',
     'announced_from을 그 전으로 지정하거나'],
    ['recruitment_check',
     'announced_until을 그 뒤로 주거나',
     'announced_until을 그 뒤로 지정하거나'],
    ['recruitment_check',
     'announced_until을 발표일 이후로 주거나',
     'announced_until을 발표일 이후로 지정하거나'],
    ['resolve_generation',
     'generations_add로 먼저 만들어 주세요.',
     'generations_add로 먼저 생성해 주세요.'],
    ['resolve_generation',
     '기수가 하나도 없습니다. generations_add로 먼저 기수를 만들어 주세요.',
     '등록된 기수가 없습니다. generations_add로 기수를 먼저 생성해 주세요.'],
    ['resolve_member',
     'members_find로 비슷한 이름을 찾아보세요.',
     'members_find로 비슷한 이름을 검색해 주세요.'],
    ['resolve_people',
     '회원이면 members(speakers)에 넣습니다.',
     '회원이면 members(speakers)에 입력해 주세요.'],
    ['resolve_people',
     '같은 이름이 두 번 들어 있습니다: %s. 한 발표나 프로젝트에는 한 이름을 한 번만 적을 수 있습니다.',
     '같은 이름이 두 번 입력되었습니다: %s. 한 발표나 프로젝트에는 한 이름을 한 번만 입력할 수 있습니다.'],
    ['resolve_people',
     'members_find로 찾아보고, 명단에',
     'members_find로 검색해 확인하고, 명단에'],
    ['resolve_recruitment',
     'recruitments_add로 만들어 주세요.',
     'recruitments_add로 추가해 주세요.'],
    ['resolve_rule',
     'points_rules로 목록을 보세요.',
     'points_rules로 목록을 확인해 주세요.'],
    ['schedule_args',
     'rows에는 줄 목록이나 표로 적은 글을 입력해 주세요.',
     'rows에는 줄 목록이나 표 형식의 글을 입력해 주세요.'],
    ['schedule_set',
     '새로 만들려면 그 줄에',
     '새로 추가하려면 그 줄에'],
    ['schedule_set',
     '있어 빼지 않았습니다.',
     '있어 삭제하지 않았습니다.'],
    ['schedule_set',
     'rows에 날짜를 함께 주거나',
     'rows에 날짜를 함께 지정하거나'],
    ['schedule_set',
     '모두 적거나,',
     '모두 입력하거나,'],
    ['schedule_set',
     '비우려면 []를 줍니다.',
     '비우려면 []를 지정해 주세요.'],
    ['schedule_set',
     'track을 함께 주거나,',
     'track을 함께 지정하거나,'],
    ['seasons_add',
     'seasons에 만들 시즌을',
     'seasons에 추가할 시즌을'],
    ['select_members',
     'members로 회원을 고를 때는 grade나 all을 함께 쓰지 않습니다.',
     'members로 회원을 선택할 때는 grade나 all을 함께 지정할 수 없습니다.'],
    ['select_sessions',
     'session(id)으로 고를 때는 season, kind, number를 함께 쓰지 않습니다.',
     'session(id)으로 선택할 때는 season, kind, number를 함께 지정할 수 없습니다.'],
    ['select_sessions',
     'sessions_list에서 id를 골라 session으로',
     'sessions_list에서 id를 선택해 session으로'],
    ['sessions_add',
     'title 대신 start_number를 주고, 덧붙일 말은 note에 입력해 주세요.',
     'title 대신 start_number를 지정하고, 추가 설명은 note에 입력해 주세요.'],
    ['sessions_add',
     'ends_on은 날짜를 하나만 줄 때 씁니다.',
     'ends_on은 날짜를 하나만 지정할 때 사용할 수 있습니다.'],
    ['sessions_add',
     '하루짜리면 빼 주세요.',
     '하루 일정이면 ends_on을 제외해 주세요.'],
    ['sessions_add',
     'session_kinds_list로 볼 수 있습니다.',
     'session_kinds_list로 확인해 주세요.'],
    ['tags_merge',
     '다른 태그를 tags에 주세요.',
     'tags에 다른 태그를 지정해 주세요.'],
    ['tags_merge',
     'tags에 합쳐 없앨 태그 목록을',
     'tags에 합친 후 삭제할 태그 목록을'],
    ['tags_remove',
     '발표 트랙으로 쓰이는 태그는',
     '발표 트랙으로 사용 중인 태그는'],
    ['tags_remove',
     '아직 쓰이는 태그입니다',
     '사용 중인 태그입니다'],
    ['tags_rename',
     '이미 %s 태그가 씁니다.',
     '이미 %s 태그에 사용되고 있습니다.'],
    ['talk_keywords',
     '키워드는 8개까지 넣을 수 있습니다.',
     '키워드는 8개까지 입력할 수 있습니다.'],
    ['talk_keywords',
     '키워드는 하나에 40자까지 넣을 수 있습니다.',
     '키워드는 하나에 40자까지 입력할 수 있습니다.'],
    ['talk_session',
     'sessions_list에서 id를 골라 session으로',
     'sessions_list에서 id를 선택해 session으로'],
    ['talk_title',
     '발표 제목은 200자까지 넣을 수 있습니다.',
     '발표 제목은 200자까지 입력할 수 있습니다.'],
    ['talks_add',
     'each로 한 사람에 하나씩 만들 때는 title과 keywords를 주지 않습니다. 발표자가 사이트에서 채우거나, 만든 뒤 talks_update로 하나씩 채워 주세요.',
     'each로 한 사람에 하나씩 추가할 때는 title과 keywords를 지정할 수 없습니다. 발표자가 사이트에서 입력하거나, 추가한 후 talks_update로 하나씩 입력해 주세요.'],
    ['talks_add',
     'guests에 이름으로 넣습니다.',
     'guests에 이름으로 입력해 주세요.'],
    ['talks_files_add',
     'files에 올릴 PDF를',
     'files에 업로드할 PDF를'],
    ['talks_files_add',
     '이미 이 발표에 올린 파일입니다. 새로 올리려면',
     '이미 이 발표에 업로드한 파일입니다. 새로 업로드하려면'],
    ['talks_list',
     '한 회차만 보려면 number도 줍니다.',
     '한 회차만 조회하려면 number도 지정해 주세요.'],
    ['upload_items',
     '먼저 dry_run으로 실행해 올릴 자리(path)를 받고, 파일을 올린 뒤 그 path를 넣어 다시 실행해 주세요.',
     '먼저 dry_run으로 실행해 업로드할 위치(path)를 확인하고, 파일을 업로드한 후 그 path를 입력해 다시 실행해 주세요.'],
    ['upload_items',
     'path가 이 파일의 자리가 아닙니다. dry_run이 준 path를',
     'path가 이 파일의 위치가 아닙니다. dry_run의 path를'],
    ['upload_items',
     '%s에는 올릴 파일의 목록을',
     '%s에는 업로드할 파일의 목록을']];
  definition text;
  f record;
begin
  for i in 1 .. array_length(words, 1) loop
    definition := pg_get_functiondef(('ops.' || words[i][1])::regproc);
    if position(words[i][2] in definition) = 0 then
      raise exception 'ops.% does not say: %', words[i][1], words[i][2];
    end if;
    execute replace(definition, words[i][2], words[i][3]);
  end loop;
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'ops'::regnamespace and p.prokind = 'f' and p.prosrc like '%확인해 보세요%'
  loop
    execute replace(pg_get_functiondef(f.oid), '확인해 보세요', '확인해 주세요');
  end loop;
end;
$migration$;
