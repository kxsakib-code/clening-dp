import assert from 'node:assert/strict';
import test from 'node:test';
import { handleWorkerRequest } from './index';
import {
  isMockFallbackAllowed,
  verifyAdminRole,
  verifySupabaseToken,
  type WorkerEnv,
} from './supabaseAuth';

function makeEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
  return {
    ENVIRONMENT: 'production',
    ENABLE_MOCK_FALLBACK: 'false',
    SUPABASE_URL: 'https://sim.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    ALLOWED_ORIGINS: 'https://dpfashion.com',
    APP_URL: 'https://dpfashion.com',
    RATE_LIMITER: {
      limit: async () => ({ success: true }),
    },
    ...overrides,
  };
}

test('Database Auth & Authorization: verifySupabaseToken rejects malformed or unverified tokens', async () => {
  const env = makeEnv();
  assert.equal(await verifySupabaseToken(null, env), null);
  assert.equal(await verifySupabaseToken('Basic token123', env), null);
  assert.equal(await verifySupabaseToken('Bearer   ', env), null);
});

test('Database Auth & Authorization: verifyAdminRole enforces strict server-side table check', async () => {
  const originalFetch = globalThis.fetch;
  let selectQuery = '';

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const u = new URL(urlStr);
    if (u.pathname.includes('/rest/v1/admins')) {
      selectQuery = u.search;
      if (u.search.includes('uid=eq.admin-uuid')) {
        return Response.json([{ uid: 'admin-uuid', role: 'super_admin' }]);
      }
      if (u.search.includes('uid=eq.customer-uuid')) {
        return Response.json([]);
      }
      if (u.search.includes('uid=eq.dup-uid')) {
        return Response.json([
          { uid: 'dup-uid', role: 'super_admin' },
          { uid: 'dup-uid', role: 'admin' },
        ]);
      }
      if (u.search.includes('uid=eq.unknown-role-uid')) {
        return Response.json([{ uid: 'unknown-role-uid', role: 'editor' }]);
      }
      if (u.search.includes('uid=eq.fallback-uid')) {
        return Response.json([]);
      }
      if (u.search.includes('email=eq.sakib.trisutro%40gmail.com')) {
        return Response.json([{ uid: 'legacy-uid', role: 'super_admin' }]);
      }
      if (u.search.includes('email=eq.dup%40dpfashion.com')) {
        return Response.json([
          { uid: 'u1', role: 'admin' },
          { uid: 'u2', role: 'super_admin' },
        ]);
      }
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeEnv();
    const adminRole = await verifyAdminRole(
      { uid: 'admin-uuid', emailVerified: true, accessToken: 'real-jwt' },
      env
    );
    assert.equal(adminRole, 'super_admin');
    assert.ok(selectQuery.includes('uid=eq.admin-uuid'));

    const customerRole = await verifyAdminRole(
      { uid: 'customer-uuid', emailVerified: true, accessToken: 'real-jwt' },
      env
    );
    assert.equal(customerRole, null);

    // Duplicate UID records must deny access
    assert.equal(
      await verifyAdminRole(
        { uid: 'dup-uid', email: 'sakib.trisutro@gmail.com', emailVerified: true, accessToken: 'real-jwt' },
        env
      ),
      null
    );

    // Unknown/unrecognized role must return null (never default to admin)
    assert.equal(
      await verifyAdminRole(
        { uid: 'unknown-role-uid', email: 'sakib.trisutro@gmail.com', emailVerified: true, accessToken: 'real-jwt' },
        env
      ),
      null
    );

    // Unverified email must NOT fall back to email lookup
    assert.equal(
      await verifyAdminRole(
        { uid: 'fallback-uid', email: 'sakib.trisutro@gmail.com', emailVerified: false, accessToken: 'real-jwt' },
        env
      ),
      null
    );

    // Verified email falls back cleanly when UID lookup returns empty
    assert.equal(
      await verifyAdminRole(
        { uid: 'fallback-uid', email: 'sakib.trisutro@gmail.com', emailVerified: true, accessToken: 'real-jwt' },
        env
      ),
      'super_admin'
    );

    // Duplicate email records must deny access
    assert.equal(
      await verifyAdminRole(
        { uid: 'fallback-uid', email: 'dup@dpfashion.com', emailVerified: true, accessToken: 'real-jwt' },
        env
      ),
      null
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Database Auth & Authorization: protected admin endpoints reject unauthorized callers with 401/403', async () => {
  const env = makeEnv();
  const resNoAuth = await handleWorkerRequest(
    new Request('https://dpfashion.com/api/admin/orders', {
      method: 'GET',
    }),
    env
  );
  assert.equal(resNoAuth.status, 401);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const u = new URL(urlStr);
    if (u.pathname.includes('/auth/v1/user')) {
      return Response.json({
        id: 'cust-uuid-1',
        email: 'customer@example.com',
        email_confirmed_at: '2026-01-01T00:00:00Z',
      });
    }
    if (u.pathname.includes('/rest/v1/admins')) {
      return Response.json([]); // not an admin
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const resCustomerAuth = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/orders', {
        method: 'GET',
        headers: { Authorization: 'Bearer customer-jwt' },
      }),
      env
    );
    assert.equal(resCustomerAuth.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Production Configuration & Canonical Identity: canonical domain dpfashion.com is recognized as production', async () => {
  const env = makeEnv();
  assert.equal(isMockFallbackAllowed(env, 'dpfashion.com'), false);
  assert.equal(isMockFallbackAllowed(env, 'www.dpfashion.com'), false);
  assert.equal(isMockFallbackAllowed(env, 'localhost'), false); // production environment fails closed on localhost
});
