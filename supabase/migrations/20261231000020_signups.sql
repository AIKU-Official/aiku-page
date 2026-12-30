-- signups.*: the sign-up requests that did not match the roster, for the
-- officers to approve or turn down without the admin canvas.
--
--   auth.users → member_signup_requests (name and generation as typed) → generations
--              → member_accounts → members → generations
--
-- approve links the account to a roster member and drops the request, one
-- undoable batch. reject drops the request, and for an AIKU ID also the login
-- behind it, which frees the ID; a deleted login cannot be put back, so
-- nothing takes a rejection back.
--
-- Who may read and write: signup_requests:read / :write, a personal area (root
-- and president), through aiku_agent. The table itself stays closed to API
-- roles, but for the visitor's own row.

-- The request meant by its id (the account's) or by the name it was made under.
create function ops.resolve_signup(p_ref text)
returns public.member_signup_requests
language plpgsql
stable
set search_path to ''
as $$
declare
  ref text := btrim(coalesce(p_ref, ''));
  found public.member_signup_requests[];
begin
  if ref = '' then
    perform ops.fail('OPS_INVALID_ARGS', 'request에 가입 요청의 id나 이름을 주세요. signups_list에서 얻습니다.');
  end if;
  select array_agg(r) into found from public.member_signup_requests r
  where r.user_id::text = lower(ref) or r.name = ref;
  if found is null then
    perform ops.fail('OPS_NOT_FOUND', format('그런 가입 요청이 없습니다: %s. signups_list로 확인해 보세요.', ref));
  end if;
  if cardinality(found) > 1 then
    perform ops.fail('OPS_AMBIGUOUS', format(
      '%s 이름의 가입 요청이 %s건입니다. signups_list의 id로 골라 주세요.', ref, cardinality(found)));
  end if;
  return found[1];
end;
$$;

-- The roster members a request may be: the same name, its generation first.
create function ops.signup_json(p_request public.member_signup_requests)
returns jsonb
language sql
stable
set search_path to ''
as $$
  select jsonb_build_object(
    'id', p_request.user_id,
    'name', p_request.name,
    'generation', (select g.number from public.generations g where g.id = p_request.generation_id),
    -- An AIKU ID's address is made from the ID (src/lib/auth/login-id.ts).
    'login_id', substring(p_request.email from '^(.*)@id\.aiku-page\.vercel\.app$'),
    'email', case when p_request.email not like '%@id.aiku-page.vercel.app' then p_request.email end,
    'attempts', p_request.attempts,
    'requested_at_kst', to_char(p_request.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
    'candidates', (
      select coalesce(jsonb_agg(ops.member_brief(m.id) || jsonb_build_object(
          'same_generation', m.generation_id is not distinct from p_request.generation_id,
          'accounts', (select count(*) from public.member_accounts a where a.member_id = m.id))
        order by (m.generation_id is not distinct from p_request.generation_id) desc,
                 g.number desc nulls last), '[]')
      from public.members m
      left join public.generations g on g.id = m.generation_id
      where m.name = p_request.name))
$$;

create function ops.signups_list(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform ops.require(p_actor, 'signup_requests:read');
  perform ops.args(p_args, variadic array[]::text[]);
  return (select jsonb_build_object('count', count(*),
      'requests', coalesce(jsonb_agg(ops.signup_json(r) order by r.created_at), '[]'))
    from public.member_signup_requests r);
end;
$$;

create function ops.signups_approve(p_actor uuid, p_args jsonb)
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
        '%s님과 이름, 기수가 같은 학회원이 한 명이 아닙니다. member에 연결할 학회원을 주세요.', v_request.name));
    end if;
    v_member := v_same[1];
  end if;

  perform ops.begin_write(p_actor, format('signups.approve: %s',
    (select m.name from public.members m where m.id = v_member)));
  insert into public.member_accounts (user_id, member_id) values (v_request.user_id, v_member)
  on conflict (user_id) do update set member_id = excluded.member_id;
  delete from public.member_signup_requests r where r.user_id = v_request.user_id;
  return ops.finish_write(args, jsonb_build_object(
    'request', jsonb_build_object('id', v_request.user_id, 'name', v_request.name),
    'member', ops.member_brief(v_member)));
end;
$$;

create function ops.signups_reject(p_actor uuid, p_args jsonb)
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
  v_login := coalesce(v_request.email like '%@id.aiku-page.vercel.app', false);

  perform ops.begin_write(p_actor, format('signups.reject: %s', v_request.name));
  delete from public.member_signup_requests r where r.user_id = v_request.user_id;
  if v_login and not exists (
    select 1 from public.member_accounts a where a.user_id = v_request.user_id) then
    delete from auth.users u where u.id = v_request.user_id;
  end if;
  return ops.finish_write(args, jsonb_build_object(
    'request', jsonb_build_object('id', v_request.user_id, 'name', v_request.name),
    'login_removed', v_login)) - 'batch';
end;
$$;

revoke all on function ops.resolve_signup(text), ops.signup_json(public.member_signup_requests),
  ops.signups_list(uuid, jsonb), ops.signups_approve(uuid, jsonb), ops.signups_reject(uuid, jsonb) from public;
grant execute on function ops.signups_list(uuid, jsonb), ops.signups_approve(uuid, jsonb),
  ops.signups_reject(uuid, jsonb) to aiku_agent;
