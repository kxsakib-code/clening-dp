-- ============================================================================
-- DP Fashion — Fresh Supabase Foundation (Target: clnzmkavnykfqzsrypkz)
-- Migration: 001_loop1_auth_rbac_foundation.sql
-- Scope: Loop 1 ONLY — Core Auth Identity, Role Registry (super_admin, admin,
--        manager), Option A Strict Least-Privilege Per-User Permissions
--        (deny-by-default), Immutable Audit Log, Hardened Privileges & Helpers.
--
-- Governance Notes:
--   * Architecture Freeze v1.4 (§4.2, §6.1–6.4, D05, D06)
--   * Confirmed Owner Decision: Option A — Strict Least Privilege
--       - super_admin : Full permissions (all 34 recognized keys incl. admins.manage)
--       - admin       : 21 standard operational permissions by default; all 12
--                       sensitive permissions require explicit per-user grant
--       - manager     : 0 implicit permissions; all operational & sensitive
--                       permissions require explicit per-user grant
--       - admins.manage is Super Admin ONLY and can never be delegated
--   * D06 Compliance: Zero DB triggers or count locks on public.admins that block
--     Database Owner (postgres) from managing super_admin rows in SQL.
--   * No Direct service_role RBAC Writes: service_role has SELECT ONLY on
--     public.admins, public.admin_permissions, and public.admin_permission_audit_logs.
--     All application mutations & audit inserts run atomically via Loop 2
--     SECURITY DEFINER RPCs owned by postgres.
-- ============================================================================

begin;

-- 1. Cryptographic UUID & hashing support
create extension if not exists pgcrypto;

-- 2. Hardened timestamp maintenance trigger function
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_updated_at() from public, anon, authenticated, service_role;

-- 3. Staff & Admin Role Registry (keyed strictly by auth.users UUID)
create table if not exists public.admins (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null check (role in ('super_admin', 'admin', 'manager')),
  display_name text not null default '',
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admins_email_lowercase_chk check (email = lower(trim(email)) and length(trim(email)) > 3)
);

create index if not exists idx_admins_role_active on public.admins(role, is_active);

drop trigger if exists trg_touch_updated_at_admins on public.admins;
create trigger trg_touch_updated_at_admins
  before update on public.admins
  for each row execute function public.touch_updated_at();

-- 4. Individually Configurable Per-User Permissions (Option A Strict Least Privilege)
--    * Manager: requires explicit grant for ANY of the 33 permissions below.
--    * Admin: holds the 21 operational baseline permissions by role; requires
--      explicit grant in this table for any of the 12 sensitive permissions.
--    * 'admins.manage' is exclusively super_admin and cannot appear here.
create table if not exists public.admin_permissions (
  id uuid primary key default gen_random_uuid(),
  admin_uid uuid not null references public.admins(uid) on delete cascade,
  permission_key text not null check (
    permission_key in (
      -- 21 Non-sensitive operational & storefront CMS permissions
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
      'ai.assistant.use',
      -- 12 Sensitive / financial / PII-export / AI-mutation / backup permissions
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
    )
  ),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint admin_permissions_uid_key_uniq unique (admin_uid, permission_key)
);

create index if not exists idx_admin_permissions_uid on public.admin_permissions(admin_uid);

-- 5. Append-Only Immutable Audit Trail for Role & Permission Changes
create table if not exists public.admin_permission_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_uid uuid references auth.users(id) on delete set null,
  actor_email text not null default '',
  target_uid uuid not null,
  target_email text not null default '',
  action text not null check (
    action in (
      'bootstrap_super_admin',
      'upsert_admin',
      'revoke_admin',
      'set_permissions'
    )
  ),
  previous_state jsonb,
  new_state jsonb,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_perm_audit_target on public.admin_permission_audit_logs(target_uid, created_at desc);
