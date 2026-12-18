import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const LOOP1_PATH = path.resolve(
  process.cwd(),
  'supabase/fresh-migrations/001_loop1_auth_rbac_foundation.sql'
);
const LOOP2_PATH = path.resolve(
  process.cwd(),
  'supabase/fresh-migrations/002_loop2_admin_bootstrap_and_rbac_rpcs.sql'
);

const OPERATIONAL_KEYS = [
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
];

const SENSITIVE_KEYS = [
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
  'backup.restore',
];

test('Fresh Migrations 001 & 002: syntax delimiters, privilege revocation, and zero direct service_role writes', () => {
  const sql1 = fs.readFileSync(LOOP1_PATH, 'utf8');
  const sql2 = fs.readFileSync(LOOP2_PATH, 'utf8');

  for (const [label, sql] of [
    ['001', sql1],
    ['002', sql2],
  ] as const) {
    const uncommented = sql.replace(/--[^\n]*/g, '');
    const dollars = uncommented.match(/\$\$/g) || [];
    assert.equal(dollars.length % 2, 0, `${label} has unbalanced $$ delimiters`);
    assert.ok(!/^\s*(?:end\s*;)?\s*\$;\s*$/im.test(uncommented), `${label} has invalid $; delimiter`);
  }

  // Verify direct write privileges on RBAC tables are NEVER granted to service_role or authenticated
  assert.ok(!/grant\s+[^;]*(insert|update|delete|truncate|all)[^;]*on\s+table\s+public\.(admins|admin_permissions|admin_permission_audit_logs)\s+to\s+[^;]*(service_role|authenticated|anon|public)/i.test(sql1));
  assert.ok(sql1.includes('grant select on table public.admins to authenticated, service_role;'));
  assert.ok(sql1.includes('grant select on table public.admin_permissions to authenticated, service_role;'));
  assert.ok(sql1.includes('grant select on table public.admin_permission_audit_logs to authenticated, service_role;'));

  // Verify every operational and sensitive key is registered in both Loop 1 & Loop 2
  for (const key of [...OPERATIONAL_KEYS, ...SENSITIVE_KEYS]) {
    assert.ok(sql1.includes(`'${key}'`), `001 missing Option A key ${key}`);
    assert.ok(sql2.includes(`'${key}'`), `002 missing Option A key ${key}`);
  }

  // Verify D06: zero triggers blocking deletes/role changes on public.admins
  assert.ok(!/before\s+delete\s+on\s+public\.admins/i.test(sql1));
  assert.ok(!/before\s+update\s+or\s+delete\s+on\s+public\.admins/i.test(sql1));

  // Verify audit log immutability triggers
  assert.ok(/before\s+update\s+or\s+delete\s+on\s+public\.admin_permission_audit_logs/i.test(sql1));
  assert.ok(/before\s+truncate\s+on\s+public\.admin_permission_audit_logs/i.test(sql1));

  // Verify Loop 1 helper function ACLs
  assert.ok(sql1.includes('revoke all on function public.is_dp_super_admin() from public, anon, authenticated, service_role;'));
  assert.ok(sql1.includes('revoke all on function public.is_dp_admin() from public, anon, authenticated, service_role;'));
  assert.ok(sql1.includes('revoke all on function public.is_dp_staff() from public, anon, authenticated, service_role;'));
  assert.ok(sql1.includes('revoke all on function public.has_admin_permission(text) from public, anon, authenticated, service_role;'));

  // Verify Loop 2 RPC ACLs
  assert.ok(sql2.includes('revoke all on function public.initialize_first_super_admin(uuid, text) from public, anon, authenticated;'));
  assert.ok(sql2.includes('grant execute on function public.initialize_first_super_admin(uuid, text) to service_role;'));
  assert.ok(sql2.includes('revoke all on function public.manage_admin_account(uuid, text, text, text, text, boolean, text) from public, anon, authenticated, service_role;'));
  assert.ok(sql2.includes('grant execute on function public.manage_admin_account(uuid, text, text, text, text, boolean, text) to authenticated;'));
  assert.ok(sql2.includes('revoke all on function public.manage_manager_permissions(uuid, text[], text) from public, anon, authenticated, service_role;'));
  assert.ok(sql2.includes('grant execute on function public.manage_manager_permissions(uuid, text[], text) to authenticated;'));
  assert.ok(sql2.includes('Permission array cannot contain NULL elements.'));
});

