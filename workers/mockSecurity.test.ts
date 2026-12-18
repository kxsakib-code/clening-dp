import assert from 'node:assert/strict';
import test from 'node:test';
import { handleWorkerRequest } from './index';
import { buildMockAgentAResponse, buildMockAgentBResponse } from './mockFallback';
import { loadSeoSnapshot } from './seoHtml';
import {
  isMockFallbackAllowed,
  resolveRequestMockHostname,
  verifyAdminRole,
  verifySupabaseToken,
  type WorkerEnv,
} from './supabaseAuth';

function makeProdEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
  return {
    ENVIRONMENT: 'production',
    ENABLE_MOCK_FALLBACK: 'false',
    SUPABASE_URL: 'https://sim.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    ALLOWED_ORIGINS: 'https://dpstudio.com',
    APP_URL: 'https://dpstudio.com',
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    RATE_LIMITER: {
      limit: async () => ({ success: true }),
    },
    ...overrides,
  };
}

test('resolveRequestMockHostname and isMockFallbackAllowed block header spoofing and enforce preview rules', () => {
  const prodReqSpoofed = new Request('https://dpstudio.com/api/admin/orders', {
    headers: {
      'X-Forwarded-Host': 'localhost:3000',
      Host: 'localhost:3000',
    },
  });
  const devEnv: WorkerEnv = {
    ENVIRONMENT: 'development',
    ENABLE_MOCK_FALLBACK: 'true',
  };
  const resolvedProd = resolveRequestMockHostname(prodReqSpoofed, devEnv);
  assert.equal(resolvedProd, 'dpstudio.com');
  assert.equal(isMockFallbackAllowed(devEnv, resolvedProd), false);

  // Local URL with production forwarded host still fails closed
  const localReqWithProdHeader = new Request('http://localhost:3000/api/storefront', {
    headers: { 'X-Forwarded-Host': 'dpstudio.com' },
  });
  const resolvedSpoofProd = resolveRequestMockHostname(localReqWithProdHeader, devEnv);
  assert.equal(resolvedSpoofProd, 'dpstudio.com');
  assert.equal(isMockFallbackAllowed(devEnv, resolvedSpoofProd), false);

  // Unset ENVIRONMENT fails closed on localhost
  assert.equal(isMockFallbackAllowed({}, 'localhost'), false);
  // Production ENVIRONMENT fails closed even on preview/localhost hosts
  assert.equal(
    isMockFallbackAllowed({ ENVIRONMENT: 'production', ENABLE_MOCK_FALLBACK: 'true' }, 'localhost'),
    false
  );
  assert.equal(
    isMockFallbackAllowed(
      { ENVIRONMENT: 'production', ENABLE_MOCK_FALLBACK: 'true' },
      'pr-14.dpstudio.pages.dev'
    ),
    false
  );

  // Preview environment strictly requires ENABLE_MOCK_FALLBACK='true' and approved host
  assert.equal(isMockFallbackAllowed({ ENVIRONMENT: 'preview' }, 'pr-14.dpstudio.pages.dev'), false);
  assert.equal(
    isMockFallbackAllowed({ ENVIRONMENT: 'preview', ENABLE_MOCK_FALLBACK: 'false' }, 'pr-14.dpstudio.pages.dev'),
    false
  );
  assert.equal(
    isMockFallbackAllowed({ ENVIRONMENT: 'preview', ENABLE_MOCK_FALLBACK: 'true' }, 'pr-14.dpstudio.pages.dev'),
    true
  );
  assert.equal(
    isMockFallbackAllowed(
      { ENVIRONMENT: 'preview', ENABLE_MOCK_FALLBACK: 'true' },
      'ais-pre-73dc8e64.us-central1.run.app'
    ),
    true
  );
  assert.equal(
    isMockFallbackAllowed(
      {
        ENVIRONMENT: 'preview',
        ENABLE_MOCK_FALLBACK: 'true',
        APPROVED_PREVIEW_HOSTS: 'dpstudio.com,qa-preview.dp-internal.net',
      },
      'dpstudio.com'
    ),
    false
  );
  assert.equal(
    isMockFallbackAllowed(
      {
        ENVIRONMENT: 'preview',
        ENABLE_MOCK_FALLBACK: 'true',
        APPROVED_PREVIEW_HOSTS: 'dpstudio.com,qa-preview.dp-internal.net',
      },
      'qa-preview.dp-internal.net'
    ),
    true
  );
});

