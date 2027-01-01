-- signups.list, signups.approve and signups.reject (20261231000020_signups.sql).
-- Run with `pnpm db:test`. One transaction, rolled back, with made-up members in
-- a made-up generation (99기).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(30);

delete from public.member_signup_requests where true;
insert into public.generations (name) values ('99기');
insert into public.members (id, generation_id, name, grade)
select x.id::uuid, g.id, x.name, 'junior'
from (values ('00000000-0000-4000-8000-0000000000f1', '테스트임원'),
             ('00000000-0000-4000-8000-0000000000f2', '테스트회원'),
             ('00000000-0000-4000-8000-0000000000f3', '테스트기술')) as x (id, name)
cross join public.generations g where g.name = '99기';
insert into public.member_positions (member_id, generation_number, title)
select x.id::uuid, g.number, x.title
from (values ('00000000-0000-4000-8000-0000000000f1', '회장'),
             ('00000000-0000-4000-8000-0000000000f3', '기술학술부장')) as x (id, title)
cross join public.generations g where g.name = '99기';
-- The right that goes with each position, which the position alone does not give.
insert into public.member_access (member_id, generation_number, level)
select distinct on (p.member_id, g.number) p.member_id, g.number, ops.title_level(p.title)
from public.member_positions p join public.generations g on g.number = p.generation_number
where g.number >= 90 and ops.title_level(p.title) is not null
order by p.member_id, g.number, ops.title_level(p.title);
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'someone@example.com'),
  ('00000000-0000-4000-8000-0000000000a2', 'testid@id.aiku-page.vercel.app'),
  ('00000000-0000-4000-8000-0000000000a3', 'other@example.com');
insert into public.member_signup_requests (user_id, email, name, generation_id)
select x.id::uuid, x.email, x.name, g.id
from (values ('00000000-0000-4000-8000-0000000000a1', 'someone@example.com', '테스트회원'),
             ('00000000-0000-4000-8000-0000000000a2', 'testid@id.aiku-page.vercel.app', '테스트없음'),
             ('00000000-0000-4000-8000-0000000000a3', 'other@example.com', '테스트없음')) as x (id, email, name)
cross join public.generations g where g.name = '99기';

create function pg_temp.f1() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000000f1'::uuid $$;