// Deterministic in-memory reference model matching 001 + 002 transactional semantics
type Role = 'super_admin' | 'admin' | 'manager';

class MockRbacDb {
  admins = new Map<string, { uid: string; email: string; role: Role; is_active: boolean }>();
  permissions = new Map<string, Set<string>>();
  auditLogs: Array<{ actor_uid: string | null; target_uid: string; action: string; reason: string }> = [];
  authUsers = new Map<string, { id: string; email: string; email_confirmed_at: string | null }>();
  failNextAuditInsert = false;

  hasAdminPermission(callerUid: string | null, perm: string): boolean {
    if (!callerUid || !perm || perm !== perm.trim()) return false;
    const isOp = OPERATIONAL_KEYS.includes(perm);
    const isSens = SENSITIVE_KEYS.includes(perm);
    if (perm !== 'admins.manage' && !isOp && !isSens) return false;
    const acct = this.admins.get(callerUid);
    if (!acct || !acct.is_active) return false;
    if (perm === 'admins.manage') return acct.role === 'super_admin';
    if (acct.role === 'super_admin') return true;
    if (acct.role === 'admin') {
      if (isOp) return true;
      return this.permissions.get(callerUid)?.has(perm) ?? false;
    }
    return this.permissions.get(callerUid)?.has(perm) ?? false;
  }

  private withTransaction<T>(fn: () => T): T {
    const adminsSnap = new Map(Array.from(this.admins.entries()).map(([k, v]) => [k, { ...v }]));
    const permsSnap = new Map(Array.from(this.permissions.entries()).map(([k, s]) => [k, new Set(s)]));
    const auditLen = this.auditLogs.length;
    try {
      return fn();
    } catch (err) {
      this.admins = adminsSnap;
      this.permissions = permsSnap;
      this.auditLogs.length = auditLen;
      throw err;
    }
  }

  private appendAudit(actor_uid: string | null, target_uid: string, action: string, reason = '') {
    if (this.failNextAuditInsert) {
      this.failNextAuditInsert = false;
      throw new Error('Simulated audit log write failure');
    }
    this.auditLogs.push({ actor_uid, target_uid, action, reason });
  }

  manageAdminAccount(
    callerUid: string | null,
    targetUid: string,
    targetEmail: string,
    role: Role,
    action: 'upsert' | 'delete',
    isActive = true
  ) {
    return this.withTransaction(() => {
      if (!callerUid) throw new Error('Authentication required.');
      const caller = this.admins.get(callerUid);
      if (!caller || !caller.is_active || caller.role !== 'super_admin') {
        throw new Error('Only an active Super Admin may manage admin or manager accounts.');
      }
      if (targetUid === callerUid) {
        throw new Error('Super Admin cannot modify or revoke their own account via application RPC.');
      }
      const existing = this.admins.get(targetUid);
      if (existing && existing.role === 'super_admin') {
        if (action === 'delete' || role !== 'super_admin' || !isActive) {
          throw new Error('Application RPC cannot modify existing Super Admin (D06).');
        }
      }
      if (action === 'delete') {
        if (!existing) throw new Error('Target does not exist.');
        this.permissions.delete(targetUid);
        this.admins.delete(targetUid);
        this.appendAudit(callerUid, targetUid, 'revoke_admin');
        return;
      }
      const auth = this.authUsers.get(targetUid);
      if (!auth || !auth.email_confirmed_at || auth.email.toLowerCase() !== targetEmail.trim().toLowerCase()) {
        throw new Error('Target auth.users verification mismatch.');
      }
      this.admins.set(targetUid, { uid: targetUid, email: auth.email.toLowerCase(), role, is_active: isActive });
      if (role === 'super_admin') {
        this.permissions.delete(targetUid);
      } else if (role === 'admin') {
        const cur = this.permissions.get(targetUid);
        if (cur) {
          this.permissions.set(targetUid, new Set(Array.from(cur).filter((k) => SENSITIVE_KEYS.includes(k))));
        }
      }
      this.appendAudit(callerUid, targetUid, 'upsert_admin');
    });
  }