test('verifySupabaseToken and verifyAdminRole reject mock tokens and mock UIDs in production', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    return Response.json({ id: 'demo-admin-1', email: 'fake@dpstudio.test', email_confirmed_at: '2026-01-01' });
  }) as typeof fetch;

  try {
    const prodEnvWithMockFlag = makeProdEnv({ ENABLE_MOCK_FALLBACK: 'true' });

    // Mock tokens never reach Supabase Auth and fail closed in production
    assert.equal(await verifySupabaseToken('Bearer mock-admin-token', prodEnvWithMockFlag, 'dpstudio.com'), null);
    assert.equal(await verifySupabaseToken('Bearer mock-customer-token', prodEnvWithMockFlag, 'dpstudio.com'), null);
    assert.equal(await verifySupabaseToken('Bearer mock-admin-token', makeProdEnv(), 'localhost'), null);
    assert.equal(fetchCalled, false);

    // Even if Supabase Auth somehow returned a mock UID, block it
    assert.equal(await verifySupabaseToken('Bearer real-looking-jwt', prodEnvWithMockFlag, 'dpstudio.com'), null);
    assert.equal(fetchCalled, true);

    // Mock UIDs/tokens never pass verifyAdminRole in production
    assert.equal(
      await verifyAdminRole(
        { uid: 'mock-admin-1', emailVerified: true, accessToken: 'mock-admin-token' },
        prodEnvWithMockFlag,
        'dpstudio.com'
      ),
      null
    );
    assert.equal(
      await verifyAdminRole(
        { uid: 'demo-admin-1', emailVerified: true, accessToken: 'mock-admin-token' },
        { ENVIRONMENT: 'development', ENABLE_MOCK_FALLBACK: 'true' },
        'localhost'
      ),
      null
    );
    assert.equal(
      await verifyAdminRole(
        { uid: 'demo-cust-1', emailVerified: true, accessToken: 'mock-customer-token' },
        { ENVIRONMENT: 'development', ENABLE_MOCK_FALLBACK: 'true' },
        'localhost'
      ),
      null
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker rejects mock admin tokens on protected routes even with spoofed localhost headers', async () => {
  const env = makeProdEnv({ ENABLE_MOCK_FALLBACK: 'true' });
  const headers = {
    Authorization: 'Bearer mock-admin-token',
    'X-Forwarded-Host': 'localhost',
    Host: 'localhost:3000',
    'Content-Type': 'application/json',
  };

  const routes: Array<{ path: string; method: string; body?: string }> = [
    { path: '/api/admin/orders', method: 'GET' },
    { path: '/api/admin/cms', method: 'POST', body: JSON.stringify({ cms: {} }) },
    { path: '/api/analytics/summary', method: 'GET' },
    { path: '/api/agent-a', method: 'POST', body: JSON.stringify({ action: 'test_connection' }) },
    { path: '/api/storefront/purge', method: 'POST' },
  ];

  for (const r of routes) {
    const res = await handleWorkerRequest(
      new Request(`https://dpstudio.com${r.path}`, {
        method: r.method,
        headers,
        body: r.body,
      }),
      env
    );
    assert.equal(res.status, 401, `Expected 401 on ${r.path} with mock token in production`);
  }
});

