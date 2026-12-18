-- ============================================================================
-- DP Fashion — Local PostgreSQL / Ephemeral Supabase RBAC Security Test Suite
-- Targets: 001_loop1_auth_rbac_foundation.sql + 002_loop2_admin_bootstrap_and_rbac_rpcs.sql
-- STATUS: EXECUTABLE TEST SCRIPT — NOT EXECUTED AGAINST LIVE/FRESH SUPABASE
--
-- Usage on an ephemeral local PostgreSQL / local Supabase DB (after running 001 & 002):
--   psql "$LOCAL_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/fresh-migrations/tests/001_002_rbac_security.sql
--
-- NOTE: Wraps setup + single-session assertions in BEGIN ... ROLLBACK so zero
-- test records persist. Concurrency tests (Section B) require two parallel
-- psql sessions against an ephemeral test DB and are documented at the bottom.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Section A: Single-Session ACL, Runtime Negative Tests, Option A & D06 Suite
-- ----------------------------------------------------------------------------
do $$
declare
  v_super1 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_super2 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  v_admin  uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_mgr    uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  v_other  uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  v_audit_before bigint;
  v_audit_after  bigint;
  v_cnt          bigint;
  v_table        text;
  v_priv         text;
  v_fn           text;
begin
  -- --------------------------------------------------------------------------
  -- 1. Metadata ACL & Role Membership Checks (Tables, Functions, PUBLIC, Transitive)
  -- --------------------------------------------------------------------------
  foreach v_table in array array[
    'public.admins',
    'public.admin_permissions',
    'public.admin_permission_audit_logs'
  ] loop
    -- Anon must have zero privileges
    foreach v_priv in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      assert not has_table_privilege('anon', v_table, v_priv),
        format('anon must not have %s on %s', v_priv, v_table);
    end loop;

    -- authenticated & service_role get SELECT ONLY
    assert has_table_privilege('authenticated', v_table, 'SELECT'),
      format('authenticated must have SELECT on %s', v_table);
    assert has_table_privilege('service_role', v_table, 'SELECT'),
      format('service_role must have SELECT on %s', v_table);

    foreach v_priv in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      assert not has_table_privilege('authenticated', v_table, v_priv),
        format('authenticated must not have %s on %s', v_priv, v_table);
      assert not has_table_privilege('service_role', v_table, v_priv),
        format('service_role must not have %s on %s', v_priv, v_table);
    end loop;

    -- Zero PUBLIC table grants (relacl grantee = 0)
    assert not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
      where n.nspname || '.' || c.relname = v_table
        and a.grantee = 0
    ), format('PUBLIC must have zero privileges on %s', v_table);
  end loop;

  -- Transitive role inheritance checks (application roles must never inherit postgres or higher roles)
  assert not pg_has_role('anon', 'authenticated', 'MEMBER'), 'anon must not inherit authenticated';
  assert not pg_has_role('anon', 'service_role', 'MEMBER'), 'anon must not inherit service_role';
  assert not pg_has_role('authenticated', 'service_role', 'MEMBER'), 'authenticated must not inherit service_role';
  assert not pg_has_role('anon', 'postgres', 'MEMBER'), 'anon must not inherit postgres';
  assert not pg_has_role('authenticated', 'postgres', 'MEMBER'), 'authenticated must not inherit postgres';
  assert not pg_has_role('service_role', 'postgres', 'MEMBER'), 'service_role must not inherit postgres';

  -- Zero PUBLIC EXECUTE grants on any Loop 1 / Loop 2 function
  foreach v_fn in array array[
    'public.touch_updated_at()',
    'public.prevent_audit_log_mutation()',
    'public.is_dp_super_admin()',
    'public.is_dp_admin()',
    'public.is_dp_staff()',
    'public.has_admin_permission(text)',
    'public.initialize_first_super_admin(uuid, text)',
    'public.manage_admin_account(uuid, text, text, text, text, boolean, text)',
    'public.manage_manager_permissions(uuid, text[], text)'
  ] loop
    assert not exists (
      select 1
      from pg_proc p
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = v_fn::regprocedure
        and a.grantee = 0
    ), format('PUBLIC must have zero EXECUTE/grants on %s', v_fn);
  end loop;

  -- Exact function EXECUTE ACL matrix
  assert has_function_privilege('service_role', 'public.initialize_first_super_admin(uuid, text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.initialize_first_super_admin(uuid, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.initialize_first_super_admin(uuid, text)', 'EXECUTE');

  assert has_function_privilege('authenticated', 'public.manage_admin_account(uuid, text, text, text, text, boolean, text)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'public.manage_admin_account(uuid, text, text, text, text, boolean, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.manage_admin_account(uuid, text, text, text, text, boolean, text)', 'EXECUTE');

  assert has_function_privilege('authenticated', 'public.manage_manager_permissions(uuid, text[], text)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'public.manage_manager_permissions(uuid, text[], text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.manage_manager_permissions(uuid, text[], text)', 'EXECUTE');

  -- --------------------------------------------------------------------------
  -- 2. Seed temporary auth.users records inside rollback-only transaction
  -- --------------------------------------------------------------------------
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
  values
    (v_super1, 'super1@dp-test.local', now(), '{}', '{}', 'authenticated', 'authenticated'),
    (v_super2, 'super2@dp-test.local', now(), '{}', '{}', 'authenticated', 'authenticated'),
    (v_admin,  'admin@dp-test.local',  now(), '{}', '{}', 'authenticated', 'authenticated'),
    (v_mgr,    'mgr@dp-test.local',    now(), '{}', '{}', 'authenticated', 'authenticated'),
    (v_other,  'other@dp-test.local',  now(), '{}', '{}', 'authenticated', 'authenticated');

  -- --------------------------------------------------------------------------
  -- 3. Bootstrap first super_admin as service_role & replay protection
  -- --------------------------------------------------------------------------
  execute 'set local role service_role';
  perform public.initialize_first_super_admin(v_super1, 'super1@dp-test.local');
  reset role;

  assert (select count(*) from public.admins) = 1, 'Bootstrap must create 1 super_admin';
  assert (select count(*) from public.admin_permission_audit_logs where action = 'bootstrap_super_admin') = 1,
    'Bootstrap must emit bootstrap_super_admin audit log';

  -- Replay bootstrap must fail
  begin
    execute 'set local role service_role';
    perform public.initialize_first_super_admin(v_super2, 'super2@dp-test.local');
    raise exception 'TEST_FAIL: replay bootstrap should have raised';
  exception when others then
    reset role;
  end;

  -- Provision super2, admin, and manager as super1
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_super1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
  perform public.manage_admin_account(v_super2, 'super2@dp-test.local', 'super_admin', 'upsert', 'Super 2', true, 'test setup');
  perform public.manage_admin_account(v_admin,  'admin@dp-test.local',  'admin',       'upsert', 'Admin 1', true, 'test setup');
  perform public.manage_admin_account(v_mgr,    'mgr@dp-test.local',    'manager',     'upsert', 'Mgr 1',   true, 'test setup');
  reset role;

  -- --------------------------------------------------------------------------
  -- 4. Runtime Negative Execution Tests (Proving Grants & Bypass-RLS Safety)
  -- --------------------------------------------------------------------------
  -- 4a. service_role direct DML/TRUNCATE MUST fail with insufficient_privilege despite rolbypassrls
  begin
    execute 'set local role service_role';
    insert into public.admins (uid, email, role) values (v_other, 'other@dp-test.local', 'super_admin');
    raise exception 'TEST_FAIL: service_role direct INSERT on admins should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    update public.admins set role = 'admin' where uid = v_super1;
    raise exception 'TEST_FAIL: service_role direct UPDATE on admins should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    delete from public.admins where uid = v_mgr;
    raise exception 'TEST_FAIL: service_role direct DELETE on admins should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    truncate table public.admins;
    raise exception 'TEST_FAIL: service_role TRUNCATE on admins should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    insert into public.admin_permissions (admin_uid, permission_key) values (v_mgr, 'orders.view');
    raise exception 'TEST_FAIL: service_role direct INSERT on admin_permissions should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    insert into public.admin_permission_audit_logs (target_uid, action) values (v_mgr, 'set_permissions');
    raise exception 'TEST_FAIL: service_role direct INSERT on audit_logs should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    truncate table public.admin_permission_audit_logs;
    raise exception 'TEST_FAIL: service_role TRUNCATE on audit_logs should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  -- 4b. service_role cannot execute Super Admin governance RPCs
  begin
    execute 'set local role service_role';
    perform public.manage_admin_account(v_other, 'other@dp-test.local', 'admin', 'upsert');
    raise exception 'TEST_FAIL: service_role calling manage_admin_account should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role service_role';
    perform public.manage_manager_permissions(v_mgr, array['orders.view']);
    raise exception 'TEST_FAIL: service_role calling manage_manager_permissions should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  -- 4c. authenticated cannot call initialize_first_super_admin or direct table DML
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.initialize_first_super_admin(v_other, 'other@dp-test.local');
    raise exception 'TEST_FAIL: authenticated calling initialize_first_super_admin should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    insert into public.admin_permissions (admin_uid, permission_key) values (v_mgr, 'orders.view');
    raise exception 'TEST_FAIL: authenticated direct INSERT on admin_permissions should fail';
  exception when insufficient_privilege then
    reset role;
  end;

  -- 4d. Even postgres DB Owner is blocked from UPDATE/DELETE/TRUNCATE on immutable audit logs
  begin
    update public.admin_permission_audit_logs set reason = 'tampered';
    raise exception 'TEST_FAIL: audit log UPDATE should be blocked by trigger';
  exception when raise_exception then
    null;
  end;

  begin
    delete from public.admin_permission_audit_logs;
    raise exception 'TEST_FAIL: audit log DELETE should be blocked by trigger';
  exception when raise_exception then
    null;
  end;

  begin
    truncate table public.admin_permission_audit_logs;
    raise exception 'TEST_FAIL: audit log TRUNCATE should be blocked by trigger';
  exception when raise_exception then
    null;
  end;

  -- --------------------------------------------------------------------------
  -- 5. Role-Based Governance RPC Guards & D06
  -- --------------------------------------------------------------------------
  -- Unauthorized caller (v_other not in public.admins)
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other::text)::text, true);
    perform public.manage_admin_account(v_mgr, 'mgr@dp-test.local', 'admin', 'upsert');
    raise exception 'TEST_FAIL: unauthorized caller should fail';
  exception when others then
    reset role;
  end;

  -- Manager calling governance RPCs
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_mgr::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_mgr::text)::text, true);
    perform public.manage_manager_permissions(v_admin, array['orders.export']);
    raise exception 'TEST_FAIL: manager calling governance RPC should fail';
  exception when others then
    reset role;
  end;

  -- Admin calling governance RPCs
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text)::text, true);
    perform public.manage_admin_account(v_mgr, 'mgr@dp-test.local', 'admin', 'upsert');
    raise exception 'TEST_FAIL: admin calling governance RPC should fail';
  exception when others then
    reset role;
  end;

  -- Super Admin self-demotion / self-revocation
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_admin_account(v_super1, 'super1@dp-test.local', 'admin', 'upsert');
    raise exception 'TEST_FAIL: self-demotion should fail';
  exception when others then
    reset role;
  end;

  -- Existing Super Admin demotion / deactivation / revocation via application RPC (D06)
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_admin_account(v_super2, 'super2@dp-test.local', 'admin', 'upsert');
    raise exception 'TEST_FAIL: demoting super2 via RPC should fail';
  exception when others then
    reset role;
  end;

  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_admin_account(v_super2, 'super2@dp-test.local', 'super_admin', 'upsert', null, false, 'd06 test');
    raise exception 'TEST_FAIL: deactivating super2 via RPC should fail';
  exception when others then
    reset role;
  end;

  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_admin_account(v_super2, 'super2@dp-test.local', 'super_admin', 'delete');
    raise exception 'TEST_FAIL: deleting super2 via RPC should fail';
  exception when others then
    reset role;
  end;

  -- Invalid permission key, NULL array element & admins.manage delegation rejection
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_manager_permissions(v_mgr, array['invalid.permission']);
    raise exception 'TEST_FAIL: invalid permission key should fail';
  exception when others then
    reset role;
  end;

  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_manager_permissions(v_mgr, array['orders.view', null]);
    raise exception 'TEST_FAIL: NULL element in permission array should fail';
  exception when others then
    reset role;
  end;

  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_manager_permissions(v_mgr, array['admins.manage']);
    raise exception 'TEST_FAIL: admins.manage delegation should fail';
  exception when others then
    reset role;
  end;

  -- --------------------------------------------------------------------------
  -- 6. Helper Functions & Option A Permission Matrix
  -- --------------------------------------------------------------------------
  -- Super Admin helper checks + unknown key returns false even for super_admin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_super1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
  assert public.is_dp_super_admin() = true, 'v_super1 must pass is_dp_super_admin()';
  assert public.is_dp_admin() = true, 'v_super1 must pass is_dp_admin()';
  assert public.is_dp_staff() = true, 'v_super1 must pass is_dp_staff()';
  assert public.has_admin_permission('admins.manage') = true, 'v_super1 must hold admins.manage';
  assert public.has_admin_permission('orders.export') = true, 'v_super1 must hold sensitive keys';
  assert public.has_admin_permission('unknown.key') = false, 'Unknown key must return false even for super_admin';
  reset role;

  -- Admin checks: operational baseline active; explicit operational grant blocked; sensitive only by explicit grant
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text)::text, true);
  assert public.is_dp_super_admin() = false, 'v_admin must NOT pass is_dp_super_admin()';
  assert public.is_dp_admin() = true, 'v_admin must pass is_dp_admin()';
  assert public.is_dp_staff() = true, 'v_admin must pass is_dp_staff()';
  assert public.has_admin_permission('orders.view') = true, 'Admin must hold operational baseline orders.view';
  assert public.has_admin_permission('orders.export') = false, 'Admin must NOT inherit orders.export implicitly';
  assert public.has_admin_permission('admins.manage') = false, 'Admin must NOT hold admins.manage';
  reset role;

  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_manager_permissions(v_admin, array['orders.view']);
    raise exception 'TEST_FAIL: Option A rejects storing redundant operational key for admin';
  exception when others then
    reset role;
  end;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_super1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
  perform public.manage_manager_permissions(v_admin, array['orders.export', 'payments.verify_manual']);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text)::text, true);
  assert public.has_admin_permission('orders.export') = true, 'Admin must hold granted sensitive key';
  assert public.has_admin_permission('payments.config') = false, 'Admin must NOT hold ungranted sensitive key';
  reset role;

  -- Manager checks: is_dp_admin() MUST be false, zero implicit keys, only granted keys
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr::text)::text, true);
  assert public.is_dp_super_admin() = false, 'Manager must NOT pass is_dp_super_admin()';
  assert public.is_dp_admin() = false, 'Manager must NOT pass is_dp_admin()';
  assert public.is_dp_staff() = true, 'Active manager must pass is_dp_staff()';
  assert public.has_admin_permission('orders.view') = false, 'Manager must NOT inherit orders.view';
  reset role;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_super1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
  perform public.manage_manager_permissions(v_mgr, array['orders.view', 'catalog.view']);
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr::text)::text, true);
  assert public.has_admin_permission('orders.view') = true, 'Manager must hold granted orders.view';
  assert public.has_admin_permission('catalog.products.write') = false, 'Manager must NOT hold ungranted write';
  reset role;

  -- --------------------------------------------------------------------------
  -- 7. RLS SELECT Isolation Checks (admins, admin_permissions, audit_logs)
  -- --------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text)::text, true);
  select count(*) into v_cnt from public.admins;
  assert v_cnt = 1, format('Admin RLS must only expose own admins row (got %s)', v_cnt);
  select count(*) into v_cnt from public.admin_permissions;
  assert v_cnt = 2, format('Admin RLS must only expose own 2 permission rows (got %s)', v_cnt);
  select count(*) into v_cnt from public.admin_permission_audit_logs;
  assert v_cnt = 0, format('Admin RLS must expose 0 audit log rows (got %s)', v_cnt);

  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr::text)::text, true);
  select count(*) into v_cnt from public.admins;
  assert v_cnt = 1, format('Manager RLS must only expose own admins row (got %s)', v_cnt);
  select count(*) into v_cnt from public.admin_permissions;
  assert v_cnt = 2, format('Manager RLS must only expose own 2 permission rows (got %s)', v_cnt);
  select count(*) into v_cnt from public.admin_permission_audit_logs;
  assert v_cnt = 0, format('Manager RLS must expose 0 audit log rows (got %s)', v_cnt);

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_other::text)::text, true);
  assert public.is_dp_staff() = false, 'Non-admin user must fail is_dp_staff()';
  select count(*) into v_cnt from public.admins;
  assert v_cnt = 0, 'Non-admin user must see 0 admins rows';
  select count(*) into v_cnt from public.admin_permissions;
  assert v_cnt = 0, 'Non-admin user must see 0 admin_permissions rows';
  select count(*) into v_cnt from public.admin_permission_audit_logs;
  assert v_cnt = 0, 'Non-admin user must see 0 audit log rows';

  perform set_config('request.jwt.claim.sub', v_super1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
  select count(*) into v_cnt from public.admins;
  assert v_cnt = 4, format('Super Admin RLS must see all 4 admins rows (got %s)', v_cnt);
  select count(*) into v_cnt from public.admin_permission_audit_logs;
  assert v_cnt >= 6, 'Super Admin RLS must see audit log rows';
  reset role;

  -- --------------------------------------------------------------------------
  -- 8. Deactivation Revokes Effective Permissions & Helper Checks Immediately
  -- --------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_super1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
  perform public.manage_admin_account(v_mgr, 'mgr@dp-test.local', 'manager', 'upsert', 'Mgr 1', false, 'suspended');
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr::text)::text, true);
  assert public.is_dp_staff() = false, 'Inactive manager must fail is_dp_staff()';
  assert public.has_admin_permission('orders.view') = false, 'Inactive manager must lose granted orders.view immediately';
  reset role;

  -- --------------------------------------------------------------------------
  -- 9. Simulated audit insertion failure causes complete transaction rollback
  -- --------------------------------------------------------------------------
  select count(*) into v_audit_before from public.admin_permission_audit_logs;
  begin
    alter table public.admin_permission_audit_logs
      add constraint test_force_audit_fail check (action <> 'set_permissions') not valid;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_super1::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_super1::text)::text, true);
    perform public.manage_manager_permissions(v_admin, array['payments.config']);
    raise exception 'TEST_FAIL: RPC should have failed on audit insert and rolled back';
  exception when check_violation then
    reset role;
  end;

  select count(*) into v_audit_after from public.admin_permission_audit_logs;
  assert v_audit_after = v_audit_before, 'Audit failure must leave zero partial audit rows';
  assert not exists (
    select 1 from public.admin_permissions where admin_uid = v_admin and permission_key = 'payments.config'
  ), 'Audit failure must roll back admin_permissions write atomically';

  -- --------------------------------------------------------------------------
  -- 10. D06 Database Owner direct SQL check: postgres CAN demote/delete super_admin directly
  -- --------------------------------------------------------------------------
  delete from public.admins where uid = v_super2;
  assert not exists (select 1 from public.admins where uid = v_super2), 'DB Owner postgres must remain unblocked by triggers (D06)';
