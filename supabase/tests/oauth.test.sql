-- Sign-in for the aiku command and MCP clients (20261221000040_oauth.sql): who
-- can reach the OAuth tables and functions, and how codes and tokens behave.
-- Run with `pnpm db:test`. One transaction, rolled back; the fixtures are
-- made-up people in made-up generations (98기, 99기), never real members.
-- now() is fixed inside a transaction, so time passing is written as rows
-- moved into the past.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(73);

-- What the site's server would send: lower-case hex SHA-256 of a random string.
create function pg_temp.h(p text) returns text language sql immutable
as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

insert into public.generations (name) values ('98기'), ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, 'junior'
from (values
  ('00000000-0000-4000-8000-0000000000c1', '테스트연결'),
  ('00000000-0000-4000-8000-0000000000c2', '테스트추측')
) as x (id, name)
cross join public.generations g where g.name = '99기';

-- ---------------------------------------------------------------------------
-- Who may reach what.

select is_empty($$
  select c.relname || ' ' || r.rolname
  from pg_class c
  cross join (values ('anon'), ('authenticated'), ('service_role'), ('aiku_agent')) as r (rolname)
  where c.relnamespace = 'access'::regnamespace and c.relkind = 'r'
    and (has_table_privilege(r.rolname, c.oid, 'SELECT')
      or has_table_privilege(r.rolname, c.oid, 'INSERT')
      or has_table_privilege(r.rolname, c.oid, 'UPDATE')
      or has_table_privilege(r.rolname, c.oid, 'DELETE'))
$$, 'no API role and not aiku_agent can touch a table in access');

select set_eq($$
  select p.proname::text from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname like 'oauth\_%'
    and has_function_privilege('service_role', p.oid, 'EXECUTE')
$$, array['oauth_client', 'oauth_register_client', 'oauth_create_code', 'oauth_exchange_code',
          'oauth_start_device', 'oauth_device_show', 'oauth_device_decide', 'oauth_poll_device',
          'oauth_refresh', 'oauth_token_actor', 'oauth_revoke'],
  'the site''s server executes the sign-in functions');

select is_empty($$
  select p.proname || ' ' || r.rolname from pg_proc p
  cross join (values ('public'), ('anon'), ('authenticated'), ('aiku_agent')) as r (rolname)
  where p.pronamespace = 'public'::regnamespace and p.proname like 'oauth\_%'
    and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
$$, 'nobody else executes them');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname like 'oauth\_%'
    and not (p.prosecdef and coalesce('search_path=""' = any (p.proconfig), false))
$$, 'every sign-in function is security definer with an empty search_path');

select is_empty($$
  select p.proname || ' ' || r.rolname from pg_proc p
  cross join (values ('public'), ('anon'), ('authenticated'), ('service_role'), ('aiku_agent')) as r (rolname)
  where p.pronamespace = 'access'::regnamespace
    and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
$$, 'the helpers in access are executable by nobody');

select is((select device from public.oauth_client('aiku-cli')), true,
  'aiku-cli is registered and may use the device grant');

-- ---------------------------------------------------------------------------
-- Authorization code + PKCE.

select throws_ok($$ select public.oauth_create_code(pg_temp.h('code-x'), 'aiku-cli', gen_random_uuid(),
                      'http://127.0.0.1:5000/callback', repeat('a', 43), null) $$,
  '42501', 'OAUTH_NOT_A_MEMBER', 'only a roster member can approve a client');

select lives_ok($$ select public.oauth_create_code(pg_temp.h('code-1'), 'aiku-cli',
                     '00000000-0000-4000-8000-0000000000c1', 'http://127.0.0.1:5000/callback', repeat('a', 43), null) $$,
  'a member approves a client');
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-1'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('b', 43), null, pg_temp.h('a-0'), pg_temp.h('r-0')) $$,
  'a wrong verifier gets nothing');
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-1'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('a', 43), null, pg_temp.h('a-0'), pg_temp.h('r-0')) $$,
  'and uses the code up');

select public.oauth_create_code(pg_temp.h('code-2'), 'aiku-cli', '00000000-0000-4000-8000-0000000000c1',
  'http://127.0.0.1:5000/callback', repeat('a', 43), null);