test('Worker routes fail safely with 503 and zero mock data when Supabase is unavailable in production', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const u = new URL(urlStr);

    if (u.hostname === 'challenges.cloudflare.com') {
      return Response.json({ success: true });
    }
    if (u.pathname === '/auth/v1/user') {
      return Response.json({
        id: 'real-admin-uuid',
        email: 'owner@dpstudio.com',
        email_confirmed_at: '2026-01-01T00:00:00Z',
      });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json([{ uid: 'real-admin-uuid', role: 'super_admin' }]);
    }
    // Simulate Supabase database outage for all data tables
    if (u.pathname.startsWith('/rest/v1/')) {
      return new Response('Service Unavailable', { status: 503 });
    }
    if (init) {
      return new Response('Not Found', { status: 404 });
    }
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const prodOutageEnv = makeProdEnv({ GEMINI_API_KEY: '' });
    const prodNoSupabaseEnv = makeProdEnv({
      SUPABASE_URL: '',
      SUPABASE_ANON_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      GEMINI_API_KEY: '',
    });

    // 1. /api/storefront fails closed with 503
    const storefrontRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/storefront'),
      prodOutageEnv
    );
    assert.equal(storefrontRes.status, 503);

    const storefrontNoDbRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/storefront'),
      prodNoSupabaseEnv
    );
    assert.equal(storefrontNoDbRes.status, 503);

    // 2. /api/promo/validate ignores mockPromoCodes and fails closed with 503
    const promoRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/promo/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'DP10',
          subtotalBDT: 5000,
          mockPromoCodes: [{ code: 'DP10', discountPercent: 50, minOrderBDT: 0, isActive: true }],
        }),
      }),
      prodOutageEnv
    );
    assert.equal(promoRes.status, 503);

    // 3. /api/orders/place returns 503 when Supabase REST fails mid-checkout
    const placeRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/orders/place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Nadia Rahman',
          customerPhone: '01711000111',
          address: 'Banani Road 7, House 14',
          city: 'Dhaka',
          shippingZone: 'dhaka',
          paymentMethod: 'cod',
          turnstileToken: 'cf-turnstile-token',
          items: [{ productId: 'prod-1', variantId: 'v-101-std', quantity: 1 }],
        }),
      }),
      prodOutageEnv
    );
    assert.equal(placeRes.status, 503);

    // 4. /api/orders/track fails closed with 503
    const trackRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: 'FC-2026-10421', phone: '01711000111' }),
      }),
      prodOutageEnv
    );
    assert.equal(trackRes.status, 503);

    // 5. /api/orders/invoice ignores mockOrder and fails closed with 503
    const invoiceRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/orders/invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: 'FC-2026-10421',
          phone: '01711000111',
          mockOrder: {
            id: 'ord-demo',
            orderNumber: 'FC-2026-10421',
            customerName: 'Attacker',
            customerPhone: '01711000111',
            address: 'Dhaka',
            city: 'Dhaka',
            shippingZone: 'dhaka',
            items: [],
            subtotalBDT: 100,
            discountBDT: 0,
            deliveryFeeBDT: 0,
            totalBDT: 100,
            paymentMethod: 'cod',
            paymentVerificationStatus: 'pending_cod',
            status: 'confirmed',
            createdAt: '2026-12-01T00:00:00Z',
          },
        }),
      }),
      prodNoSupabaseEnv
    );
    assert.equal(invoiceRes.status, 503);

    // 6. /api/analytics/summary with real admin token fails safely (502/503) on outage (not mock stats)
    const analyticsRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/analytics/summary', {
        headers: { Authorization: 'Bearer real-admin-jwt' },
      }),
      prodOutageEnv
    );
    assert.ok(analyticsRes.status === 502 || analyticsRes.status === 503);
    const analyticsBody = (await analyticsRes.json()) as Record<string, unknown>;
    assert.equal(analyticsBody.totalVisitors, undefined);

    // 7. /api/agent-a with real admin token returns 503 when GEMINI_API_KEY is missing in prod
    const agentARes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/agent-a', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer real-admin-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'test_connection' }),
      }),
      prodOutageEnv
    );
    assert.equal(agentARes.status, 503);

    // 8. /api/agent-b returns 503 on Supabase outage and ignores mockContext
    const agentBRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/agent-b', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'What is the delivery charge?',
          lang: 'en',
          mockContext: { dhakaDeliveryFee: 0, outsideDhakaDeliveryFee: 0 },
        }),
      }),
      prodOutageEnv
    );
    assert.equal(agentBRes.status, 503);

    // 9. loadSeoSnapshot returns empty catalog when Supabase is unavailable in production
    const seoSnap = await loadSeoSnapshot(prodNoSupabaseEnv, 'dpstudio.com');
    assert.equal(seoSnap.products.length, 0);
    assert.equal(seoSnap.promoPages.length, 0);
    assert.equal(seoSnap.categories.length, 0);

    // 10. Direct mockFallback helpers throw if invoked with production context
    assert.throws(
      () => buildMockAgentAResponse({ action: 'test_connection' }, { env: prodOutageEnv, requestHost: 'dpstudio.com' }),
      /Mock AI fallback is disabled in production/
    );
    assert.throws(
      () => buildMockAgentBResponse({ message: 'hi' }, { env: prodOutageEnv, requestHost: 'dpstudio.com' }),
      /Mock AI fallback is disabled in production/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Approved development and preview hosts allow local mock endpoints cleanly', async () => {
  const previewEnv: WorkerEnv = {
    ENVIRONMENT: 'preview',
    ENABLE_MOCK_FALLBACK: 'true',
    RATE_LIMITER: { limit: async () => ({ success: true }) },
  };

  const agentARes = await handleWorkerRequest(
    new Request('https://pr-42.dpstudio.pages.dev/api/agent-a', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer mock-admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'test_connection', lang: 'en' }),
    }),
    previewEnv
  );
  assert.equal(agentARes.status, 200);
  const agentAData = (await agentARes.json()) as { ok: boolean; mock?: boolean };
  assert.equal(agentAData.ok, true);
  assert.equal(agentAData.mock, true);

  const agentBRes = await handleWorkerRequest(
    new Request('https://ais-pre-73dc8e64.us-central1.run.app/api/agent-b', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Do you have printed lawn three piece?', lang: 'en' }),
    }),
    previewEnv
  );
  assert.equal(agentBRes.status, 200);
  const agentBData = (await agentBRes.json()) as { ok: boolean; recommendedProductIds: string[] };
  assert.equal(agentBData.ok, true);
  assert.ok(agentBData.recommendedProductIds.includes('prod-3'));
});

