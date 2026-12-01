-- Tenant isolation and licence rules of the Konto. Run after supabase_stub.sql and the migrations:
--   npm run test:db   (needs a disposable Postgres in TEST_DATABASE_URL)
-- Every check raises an exception on failure, so psql -v ON_ERROR_STOP=1 fails the run.
\set QUIET on
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'anna@alpha.example'),
  ('00000000-0000-0000-0000-00000000000b', 'bert@beta.example'),
  ('00000000-0000-0000-0000-00000000000c', 'clara@alpha.example'),
  ('00000000-0000-0000-0000-0000000000ff', 'admin@parto.example');
insert into public.platform_admins values ('00000000-0000-0000-0000-0000000000ff');

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
  execute 'set role authenticated';
end $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; end $$;

-- Anna and Bert each ask for a company
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table t_ids (k text primary key, id uuid);
grant all on t_ids to authenticated;
insert into t_ids values ('alpha', public.request_org('Alpha GmbH'));
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into t_ids values ('beta', public.request_org('Beta AG'));
reset role;

-- pending companies have no licences, and their admin cannot invite yet
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.my_apps() where licensed) = 0, 'pending org has no licensed apps');
do $$ begin
  perform public.invite_member((select id from t_ids where k = 'alpha'), 'clara@alpha.example', 'member');
  raise exception 'FAILED: invite allowed for a pending org';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
-- nobody but Parto may approve
do $$ begin
  perform public.platform_approve_org((select id from t_ids where k = 'alpha'), array['projects']);
  raise exception 'FAILED: member could approve own org';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
reset role;

-- Parto approves both: Alpha gets Projects + Payload (max 2 users), Beta gets Punchout
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ff');
select public.platform_approve_org((select id from t_ids where k = 'alpha'), array['projects', 'payload']);
select public.platform_approve_org((select id from t_ids where k = 'beta'), array['punchout']);
update public.org_apps set max_users = 2 where org_id = (select id from t_ids where k = 'alpha');
reset role;

-- Anna sees exactly her licences, nothing of Beta
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select array_agg(key order by key) from public.my_apps() where licensed) = array['payload', 'projects'],
                     'anna sees projects + payload');
select pg_temp.check((select count(*) from public.orgs) = 1, 'anna sees only her org');
select pg_temp.check((select count(*) from public.org_apps where org_id = (select id from t_ids where k = 'beta')) = 0,
                     'anna cannot read beta licences');
select pg_temp.check((select count(*) from public.org_members where org_id = (select id from t_ids where k = 'beta')) = 0,
                     'anna cannot read beta members');
-- TRUNCATE ignores RLS: the API roles must not have it
do $$ begin
  truncate public.orgs cascade;
  raise exception 'FAILED: member truncated orgs';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
-- a member cannot grant itself a licence
do $$ begin
  insert into public.org_apps (org_id, app_key) values ((select id from t_ids where k = 'alpha'), 'plugins');
  raise exception 'FAILED: member inserted a licence';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
-- a member cannot add itself to another company
do $$ begin
  insert into public.org_members (org_id, user_id) values ((select id from t_ids where k = 'beta'), '00000000-0000-0000-0000-00000000000a');
  raise exception 'FAILED: member joined another org';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
-- Anna cannot invite into Beta
do $$ begin
  perform public.invite_member((select id from t_ids where k = 'beta'), 'x@alpha.example', 'member');
  raise exception 'FAILED: invited into a foreign org';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;

-- Anna invites Clara; the limit of 2 users is then reached
create temp table t_tok (t text);
insert into t_tok select public.invite_member((select id from t_ids where k = 'alpha'), 'Clara@Alpha.example', 'member');
do $$ begin
  perform public.invite_member((select id from t_ids where k = 'alpha'), 'dora@alpha.example', 'member');
  raise exception 'FAILED: user limit not enforced';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
-- the token hash is not readable
do $$ begin
  perform token_hash from public.invitations;
  raise exception 'FAILED: token_hash readable';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Bert cannot use Clara's invitation, Clara can
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.accept_invite((select t from t_tok));
  raise exception 'FAILED: invitation accepted by another e-mail';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.accept_invite((select t from t_tok));
select pg_temp.check((select array_agg(key order by key) from public.my_apps() where licensed) = array['payload', 'projects'],
                     'clara sees alpha licences after accepting');
-- the token works only once
do $$ begin
  perform public.accept_invite((select t from t_tok));
  raise exception 'FAILED: invitation used twice';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
end $$;
reset role;

-- suspending a company hides its licences at once
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ff');
select public.platform_suspend_org((select id from t_ids where k = 'alpha'), true);
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.my_apps() where licensed) = 0, 'suspended org has no licensed apps');
select pg_temp.check((select count(*) from public.orgs) = 0, 'suspended org not readable by members');
reset role;

-- anonymous callers get nothing
set role anon;
do $$ begin
  perform public.my_apps();
  raise exception 'FAILED: anon may call my_apps';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform count(*) from public.apps;
  raise exception 'FAILED: anon may read apps';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'isolation_test: all checks passed'