select results_eq($$ select member_id, expires_in from public.oauth_exchange_code(pg_temp.h('code-2'), 'aiku-cli',
                      'http://127.0.0.1:5000/callback', repeat('a', 43), null, pg_temp.h('a-1'), pg_temp.h('r-1')) $$,
  $$ values ('00000000-0000-4000-8000-0000000000c1'::uuid, 3600) $$,
  'the right verifier starts a sign-in with a token for an hour');
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-2'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('a', 43), null, pg_temp.h('a-2'), pg_temp.h('r-2')) $$,
  'a code works once');
select results_eq($$ select member_id, name, generation, level from public.oauth_token_actor(pg_temp.h('a-1')) $$,
  $$ values ('00000000-0000-4000-8000-0000000000c1'::uuid, '테스트연결', '99기', 'general') $$,
  'the access token acts for the member who approved');
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('r-1')) $$,
  'a refresh token is not an access token');

-- 외부 opens the public site only, so it connects nothing and ends what was connected.
do $$ begin perform public.oauth_create_code(pg_temp.h('code-0'), 'aiku-cli', '00000000-0000-4000-8000-0000000000c1',
  'http://127.0.0.1:5000/callback', repeat('a', 43), null); end $$;
update public.member_access set level = 'external' where member_id = '00000000-0000-4000-8000-0000000000c1';
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('a-1')) $$,
  'a token stops working once its member has the 외부 right');
select throws_ok($$ select public.oauth_create_code(pg_temp.h('code-e'), 'aiku-cli',
                      '00000000-0000-4000-8000-0000000000c1', 'http://127.0.0.1:5000/callback', repeat('a', 43), null) $$,
  '42501', 'OAUTH_NOT_A_MEMBER', 'who can approve no client');
select throws_ok($$ select * from public.oauth_device_show('00000000-0000-4000-8000-0000000000c1', pg_temp.h('none')) $$,
  '42501', 'OAUTH_NOT_A_MEMBER', 'nor see a device that waits');
select throws_ok($$ select * from public.oauth_device_decide('00000000-0000-4000-8000-0000000000c1', pg_temp.h('none'), true) $$,
  '42501', 'OAUTH_NOT_A_MEMBER', 'nor let it in');
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-0'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('a', 43), null, pg_temp.h('a-e'), pg_temp.h('r-e')) $$,
  'a code approved before that starts nothing');
update public.member_access set level = 'general' where member_id = '00000000-0000-4000-8000-0000000000c1';
select isnt_empty($$ select * from public.oauth_token_actor(pg_temp.h('a-1')) $$,
  'and the token works again with the 일반 right');
select ok((select count(*) = 0 from access.oauth_tokens where token_hash in ('a-1', 'r-1')),
  'tokens are stored only as hashes');

select public.oauth_create_code(pg_temp.h('code-3'), 'aiku-cli', '00000000-0000-4000-8000-0000000000c1',
  'http://127.0.0.1:5000/callback', repeat('a', 43), null);
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-3'), 'aiku-cli',
                     'http://127.0.0.1:6000/callback', repeat('a', 43), null, pg_temp.h('a-3'), pg_temp.h('r-3')) $$,
  'another redirect address gets nothing');

select public.oauth_create_code(pg_temp.h('code-4'), 'aiku-cli', '00000000-0000-4000-8000-0000000000c1',
  'http://127.0.0.1:5000/callback', repeat('a', 43), null);
update access.oauth_codes set expires_at = now() - interval '1 second' where code_hash = pg_temp.h('code-4');
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-4'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('a', 43), null, pg_temp.h('a-4'), pg_temp.h('r-4')) $$,
  'an expired code gets nothing');

-- A code for the MCP server (RFC 8707) is not exchanged for another resource.
select public.oauth_create_code(pg_temp.h('code-5'), 'aiku-cli', '00000000-0000-4000-8000-0000000000c1',
  'http://127.0.0.1:5000/callback', repeat('a', 43), 'https://mcp.example/mcp');
select is_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-5'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('a', 43), 'https://other.example', pg_temp.h('a-r'), pg_temp.h('r-r')) $$,
  'a code is not exchanged for another resource');
select public.oauth_create_code(pg_temp.h('code-6'), 'aiku-cli', '00000000-0000-4000-8000-0000000000c1',
  'http://127.0.0.1:5000/callback', repeat('a', 43), 'https://mcp.example/mcp');