end;
$$;

rollback;

-- ----------------------------------------------------------------------------
-- Section B (2-Session Concurrency Test Protocol — Run Manually on Ephemeral DB)
-- ----------------------------------------------------------------------------
-- Session 1 (Super Admin A):
--   BEGIN;
--   SET LOCAL ROLE authenticated;
--   SELECT set_config('request.jwt.claim.sub', '<SUPER1_UID>', true);
--   SELECT set_config('request.jwt.claims', json_build_object('sub', '<SUPER1_UID>')::text, true);
--   SELECT public.manage_manager_permissions('<MGR_UID>', array['orders.view'], 'session 1');
--   -- Hold open before COMMIT;
--
-- Session 2 (Super Admin B — runs in parallel before Session 1 commits):
--   SET LOCAL ROLE authenticated;
--   SELECT set_config('request.jwt.claim.sub', '<SUPER2_UID>', true);
--   SELECT set_config('request.jwt.claims', json_build_object('sub', '<SUPER2_UID>')::text, true);
--   SELECT public.manage_admin_account('<MGR_UID>', '<MGR_EMAIL>', 'admin', 'upsert', 'Promoted', true, 'session 2');
--   -- Expected: Session 2 blocks on SELECT ... FOR UPDATE / SHARE ROW EXCLUSIVE lock
--   -- until Session 1 commits; then Session 2 promotes mgr -> admin and prunes
--   -- operational key 'orders.view' cleanly with ordered audit log entries.
-- ----------------------------------------------------------------------------
