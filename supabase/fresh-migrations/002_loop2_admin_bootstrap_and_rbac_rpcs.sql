-- ============================================================================
-- DP Fashion — Fresh Supabase Foundation (Target: clnzmkavnykfqzsrypkz)
-- Migration: 002_loop2_admin_bootstrap_and_rbac_rpcs.sql
-- Scope: Loop 2 ONLY — Transactional RBAC Governance RPCs & Audit Emission
-- Depends On: 001_loop1_auth_rbac_foundation.sql (tables, constraints, helpers)
-- Status: PROPOSED FOR OWNER REVIEW — NOT APPROVED FOR EXECUTION
--
-- Why RPCs Belong in Loop 2 (Not Loop 1):
--   1. Schema & privilege boundaries (Loop 1) must be verified independently
--      before exposing SECURITY DEFINER mutation entry points.
--   2. Every RBAC mutation (bootstrap, upsert/revoke admin, set permissions)
--      atomically writes both the state change and its corresponding row in
--      public.admin_permission_audit_logs inside a single transaction owned
--      by postgres (since Loop 1 revokes all direct writes from application roles).
--   3. Bootstrap exception isolation: initialize_first_super_admin is the ONLY
--      function granted to service_role (zero authenticated/anon access),
--      strictly gated by empty public.admins + verified email + expected email.
-- ============================================================================

begin;