  manageManagerPermissions(callerUid: string | null, targetUid: string, perms: Array<string | null>) {
    return this.withTransaction(() => {
      if (!callerUid) throw new Error('Authentication required.');
      const caller = this.admins.get(callerUid);
      if (!caller || !caller.is_active || caller.role !== 'super_admin') {
        throw new Error('Only an active Super Admin may configure granular staff permissions.');
      }
      if (targetUid === callerUid) {
        throw new Error('Super Admin cannot modify their own permissions.');
      }
      const target = this.admins.get(targetUid);
      if (!target || !target.is_active) throw new Error('Target missing or inactive.');
      if (target.role === 'super_admin') throw new Error('Super Admin cannot use admin_permissions.');

      if (perms.some((k) => k === null || k === undefined)) {
        throw new Error('Permission array cannot contain NULL elements.');
      }

      const clean = Array.from(new Set(perms as string[]));
      for (const k of clean) {
        if (k === 'admins.manage') throw new Error('admins.manage cannot be delegated.');
        const isOp = OPERATIONAL_KEYS.includes(k);
        const isSens = SENSITIVE_KEYS.includes(k);
        if (!isOp && !isSens) throw new Error(`Unknown permission key ${k}`);
        if (target.role === 'admin' && isOp) {
          throw new Error('Standard admin already holds operational baseline.');
        }
      }
      this.permissions.set(targetUid, new Set(clean));
      this.appendAudit(callerUid, targetUid, 'set_permissions');
    });
  }
}

test('RBAC Governance Model (Mocked): Option A privilege matrix, D06 protection, and audit rollback', () => {
  const db = new MockRbacDb();
  db.authUsers.set('super-1', { id: 'super-1', email: 'super1@dp.com', email_confirmed_at: '2026-01-01Z' });
  db.authUsers.set('super-2', { id: 'super-2', email: 'super2@dp.com', email_confirmed_at: '2026-01-01Z' });
  db.authUsers.set('admin-1', { id: 'admin-1', email: 'admin1@dp.com', email_confirmed_at: '2026-01-01Z' });
  db.authUsers.set('mgr-1', { id: 'mgr-1', email: 'mgr1@dp.com', email_confirmed_at: '2026-01-01Z' });
  db.admins.set('super-1', { uid: 'super-1', email: 'super1@dp.com', role: 'super_admin', is_active: true });
  db.admins.set('super-2', { uid: 'super-2', email: 'super2@dp.com', role: 'super_admin', is_active: true });
  db.admins.set('admin-1', { uid: 'admin-1', email: 'admin1@dp.com', role: 'admin', is_active: true });
  db.admins.set('mgr-1', { uid: 'mgr-1', email: 'mgr1@dp.com', role: 'manager', is_active: true });

  // Unauthorized / Manager / Admin cannot invoke governance RPCs
  assert.throws(() => db.manageAdminAccount(null, 'mgr-1', 'mgr1@dp.com', 'admin', 'upsert'));
  assert.throws(() => db.manageAdminAccount('mgr-1', 'admin-1', 'admin1@dp.com', 'manager', 'upsert'));
  assert.throws(() => db.manageAdminAccount('admin-1', 'mgr-1', 'mgr1@dp.com', 'admin', 'upsert'));
  assert.throws(() => db.manageManagerPermissions('admin-1', 'mgr-1', ['orders.view']));
  assert.throws(() => db.manageManagerPermissions('mgr-1', 'mgr-1', ['orders.view']));

  // Self-modification and existing super_admin demotion/deactivation/revocation blocked
  assert.throws(() => db.manageAdminAccount('super-1', 'super-1', 'super1@dp.com', 'admin', 'upsert'));
  assert.throws(() => db.manageAdminAccount('super-1', 'super-2', 'super2@dp.com', 'admin', 'upsert'));
  assert.throws(() => db.manageAdminAccount('super-1', 'super-2', 'super2@dp.com', 'super_admin', 'upsert', false));
  assert.throws(() => db.manageAdminAccount('super-1', 'super-2', 'super2@dp.com', 'super_admin', 'delete'));

  // Invalid keys, NULL elements & admins.manage delegation rejected
  assert.throws(() => db.manageManagerPermissions('super-1', 'mgr-1', ['admins.manage']));
  assert.throws(() => db.manageManagerPermissions('super-1', 'mgr-1', ['not.a.real.key']));
  assert.throws(() => db.manageManagerPermissions('super-1', 'mgr-1', ['orders.view', null]));

  // Option A: Admin already holds operational baseline without explicit row; explicit operational row rejected
  assert.equal(db.hasAdminPermission('admin-1', 'orders.view'), true);
  assert.equal(db.hasAdminPermission('admin-1', 'orders.export'), false);
  assert.throws(() => db.manageManagerPermissions('super-1', 'admin-1', ['orders.view']));

  // Admin receives sensitive permissions ONLY when explicitly granted
  db.manageManagerPermissions('super-1', 'admin-1', ['orders.export', 'payments.verify_manual']);
  assert.equal(db.hasAdminPermission('admin-1', 'orders.export'), true);
  assert.equal(db.hasAdminPermission('admin-1', 'payments.verify_manual'), true);
  assert.equal(db.hasAdminPermission('admin-1', 'payments.config'), false);

  // Manager has zero implicit keys; gets only explicitly granted permissions
  assert.equal(db.hasAdminPermission('mgr-1', 'orders.view'), false);
  db.manageManagerPermissions('super-1', 'mgr-1', ['orders.view', 'catalog.view']);
  assert.equal(db.hasAdminPermission('mgr-1', 'orders.view'), true);
  assert.equal(db.hasAdminPermission('mgr-1', 'catalog.products.write'), false);

  // Audit insertion failure rolls back entire transaction cleanly
  db.failNextAuditInsert = true;
  assert.throws(() => db.manageManagerPermissions('super-1', 'mgr-1', ['cms.view']));
  assert.equal(db.hasAdminPermission('mgr-1', 'cms.view'), false);
  assert.equal(db.hasAdminPermission('mgr-1', 'orders.view'), true);
});