select isnt_empty($$ select * from public.oauth_exchange_code(pg_temp.h('code-6'), 'aiku-cli',
                     'http://127.0.0.1:5000/callback', repeat('a', 43), null, pg_temp.h('a-r'), pg_temp.h('r-r')) $$,
  'leaving the resource out at the token endpoint keeps the one approved');
select is((select resource from public.oauth_token_actor(pg_temp.h('a-r'))), 'https://mcp.example/mcp',
  'and the token says which resource it is for');
select is_empty($$ select * from public.oauth_refresh(pg_temp.h('r-r'), 'aiku-cli', 'https://other.example', pg_temp.h('a-r2'), pg_temp.h('r-r2')) $$,
  'a refresh cannot move the sign-in to another resource');

-- ---------------------------------------------------------------------------
-- Dynamic registration.

select lives_ok($$ select public.oauth_register_client('mcp_test', ' 테스트 클라이언트 ',
                     array['https://client.example/callback']) $$, 'an MCP client registers itself');
select results_eq($$ select name, redirect_uris, device from public.oauth_client('mcp_test') $$,
  $$ values ('테스트 클라이언트', array['https://client.example/callback'], false) $$,
  'it is stored trimmed, without the device grant');
select is_empty($$ select * from public.oauth_start_device(pg_temp.h('d-x'), pg_temp.h('u-x'), 'mcp_test', null, null) $$,
  'a registered client cannot start a device sign-in');
select is_empty($$ select * from public.oauth_start_device(pg_temp.h('d-x'), pg_temp.h('u-x'), 'nobody', null, null) $$,
  'nor can an unknown client');
select lives_ok($$ select public.oauth_register_client('mcp_test_' || n, '테스트', '{}') from generate_series(1, 49) n $$,
  'fifty registrations in an hour are taken');
select throws_ok($$ select public.oauth_register_client('mcp_test_x', '테스트', '{}') $$,
  '54000', 'OAUTH_TOO_MANY', 'the fifty-first is refused');

-- ---------------------------------------------------------------------------
-- Device sign-in.

select results_eq($$ select expires_in, poll_interval from public.oauth_start_device(pg_temp.h('d-1'), pg_temp.h('u-1'),
                      'aiku-cli', '  테스트 노트북  ', null) $$,
  $$ values (600, 5) $$, 'the CLI starts a device sign-in for 10 minutes, polling every 5 s');
select throws_ok($$ select * from public.oauth_start_device(pg_temp.h('d-2'), pg_temp.h('u-1'), 'aiku-cli', null, null) $$,
  '23505', null, 'a user code in use is refused, so the server draws another');

select is((select status from public.oauth_poll_device(pg_temp.h('d-1'), 'aiku-cli', null, pg_temp.h('a-5'), pg_temp.h('r-5'))),
  'pending', 'before an answer the device is told to wait');
select is((select status from public.oauth_poll_device(pg_temp.h('d-1'), 'aiku-cli', null, pg_temp.h('a-5'), pg_temp.h('r-5'))),
  'slow_down', 'polling again at once is told to slow down');
select is((select poll_interval from access.oauth_device_codes where device_code_hash = pg_temp.h('d-1')), 10,
  'and its interval grows by 5 s');
update access.oauth_device_codes set polled_at = now() - interval '10 seconds' where device_code_hash = pg_temp.h('d-1');
select is((select status from public.oauth_poll_device(pg_temp.h('d-1'), 'aiku-cli', null, pg_temp.h('a-5'), pg_temp.h('r-5'))),
  'pending', 'polling at the new interval is fine');
select is((select status from public.oauth_poll_device(pg_temp.h('d-1'), 'mcp_test', null, pg_temp.h('a-5'), pg_temp.h('r-5'))),
  'invalid', 'another client cannot poll the device code');

select throws_ok($$ select * from public.oauth_device_show(gen_random_uuid(), pg_temp.h('u-1')) $$,
  '42501', 'OAUTH_NOT_A_MEMBER', 'someone not on the roster cannot look a code up');
select results_eq($$ select client_name, device_name from public.oauth_device_show('00000000-0000-4000-8000-0000000000c1', pg_temp.h('u-1')) $$,
  $$ values ('AIKU CLI', '테스트 노트북') $$, '/cli shows the client and the device for the typed code');