create index if not exists idx_admin_perm_audit_actor on public.admin_permission_audit_logs(actor_uid, created_at desc);
create index if not exists idx_admin_perm_audit_created on public.admin_permission_audit_logs(created_at desc);

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  raise exception 'public.admin_permission_audit_logs is append-only and immutable; % is prohibited.', tg_op;
end;
$$;

revoke all on function public.prevent_audit_log_mutation() from public, anon, authenticated, service_role;

drop trigger if exists trg_immutable_admin_permission_audit_logs on public.admin_permission_audit_logs;
create trigger trg_immutable_admin_permission_audit_logs
  before update or delete on public.admin_permission_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

drop trigger if exists trg_immutable_admin_permission_audit_logs_truncate on public.admin_permission_audit_logs;
create trigger trg_immutable_admin_permission_audit_logs_truncate
  before truncate on public.admin_permission_audit_logs
  for each statement execute function public.prevent_audit_log_mutation();

-- 6. Hardened Authorization Helpers (strict auth.uid(), zero email fallback)
--    NOTE: These functions MUST remain owned by the database owner (postgres)
--    with SECURITY DEFINER + fixed search_path = public, pg_temp so they can
--    evaluate membership without RLS recursion while blocking search_path hijack.
create or replace function public.is_dp_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    auth.uid() is not null
    and exists (
      select 1
      from public.admins a
      where a.uid = auth.uid()
        and a.is_active = true
        and a.role = 'super_admin'
    );
$$;

-- Strictly matches active super_admin or admin ONLY (never manager).
create or replace function public.is_dp_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    auth.uid() is not null
    and exists (
      select 1
      from public.admins a
      where a.uid = auth.uid()
        and a.is_active = true
        and a.role in ('super_admin', 'admin')
    );
$$;

-- Matches active super_admin, admin, or manager strictly for caller self-presence /
-- admin portal shell entry checks ONLY. MUST NEVER be used to authorize business data
-- tables or sensitive actions.
create or replace function public.is_dp_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    auth.uid() is not null
    and exists (
      select 1
      from public.admins a
      where a.uid = auth.uid()
        and a.is_active = true
        and a.role in ('super_admin', 'admin', 'manager')
    );
$$;

