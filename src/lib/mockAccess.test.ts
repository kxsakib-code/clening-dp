import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateFrontendMockAccess,
  isApprovedPreviewHostname,
  isProductionHostname,
  normalizeHostname,
} from './mockAccess';
import {
  getMockSessionRole,
  getMockSessionUser,
  getMockState,
  isMockStoreRuntimeAllowed,
  resetMockStore,
  setMockSessionRole,
} from './mockStore';

function createMemoryStorage(initial?: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial || {}));
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    _dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

test('normalizeHostname strips ports, lowercases, and preserves bracketed IPv6', () => {
  assert.equal(normalizeHostname('DPStudio.COM:443'), 'dpstudio.com');
  assert.equal(normalizeHostname('  localhost:3000 '), 'localhost');
  assert.equal(normalizeHostname('[::1]:3000'), '[::1]');
  assert.equal(normalizeHostname('::1'), '::1');
  assert.equal(normalizeHostname(''), '');
  assert.equal(normalizeHostname(undefined), '');
});

test('hostname classification separates known/unknown production hosts from approved dev/preview hosts', () => {
  const prodHosts = [
    'dpstudio.com',
    'www.dpstudio.com',
    'digitalpointfashion.com',
    'www.digitalpointfashion.com',
    'fuglucollection.com',
    'www.fuglucollection.com',
    'shop.example.com',
    'dp-studio-prod.web.app',
    'custom-prod-service.us-central1.run.app',
    '',
    undefined,
  ];
  for (const host of prodHosts) {
    assert.equal(isProductionHostname(host), true, `Expected production host: ${String(host)}`);
    assert.equal(isApprovedPreviewHostname(host), false, `Expected non-preview host: ${String(host)}`);
  }

  const previewHosts = [
    'localhost',
    'localhost:3000',
    '127.0.0.1',
    '0.0.0.0',
    '::1',
    '[::1]',
    'pr-18.dpstudio.pages.dev',
    'preview.aistudio.google.com',
    'xyz.googleusercontent.com',
    'dpstudio.local',
    'ais-dev-abc123.us-west1.run.app',
    'ais-pre-abc123.europe-west1.run.app',
  ];
  for (const host of previewHosts) {
    assert.equal(isProductionHostname(host), false, `Expected non-production host: ${host}`);
    assert.equal(isApprovedPreviewHostname(host), true, `Expected approved preview host: ${host}`);
  }
});

test('custom approvedPreviewHosts rejects wildcards, bare TLDs, and known production hosts', () => {
  const csv = '*,*.dpstudio.com,com,dpstudio.com,fuglucollection.com,qa-preview.dp-internal.net';
  assert.equal(isApprovedPreviewHostname('dpstudio.com', csv), false);
  assert.equal(isApprovedPreviewHostname('sub.dpstudio.com', csv), false);
  assert.equal(isApprovedPreviewHostname('fuglucollection.com', csv), false);
  assert.equal(isApprovedPreviewHostname('random.example.com', csv), false);
  assert.equal(isApprovedPreviewHostname('qa-preview.dp-internal.net', csv), true);
  assert.equal(isProductionHostname('qa-preview.dp-internal.net', csv), false);
});

test('evaluateFrontendMockAccess strictly blocks production builds and production hosts', () => {
  // Production host never allows mock even if every dev/mock flag is forced on
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: true,
      isProdBuild: false,
      environment: 'development',
      enableMockFallback: 'true',
      hostname: 'dpstudio.com',
      approvedPreviewHosts: 'dpstudio.com',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: 'preview',
      enableMockFallback: 'true',
      hostname: 'www.dpstudio.com',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: 'preview',
      enableMockFallback: 'true',
      hostname: 'dp-prod.web.app',
    }),
    false
  );

  // Production build on localhost/pages.dev fails closed unless preview/test + true
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: 'production',
      enableMockFallback: 'true',
      hostname: 'localhost',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: undefined,
      enableMockFallback: 'true',
      hostname: 'pr-1.dpstudio.pages.dev',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: 'preview',
      enableMockFallback: 'false',
      hostname: 'pr-1.dpstudio.pages.dev',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: true, // even if misconfigured alongside isProdBuild
      isProdBuild: true,
      environment: 'production',
      enableMockFallback: 'true',
      hostname: 'localhost',
    }),
    false
  );

  // Explicit preview build on approved preview hosts succeeds
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: 'preview',
      enableMockFallback: 'true',
      hostname: 'pr-1.dpstudio.pages.dev',
    }),
    true
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: false,
      isProdBuild: true,
      environment: 'preview',
      enableMockFallback: 'true',
      hostname: 'ais-pre-73dc8e64.us-central1.run.app',
    }),
    true
  );

  // Local Vite dev server on localhost / AI Studio dev host succeeds unless explicitly disabled
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: true,
      isProdBuild: false,
      environment: 'development',
      enableMockFallback: 'true',
      hostname: 'localhost',
    }),
    true
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: true,
      isProdBuild: false,
      environment: 'development',
      enableMockFallback: 'false',
      hostname: 'localhost',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: true,
      isProdBuild: false,
      environment: 'staging',
      enableMockFallback: 'true',
      hostname: 'localhost',
    }),
    false
  );
  assert.equal(
    evaluateFrontendMockAccess({
      isDev: true,
      isProdBuild: false,
      environment: 'development',
      enableMockFallback: 'invalid-value',
      hostname: 'localhost',
    }),
    false
  );
});

test('mockStore locks down mock sessions and state in production browser hostnames', () => {
  const g = globalThis as unknown as { window?: unknown };
  const originalWindow = g.window;
  const prodStorage = createMemoryStorage({ dp_fashion_session_v2: 'admin' });

  try {
    g.window = {
      location: { hostname: 'dpfashion.com' },
      localStorage: prodStorage,
    };

    assert.equal(isMockStoreRuntimeAllowed(), false);
    assert.equal(getMockSessionRole(), 'none');
    assert.equal(prodStorage.getItem('dp_fashion_session_v2'), null);
    assert.equal(getMockSessionUser(), null);
    assert.equal(setMockSessionRole('admin'), null);
    assert.equal(setMockSessionRole('customer'), null);
    assert.equal(prodStorage.getItem('dp_fashion_session_v2'), null);
    assert.throws(() => getMockState(), /Mock mode is disabled in production/);
    assert.throws(() => resetMockStore(), /Mock mode is disabled in production/);
  } finally {
    g.window = originalWindow;
  }
});

test('mockStore respects Node production guards when browser window is absent', () => {
  const prevEnv = process.env.ENVIRONMENT;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevFlag = process.env.ENABLE_MOCK_FALLBACK;

  try {
    process.env.ENVIRONMENT = 'production';
    assert.equal(isMockStoreRuntimeAllowed(), false);
    assert.equal(getMockSessionRole(), 'none');
    assert.throws(() => getMockState(), /Mock mode is disabled in production/);

    delete process.env.ENVIRONMENT;
    process.env.NODE_ENV = 'production';
    assert.equal(isMockStoreRuntimeAllowed(), false);

    delete process.env.NODE_ENV;
    process.env.ENABLE_MOCK_FALLBACK = 'false';
    assert.equal(isMockStoreRuntimeAllowed(), false);
  } finally {
    if (prevEnv === undefined) delete process.env.ENVIRONMENT;
    else process.env.ENVIRONMENT = prevEnv;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevFlag === undefined) delete process.env.ENABLE_MOCK_FALLBACK;
    else process.env.ENABLE_MOCK_FALLBACK = prevFlag;
  }
});