select is_empty($$ select * from public.oauth_device_show('00000000-0000-4000-8000-0000000000c2', pg_temp.h('u-wrong')) $$,
  'a wrong code shows nothing');
select is((select count(*)::integer from access.oauth_code_attempts where member_id = '00000000-0000-4000-8000-0000000000c2'),
  1, 'and counts as a guess');
select lives_ok($$ select public.oauth_device_show('00000000-0000-4000-8000-0000000000c2', pg_temp.h('u-wrong-' || n))
                   from generate_series(1, 9) n $$, 'ten wrong codes are answered');
select throws_ok($$ select * from public.oauth_device_show('00000000-0000-4000-8000-0000000000c2', pg_temp.h('u-1')) $$,
  '54000', 'OAUTH_TOO_MANY', 'after ten wrong codes in 10 minutes even the right one is refused');
select throws_ok($$ select public.oauth_device_decide('00000000-0000-4000-8000-0000000000c2', pg_temp.h('u-1'), true) $$,
  '54000', 'OAUTH_TOO_MANY', 'and so is an answer');

select is(public.oauth_device_decide('00000000-0000-4000-8000-0000000000c1', pg_temp.h('u-1'), true), true,
  'the member approves the device');
select is(public.oauth_device_decide('00000000-0000-4000-8000-0000000000c1', pg_temp.h('u-1'), false), false,
  'a code is answered once');
update access.oauth_device_codes set polled_at = now() - interval '20 seconds' where device_code_hash = pg_temp.h('d-1');
select results_eq($$ select status, member_id, expires_in from public.oauth_poll_device(pg_temp.h('d-1'), 'aiku-cli', null,
                      pg_temp.h('a-6'), pg_temp.h('r-6')) $$,
  $$ values ('approved', '00000000-0000-4000-8000-0000000000c1'::uuid, 3600) $$,
  'the next poll gets tokens for the member who approved');
select is((select status from public.oauth_poll_device(pg_temp.h('d-1'), 'aiku-cli', null, pg_temp.h('a-7'), pg_temp.h('r-7'))),
  'invalid', 'the device code is used up');
select is((select device_name from access.oauth_grants g join access.oauth_tokens t on t.grant_id = g.id
           where t.token_hash = pg_temp.h('a-6')), '테스트 노트북', 'the sign-in remembers the device');

select public.oauth_start_device(pg_temp.h('d-3'), pg_temp.h('u-3'), 'aiku-cli', null, null);
select public.oauth_device_decide('00000000-0000-4000-8000-0000000000c1', pg_temp.h('u-3'), false);
select is((select status from public.oauth_poll_device(pg_temp.h('d-3'), 'aiku-cli', null, pg_temp.h('a-8'), pg_temp.h('r-8'))),
  'denied', 'a refused device is told so');

select public.oauth_start_device(pg_temp.h('d-4'), pg_temp.h('u-4'), 'aiku-cli', null, null);
update access.oauth_device_codes set expires_at = now() - interval '1 second' where device_code_hash = pg_temp.h('d-4');
select is((select status from public.oauth_poll_device(pg_temp.h('d-4'), 'aiku-cli', null, pg_temp.h('a-9'), pg_temp.h('r-9'))),
  'expired', 'an unanswered device code expires');
select is_empty($$ select * from public.oauth_device_show('00000000-0000-4000-8000-0000000000c1', pg_temp.h('u-4')) $$,
  'and can no longer be looked up');

-- ---------------------------------------------------------------------------
-- Refresh, reuse and revocation.

select results_eq($$ select member_id from public.oauth_refresh(pg_temp.h('r-1'), 'aiku-cli', null, pg_temp.h('a-10'), pg_temp.h('r-10')) $$,
  $$ values ('00000000-0000-4000-8000-0000000000c1'::uuid) $$, 'a refresh token gives a new pair');
select isnt_empty($$ select * from public.oauth_token_actor(pg_temp.h('a-10')) $$, 'the new access token works');
select is_empty($$ select * from public.oauth_refresh(pg_temp.h('r-10'), 'mcp_test', null, pg_temp.h('a-11'), pg_temp.h('r-11')) $$,
  'another client cannot use the refresh token');
