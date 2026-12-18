import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setTestSupabaseClient, type AppAuthUser } from './supabaseClient';
import { checkIsAdmin, fetchCurrentAdminRole } from './supabaseService';

interface QueryCall {
  table: string;
  col: string;
  val: unknown;
}

function createMockSupabase(
  lookup: (call: QueryCall) => { data: Array<Record<string, unknown>>; error: unknown }
): SupabaseClient {
  return {
    from: (table: string) => ({
      select: (_cols: string) => ({
        eq: async (col: string, val: unknown) => {
          const res = lookup({ table, col, val });
          return { data: res.data, error: res.error };
        },
      }),
    }),
  } as unknown as SupabaseClient;
}

test('checkIsAdmin: grants access for unique UID match with admin or super_admin role', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'real-uid-admin') {
      return { data: [{ uid: 'real-uid-admin', email: 'admin@dpfashion.com', role: 'admin' }], error: null };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const user: AppAuthUser = {
      uid: 'real-uid-admin',
      email: 'admin@dpfashion.com',
      displayName: 'Admin User',
      photoURL: null,
      emailVerified: true,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(user);
    assert.equal(ok, true);
  } finally {
    setTestSupabaseClient(null);
  }
});

test('checkIsAdmin: denies access if UID lookup returns multiple duplicate admin records', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'duplicate-uid') {
      return {
        data: [
          { uid: 'duplicate-uid', email: 'first@dpfashion.com', role: 'admin' },
          { uid: 'duplicate-uid', email: 'second@dpfashion.com', role: 'super_admin' },
        ],
        error: null,
      };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const user: AppAuthUser = {
      uid: 'duplicate-uid',
      email: 'admin@dpfashion.com',
      displayName: 'Dupe User',
      photoURL: null,
      emailVerified: true,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(user);
    assert.equal(ok, false, 'Multiple matching UID records must deny access');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('checkIsAdmin: denies access if record role is unknown or invalid', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'invalid-role-uid') {
      return { data: [{ uid: 'invalid-role-uid', email: 'staff@dpfashion.com', role: 'editor' }], error: null };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const user: AppAuthUser = {
      uid: 'invalid-role-uid',
      email: 'staff@dpfashion.com',
      displayName: 'Staff User',
      photoURL: null,
      emailVerified: true,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(user);
    assert.equal(ok, false, 'Unrecognized roles must not grant admin access');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('checkIsAdmin: allows verified email fallback when UID is absent but email matches uniquely', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid') {
      return { data: [], error: null };
    }
    if (call.table === 'admins' && call.col === 'email' && call.val === 'sakib.trisutro@gmail.com') {
      return {
        data: [{ uid: 'legacy-seeded-uuid', email: 'sakib.trisutro@gmail.com', role: 'super_admin' }],
        error: null,
      };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const user: AppAuthUser = {
      uid: 'new-auth-uid-1234',
      email: 'sakib.trisutro@gmail.com',
      displayName: 'Owner',
      photoURL: null,
      emailVerified: true,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(user);
    assert.equal(ok, true, 'Verified email fallback should grant access for single valid record');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('checkIsAdmin: denies email fallback if email is unverified', async () => {
  let emailChecked = false;
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid') {
      return { data: [], error: null };
    }
    if (call.table === 'admins' && call.col === 'email') {
      emailChecked = true;
      return { data: [{ uid: 'admin-uuid', email: 'target@dpfashion.com', role: 'admin' }], error: null };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const unverifiedUser: AppAuthUser = {
      uid: 'unverified-uid',
      email: 'target@dpfashion.com',
      displayName: 'Unverified',
      photoURL: null,
      emailVerified: false,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(unverifiedUser);
    assert.equal(ok, false, 'Unverified email must never be authorized via email fallback');
    assert.equal(emailChecked, false, 'Unverified user should not even trigger email fallback query');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('checkIsAdmin: denies email fallback if email lookup returns multiple duplicate admin records', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid') {
      return { data: [], error: null };
    }
    if (call.table === 'admins' && call.col === 'email' && call.val === 'dupe-email@dpfashion.com') {
      return {
        data: [
          { uid: 'uid-a', email: 'dupe-email@dpfashion.com', role: 'admin' },
          { uid: 'uid-b', email: 'dupe-email@dpfashion.com', role: 'admin' },
        ],
        error: null,
      };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const user: AppAuthUser = {
      uid: 'random-unmatched-uid',
      email: 'dupe-email@dpfashion.com',
      displayName: 'Dupe Email',
      photoURL: null,
      emailVerified: true,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(user);
    assert.equal(ok, false, 'Multiple matching email records must deny access');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('checkIsAdmin: denies access for mismatched non-admin user', async () => {
  const mockClient = createMockSupabase(() => ({ data: [], error: null }));
  setTestSupabaseClient(mockClient);
  try {
    const user: AppAuthUser = {
      uid: 'customer-uuid-999',
      email: 'customer@gmail.com',
      displayName: 'Customer',
      photoURL: null,
      emailVerified: true,
      getIdToken: async () => 'jwt',
    };
    const ok = await checkIsAdmin(user);
    assert.equal(ok, false);
  } finally {
    setTestSupabaseClient(null);
  }
});

test('fetchCurrentAdminRole: returns valid role for unique UID match', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'super-uid') {
      return { data: [{ role: 'super_admin' }], error: null };
    }
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'regular-uid') {
      return { data: [{ role: 'admin' }], error: null };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const role1 = await fetchCurrentAdminRole('super-uid');
    assert.equal(role1, 'super_admin');

    const role2 = await fetchCurrentAdminRole('regular-uid');
    assert.equal(role2, 'admin');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('fetchCurrentAdminRole: returns null for duplicate UID matches or unknown role', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'dupe-uid') {
      return { data: [{ role: 'super_admin' }, { role: 'admin' }], error: null };
    }
    if (call.table === 'admins' && call.col === 'uid' && call.val === 'unknown-role-uid') {
      return { data: [{ role: 'moderator' }], error: null };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    const roleDupe = await fetchCurrentAdminRole('dupe-uid');
    assert.equal(roleDupe, null, 'Duplicate UID matches must return null');

    const roleUnknown = await fetchCurrentAdminRole('unknown-role-uid');
    assert.equal(roleUnknown, null, 'Unrecognized roles must return null, never default to admin');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('fetchCurrentAdminRole: handles email fallback with verified status and duplicate prevention', async () => {
  const mockClient = createMockSupabase((call) => {
    if (call.table === 'admins' && call.col === 'uid') {
      return { data: [], error: null };
    }
    if (call.table === 'admins' && call.col === 'email' && call.val === 'sakib.trisutro@gmail.com') {
      return { data: [{ role: 'super_admin' }], error: null };
    }
    if (call.table === 'admins' && call.col === 'email' && call.val === 'dupe-role@dpfashion.com') {
      return { data: [{ role: 'admin' }, { role: 'admin' }], error: null };
    }
    return { data: [], error: null };
  });

  setTestSupabaseClient(mockClient);
  try {
    // Verified email fallback -> succeeds
    const roleVerified = await fetchCurrentAdminRole('new-uid-xyz', 'sakib.trisutro@gmail.com', true);
    assert.equal(roleVerified, 'super_admin');

    // Unverified email fallback -> denied (null)
    const roleUnverified = await fetchCurrentAdminRole('new-uid-xyz', 'sakib.trisutro@gmail.com', false);
    assert.equal(roleUnverified, null, 'Unverified email must not return admin role');

    // Duplicate email match -> denied (null)
    const roleDupeEmail = await fetchCurrentAdminRole('new-uid-xyz', 'dupe-role@dpfashion.com', true);
    assert.equal(roleDupeEmail, null, 'Duplicate matching email records must return null');
  } finally {
    setTestSupabaseClient(null);
  }
});

test('setTestSupabaseClient: refuses execution when browser window context is present', () => {
  const globalObj = globalThis as Record<string, unknown>;
  const hadWindow = Object.prototype.hasOwnProperty.call(globalObj, 'window');
  const prevWindow = globalObj.window;
  globalObj.window = {};
  try {
    assert.throws(() => setTestSupabaseClient(null), /restricted to Node\.js test environments/i);
  } finally {
    if (hadWindow) {
      globalObj.window = prevWindow;
    } else {
      delete globalObj.window;
    }
  }
});