test('RBAC Governance Model (Mocked): lock-serialized concurrent permission replacement and manager->admin promotion', async () => {
  const db = new MockRbacDb();
  db.authUsers.set('super-1', { id: 'super-1', email: 'super1@dp.com', email_confirmed_at: '2026-01-01Z' });
  db.authUsers.set('mgr-1', { id: 'mgr-1', email: 'mgr1@dp.com', email_confirmed_at: '2026-01-01Z' });
  db.admins.set('super-1', { uid: 'super-1', email: 'super1@dp.com', role: 'super_admin', is_active: true });
  db.admins.set('mgr-1', { uid: 'mgr-1', email: 'mgr1@dp.com', role: 'manager', is_active: true });

  let locked = false;
  async function withLock(fn: () => void) {
    while (locked) await new Promise((r) => setTimeout(r, 4));
    locked = true;
    try {
      await new Promise((r) => setTimeout(r, 10));
      fn();
    } finally {
      locked = false;
    }
  }

  // Simulate concurrent permission grant (orders.view + orders.export) racing with promotion to admin
  await Promise.all([
    withLock(() => db.manageManagerPermissions('super-1', 'mgr-1', ['orders.view', 'orders.export'])),
    withLock(() => db.manageAdminAccount('super-1', 'mgr-1', 'mgr1@dp.com', 'admin', 'upsert')),
  ]);

  const finalAcct = db.admins.get('mgr-1');
  assert.equal(finalAcct?.role, 'admin');
  // Operational key pruned cleanly while sensitive key preserved across promotion
  assert.equal(db.permissions.get('mgr-1')?.has('orders.view'), false);
  assert.equal(db.permissions.get('mgr-1')?.has('orders.export'), true);
  assert.equal(db.hasAdminPermission('mgr-1', 'orders.view'), true);
  assert.equal(db.hasAdminPermission('mgr-1', 'orders.export'), true);
  assert.equal(db.auditLogs.length, 2);
});