select throws_ok($$ select ops.signups_list('00000000-0000-4000-8000-0000000000f2', '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'a member may not see who asked to join');
select throws_ok($$ select ops.signups_list('00000000-0000-4000-8000-0000000000f3', '{}') $$,
  '42501', 'OPS_FORBIDDEN', 'nor may the tech officer');
select throws_ok($$ select ops.signups_approve('00000000-0000-4000-8000-0000000000f3', '{"request":"테스트회원"}') $$,
  '42501', 'OPS_FORBIDDEN', 'nor approve one');

select is((ops.signups_list(pg_temp.f1(), '{}') ->> 'count')::integer, 3, 'the president sees every request');
select is((select jsonb_agg((c -> 'same_generation') || (c -> 'accounts'))
           from jsonb_array_elements(ops.signups_list(pg_temp.f1(), '{}') -> 'requests') r,
                jsonb_array_elements(r -> 'candidates') c where r ->> 'name' = '테스트회원'),
  '[[true, 0]]'::jsonb, 'with the roster members of that name');
select is((select r -> 'login_id' || (r -> 'email')
           from jsonb_array_elements(ops.signups_list(pg_temp.f1(), '{}') -> 'requests') r
           where r ->> 'id' = '00000000-0000-4000-8000-0000000000a2'),
  '["testid", null]'::jsonb, 'an AIKU ID is shown as the ID, not its made-up address');

select throws_ok($$ select ops.signups_approve(pg_temp.f1(), '{"request":"테스트없음"}') $$,
  null, 'OPS_AMBIGUOUS', 'two requests under one name are told apart by id');
select throws_ok($$ select ops.signups_approve(pg_temp.f1(), '{"request":"00000000-0000-4000-8000-0000000000a3"}') $$,
  '22023', 'OPS_INVALID_ARGS', 'without a match on the roster the member must be named');
select throws_ok($$ select ops.signups_approve(pg_temp.f1(), '{"request":"테스트회원","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run answers with its plan');
select ok(set_config('test.batch',
    ops.signups_approve(pg_temp.f1(), '{"request":"테스트회원"}') ->> 'batch', true) is not null,
  'approving is one batch');
select is((select member_id from public.member_accounts where user_id = '00000000-0000-4000-8000-0000000000a1'),
  '00000000-0000-4000-8000-0000000000f2'::uuid, 'and links the account to the member');
select lives_ok($$ select ops.history_undo(pg_temp.f1(),
    jsonb_build_object('batch', current_setting('test.batch'))) $$, 'it can be undone');
select ok(exists (select 1 from public.member_signup_requests where name = '테스트회원')
  and not exists (select 1 from public.member_accounts where user_id = '00000000-0000-4000-8000-0000000000a1'),
  'then the request waits again');

-- Whoever may approve is not to come by more rights, or another's login, that way.
insert into public.members (id, generation_id, name, grade)
select '00000000-0000-4000-8000-0000000000f4', id, '테스트루트', 'junior' from public.generations where name = '99기';
delete from access.roots where true;
insert into access.roots (member_id) values ('00000000-0000-4000-8000-0000000000f4');
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a4', 'fourth@example.com'), ('00000000-0000-4000-8000-0000000000a5', 'fifth@example.com');
insert into public.member_signup_requests (user_id, email, name, generation_id)
select x.id::uuid, x.email, x.name, g.id
from (values ('00000000-0000-4000-8000-0000000000a4', 'fourth@example.com', '테스트별명'),
             ('00000000-0000-4000-8000-0000000000a5', 'fifth@example.com', '테스트루트')) as x (id, email, name)
left join public.generations g on g.name = '99기' and x.name = '테스트루트';

select throws_ok($$ select ops.signups_approve(pg_temp.f1(), '{"request":"테스트별명","member":"테스트루트"}') $$,
  '42501', 'OPS_FORBIDDEN', 'a login is not linked to the root by anyone else');
select throws_ok($$ select ops.signups_approve(pg_temp.f1(), '{"request":"테스트루트"}') $$,
  '42501', 'OPS_FORBIDDEN', 'whatever name it asks under');
select is(ops.signups_approve('00000000-0000-4000-8000-0000000000f4', '{"request":"테스트루트"}') -> 'warnings', null,
  'the root links their own, and a request that fits is not warned about');
insert into public.member_accounts (user_id, member_id)
values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000f2');
create temp table other as
  select ops.signups_approve(pg_temp.f1(), '{"request":"테스트별명","member":"테스트회원"}') as answer;
select is((select answer -> 'warnings' from other),
  '["테스트회원: 가입 요청(존재하지 않는 기수 테스트별명)과 명단(99기 테스트회원)의 이름이나 기수가 다릅니다.",
    "테스트회원: 연결된 로그인 계정이 이미 있습니다. 본인의 요청인지 확인해 주세요."]'::jsonb,
  'one that does not, or a second login, is');

-- Undone, the login ends with what it had opened.
insert into access.oauth_grants (id, client_id, member_id) values
  ('00000000-0000-4000-8000-0000000000b1', 'aiku-cli', '00000000-0000-4000-8000-0000000000f2');
do $$ begin perform ops.history_undo(pg_temp.f1(), jsonb_build_object('batch', (select answer ->> 'batch' from other))); end $$;
select is_empty($$ select 1 from public.member_accounts where user_id = '00000000-0000-4000-8000-0000000000a4' $$,
  'undoing it takes the login from the member');
select ok((select revoked_at is not null from access.oauth_grants where id = '00000000-0000-4000-8000-0000000000b1'),
  'and ends the member''s sign-ins of the command');
select ok(exists (select 1 from public.member_signup_requests where name = '테스트별명'), 'the request waits again');

-- A login that is gone by then.
create temp table gone as
  select ops.signups_approve(pg_temp.f1(), '{"request":"테스트별명","member":"테스트회원"}') as answer;
delete from auth.users where id = '00000000-0000-4000-8000-0000000000a4';
create function pg_temp.undo_approval() returns text language plpgsql as $$
declare detail text;
begin
  perform ops.history_undo(pg_temp.f1(), jsonb_build_object('batch', (select answer ->> 'batch' from gone)));
  return null;
exception when others then
  get stacked diagnostics detail = pg_exception_detail;
  return sqlstate || ' ' || detail;
end;
$$;
select is(pg_temp.undo_approval(), '22023 가입 요청의 로그인 계정이 이후 삭제되어 되돌릴 수 없습니다.',
  'an approval whose login was deleted since is not undone, and says why');

-- An AIKU ID a member signs in with by now is not deleted with a request left of it.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000a6', 'linked@id.aiku-page.vercel.app');
insert into public.member_signup_requests (user_id, email, name)
values ('00000000-0000-4000-8000-0000000000a6', 'linked@id.aiku-page.vercel.app', '테스트연결');
insert into public.member_accounts (user_id, member_id)
values ('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-0000000000f2');
create temp table refused as select ops.signups_reject(pg_temp.f1(), '{"request":"테스트연결"}') as answer;
select is((select answer ->> 'login_removed' from refused), 'false', 'rejecting a request of a login in use says the login stays');
select ok(exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000a6'), 'and it does');
select lives_ok($$ select ops.history_undo(pg_temp.f1(), jsonb_build_object('batch',
    (select id from public.admin_change_batches where summary = 'signups.reject: 테스트연결'))) $$, 'so that can be undone');

select throws_ok($$ select ops.signups_reject(pg_temp.f1(),
    '{"request":"00000000-0000-4000-8000-0000000000a2","dry_run":true}') $$,
  'AK001', 'OPS_DRY_RUN', 'a dry run of a rejection answers with its plan');
select is(ops.signups_reject(pg_temp.f1(), '{"request":"00000000-0000-4000-8000-0000000000a2"}')
    - 'tables' - 'rows_changed' - 'request', '{"dry_run": false, "login_removed": true}'::jsonb,
  'rejecting an AIKU ID says its login went too, and offers no batch');
select is_empty($$ select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000a2' $$, 'which frees the ID');
create function pg_temp.undo_rejection() returns text language plpgsql as $$
declare
  detail text;
begin
  perform ops.history_undo(pg_temp.f1(), jsonb_build_object('batch',
    (select id from public.admin_change_batches where summary = 'signups.reject: 테스트없음' order by created_at desc limit 1)));
  return null;
exception when others then
  get stacked diagnostics detail = pg_exception_detail;
  return sqlstate || ' ' || detail;
end;
$$;
select is(pg_temp.undo_rejection(),
  '22023 AIKU ID 가입 요청을 거절한 변경은 로그인 계정이 함께 삭제되어 되돌릴 수 없습니다.',
  'so undoing the rejection is refused, and says why');
select ok(ops.signups_reject(pg_temp.f1(), '{"request":"00000000-0000-4000-8000-0000000000a3"}') ->> 'login_removed' = 'false'
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000a3'),
  'a Google or GitHub login is kept, for it may be used to ask again');
delete from public.admin_change_batches where summary = 'signups.reject: 테스트없음'
  and id in (select batch_id from public.admin_change_log where old_row ->> 'email' like '%@id.aiku-page.vercel.app');
select is(pg_temp.undo_rejection(), null, 'so that rejection can be undone');

select * from finish();
rollback;
