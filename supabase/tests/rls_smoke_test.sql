-- RLS / trigger smoke test. Creates throwaway users, asserts the security model,
-- then raises an exception so EVERYTHING is rolled back. Success looks like:
--   ERROR: ALL TESTS PASSED (rolled back)
-- Run in the Supabase SQL editor (as postgres) on a FRESH, EMPTY project only: it asserts
-- exact record counts and that the first control_no is 1281. Sequences are not transactional,
-- so after a run reset it:  select setval('public.epcr_control_no_seq', 1281, false);
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); d uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  rid text; cno int; n int;
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
    (a, 'a@test.local', '{"provisioned":true,"role":"Administrator"}', '{"name":"Admin A"}'),
    (b, 'b@test.local', '{"provisioned":true}', '{"name":"Resp B"}'),
    (d, 'd@test.local', '{"provisioned":true}', '{"name":"Resp D"}'),
    (c, 'c@test.local', '{}', '{"name":"Self C","role":"Administrator"}');
  assert (select status from public.profiles where id = c) = 'Inactive', 'self-signup must be Inactive';
  assert (select role from public.profiles where id = c) = 'User', 'user_metadata role must be ignored';
  assert (select role from public.profiles where id = a) = 'Administrator', 'provisioned admin';

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.records (id, control_no, owner_id, date, barangay, category, name, status)
    values ('SP-FAKE-1', 9999, a, current_date, 'San Roque', 'Road Crash', 'Patient One', 'Draft')
    returning id, control_no into rid, cno;
  assert rid = 'SP-' || extract(year from (now() at time zone 'Asia/Manila'))::int || '-' || cno, 'id must be server assigned: ' || rid;
  assert cno = 1281, 'first control no is 1281, got ' || cno;
  assert (select owner_id from public.records where id = rid) = b, 'owner must be forced to caller';

  begin
    insert into public.records (date, barangay, category, name, status) values (current_date, 'x', 'Other', 'y', 'Archived');
    raise exception 'archived insert should fail';
  exception when others then assert sqlerrm like 'New records must be%', 'unexpected: ' || sqlerrm; end;

  update public.records set status = 'Submitted', control_no = 1, owner_id = a where id = rid;
  assert (select control_no from public.records where id = rid) = cno, 'control_no immutable';
  assert (select owner_id from public.records where id = rid) = b, 'owner_id immutable';
  begin
    update public.records set status = 'Draft' where id = rid;
    raise exception 'submitted->draft should fail';
  exception when others then assert sqlerrm like 'A submitted record cannot%', 'unexpected: ' || sqlerrm; end;

  update public.records set status = 'Archived' where id = rid;
  begin
    update public.records set name = 'Tampered' where id = rid;
    raise exception 'archived edit should fail';
  exception when others then assert sqlerrm like 'Archived records are read-only%', 'unexpected: ' || sqlerrm; end;
  update public.records set status = 'Submitted' where id = rid;

  begin
    update public.profiles set role = 'Administrator' where id = b;
    raise exception 'role escalation should fail';
  exception when insufficient_privilege then null; end;
  -- only administrators may delete; a responder cannot even delete their own record
  delete from public.records where id = rid;
  get diagnostics n = row_count;
  assert n = 0, 'responder must not delete records';
  assert exists (select 1 from public.records where id = rid), 'record must survive a responder delete attempt';
  assert (select count(*) from public.audit_events) = 0, 'responder must not read audit';
  assert (select count(*) from public.profiles) = 1, 'responder sees only own profile';
  update public.profiles set last_login_at = '2000-01-01' where id = b;
  assert (select last_login_at from public.profiles where id = b) > now() - interval '1 minute', 'login time must be server-set';
  assert (select (public.report_stats('Monthly') -> 'totals' ->> 'all')::int) = 1, 'B report counts own record';

  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.records) = 0, 'D must not see B record';
  update public.records set name = 'hijack' where id = rid;
  get diagnostics n = row_count;
  assert n = 0, 'D must not update B record';

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.records) = 0, 'inactive sees nothing';
  begin
    insert into public.records (date, barangay, category, name) values (current_date, 'x', 'Other', 'y');
    raise exception 'inactive insert should fail';
  exception when others then assert sqlerrm like '%row-level security%', 'unexpected: ' || sqlerrm; end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.records) = 1, 'admin sees B record';
  assert (select count(*) from public.profiles) = 4, 'admin sees all profiles';
  update public.records set remarks = 'admin note' where id = rid;
  assert (select last_edited_by from public.records where id = rid) = 'Admin A', 'last_edited_by is trusted';
  assert (select count(*) from public.audit_events where detail like rid || '%') >= 4, 'record audit rows exist';
  assert exists (select 1 from public.audit_events where action = 'Sign in' and actor = 'Resp B'), 'sign-in audited';
  assert exists (select 1 from public.audit_events where action = 'Record archived'), 'archive audited';

  delete from public.records where id = rid;
  get diagnostics n = row_count;
  assert n = 1, 'admin must be able to delete';
  assert exists (select 1 from public.audit_events where action = 'Record deleted' and actor = 'Admin A' and detail = rid || ' (Submitted)'), 'deletion audited';

  execute 'set local role anon';
  begin
    perform 1 from public.records;
    raise exception 'anon select should fail';
  exception when insufficient_privilege then null; end;

  execute 'reset role';
  raise exception 'ALL TESTS PASSED (rolled back)';
end
$test$;