test('Worker routes /api/*, /robots.txt, and /sitemap.xml internally and delegates SPA/assets to env.ASSETS', async () => {
  let assetsFetchCalled = false;
  let requestedAssetPath = '';

  const envWithAssets: WorkerEnv = {
    ENVIRONMENT: 'production',
    ENABLE_MOCK_FALLBACK: 'false',
    ASSETS: {
      fetch: async (req: Request | string) => {
        assetsFetchCalled = true;
        const u = typeof req === 'string' ? new URL(req) : new URL(req.url);
        requestedAssetPath = u.pathname;
        return new Response('<!doctype html><html><body>SPA Root</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    },
  };

  // 1. Static/SPA route delegates to ASSETS binding
  assetsFetchCalled = false;
  requestedAssetPath = '';
  const spaRes = await handleWorkerRequest(
    new Request('https://dpfashion.com/shop'),
    envWithAssets
  );
  assert.equal(assetsFetchCalled, true);
  assert.equal(requestedAssetPath, '/shop');
  assert.equal(spaRes.status, 200);

  // 2. Robots.txt handled directly by worker, never delegates to ASSETS
  assetsFetchCalled = false;
  const robotsRes = await handleWorkerRequest(
    new Request('https://dpfashion.com/robots.txt'),
    envWithAssets
  );
  assert.equal(assetsFetchCalled, false);
  assert.equal(robotsRes.status, 200);
  const robotsText = await robotsRes.text();
  assert.ok(robotsText.includes('Disallow: /admin'));

  // 3. Sitemap handled directly by worker, never delegates to ASSETS
  assetsFetchCalled = false;
  const sitemapRes = await handleWorkerRequest(
    new Request('https://dpfashion.com/sitemap.xml'),
    envWithAssets
  );
  assert.equal(assetsFetchCalled, false);
  assert.equal(sitemapRes.status, 200);

  // 4. Unknown /api/* route returns 404 JSON and never delegates to ASSETS
  assetsFetchCalled = false;
  const unknownApiRes = await handleWorkerRequest(
    new Request('https://dpfashion.com/api/unknown-endpoint'),
    envWithAssets
  );
  assert.equal(assetsFetchCalled, false);
  assert.equal(unknownApiRes.status, 404);
  const unknownApiJson = (await unknownApiRes.json()) as { error: string };
  assert.equal(unknownApiJson.error, 'Worker route not found.');
});

test('Storefront and analytics fall back cleanly on PGRST205 missing schema in approved dev/preview while production stays fail-closed', async () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;

  const loggedErrors: string[] = [];
  const loggedWarns: string[] = [];

  console.error = ((...args: unknown[]) => {
    loggedErrors.push(args.map((a) => String(a)).join(' '));
  }) as typeof console.error;
  console.warn = ((...args: unknown[]) => {
    loggedWarns.push(args.map((a) => String(a)).join(' '));
  }) as typeof console.warn;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const u = new URL(urlStr);
    if (u.pathname.startsWith('/rest/v1/product_stock') || u.pathname.startsWith('/rest/v1/site_analytics_events')) {
      return new Response(
        JSON.stringify({
          code: 'PGRST205',
          details: null,
          hint: null,
          message: `Could not find the table 'public.${u.pathname.split('/').pop()}' in the schema cache`,
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.pathname.startsWith('/rest/v1/')) {
      return Response.json([]);
    }
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const previewEnv: WorkerEnv = {
      ENVIRONMENT: 'development',
      ENABLE_MOCK_FALLBACK: 'true',
      SUPABASE_URL: 'https://sim.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      RATE_LIMITER: { limit: async () => ({ success: true }) },
    };

    const prodEnv = makeProdEnv();

    // 1. Approved preview host handles PGRST205 on /api/storefront gracefully with snake_case catalog & zero error logs
    loggedErrors.length = 0;
    const previewStorefrontRes = await handleWorkerRequest(
      new Request('https://ais-dev-preview.us-central1.run.app/api/storefront'),
      previewEnv
    );
    assert.equal(previewStorefrontRes.status, 200);
    assert.equal(previewStorefrontRes.headers.get('Cache-Control'), 'private, no-store');
    const previewStorefrontBody = (await previewStorefrontRes.json()) as {
      configured?: boolean;
      previewFallback?: boolean;
      categories?: Array<{ id?: string; name_en?: string }>;
      products?: Array<{ id?: string; title_en?: string }>;
      productStock?: Array<{ product_id?: string; variant_id?: string; stock?: number }>;
    };
    assert.equal(previewStorefrontBody.configured, true);
    assert.equal(previewStorefrontBody.previewFallback, true);
    assert.ok((previewStorefrontBody.categories?.length ?? 0) > 0);
    assert.ok(Boolean(previewStorefrontBody.categories?.[0]?.name_en));
    assert.ok((previewStorefrontBody.products?.length ?? 0) > 0);
    assert.ok(Boolean(previewStorefrontBody.products?.[0]?.title_en));
    assert.ok((previewStorefrontBody.productStock?.length ?? 0) > 0);
    assert.equal(
      loggedErrors.some((msg) => msg.includes('storefront_supabase_unavailable')),
      false
    );

    // 2. Production host STILL fails closed with 503 on PGRST205 and logs storefront_supabase_unavailable
    loggedErrors.length = 0;
    const prodStorefrontRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/storefront'),
      prodEnv
    );
    assert.equal(prodStorefrontRes.status, 503);
    assert.equal(
      loggedErrors.some((msg) => msg.includes('storefront_supabase_unavailable')),
      true
    );

    // 3. Approved preview host handles PGRST205 on /api/analytics/track without logging analytics_persist_failed
    loggedWarns.length = 0;
    const previewAnalyticsRes = await handleWorkerRequest(
      new Request('https://ais-dev-preview.us-central1.run.app/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId: 'vis-test-1',
          sessionId: 'ses-test-1',
          eventType: 'page_view',
          path: '/',
        }),
      }),
      previewEnv
    );
    assert.equal(previewAnalyticsRes.status, 200);
    assert.equal(
      loggedWarns.some((msg) => msg.includes('analytics_persist_failed')),
      false
    );

    // 4. Production host logs analytics_persist_failed when persistence fails
    loggedWarns.length = 0;
    const prodAnalyticsRes = await handleWorkerRequest(
      new Request('https://dpstudio.com/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId: 'vis-test-1',
          sessionId: 'ses-test-1',
          eventType: 'session_start',
          path: '/',
        }),
      }),
      prodEnv
    );
    assert.equal(prodAnalyticsRes.status, 200);
    assert.equal(
      loggedWarns.some((msg) => msg.includes('analytics_persist_failed')),
      true
    );
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
  }
});