-- 1. One-Time Initial Super Admin Bootstrap (Bootstrap Exception — service_role ONLY)
--    Called exclusively by Worker POST /api/admin/bootstrap-super-admin after
--    verifying the caller's Supabase JWT + INITIAL_SUPER_ADMIN_EMAIL.
create or replace function public.initialize_first_super_admin(
  p_uid uuid,
  p_expected_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid;
  v_email text;
  v_email_confirmed_at timestamptz;
  v_expected text := lower(trim(coalesce(p_expected_email, '')));
  v_new_state jsonb;
begin
  if p_uid is null then
    raise exception 'Target Supabase Auth user UUID is required.';
  end if;

  if v_expected = '' then
    raise exception 'Expected initial Super Admin email is required.';
  end if;

  lock table public.admins in exclusive mode;

  if exists (select 1 from public.admins) then
    raise exception 'Initial super admin has already been provisioned.';
  end if;

  select
    u.id,
    lower(trim(coalesce(u.email, ''))),
    u.email_confirmed_at
  into
    v_uid,
    v_email,
    v_email_confirmed_at
  from auth.users u
  where u.id = p_uid;

  if v_uid is null or v_email = '' then
    raise exception 'Target Supabase Auth user % does not exist or has no email.', p_uid;
  end if;

  if v_email_confirmed_at is null then
    raise exception 'Initial super admin bootstrap requires a verified email address.';
  end if;

  if v_email <> v_expected then
    raise exception 'Authenticated account email is not authorized for initial super admin bootstrap.';
  end if;

  insert into public.admins (
    uid,
    email,
    role,
    display_name,
    is_active,
    created_by,
    created_at,
    updated_at
  )
  values (
    v_uid,
    v_email,
    'super_admin',
    '',
    true,
    v_uid,
    now(),
    now()
  );

  v_new_state := jsonb_build_object(
    'uid', v_uid,
    'email', v_email,
    'role', 'super_admin',
    'display_name', '',
    'is_active', true,
    'permissions', '[]'::jsonb
  );

  insert into public.admin_permission_audit_logs (
    actor_uid,
    actor_email,
    target_uid,
    target_email,
    action,
    previous_state,
    new_state,
    reason
  )
  values (
    v_uid,
    v_email,
    v_uid,
    v_email,
    'bootstrap_super_admin',
    null,
    v_new_state,
    'Initial single-use Super Admin bootstrap'
  );

  return jsonb_build_object(
    'ok', true,
    'uid', v_uid,
    'email', v_email,
    'role', 'super_admin'
  );
end;
$$;

revoke all on function public.initialize_first_super_admin(uuid, text) from public, anon, authenticated;
grant execute on function public.initialize_first_super_admin(uuid, text) to service_role;

-- 2. Super Admin Governance RPC: Create, Update, Activate/Deactivate, or Revoke Admin/Manager
--    Backward-compatible with the 4-argument client RPC call in src/lib/supabaseService.ts
--    while adding optional display_name, is_active, and audit reason parameters.
--    Strict authenticated caller ONLY (revoked from service_role so Worker cannot bypass auth.uid()).
create or replace function public.manage_admin_account(
  p_target_uid uuid,
  p_target_email text,
  p_role text,
  p_action text,
  p_display_name text default null,
  p_is_active boolean default true,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_actor_uid uuid := auth.uid();
  v_actor_email text;
  v_actor_role text;
  v_action text := lower(trim(coalesce(p_action, '')));
  v_role text := lower(trim(coalesce(p_role, '')));
  v_target_email text := lower(trim(coalesce(p_target_email, '')));
  v_display_name text := left(trim(coalesce(p_display_name, '')), 120);
  v_is_active boolean := coalesce(p_is_active, true);
  v_reason text := left(trim(coalesce(p_reason, '')), 500);
  v_auth_email text;
  v_auth_confirmed_at timestamptz;
  v_existing public.admins%rowtype;
  v_prev_perms jsonb := '[]'::jsonb;
  v_next_perms jsonb := '[]'::jsonb;
  v_prev_state jsonb := null;
  v_next_state jsonb := null;
  v_final public.admins%rowtype;
begin
  if v_actor_uid is null then
    raise exception 'Authentication required.';
  end if;

  select a.email, a.role
  into v_actor_email, v_actor_role
  from public.admins a
  where a.uid = v_actor_uid
    and a.is_active = true;

  if v_actor_role is distinct from 'super_admin' then
    raise exception 'Only an active Super Admin may manage admin or manager accounts.';
  end if;

  if p_target_uid is null then
    raise exception 'Target user UUID is required.';
  end if;

  if p_target_uid = v_actor_uid then
    raise exception 'Super Admin cannot modify or revoke their own account via application RPC.';
  end if;

  if v_action not in ('upsert', 'delete') then
    raise exception 'Invalid admin action %. Allowed: upsert, delete.', coalesce(p_action, 'null');
  end if;

  if v_role not in ('super_admin', 'admin', 'manager') then
    raise exception 'Invalid role %. Allowed: super_admin, admin, manager.', coalesce(p_role, 'null');
  end if;

  lock table public.admins in share row exclusive mode;

  select *
  into v_existing
  from public.admins a
  where a.uid = p_target_uid
  for update;

  if found then
    select coalesce(jsonb_agg(ap.permission_key order by ap.permission_key), '[]'::jsonb)
    into v_prev_perms
    from public.admin_permissions ap
    where ap.admin_uid = p_target_uid;

    v_prev_state := jsonb_build_object(
      'uid', v_existing.uid,
      'email', v_existing.email,
      'role', v_existing.role,
      'display_name', v_existing.display_name,
      'is_active', v_existing.is_active,
      'permissions', v_prev_perms
    );
  end if;

  -- D06 Application-Level Safeguard:
  -- Application RPCs may promote to super_admin, but may never demote, deactivate,
  -- or revoke an existing super_admin (DB Owner postgres retains direct SQL authority).
  if v_existing.uid is not null and v_existing.role = 'super_admin' then
    if v_action = 'delete' then
      raise exception 'Application RPC cannot revoke an existing Super Admin account (D06: Database Owner SQL only).';
    end if;
    if v_role <> 'super_admin' then
      raise exception 'Application RPC cannot demote an existing Super Admin account (D06: Database Owner SQL only).';
    end if;
    if v_is_active = false then
      raise exception 'Application RPC cannot deactivate an existing Super Admin account (D06: Database Owner SQL only).';
    end if;
  end if;

  if v_action = 'delete' then
    if v_existing.uid is null then
      raise exception 'Target admin or manager account % does not exist.', p_target_uid;
    end if;

    delete from public.admin_permissions
    where admin_uid = p_target_uid;

    delete from public.admins
    where uid = p_target_uid;

    insert into public.admin_permission_audit_logs (
      actor_uid,
      actor_email,
      target_uid,
      target_email,
      action,
      previous_state,
      new_state,
      reason
    )
    values (
      v_actor_uid,
      coalesce(v_actor_email, ''),
      v_existing.uid,
      v_existing.email,
      'revoke_admin',
      v_prev_state,
      null,
      v_reason
    );

    return jsonb_build_object(
      'ok', true,
      'action', 'delete',
      'uid', v_existing.uid,
      'email', v_existing.email
    );
  end if;

  -- Upsert branch: bind strictly to verified auth.users record
  if v_target_email = '' then
    raise exception 'Registered Auth email is required.';
  end if;

  select
    lower(trim(coalesce(u.email, ''))),
    u.email_confirmed_at
  into
    v_auth_email,
    v_auth_confirmed_at
  from auth.users u
  where u.id = p_target_uid;

  if v_auth_email is null or v_auth_email = '' then
    raise exception 'Target Supabase Auth user % does not exist.', p_target_uid;
  end if;

  if v_auth_confirmed_at is null then
    raise exception 'Target Supabase Auth user % must have a verified email before role assignment.', p_target_uid;
  end if;

  if v_auth_email <> v_target_email then
    raise exception 'Provided email does not match the registered auth.users email for UUID %.', p_target_uid;
  end if;

  insert into public.admins (
    uid,
    email,
    role,
    display_name,
    is_active,
    created_by,
    created_at,
    updated_at
  )
  values (
    p_target_uid,
    v_auth_email,
    v_role,
    v_display_name,
    v_is_active,
    v_actor_uid,
    now(),
    now()
  )
  on conflict (uid) do update set
    email = excluded.email,
    role = excluded.role,
    display_name = case
      when p_display_name is null then public.admins.display_name
      else excluded.display_name
    end,
    is_active = excluded.is_active,
    updated_at = now()
  returning * into v_final;

  -- Role transition cleanup for Option A consistency:
  -- * super_admin requires zero rows in admin_permissions.
  -- * admin only uses admin_permissions for the 12 sensitive keys; remove any
  --   prior manager-era operational keys to prevent stale rows.
  if v_final.role = 'super_admin' then
    delete from public.admin_permissions
    where admin_uid = p_target_uid;
  elsif v_final.role = 'admin' then
    delete from public.admin_permissions
    where admin_uid = p_target_uid
      and permission_key not in (
        'orders.export',
        'customers.export',
        'email_logs.view',
        'promo_codes.view',
        'promo_codes.manage',
        'payments.view',
        'payments.verify_manual',
        'payments.config',
        'ai.commands.execute',
        'ai.config',
        'backup.create_download',
        'backup.restore'
      );
  end if;

  select coalesce(jsonb_agg(ap.permission_key order by ap.permission_key), '[]'::jsonb)
  into v_next_perms
  from public.admin_permissions ap
  where ap.admin_uid = p_target_uid;

  v_next_state := jsonb_build_object(
    'uid', v_final.uid,
    'email', v_final.email,
    'role', v_final.role,
    'display_name', v_final.display_name,
    'is_active', v_final.is_active,
    'permissions', v_next_perms
  );

  insert into public.admin_permission_audit_logs (
    actor_uid,
    actor_email,
    target_uid,
    target_email,
    action,
    previous_state,
    new_state,
    reason
  )
  values (
    v_actor_uid,
    coalesce(v_actor_email, ''),
    v_final.uid,
    v_final.email,
    'upsert_admin',
    v_prev_state,
    v_next_state,
    v_reason
  );

  return jsonb_build_object(
    'ok', true,
    'action', 'upsert',
    'uid', v_final.uid,
    'email', v_final.email,
    'role', v_final.role,
    'is_active', v_final.is_active
  );
end;
$$;

revoke all on function public.manage_admin_account(uuid, text, text, text, text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.manage_admin_account(uuid, text, text, text, text, boolean, text) to authenticated;

-- 3. Super Admin Governance RPC: Configure Explicit Per-User Permissions (Option A)
--    Used for:
--      * manager : any subset of the 33 assignable keys (operational + sensitive)
--      * admin   : explicit grants from the 12 sensitive keys ONLY
--    Always rejects 'admins.manage', unknown keys, super_admin targets, and self.
create or replace function public.manage_manager_permissions(
  p_target_uid uuid,
  p_permissions text[],
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_uid uuid := auth.uid();
  v_actor_email text;
  v_actor_role text;
  v_target public.admins%rowtype;
  v_reason text := left(trim(coalesce(p_reason, '')), 500);
  v_clean_perms text[] := array[]::text[];
  v_key text;
  v_prev_perms jsonb := '[]'::jsonb;
  v_next_perms jsonb := '[]'::jsonb;
  v_is_operational boolean;
  v_is_sensitive boolean;
begin
  if v_actor_uid is null then
    raise exception 'Authentication required.';
  end if;

  select a.email, a.role
  into v_actor_email, v_actor_role
  from public.admins a
  where a.uid = v_actor_uid
    and a.is_active = true;

  if v_actor_role is distinct from 'super_admin' then
    raise exception 'Only an active Super Admin may configure granular staff permissions.';
  end if;

  if p_target_uid is null then
    raise exception 'Target staff UUID is required.';
  end if;

  if p_target_uid = v_actor_uid then
    raise exception 'Super Admin cannot modify their own permissions.';
  end if;

  select *
  into v_target
  from public.admins a
  where a.uid = p_target_uid
  for update;

  if not found then
    raise exception 'Target account % does not exist in public.admins.', p_target_uid;
  end if;

  if v_target.is_active is distinct from true then
    raise exception 'Target account % is inactive and cannot receive permission grants.', p_target_uid;
  end if;

  if v_target.role = 'super_admin' then
    raise exception 'Super Admin accounts carry full privileges and cannot be configured via admin_permissions.';
  end if;

  if v_target.role not in ('manager', 'admin') then
    raise exception 'Unsupported target role %.', v_target.role;
  end if;

  -- Reject NULL elements explicitly instead of silently ignoring malformed inputs
  if exists (
    select 1
    from unnest(coalesce(p_permissions, array[]::text[])) as raw(k)
    where raw.k is null
  ) then
    raise exception 'Permission array cannot contain NULL elements.';
  end if;

  -- Normalize and deduplicate requested permissions strictly
  select coalesce(
    array_agg(distinct k order by k),
    array[]::text[]
  )
  into v_clean_perms
  from unnest(coalesce(p_permissions, array[]::text[])) as raw(k);

  foreach v_key in array v_clean_perms loop
    if length(v_key) = 0 or v_key <> trim(v_key) then
      raise exception 'Invalid permission key formatting: "%".', v_key;
    end if;

    if v_key = 'admins.manage' then
      raise exception 'Permission "admins.manage" is exclusive to super_admin and cannot be delegated.';
    end if;

    v_is_operational := v_key in (
      'orders.view',
      'orders.status.update',
      'customers.view',
      'tickets.view',
      'tickets.manage',
      'catalog.view',
      'catalog.categories.write',
      'catalog.categories.delete',
      'catalog.products.write',
      'catalog.products.delete',
      'media.upload',
      'cms.view',
      'cms.manage',
      'promo_pages.view',
      'promo_pages.manage',
      'analytics.view',
      'tracking.view',
      'tracking.manage',
      'seo.view',
      'seo.manage',
      'ai.assistant.use'
    );

    v_is_sensitive := v_key in (
      'orders.export',
      'customers.export',
      'email_logs.view',
      'promo_codes.view',
      'promo_codes.manage',
      'payments.view',
      'payments.verify_manual',
      'payments.config',
      'ai.commands.execute',
      'ai.config',
      'backup.create_download',
      'backup.restore'
    );

    if not v_is_operational and not v_is_sensitive then
      raise exception 'Unknown permission key "%".', v_key;
    end if;

    if v_target.role = 'admin' and v_is_operational then
      raise exception 'Standard admin accounts already hold operational baseline "%"; only sensitive permissions may be granted explicitly under Option A.', v_key;
    end if;
  end loop;

  select coalesce(jsonb_agg(ap.permission_key order by ap.permission_key), '[]'::jsonb)
  into v_prev_perms
  from public.admin_permissions ap
  where ap.admin_uid = p_target_uid;

  delete from public.admin_permissions
  where admin_uid = p_target_uid;

  if coalesce(array_length(v_clean_perms, 1), 0) > 0 then
    insert into public.admin_permissions (admin_uid, permission_key, granted_by)
    select p_target_uid, k, v_actor_uid
    from unnest(v_clean_perms) as k;
  end if;

  v_next_perms := to_jsonb(v_clean_perms);

  insert into public.admin_permission_audit_logs (
    actor_uid,
    actor_email,
    target_uid,
    target_email,
    action,
    previous_state,
    new_state,
    reason
  )
  values (
    v_actor_uid,
    coalesce(v_actor_email, ''),
    v_target.uid,
    v_target.email,
    'set_permissions',
    jsonb_build_object('role', v_target.role, 'permissions', v_prev_perms),
    jsonb_build_object('role', v_target.role, 'permissions', v_next_perms),
    v_reason
  );

  return jsonb_build_object(
    'ok', true,
    'uid', v_target.uid,
    'email', v_target.email,
    'role', v_target.role,
    'permissions', v_next_perms
  );
end;
$$;

revoke all on function public.manage_manager_permissions(uuid, text[], text) from public, anon, authenticated, service_role;
grant execute on function public.manage_manager_permissions(uuid, text[], text) to authenticated;

commit;
