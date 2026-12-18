import assert from 'node:assert/strict';
import test from 'node:test';
import { handleWorkerRequest } from './index';
import type { WorkerEnv } from './supabaseAuth';

function makeBootstrapEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
  return {
    ENVIRONMENT: 'production',
    ENABLE_MOCK_FALLBACK: 'false',
    SUPABASE_URL: 'https://clnzmkavnykfqzsrypkz.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_test_anon',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_service_role',
    INITIAL_SUPER_ADMIN_EMAIL: 'sakib.trisutro@gmail.com',
    ALLOWED_ORIGINS: 'https://dpfashion.com',
    APP_URL: 'https://dpfashion.com',
    RATE_LIMITER: {
      limit: async () => ({ success: true }),
    },
    ...overrides,
  };
}

test('Bootstrap Security: rejects unauthenticated, malformed, invalid JWT, and mock-token requests with 401', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      return Response.json({ error: 'invalid_jwt' }, { status: 401 });
    }
    throw new Error(`Unexpected downstream call for invalid auth: ${u.pathname}`);
  }) as typeof fetch;

  try {
    const env = makeBootstrapEnv();

    const noHeader = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', { method: 'POST' }),
      env
    );
    assert.equal(noHeader.status, 401);

    const basicHeader = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { Authorization: 'Basic abc123' },
      }),
      env
    );
    assert.equal(basicHeader.status, 401);

    const invalidJwt = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { Authorization: 'Bearer forged.jwt.token' },
      }),
      env
    );
    assert.equal(invalidJwt.status, 401);

    // Even in approved preview mock mode, bootstrap must reject mock-admin-token with 401
    const previewMockEnv = makeBootstrapEnv({
      ENVIRONMENT: 'preview',
      ENABLE_MOCK_FALLBACK: 'true',
      APPROVED_PREVIEW_HOSTS: 'preview.dpfashion.pages.dev',
    });
    const mockAttempt = await handleWorkerRequest(
      new Request('https://preview.dpfashion.pages.dev/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { Authorization: 'Bearer mock-admin-token' },
      }),
      previewMockEnv
    );
    assert.equal(mockAttempt.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Bootstrap Security: rejects unverified owner email and wrong authenticated users with 403 without calling RPC', async () => {
  const originalFetch = globalThis.fetch;
  let rpcCalled = false;
  let authUserPayload: Record<string, unknown> = {};

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      return Response.json(authUserPayload);
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json([]);
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      rpcCalled = true;
      return Response.json({ ok: true });
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeBootstrapEnv();

    // 1. Correct email, but email_confirmed_at is null (unverified)
    authUserPayload = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'sakib.trisutro@gmail.com',
      email_confirmed_at: null,
    };
    const unverifiedRes = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { Authorization: 'Bearer unverified-owner-jwt' },
      }),
      env
    );
    assert.equal(unverifiedRes.status, 403);
    assert.equal(rpcCalled, false);

    // 2. Verified email belonging to a different user (wrong email)
    authUserPayload = {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'attacker@example.com',
      email_confirmed_at: '2026-12-01T00:00:00Z',
    };
    const wrongUserRes = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { Authorization: 'Bearer attacker-jwt' },
      }),
      env
    );
    assert.equal(wrongUserRes.status, 403);
    assert.equal(rpcCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Bootstrap Security: binds target UUID strictly to verified auth.users caller and ignores forged body UIDs', async () => {
  const originalFetch = globalThis.fetch;
  let capturedRpcArgs: Record<string, unknown> | null = null;
  const VERIFIED_OWNER_UID = '33333333-3333-4333-8333-333333333333';
  const ATTACKER_INJECTED_UID = '99999999-9999-4999-8999-999999999999';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      return Response.json({
        id: VERIFIED_OWNER_UID,
        email: 'SAKIB.TRISUTRO@GMAIL.COM',
        email_confirmed_at: '2026-12-01T00:00:00Z',
      });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json([]);
    }
    if (u.pathname === '/rest/v1/rpc/initialize_first_super_admin') {
      capturedRpcArgs = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return Response.json({
        ok: true,
        uid: VERIFIED_OWNER_UID,
        email: 'sakib.trisutro@gmail.com',
        role: 'super_admin',
      });
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeBootstrapEnv();
    const res = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner-jwt',
        },
        body: JSON.stringify({
          uid: ATTACKER_INJECTED_UID,
          p_uid: ATTACKER_INJECTED_UID,
          targetUid: ATTACKER_INJECTED_UID,
          p_expected_email: 'attacker@example.com',
        }),
      }),
      env
    );

    assert.equal(res.status, 201);
    assert.deepEqual(capturedRpcArgs, {
      p_uid: VERIFIED_OWNER_UID,
      p_expected_email: 'sakib.trisutro@gmail.com',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Bootstrap Security: prevents replay once bootstrapped and handles concurrent initialization races with 409', async () => {
  const originalFetch = globalThis.fetch;
  const OWNER_UID = '33333333-3333-4333-8333-333333333333';
  let adminsRows: Array<{ uid: string; role: string }> = [];
  let lockBusy = false;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      return Response.json({
        id: OWNER_UID,
        email: 'sakib.trisutro@gmail.com',
        email_confirmed_at: '2026-12-01T00:00:00Z',
      });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json(adminsRows);
    }
    if (u.pathname === '/rest/v1/rpc/initialize_first_super_admin') {
      // Simulate PostgreSQL LOCK TABLE public.admins IN EXCLUSIVE MODE serialization
      while (lockBusy) {
        await new Promise((r) => setTimeout(r, 5));
      }
      lockBusy = true;
      try {
        await new Promise((r) => setTimeout(r, 15));
        if (adminsRows.length > 0) {
          return Response.json(
            { message: 'Initial super admin has already been provisioned.' },
            { status: 400 }
          );
        }
        adminsRows = [{ uid: OWNER_UID, role: 'super_admin' }];
        return Response.json({
          ok: true,
          uid: OWNER_UID,
          email: 'sakib.trisutro@gmail.com',
          role: 'super_admin',
        });
      } finally {
        lockBusy = false;
      }
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeBootstrapEnv();

    // Concurrent race: two simultaneous requests both pass pre-select before either commits
    const [res1, res2] = await Promise.all([
      handleWorkerRequest(
        new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
          method: 'POST',
          headers: { Authorization: 'Bearer owner-jwt' },
        }),
        env
      ),
      handleWorkerRequest(
        new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
          method: 'POST',
          headers: { Authorization: 'Bearer owner-jwt' },
        }),
        env
      ),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    // Subsequent replay attempt is rejected with 409 Conflict
    const replayRes = await handleWorkerRequest(
      new Request('https://dpfashion.com/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { Authorization: 'Bearer owner-jwt' },
      }),
      env
    );
    assert.equal(replayRes.status, 409);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