select isnt_empty($$ select * from public.oauth_refresh(pg_temp.h('r-1'), 'aiku-cli', null, pg_temp.h('a-12'), pg_temp.h('r-12')) $$,
  'the old refresh token, again within seconds, is a second process and gets a pair too');
update access.oauth_tokens set used_at = now() - interval '1 minute' where token_hash = pg_temp.h('r-1');
select is_empty($$ select * from public.oauth_refresh(pg_temp.h('r-1'), 'aiku-cli', null, pg_temp.h('a-13'), pg_temp.h('r-13')) $$,
  'later, the old refresh token is refused');
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('a-10')) $$,
  'and its reuse has ended the whole sign-in');
select is_empty($$ select * from public.oauth_refresh(pg_temp.h('r-12'), 'aiku-cli', null, pg_temp.h('a-14'), pg_temp.h('r-14')) $$,
  'with every refresh token in it');

update access.oauth_tokens set expires_at = now() - interval '1 second' where token_hash = pg_temp.h('a-6');
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('a-6')) $$, 'an expired access token acts for nobody');
select isnt_empty($$ select * from public.oauth_refresh(pg_temp.h('r-6'), 'aiku-cli', null, pg_temp.h('a-15'), pg_temp.h('r-15')) $$,
  'but its refresh token still renews the sign-in');
select public.oauth_revoke(pg_temp.h('a-15'));
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('a-15')) $$, 'a revoked access token acts for nobody');
select is_empty($$ select * from public.oauth_refresh(pg_temp.h('r-15'), 'aiku-cli', null, pg_temp.h('a-16'), pg_temp.h('r-16')) $$,
  'and revoking it ended its refresh token too');

-- ---------------------------------------------------------------------------
-- A login taken from a member ends what was opened with it (20261231000180_audit_fixes.sql).

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000d1', 'one@example.com'), ('00000000-0000-4000-8000-0000000000d2', 'two@example.com'),
  ('00000000-0000-4000-8000-0000000000d3', 'three@example.com');
insert into public.member_accounts (user_id, member_id) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c1'),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000c2');
-- What each member has open: a sign-in with its tokens, and a code not exchanged yet.
create function pg_temp.sign_in(p_member uuid, p_token text) returns void language sql as $$
  select access.oauth_issue('aiku-cli', p_member, null, null, pg_temp.h(p_token), pg_temp.h(p_token || '-refresh'));
  insert into access.oauth_codes (code_hash, client_id, member_id, redirect_uri, code_challenge, expires_at)
  values (pg_temp.h(p_token || '-code'), 'aiku-cli', p_member, 'http://127.0.0.1/cb', repeat('x', 43), now() + interval '5 minutes');
$$;
select pg_temp.sign_in('00000000-0000-4000-8000-0000000000c1', 'one'), pg_temp.sign_in('00000000-0000-4000-8000-0000000000c2', 'other');
select isnt_empty($$ select * from public.oauth_token_actor(pg_temp.h('one')) $$, 'a member with two logins is signed in');
delete from public.member_accounts where user_id = '00000000-0000-4000-8000-0000000000d2';
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('one')) $$, 'losing one of them ends the sign-in');
select is_empty($$ select * from public.oauth_refresh(pg_temp.h('one-refresh'), 'aiku-cli', null, pg_temp.h('a-20'), pg_temp.h('r-20')) $$,
  'which cannot be renewed');
select is_empty($$ select 1 from access.oauth_codes where member_id = '00000000-0000-4000-8000-0000000000c1' $$, 'nor a code used');
select isnt_empty($$ select * from public.oauth_token_actor(pg_temp.h('other')) $$, 'nobody else is signed out');
update public.member_accounts set member_id = '00000000-0000-4000-8000-0000000000c1' where user_id = '00000000-0000-4000-8000-0000000000d3';
select is_empty($$ select * from public.oauth_token_actor(pg_temp.h('other')) $$, 'a login given to another member ends its former one''s');
select is_empty($$ select r.rolname from (values ('anon'), ('authenticated'), ('service_role'), ('aiku_agent')) as r (rolname)
  where has_function_privilege(r.rolname, 'access.end_sign_ins()', 'EXECUTE') $$, 'and nobody calls that by themselves');

select * from finish();
rollback;
