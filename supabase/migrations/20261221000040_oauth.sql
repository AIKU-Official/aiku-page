-- Sign-in for the aiku command and MCP clients: aiku.kr is an OAuth 2.1
-- authorization server, and a token it issues lets the gateway (/api/ops) run
-- operations for one roster member.
--
--   access.oauth_clients (aiku-cli, and MCP clients that registered themselves)
--     ├── access.oauth_codes         authorization code + PKCE, one use, 10 min ──> members
--     ├── access.oauth_device_codes  device code and user code, 10 min ──────────> members (who decided)
--     └── access.oauth_grants        one approved sign-in ───────────────────────> members
--            └── access.oauth_tokens access 1 h, refresh 30 days (rotating)
--   access.oauth_code_attempts       wrong user codes typed on /cli ─────────────> members
--   ops.actor_allowed(actor, {capabilities}) → {capability: bool}   (ops.actor_can, for GET /api/ops)
--
-- Who may read and write: nobody reaches these tables directly. They sit in the
-- access schema, which is closed to every API role and which the admin canvas
-- neither draws nor writes (so no admin_track: nothing here is saved from the
-- canvas). The site's server reaches them only through the public.oauth_*
-- functions below: security definer, executable by service_role alone. Functions
-- rather than exposing the schema to PostgREST, because each step has to be one
-- atomic statement (a code is used once, a refresh token rotates and its reuse
-- revokes the sign-in, polling is throttled), and because exposing access would
-- also expose access.roots. aiku_agent gets nothing here except ops.actor_allowed.
--
-- Codes and tokens are random strings made by the site's server; only their
-- SHA-256 hashes (lower-case hex) reach the database. Every row records the
-- member it belongs to, and goes when the member does. A sign-in may name the
-- resource it is for (RFC 8707: aiku.kr itself, or the MCP server at
-- mcp.aiku.kr/mcp); the server checks which resources it accepts, and the
-- database keeps the one named and refuses to swap it for another later.
--
-- Lifetimes (access.oauth_lifetime): authorization, device and user codes 10
-- minutes, access tokens 1 hour, refresh tokens 30 days from their last use.
-- Throttles: a device polling faster than its interval is told slow_down and
-- its interval grows by 5 s (RFC 8628); a member who types 10 wrong user codes
-- within 10 minutes is refused until the oldest of them ages out; dynamic client
-- registration takes 50 clients an hour, and 500 device codes may wait at once.

-- ---------------------------------------------------------------------------
-- Tables.

create table access.oauth_clients (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{3,64}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- Where an authorization code may be sent. A loopback http address matches on
  -- any port (RFC 8252); the site's server checks the form of each one.
  redirect_uris text[] not null default '{}' check (cardinality(redirect_uris) <= 10),
  -- May use the device grant (the aiku command).
  device boolean not null default false,
  -- Came from dynamic registration (RFC 7591) rather than this file.
  registered boolean not null default true,
  created_at timestamptz not null default now(),
  -- The last time someone approved it; never-used registrations are cleared.
  last_used_at timestamptz
);
alter table access.oauth_clients enable row level security;
comment on table access.oauth_clients is
  'OAuth clients of aiku.kr: aiku-cli, and MCP clients that registered themselves.';