-- Option A Deny-by-default granular permission evaluator.
-- Validates against the exact 34-key catalogue ('admins.manage' + 33 assignable keys);
-- unknown permission keys ALWAYS return false (even for super_admin).
create or replace function public.has_admin_permission(p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_is_operational boolean;
  v_is_sensitive boolean;
begin
  if v_uid is null or p_permission is null or length(p_permission) = 0 or p_permission <> trim(p_permission) then
    return false;
  end if;

  v_is_operational := p_permission in (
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

  v_is_sensitive := p_permission in (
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

  if p_permission <> 'admins.manage' and not v_is_operational and not v_is_sensitive then
    return false;
  end if;

  select a.role into v_role
  from public.admins a
  where a.uid = v_uid
    and a.is_active = true;

  if v_role is null then
    return false;
  end if;

  if p_permission = 'admins.manage' then
    return v_role = 'super_admin';
  end if;

  if v_role = 'super_admin' then
    return true;
  end if;

  if v_role = 'admin' then
    if v_is_operational then
      return true;
    end if;

    -- Under Option A, sensitive permissions require explicit per-user grant even for admin
    return exists (
      select 1
      from public.admin_permissions ap
      where ap.admin_uid = v_uid
        and ap.permission_key = p_permission
    );
  end if;

  if v_role = 'manager' then
    -- Under Option A, manager has zero implicit permissions; every key requires explicit grant
    return exists (
      select 1
      from public.admin_permissions ap
      where ap.admin_uid = v_uid
        and ap.permission_key = p_permission
    );
  end if;

  return false;
end;
$$;

revoke all on function public.is_dp_super_admin() from public, anon, authenticated, service_role;
revoke all on function public.is_dp_admin() from public, anon, authenticated, service_role;
revoke all on function public.is_dp_staff() from public, anon, authenticated, service_role;
revoke all on function public.has_admin_permission(text) from public, anon, authenticated, service_role;

grant execute on function public.is_dp_super_admin() to authenticated, service_role;
grant execute on function public.is_dp_admin() to authenticated, service_role;
grant execute on function public.is_dp_staff() to authenticated, service_role;
grant execute on function public.has_admin_permission(text) to authenticated, service_role;

-- 7. Explicit Table Privileges (Defense in Depth — RLS is NOT the sole control)
--    Zero direct INSERT/UPDATE/DELETE/TRUNCATE for PUBLIC, anon, authenticated,
--    OR service_role on admins, admin_permissions, and admin_permission_audit_logs.
revoke all on table public.admins from public, anon, authenticated, service_role;
revoke all on table public.admin_permissions from public, anon, authenticated, service_role;
revoke all on table public.admin_permission_audit_logs from public, anon, authenticated, service_role;

revoke truncate on table public.admins from public, anon, authenticated, service_role;
revoke truncate on table public.admin_permissions from public, anon, authenticated, service_role;
revoke truncate on table public.admin_permission_audit_logs from public, anon, authenticated, service_role;

-- Both authenticated (subject to strict RLS below) and service_role (for server
-- read checks / bootstrap status lookup) receive SELECT ONLY.
grant select on table public.admins to authenticated, service_role;
grant select on table public.admin_permissions to authenticated, service_role;
grant select on table public.admin_permission_audit_logs to authenticated, service_role;

-- 8. Row-Level Security Policies
alter table public.admins enable row level security;
alter table public.admin_permissions enable row level security;
alter table public.admin_permission_audit_logs enable row level security;

drop policy if exists "admins_self_or_super_select" on public.admins;
create policy "admins_self_or_super_select" on public.admins
  for select
  to authenticated
  using (auth.uid() = uid or public.is_dp_super_admin());

drop policy if exists "admins_block_insert" on public.admins;
create policy "admins_block_insert" on public.admins
  for insert
  to authenticated
  with check (false);

drop policy if exists "admins_block_update" on public.admins;
create policy "admins_block_update" on public.admins
  for update
  to authenticated
  using (false) with check (false);

drop policy if exists "admins_block_delete" on public.admins;
create policy "admins_block_delete" on public.admins
  for delete
  to authenticated
  using (false);

drop policy if exists "admin_permissions_self_or_super_select" on public.admin_permissions;
create policy "admin_permissions_self_or_super_select" on public.admin_permissions
  for select
  to authenticated
  using (auth.uid() = admin_uid or public.is_dp_super_admin());

drop policy if exists "admin_permissions_block_insert" on public.admin_permissions;
create policy "admin_permissions_block_insert" on public.admin_permissions
  for insert
  to authenticated
  with check (false);

drop policy if exists "admin_permissions_block_update" on public.admin_permissions;
create policy "admin_permissions_block_update" on public.admin_permissions
  for update
  to authenticated
  using (false) with check (false);

drop policy if exists "admin_permissions_block_delete" on public.admin_permissions;
create policy "admin_permissions_block_delete" on public.admin_permissions
  for delete
  to authenticated
  using (false);

drop policy if exists "admin_perm_audit_super_select" on public.admin_permission_audit_logs;
create policy "admin_perm_audit_super_select" on public.admin_permission_audit_logs
  for select
  to authenticated
  using (public.is_dp_super_admin());

drop policy if exists "admin_perm_audit_block_insert" on public.admin_permission_audit_logs;
create policy "admin_perm_audit_block_insert" on public.admin_permission_audit_logs
  for insert
  to authenticated
  with check (false);

drop policy if exists "admin_perm_audit_block_update" on public.admin_permission_audit_logs;
create policy "admin_perm_audit_block_update" on public.admin_permission_audit_logs
  for update
  to authenticated
  using (false) with check (false);

drop policy if exists "admin_perm_audit_block_delete" on public.admin_permission_audit_logs;
create policy "admin_perm_audit_block_delete" on public.admin_permission_audit_logs
  for delete
  to authenticated
  using (false);

commit;