create table access.oauth_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  client_id text not null references access.oauth_clients (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  redirect_uri text not null,
  -- BASE64URL(SHA-256(code_verifier)): S256 is the only method.
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  resource text check (char_length(resource) <= 500),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table access.oauth_codes enable row level security;
create index oauth_codes_expires_at_idx on access.oauth_codes (expires_at);
comment on table access.oauth_codes is
  'Authorization codes a member approved on /oauth/authorize; used once.';

create table access.oauth_device_codes (
  device_code_hash text primary key check (device_code_hash ~ '^[0-9a-f]{64}$'),
  user_code_hash text not null unique check (user_code_hash ~ '^[0-9a-f]{64}$'),
  client_id text not null references access.oauth_clients (id) on delete cascade,
  -- What the device called itself, shown on /cli.
  device_name text check (char_length(device_name) <= 80),
  resource text check (char_length(resource) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  -- Who approved or refused it.
  member_id uuid references public.members (id) on delete cascade,
  poll_interval integer not null default 5 check (poll_interval between 5 and 60),
  polled_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint oauth_device_codes_decided check ((status = 'pending') = (member_id is null))
);
alter table access.oauth_device_codes enable row level security;
create index oauth_device_codes_expires_at_idx on access.oauth_device_codes (expires_at);
comment on table access.oauth_device_codes is
  'Device sign-ins (RFC 8628) waiting for, or given, a member''s answer on /cli.';

create table access.oauth_code_attempts (
  member_id uuid not null references public.members (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
alter table access.oauth_code_attempts enable row level security;
create index oauth_code_attempts_member_idx on access.oauth_code_attempts (member_id, attempted_at);
comment on table access.oauth_code_attempts is
  'User codes a member typed on /cli that matched nothing, kept 10 minutes to throttle guessing.';

create table access.oauth_grants (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references access.oauth_clients (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  device_name text,
  -- The resource the tokens are for (RFC 8707), when the client named one.
  resource text,
  created_at timestamptz not null default now(),
  refreshed_at timestamptz,
  revoked_at timestamptz
);
alter table access.oauth_grants enable row level security;
create index oauth_grants_member_idx on access.oauth_grants (member_id);
comment on table access.oauth_grants is
  'One approved sign-in of a client for a member; revoking it ends all of its tokens.';

create table access.oauth_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  grant_id uuid not null references access.oauth_grants (id) on delete cascade,
  kind text not null check (kind in ('access', 'refresh')),
  expires_at timestamptz not null,
  -- A refresh token once exchanged. Presented again later, it revokes the grant.
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table access.oauth_tokens enable row level security;
create index oauth_tokens_grant_idx on access.oauth_tokens (grant_id);
create index oauth_tokens_expires_at_idx on access.oauth_tokens (expires_at);
comment on table access.oauth_tokens is
  'Access and refresh tokens, by SHA-256 hash. Refresh tokens rotate on every use.';

revoke all on access.oauth_clients, access.oauth_codes, access.oauth_device_codes,
  access.oauth_code_attempts, access.oauth_grants, access.oauth_tokens
from public, anon, authenticated, service_role;

-- The command-line client, which signs in with the device grant. Its loopback
-- addresses let a local MCP client that shares its sign-in use the code grant.
insert into access.oauth_clients (id, name, redirect_uris, device, registered)
values ('aiku-cli', 'AIKU CLI', array['http://127.0.0.1/callback', 'http://localhost/callback'], true, false);

-- ---------------------------------------------------------------------------
-- Helpers in access: reachable only by the functions below, as their owner.

create function access.oauth_lifetime(p_kind text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'code' then interval '10 minutes'
    when 'device' then interval '10 minutes'
    when 'access' then interval '1 hour'
    when 'refresh' then interval '30 days'
  end
$$;

-- A refresh token used again this soon after its rotation is a second process
-- sharing the same sign-in (the aiku command and a local MCP client keep one
-- credentials file), not a stolen token: it gets a new pair instead of ending
-- the sign-in.
create function access.oauth_reuse_grace()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '30 seconds' $$;

-- Deletes what has expired, so the tables stay small without a scheduled job.
create function access.oauth_sweep()
returns void
language sql
set search_path = ''
as $$
  delete from access.oauth_codes where expires_at < now();
  delete from access.oauth_device_codes where expires_at < now() - interval '1 hour';
  delete from access.oauth_code_attempts where attempted_at < now() - interval '10 minutes';
  delete from access.oauth_tokens where expires_at < now();
  delete from access.oauth_grants g
  where not exists (select 1 from access.oauth_tokens t where t.grant_id = g.id);
$$;

-- Starts a sign-in for a member and issues its first pair of tokens.
create function access.oauth_issue(
  p_client_id text, p_member uuid, p_device_name text, p_resource text,
  p_access_hash text, p_refresh_hash text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  sign_in uuid;
begin
  perform access.oauth_sweep();
  insert into access.oauth_grants (client_id, member_id, device_name, resource)
  values (p_client_id, p_member, p_device_name, p_resource)
  returning id into sign_in;
  insert into access.oauth_tokens (token_hash, grant_id, kind, expires_at) values
    (p_access_hash, sign_in, 'access', now() + access.oauth_lifetime('access')),
    (p_refresh_hash, sign_in, 'refresh', now() + access.oauth_lifetime('refresh'));
end;
$$;

-- Whether a resource named at the token endpoint fits the one named earlier.
create function access.oauth_same_resource(p_earlier text, p_now text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_earlier is null or p_now is null or p_earlier = p_now $$;

-- Too many wrong user codes from this member in the last 10 minutes.
create function access.oauth_guessing(p_member uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select count(*) >= 10 from access.oauth_code_attempts
  where member_id = p_member and attempted_at > now() - interval '10 minutes'
$$;

revoke all on function
  access.oauth_lifetime(text),
  access.oauth_reuse_grace(),
  access.oauth_sweep(),
  access.oauth_issue(text, uuid, text, text, text, text),
  access.oauth_same_resource(text, text),
  access.oauth_guessing(uuid)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- What the site's server calls. Errors are raised with the message as the code:
--   OAUTH_NOT_A_MEMBER 42501 · OAUTH_TOO_MANY 54000 (a throttle) · 23505 for a
--   user code that is already taken (the server draws another).

-- A client, for the authorize page and the token endpoint.
create function public.oauth_client(p_client_id text)
returns table (id text, name text, redirect_uris text[], device boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.redirect_uris, c.device from access.oauth_clients c where c.id = p_client_id
$$;

-- Dynamic client registration (RFC 7591), for MCP clients. The id comes from the
-- server; registrations nobody approved within a day are cleared.
create function public.oauth_register_client(p_id text, p_name text, p_redirect_uris text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from access.oauth_clients
  where registered and last_used_at is null and created_at < now() - interval '1 day';
  if (select count(*) from access.oauth_clients
      where registered and created_at > now() - interval '1 hour') >= 50 then
    raise exception 'OAUTH_TOO_MANY' using errcode = '54000';
  end if;
  insert into access.oauth_clients (id, name, redirect_uris) values (p_id, btrim(p_name), p_redirect_uris);
end;
$$;

-- A member approved a client on /oauth/authorize: an authorization code for it.
create function public.oauth_create_code(
  p_code_hash text, p_client_id text, p_member uuid, p_redirect_uri text, p_code_challenge text,
  p_resource text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.member_access_level(p_member) is null then
    raise exception 'OAUTH_NOT_A_MEMBER' using errcode = '42501';
  end if;
  perform access.oauth_sweep();
  insert into access.oauth_codes
    (code_hash, client_id, member_id, redirect_uri, code_challenge, resource, expires_at)
  values (p_code_hash, p_client_id, p_member, p_redirect_uri, p_code_challenge, p_resource,
          now() + access.oauth_lifetime('code'));
  update access.oauth_clients set last_used_at = now() where id = p_client_id;
end;
$$;

-- The token endpoint's authorization_code grant. The code is used up whatever
-- happens; with the right client, address and verifier (its S256 challenge,
-- computed by the server) and no other resource it starts a sign-in. Returns
-- the member, or no row.
create function public.oauth_exchange_code(
  p_code_hash text, p_client_id text, p_redirect_uri text, p_code_challenge text, p_resource text,
  p_access_hash text, p_refresh_hash text)
returns table (member_id uuid, expires_in integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  code access.oauth_codes;
begin
  delete from access.oauth_codes c where c.code_hash = p_code_hash returning c.* into code;
  if code.code_hash is null
     or code.expires_at < now()
     or code.client_id <> p_client_id
     or code.redirect_uri <> p_redirect_uri
     or code.code_challenge <> p_code_challenge
     or not access.oauth_same_resource(code.resource, p_resource)
     or public.member_access_level(code.member_id) is null then
    return;
  end if;
  perform access.oauth_issue(code.client_id, code.member_id, null,
                             coalesce(code.resource, p_resource), p_access_hash, p_refresh_hash);
  member_id := code.member_id;
  expires_in := extract(epoch from access.oauth_lifetime('access'))::integer;
  return next;
end;
$$;

-- The device authorization endpoint (RFC 8628): a device code and the user code
-- the person types on /cli. No row for a client that may not use the grant.
create function public.oauth_start_device(
  p_device_code_hash text, p_user_code_hash text, p_client_id text, p_device_name text,
  p_resource text)
returns table (expires_in integer, poll_interval integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from access.oauth_clients c where c.id = p_client_id and c.device) then
    return;
  end if;
  perform access.oauth_sweep();
  if (select count(*) from access.oauth_device_codes where expires_at > now()) >= 500 then
    raise exception 'OAUTH_TOO_MANY' using errcode = '54000';
  end if;
  insert into access.oauth_device_codes
    (device_code_hash, user_code_hash, client_id, device_name, resource, expires_at)
  values (p_device_code_hash, p_user_code_hash, p_client_id,
          nullif(left(btrim(p_device_name), 80), ''), p_resource,
          now() + access.oauth_lifetime('device'));
  expires_in := extract(epoch from access.oauth_lifetime('device'))::integer;
  poll_interval := 5;
  return next;
end;
$$;

-- What /cli shows for a typed user code: the client and the device, while the
-- code is waiting. No row when nothing matches, which counts as a wrong guess.
create function public.oauth_device_show(p_member uuid, p_user_code_hash text)
returns table (client_name text, device_name text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.member_access_level(p_member) is null then
    raise exception 'OAUTH_NOT_A_MEMBER' using errcode = '42501';
  end if;
  if access.oauth_guessing(p_member) then
    raise exception 'OAUTH_TOO_MANY' using errcode = '54000';
  end if;
  return query
    select c.name, d.device_name, d.expires_at
    from access.oauth_device_codes d
    join access.oauth_clients c on c.id = d.client_id
    where d.user_code_hash = p_user_code_hash and d.status = 'pending' and d.expires_at > now();
  if not found then
    insert into access.oauth_code_attempts (member_id) values (p_member);
  end if;
end;
$$;

-- The member's answer on /cli. False when the code is no longer waiting.
create function public.oauth_device_decide(p_member uuid, p_user_code_hash text, p_approve boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.member_access_level(p_member) is null then
    raise exception 'OAUTH_NOT_A_MEMBER' using errcode = '42501';
  end if;
  if access.oauth_guessing(p_member) then
    raise exception 'OAUTH_TOO_MANY' using errcode = '54000';
  end if;
  update access.oauth_device_codes
  set status = case when p_approve then 'approved' else 'denied' end, member_id = p_member
  where user_code_hash = p_user_code_hash and status = 'pending' and expires_at > now();
  if found then
    return true;
  end if;
  insert into access.oauth_code_attempts (member_id) values (p_member);
  return false;
end;
$$;

-- The token endpoint's device_code grant: pending, slow_down, expired, denied,
-- approved (the sign-in starts and the device code is used up) or invalid.
create function public.oauth_poll_device(
  p_device_code_hash text, p_client_id text, p_resource text, p_access_hash text, p_refresh_hash text)
returns table (status text, member_id uuid, expires_in integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  device access.oauth_device_codes;
begin
  select * into device from access.oauth_device_codes d
  where d.device_code_hash = p_device_code_hash for update;
  if device.device_code_hash is null or device.client_id <> p_client_id
     or not access.oauth_same_resource(device.resource, p_resource) then
    status := 'invalid';
  elsif device.expires_at < now() then
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    status := 'expired';
  -- A second's slack for the network; faster than that, the interval grows.
  elsif device.polled_at is not null
        and now() - device.polled_at < make_interval(secs => device.poll_interval - 1) then
    update access.oauth_device_codes d
    set poll_interval = least(d.poll_interval + 5, 60), polled_at = now()
    where d.device_code_hash = p_device_code_hash;
    status := 'slow_down';
  elsif device.status = 'pending' then
    update access.oauth_device_codes d set polled_at = now()
    where d.device_code_hash = p_device_code_hash;
    status := 'pending';
  elsif device.status = 'denied' then
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    status := 'denied';
  elsif public.member_access_level(device.member_id) is null then
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    status := 'denied';
  else
    delete from access.oauth_device_codes d where d.device_code_hash = p_device_code_hash;
    perform access.oauth_issue(device.client_id, device.member_id, device.device_name,
                               coalesce(device.resource, p_resource), p_access_hash, p_refresh_hash);
    status := 'approved';
    member_id := device.member_id;
    expires_in := extract(epoch from access.oauth_lifetime('access'))::integer;
  end if;
  return next;
end;
$$;

-- The token endpoint's refresh_token grant. The old refresh token is used up and
-- a new pair is issued; one presented again after the grace revokes the sign-in.
create function public.oauth_refresh(
  p_refresh_hash text, p_client_id text, p_resource text, p_access_hash text, p_new_refresh_hash text)
returns table (member_id uuid, expires_in integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  token access.oauth_tokens;
  sign_in access.oauth_grants;
begin
  select * into token from access.oauth_tokens t
  where t.token_hash = p_refresh_hash and t.kind = 'refresh' for update;
  if token.token_hash is null then
    return;
  end if;
  select * into sign_in from access.oauth_grants g where g.id = token.grant_id for update;
  if sign_in.revoked_at is not null or sign_in.client_id <> p_client_id
     or not access.oauth_same_resource(sign_in.resource, p_resource)
     or token.expires_at < now() then
    return;
  end if;
  if token.used_at is not null and token.used_at < now() - access.oauth_reuse_grace() then
    update access.oauth_grants g set revoked_at = now() where g.id = sign_in.id;
    delete from access.oauth_tokens t where t.grant_id = sign_in.id;
    return;
  end if;
  if public.member_access_level(sign_in.member_id) is null then
    return;
  end if;
  update access.oauth_tokens t set used_at = coalesce(t.used_at, now())
  where t.token_hash = p_refresh_hash;
  update access.oauth_grants g set refreshed_at = now() where g.id = sign_in.id;
  insert into access.oauth_tokens (token_hash, grant_id, kind, expires_at) values
    (p_access_hash, sign_in.id, 'access', now() + access.oauth_lifetime('access')),
    (p_new_refresh_hash, sign_in.id, 'refresh', now() + access.oauth_lifetime('refresh'));
  member_id := sign_in.member_id;
  expires_in := extract(epoch from access.oauth_lifetime('access'))::integer;
  return next;
end;
$$;

-- Who an access token acts for, and the resource it was issued for, for the
-- gateway: no row for a token that is unknown, expired or revoked, or whose
-- member has no access level.
create function public.oauth_token_actor(p_access_hash text)
returns table (member_id uuid, name text, generation text, level text, resource text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.name, gen.name, public.member_access_level(m.id), g.resource
  from access.oauth_tokens t
  join access.oauth_grants g on g.id = t.grant_id
  join public.members m on m.id = g.member_id
  join public.generations gen on gen.id = m.generation_id
  where t.token_hash = p_access_hash
    and t.kind = 'access'
    and t.expires_at > now()
    and g.revoked_at is null
    and public.member_access_level(m.id) is not null
$$;

-- Token revocation (RFC 7009): an access or refresh token ends its whole sign-in.
create function public.oauth_revoke(p_token_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sign_in uuid;
begin
  select t.grant_id into sign_in from access.oauth_tokens t where t.token_hash = p_token_hash;
  if sign_in is not null then
    update access.oauth_grants g set revoked_at = now() where g.id = sign_in;
    delete from access.oauth_tokens t where t.grant_id = sign_in;
  end if;
end;
$$;

revoke all on function
  public.oauth_client(text),
  public.oauth_register_client(text, text, text[]),
  public.oauth_create_code(text, text, uuid, text, text, text),
  public.oauth_exchange_code(text, text, text, text, text, text, text),
  public.oauth_start_device(text, text, text, text, text),
  public.oauth_device_show(uuid, text),
  public.oauth_device_decide(uuid, text, boolean),
  public.oauth_poll_device(text, text, text, text, text),
  public.oauth_refresh(text, text, text, text, text),
  public.oauth_token_actor(text),
  public.oauth_revoke(text)
from public, anon, authenticated;

grant execute on function
  public.oauth_client(text),
  public.oauth_register_client(text, text, text[]),
  public.oauth_create_code(text, text, uuid, text, text, text),
  public.oauth_exchange_code(text, text, text, text, text, text, text),
  public.oauth_start_device(text, text, text, text, text),
  public.oauth_device_show(uuid, text),
  public.oauth_device_decide(uuid, text, boolean),
  public.oauth_poll_device(text, text, text, text, text),
  public.oauth_refresh(text, text, text, text, text),
  public.oauth_token_actor(text),
  public.oauth_revoke(text)
to service_role;

-- ---------------------------------------------------------------------------
-- For the gateway's catalog: which of the given capabilities the actor holds now,
-- by ops.actor_can, so the rule is never written a second time.

create function ops.actor_allowed(p_actor uuid, p_args jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  args jsonb := ops.args(p_args, 'capabilities');
begin
  if jsonb_typeof(coalesce(args -> 'capabilities', '[]'::jsonb)) <> 'array' then
    perform ops.fail('OPS_INVALID_ARGS', 'capabilities에는 문자열 배열을 넣어 주세요.');
  end if;
  return coalesce((
    select jsonb_object_agg(capability, ops.actor_can(p_actor, capability))
    from jsonb_array_elements_text(coalesce(args -> 'capabilities', '[]'::jsonb)) as capability
  ), '{}'::jsonb);
end;
$$;

revoke all on function ops.actor_allowed(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function ops.actor_allowed(uuid, jsonb) to aiku_agent;
