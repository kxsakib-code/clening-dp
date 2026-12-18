import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'fs';
import path from 'path';
import type { Order } from '../src/lib/commerce';
import { DEFAULT_CATEGORIES, DEFAULT_CMS, DEFAULT_PRODUCTS, DEFAULT_PROMO_PAGES, DEFAULT_TRACKING } from '../src/lib/defaultSeed';
import { dispatchTransactionalEmail, renderOrderEmailTemplate } from './emailService';
import { handleWorkerRequest } from './index';
import { handleTier1PreCheck } from './agentB';
import { detectImageSignatureAndDimensions } from './mediaPipeline';
import { resetMetaCapiPurchaseDedupeForTest } from './metaCapi';
import { buildOrderInvoicePdfBytes } from './pdfInvoice';
import {
  CF_RATE_LIMITER_BASE_THRESHOLD,
  checkDistributedRateLimit,
  rateLimitExceededResponse,
  resetInMemoryRateLimitsForTest,
} from './rateLimit';
import { mapEventToTikTokStandardName, normalizeStapeRelayUrl } from '../src/lib/metaTracking';
import { buildRobotsTxt } from '../src/lib/seo';
import { injectSeoIntoHtml } from './seoHtml';
import { initiateSslCommerzSession } from './sslcommerz';
import type { WorkerEnv } from './supabaseAuth';

function makeEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
  return {
    ENVIRONMENT: 'production',
    ENABLE_MOCK_FALLBACK: 'false',
    SUPABASE_URL: 'https://sim.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    ALLOWED_ORIGINS: 'https://fuglucollection.com',
    APP_URL: 'https://fuglucollection.com',
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    SSLCZ_STORE_ID: 'fuglu_test_store',
    SSLCZ_STORE_PASSWD: 'fuglu_test_pass',
    SSLCZ_SANDBOX: 'true',
    META_PIXEL_ID: '123456789012345',
    META_CAPI_ACCESS_TOKEN: 'meta-capi-secret',
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'orders@fuglucollection.com',
    RATE_LIMITER: {
      limit: async () => ({ success: true }),
    },
    ...overrides,
  };
}

function sampleOrder(overrides?: Partial<Order>): Order {
  return {
    id: 'ord-test-1',
    orderNumber: 'FC-2026-99001',
    invoiceNumber: 'INV-FC-2026-99001',
    customerUid: null,
    customerName: 'Samira Rahman',
    customerPhone: '01711223344',
    customerEmail: 'samira@example.com',
    address: 'House 14, Road 9, Banani',
    city: 'Dhaka',
    shippingZone: 'dhaka',
    items: [
      {
        productId: 'prod-1',
        variantId: 'v-1',
        titleBn: 'এমারেল্ড ভেলভেট থ্রি পিস',
        titleEn: 'Emerald Velvet Three Piece',
        variantLabel: 'Stitched M',
        color: 'Emerald Green',
        sku: 'FC-TP-01',
        unitPriceBDT: 4850,
        quantity: 1,
      },
    ],
    subtotalBDT: 4850,
    discountBDT: 0,
    deliveryFeeBDT: 70,
    totalBDT: 4920,
    paymentMethod: 'card',
    paymentVerificationStatus: 'awaiting_gateway',
    status: 'pending',
    createdAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}

test('rate limiter: native Cloudflare binding allows and rejects correctly with standard headers', async () => {
  const allowedEnv = makeEnv({
    RATE_LIMITER: {
      limit: async (opts) => {
        assert.equal(typeof opts.key, 'string');
        return { success: true };
      },
    },
  });

  const allowedDecision = await checkDistributedRateLimit({
    ip: '203.0.113.10',
    bucket: 'orders-place',
    max: 15,
    windowSeconds: 60,
    env: allowedEnv,
  });
  assert.equal(allowedDecision.allowed, true);
  assert.equal(allowedDecision.source, 'cf_binding');
  assert.equal(allowedDecision.limit, 15);
  assert.equal(allowedDecision.remaining, 14);

  const blockedEnv = makeEnv({
    RATE_LIMITER: {
      limit: async () => ({ success: false }),
    },
  });

  const blockedDecision = await checkDistributedRateLimit({
    ip: '203.0.113.10',
    bucket: 'orders-place',
    max: 15,
    windowSeconds: 60,
    env: blockedEnv,
  });
  assert.equal(blockedDecision.allowed, false);
  assert.equal(blockedDecision.source, 'cf_binding');
  assert.equal(blockedDecision.remaining, 0);
  assert.equal(blockedDecision.retryAfterSeconds, 60);

  const res = rateLimitExceededResponse(blockedDecision, 'Too many order attempts');
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('Retry-After'), '60');
  assert.equal(res.headers.get('X-RateLimit-Limit'), '15');
  assert.equal(res.headers.get('X-RateLimit-Remaining'), '0');
});

test('rate limiter: preserves isolated route counters and applies weighted delta for 120-unit binding', async () => {
  const calls: Array<{ key: string; delta?: number }> = [];
  const env = makeEnv({
    RATE_LIMITER: {
      limit: async (opts) => {
        calls.push(opts);
        return { success: true };
      },
    },
  });

  // Test 1: orders-place (route limit = 15) -> delta = Math.ceil(120 / 15) = 8
  await checkDistributedRateLimit({
    ip: '198.51.100.22',
    bucket: 'orders-place',
    max: 15,
    windowSeconds: 60,
    env,
  });

  // Test 2: orders-track (route limit = 30) -> delta = Math.ceil(120 / 30) = 4
  await checkDistributedRateLimit({
    ip: '198.51.100.22',
    bucket: 'orders-track',
    max: 30,
    windowSeconds: 60,
    env,
  });

  // Test 3: support-ticket (route limit = 10) -> delta = Math.ceil(120 / 10) = 12
  await checkDistributedRateLimit({
    ip: '198.51.100.22',
    bucket: 'support-ticket',
    max: 10,
    windowSeconds: 60,
    env,
  });

  // Test 4: analytics-track (route limit = 120) -> delta = Math.ceil(120 / 120) = 1
  await checkDistributedRateLimit({
    ip: '198.51.100.22',
    bucket: 'analytics-track',
    max: 120,
    windowSeconds: 60,
    env,
  });

  assert.equal(calls.length, 4);
  assert.equal(calls[0].key, 'orders-place:198.51.100.22');
  assert.equal(calls[0].delta, 8);

  assert.equal(calls[1].key, 'orders-track:198.51.100.22');
  assert.equal(calls[1].delta, 4);

  assert.equal(calls[2].key, 'support-ticket:198.51.100.22');
  assert.equal(calls[2].delta, 12);

  assert.equal(calls[3].key, 'analytics-track:198.51.100.22');
  assert.equal(calls[3].delta, 1);

  // Counter isolation test: simulated binding where bucket 'orders-place' hits limit (120 units),
  // but 'orders-track' has an isolated key and continues to be allowed
  const state = new Map<string, number>();
  const isolationEnv = makeEnv({
    RATE_LIMITER: {
      limit: async ({ key, delta = 1 }) => {
        const cur = state.get(key) || 0;
        if (cur + delta > CF_RATE_LIMITER_BASE_THRESHOLD) {
          return { success: false };
        }
        state.set(key, cur + delta);
        return { success: true };
      },
    },
  });

  // Exhaust orders-place: 15 calls * 8 delta = 120 units
  for (let i = 0; i < 15; i += 1) {
    const d = await checkDistributedRateLimit({
      ip: '203.0.113.99',
      bucket: 'orders-place',
      max: 15,
      windowSeconds: 60,
      env: isolationEnv,
    });
    assert.equal(d.allowed, true);
  }
  // 16th call to orders-place must exceed
  const placeBlocked = await checkDistributedRateLimit({
    ip: '203.0.113.99',
    bucket: 'orders-place',
    max: 15,
    windowSeconds: 60,
    env: isolationEnv,
  });
  assert.equal(placeBlocked.allowed, false);

  // Different bucket 'orders-track' for the SAME IP must NOT be blocked (isolated counters)
  const trackAllowed = await checkDistributedRateLimit({
    ip: '203.0.113.99',
    bucket: 'orders-track',
    max: 30,
    windowSeconds: 60,
    env: isolationEnv,
  });
  assert.equal(trackAllowed.allowed, true);
});

test('rate limiter: production missing binding fails closed with HTTP 503 and Retry-After', async () => {
  const prodEnvNoBinding = makeEnv({
    ENVIRONMENT: 'production',
    RATE_LIMITER: undefined,
  });

  const decision = await checkDistributedRateLimit({
    ip: '203.0.113.20',
    bucket: 'orders-place',
    max: 15,
    windowSeconds: 60,
    env: prodEnvNoBinding,
  });

  assert.equal(decision.allowed, false);
  assert.equal(decision.source, 'unavailable');
  assert.equal(decision.unavailable, true);
  assert.equal(decision.retryAfterSeconds, 60);

  const res = rateLimitExceededResponse(decision, 'Too many requests');
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Retry-After'), '60');
  const body = (await res.json()) as { error: string; retryAfterSeconds: number };
  assert.ok(body.error.includes('temporarily unavailable'));
});

test('rate limiter: production binding exception fails closed with HTTP 503 and Retry-After', async () => {
  const prodEnvThrowingBinding = makeEnv({
    ENVIRONMENT: 'production',
    RATE_LIMITER: {
      limit: async () => {
        throw new Error('Cloudflare internal edge rate limiter timeout');
      },
    },
  });

  const decision = await checkDistributedRateLimit({
    ip: '203.0.113.21',
    bucket: 'orders-place',
    max: 15,
    windowSeconds: 60,
    env: prodEnvThrowingBinding,
  });

  assert.equal(decision.allowed, false);
  assert.equal(decision.source, 'unavailable');
  assert.equal(decision.unavailable, true);
  assert.equal(decision.retryAfterSeconds, 60);

  const res = rateLimitExceededResponse(decision, 'Too many requests');
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Retry-After'), '60');
  const body = (await res.json()) as { error: string; retryAfterSeconds: number };
  assert.ok(body.error.includes('temporarily unavailable'));
});

test('rate limiter: development and test mode uses bounded memory fallback and returns 429 when exceeded', async () => {
  resetInMemoryRateLimitsForTest();
  const devEnv = makeEnv({
    ENVIRONMENT: 'development',
    RATE_LIMITER: undefined,
  });

  for (let i = 0; i < 3; i += 1) {
    const decision = await checkDistributedRateLimit({
      ip: '203.0.113.30',
      bucket: 'test_dev_bucket',
      max: 3,
      windowSeconds: 60,
      env: devEnv,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.source, 'memory');
  }

  const blocked = await checkDistributedRateLimit({
    ip: '203.0.113.30',
    bucket: 'test_dev_bucket',
    max: 3,
    windowSeconds: 60,
    env: devEnv,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.source, 'memory');
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);

  const res = rateLimitExceededResponse(blocked, 'Too many test requests');
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('X-RateLimit-Limit'), '3');
  assert.equal(res.headers.get('X-RateLimit-Remaining'), '0');
  assert.ok(Number(res.headers.get('Retry-After')) >= 1);
});

test('SSLCommerz hardening: session creation requires transaction persistence and fails closed on error', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const env = makeEnv();
    const ord = sampleOrder({
      id: 'ord-ssl-init-1',
      orderNumber: 'FC-2026-88001',
      totalBDT: 4920,
    });

    let failTxPersist = false;
    let failOrderLink = false;
    let persistedTx: Record<string, unknown> | null = null;
    let updatedOrder: Record<string, unknown> | null = null;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const u = new URL(urlStr);

      if (u.hostname === 'sandbox.sslcommerz.com' && u.pathname === '/gwprocess/v4/api.php') {
        return Response.json({
          status: 'SUCCESS',
          GatewayPageURL: 'https://sandbox.sslcommerz.com/EasyCheckOut/sessionABC',
          sessionkey: 'sess_init_test',
        });
      }

      if (u.pathname === '/rest/v1/payment_transactions') {
        if (failTxPersist) {
          return new Response('Database write error: disk full', { status: 500 });
        }
        persistedTx = JSON.parse(String(init?.body || '{}'));
        return Response.json(persistedTx, { status: 201 });
      }

      if (u.pathname === '/rest/v1/orders') {
        if (failOrderLink) {
          return new Response('Database write error: lock timeout', { status: 500 });
        }
        updatedOrder = JSON.parse(String(init?.body || '{}'));
        return Response.json([updatedOrder], { status: 200 });
      }

      return Response.json({ error: 'Not found' }, { status: 404 });
    }) as typeof fetch;

    // Test 1: Transaction persistence failure -> fail closed, no gateway URL returned
    failTxPersist = true;
    const resFailTx = await initiateSslCommerzSession({
      order: ord,
      appOrigin: 'https://fuglucollection.com',
      env,
    });
    assert.equal(resFailTx.ok, false);
    if (!resFailTx.ok) {
      assert.equal(resFailTx.status, 500);
      assert.ok(resFailTx.error.includes('Failed to persist payment transaction'));
    }

    // Test 2: Order link failure -> fail closed, no gateway URL returned
    failTxPersist = false;
    failOrderLink = true;
    const resFailLink = await initiateSslCommerzSession({
      order: ord,
      appOrigin: 'https://fuglucollection.com',
      env,
    });
    assert.equal(resFailLink.ok, false);
    if (!resFailLink.ok) {
      assert.equal(resFailLink.status, 500);
      assert.ok(resFailLink.error.includes('Failed to link payment transaction'));
    }

    // Test 3: Successful session creation -> returns gateway URL and verified database writes
    failOrderLink = false;
    const resSuccess = await initiateSslCommerzSession({
      order: ord,
      appOrigin: 'https://fuglucollection.com',
      env,
    });
    assert.equal(resSuccess.ok, true);
    if (resSuccess.ok) {
      assert.ok(resSuccess.gatewayUrl.includes('sandbox.sslcommerz.com/EasyCheckOut'));
      assert.ok(resSuccess.tranId.startsWith('FC-2026-88001-'));
      const tx = persistedTx as Record<string, unknown> | null;
      const ordRow = updatedOrder as Record<string, unknown> | null;
      assert.equal(tx?.status, 'initiated');
      assert.equal(tx?.amount_bdt, 4920);
      assert.equal(tx?.currency, 'BDT');
      assert.equal(tx?.order_id, 'ord-ssl-init-1');
      assert.equal(tx?.order_number, 'FC-2026-88001');
      assert.equal(ordRow?.payment_gateway, 'sslcommerz');
      assert.equal(ordRow?.payment_tx_id, resSuccess.tranId);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SSLCommerz hardening: callback rejects missing or forged transactions and linkage mismatches without order mutation', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const env = makeEnv();
    const orderRow: Record<string, unknown> = {
      id: 'ord-ssl-link-1',
      order_number: 'FC-2026-77102',
      invoice_number: 'INV-FC-2026-77102',
      customer_uid: null,
      customer_name: 'Sadia Islam',
      customer_phone: '01711002233',
      address: 'Dhanmondi',
      city: 'Dhaka',
      shipping_zone: 'dhaka',
      items: [{ productId: 'p1', titleEn: 'Test Dress', unitPriceBDT: 3500, quantity: 1 }],
      subtotal_bdt: 3500,
      discount_bdt: 0,
      delivery_fee_bdt: 70,
      total_bdt: 3570,
      payment_method: 'card',
      payment_verification_status: 'awaiting_gateway',
      status: 'pending',
    };

    let txRow: Record<string, unknown> | null = null;
    let orderPatchCallCount = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const u = new URL(urlStr);

      if (u.pathname === '/rest/v1/payment_transactions') {
        if ((init?.method || 'GET').toUpperCase() === 'GET') {
          if (txRow && u.search.includes(encodeURIComponent(String(txRow.tran_id)))) {
            return Response.json([txRow]);
          }
          return Response.json([]);
        }
      }

      if (u.pathname === '/rest/v1/orders') {
        if (u.search.includes('id=eq.ord-different-id')) {
          return Response.json([]);
        }
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          orderPatchCallCount += 1;
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(orderRow, patch);
          return Response.json([orderRow]);
        }
        return Response.json([orderRow]);
      }

      return Response.json({ error: 'Not found' }, { status: 404 });
    }) as typeof fetch;

    // Test 1: Missing local transaction on IPN -> 404, order unchanged
    const ipnMissingRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/ipn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'NON-EXISTENT-TRAN-ID',
          val_id: 'VAL_MISSING',
        }).toString(),
      }),
      env
    );
    assert.equal(ipnMissingRes.status, 404);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(orderPatchCallCount, 0);

    // Test 2: Missing local transaction on success redirect -> redirect to failed, order unchanged
    const successMissingRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/success', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'NON-EXISTENT-TRAN-ID',
          val_id: 'VAL_MISSING',
        }).toString(),
      }),
      env
    );
    assert.equal(successMissingRes.status, 302);
    assert.ok((successMissingRes.headers.get('Location') || '').includes('payment=failed'));
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(orderPatchCallCount, 0);

    // Test 3: Forged fail/cancel callback without matching transaction -> no order mutation
    const forgedCancelRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FORGED-CANCEL-TX',
          value_a: 'FC-2026-77102',
        }).toString(),
      }),
      env
    );
    assert.equal(forgedCancelRes.status, 302);
    assert.ok((forgedCancelRes.headers.get('Location') || '').includes('payment=failed'));
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(orderRow.status, 'pending');
    assert.equal(orderPatchCallCount, 0);

    // Test 4: Wrong order_id linkage in transaction row -> rejected
    txRow = {
      id: 'ptx-wrong-link',
      tran_id: 'FC-2026-77102-TX1',
      order_id: 'ord-different-id', // mismatch against ord-ssl-link-1
      order_number: 'FC-2026-77102',
      gateway: 'sslcommerz',
      amount_bdt: 3570,
      currency: 'BDT',
      status: 'initiated',
    };
    const wrongLinkRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/ipn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FC-2026-77102-TX1',
          val_id: 'VAL_TEST',
        }).toString(),
      }),
      env
    );
    assert.equal(wrongLinkRes.status, 404);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(orderPatchCallCount, 0);

    // Test 5: Wrong order_number linkage in transaction row -> rejected
    txRow.order_id = 'ord-ssl-link-1';
    txRow.order_number = 'FC-2026-DIFFERENT'; // mismatch against orderRow.order_number
    const wrongNumRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/ipn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FC-2026-77102-TX1',
          val_id: 'VAL_TEST',
        }).toString(),
      }),
      env
    );
    assert.equal(wrongNumRes.status, 400);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(orderPatchCallCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SSLCommerz hardening: rejects validation response mismatches and update failures fail closed', async () => {
  const originalFetch = globalThis.fetch;
  resetMetaCapiPurchaseDedupeForTest();

  try {
    const env = makeEnv();
    const orderRow: Record<string, unknown> = {
      id: 'ord-ssl-val-1',
      order_number: 'FC-2026-77103',
      invoice_number: 'INV-FC-2026-77103',
      customer_uid: null,
      customer_name: 'Nusrat Jahan',
      customer_phone: '01755667788',
      customer_email: 'nusrat@example.com',
      address: 'Gulshan 1',
      city: 'Dhaka',
      shipping_zone: 'dhaka',
      items: [
        {
          productId: 'prod-1',
          variantId: 'v1',
          titleEn: 'Emerald Velvet Three Piece',
          titleBn: 'থ্রি পিস',
          variantLabel: 'M',
          sku: 'FC-101',
          unitPriceBDT: 4850,
          quantity: 1,
        },
      ],
      subtotal_bdt: 4850,
      discount_bdt: 0,
      delivery_fee_bdt: 70,
      total_bdt: 4920,
      payment_method: 'card',
      payment_verification_status: 'awaiting_gateway',
      status: 'pending',
      capi_purchase_sent_at: null,
      created_at: '2026-12-10T10:00:00.000Z',
    };

    const txRow: Record<string, unknown> = {
      id: 'ptx-ssl-103',
      tran_id: 'FC-2026-77103-TX',
      order_id: 'ord-ssl-val-1',
      order_number: 'FC-2026-77103',
      gateway: 'sslcommerz',
      amount_bdt: 4920,
      currency: 'BDT',
      status: 'initiated',
    };

    let capiDispatchCount = 0;
    let emailDispatchCount = 0;
    let validationOverride: Record<string, unknown> = {};
    let failTxUpdate = false;
    let failOrderUpdate = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const u = new URL(urlStr);

      if (u.hostname === 'sandbox.sslcommerz.com' && u.pathname === '/validator/api/validationserverAPI.php') {
        return Response.json({
          status: 'VALIDATED',
          tran_id: 'FC-2026-77103-TX',
          val_id: 'VAL123456',
          bank_tran_id: 'BANK999',
          currency_type: 'BDT',
          amount: '4920.00',
          ...validationOverride,
        });
      }

      if (u.hostname === 'graph.facebook.com') {
        capiDispatchCount += 1;
        return Response.json({ events_received: 1 });
      }

      if (u.hostname === 'api.resend.com') {
        emailDispatchCount += 1;
        return Response.json({ id: 'email_msg_123' });
      }

      if (u.pathname === '/rest/v1/payment_transactions') {
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          if (failTxUpdate) {
            return new Response('Database error on transaction update', { status: 500 });
          }
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(txRow, patch);
          return Response.json([txRow]);
        }
        return Response.json([txRow]);
      }

      if (u.pathname === '/rest/v1/orders') {
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          if (failOrderUpdate) {
            return new Response('Database error on order update', { status: 500 });
          }
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(orderRow, patch);
          return Response.json([orderRow]);
        }
        return Response.json([orderRow]);
      }

      if (u.pathname === '/rest/v1/email_logs') {
        return Response.json({}, { status: 201 });
      }

      return Response.json({ error: `Unexpected URL: ${urlStr}` }, { status: 500 });
    }) as typeof fetch;

    const postCallback = (action: 'success' | 'ipn' = 'ipn') =>
      handleWorkerRequest(
        new Request(`https://fuglucollection.com/api/payments/sslcommerz/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            tran_id: 'FC-2026-77103-TX',
            val_id: 'VAL123456',
            value_a: 'FC-2026-77103',
          }).toString(),
        }),
        env
      );

    // Test 1: Wrong tran_id in validation response -> rejected
    validationOverride = { tran_id: 'WRONG-VALIDATION-TRAN-ID' };
    const wrongTranIdRes = await postCallback('ipn');
    assert.equal(wrongTranIdRes.status, 400);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(capiDispatchCount, 0);

    // Test 2: Amount mismatch against transaction row -> rejected
    txRow.amount_bdt = 3000; // mismatch against 4920
    validationOverride = { tran_id: 'FC-2026-77103-TX', amount: '4920.00' };
    const txAmountMismatchRes = await postCallback('ipn');
    assert.equal(txAmountMismatchRes.status, 400);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(capiDispatchCount, 0);
    txRow.amount_bdt = 4920; // restore

    // Test 3: Amount mismatch against order total -> rejected
    validationOverride = { tran_id: 'FC-2026-77103-TX', amount: '10.00' };
    const orderAmountMismatchRes = await postCallback('ipn');
    assert.equal(orderAmountMismatchRes.status, 400);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(capiDispatchCount, 0);

    // Test 4: Currency mismatch -> rejected
    validationOverride = { tran_id: 'FC-2026-77103-TX', amount: '4920.00', currency_type: 'USD' };
    const curMismatchRes = await postCallback('ipn');
    assert.equal(curMismatchRes.status, 400);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(capiDispatchCount, 0);

    // Test 5: Invalid gateway status -> rejected
    validationOverride = { tran_id: 'FC-2026-77103-TX', amount: '4920.00', currency_type: 'BDT', status: 'FAILED' };
    const statusInvalidRes = await postCallback('ipn');
    assert.equal(statusInvalidRes.status, 400);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(capiDispatchCount, 0);

    // Test 6: Transaction update failure -> order is NOT marked verified, no CAPI or email
    validationOverride = { tran_id: 'FC-2026-77103-TX', amount: '4920.00', currency_type: 'BDT', status: 'VALIDATED' };
    failTxUpdate = true;
    const txUpdateFailRes = await postCallback('ipn');
    assert.equal(txUpdateFailRes.status, 500);
    assert.equal(orderRow.payment_verification_status, 'awaiting_gateway');
    assert.equal(capiDispatchCount, 0);
    assert.equal(emailDispatchCount, 0);
    failTxUpdate = false;

    // Test 7: Order update failure -> fails closed, no CAPI or email dispatch
    failOrderUpdate = true;
    const orderUpdateFailRes = await postCallback('ipn');
    assert.equal(orderUpdateFailRes.status, 500);
    assert.equal(capiDispatchCount, 0);
    assert.equal(emailDispatchCount, 0);
    failOrderUpdate = false;
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SSLCommerz hardening: valid response verifies order, deduplicates duplicates, and preserves verified state against delayed fail/cancel', async () => {
  const originalFetch = globalThis.fetch;
  resetMetaCapiPurchaseDedupeForTest();

  try {
    const env = makeEnv();
    const orderRow: Record<string, unknown> = {
      id: 'ord-ssl-verified-1',
      order_number: 'FC-2026-77104',
      invoice_number: 'INV-FC-2026-77104',
      customer_uid: null,
      customer_name: 'Nusrat Jahan',
      customer_phone: '01755667788',
      customer_email: 'nusrat@example.com',
      address: 'Gulshan 1',
      city: 'Dhaka',
      shipping_zone: 'dhaka',
      items: [
        {
          productId: 'prod-1',
          variantId: 'v1',
          titleEn: 'Emerald Velvet Three Piece',
          titleBn: 'থ্রি পিস',
          variantLabel: 'M',
          sku: 'FC-101',
          unitPriceBDT: 4850,
          quantity: 1,
        },
      ],
      subtotal_bdt: 4850,
      discount_bdt: 0,
      delivery_fee_bdt: 70,
      total_bdt: 4920,
      payment_method: 'card',
      payment_verification_status: 'awaiting_gateway',
      status: 'pending',
      capi_purchase_sent_at: null,
      created_at: '2026-12-10T10:00:00.000Z',
    };

    const txRow: Record<string, unknown> = {
      id: 'ptx-ssl-104',
      tran_id: 'FC-2026-77104-TX',
      order_id: 'ord-ssl-verified-1',
      order_number: 'FC-2026-77104',
      gateway: 'sslcommerz',
      amount_bdt: 4920,
      currency: 'BDT',
      status: 'initiated',
    };

    let capiDispatchCount = 0;
    let emailDispatchCount = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const u = new URL(urlStr);

      if (u.hostname === 'sandbox.sslcommerz.com' && u.pathname === '/validator/api/validationserverAPI.php') {
        return Response.json({
          status: 'VALIDATED',
          tran_id: 'FC-2026-77104-TX',
          val_id: 'VAL123456',
          bank_tran_id: 'BANK999',
          currency_type: 'BDT',
          amount: '4920.00',
        });
      }

      if (u.hostname === 'graph.facebook.com') {
        capiDispatchCount += 1;
        return Response.json({ events_received: 1 });
      }

      if (u.hostname === 'api.resend.com') {
        emailDispatchCount += 1;
        return Response.json({ id: 'email_msg_123' });
      }

      if (u.pathname === '/rest/v1/payment_transactions') {
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(txRow, patch);
          return Response.json([txRow]);
        }
        return Response.json([txRow]);
      }

      if (u.pathname === '/rest/v1/orders') {
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(orderRow, patch);
          return Response.json([orderRow]);
        }
        return Response.json([orderRow]);
      }

      if (u.pathname === '/rest/v1/email_logs') {
        return Response.json({}, { status: 201 });
      }

      return Response.json({ error: `Unexpected URL: ${urlStr}` }, { status: 500 });
    }) as typeof fetch;

    // Test 1: Valid matching transaction and valid SSLCommerz response -> verified
    const successRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/success', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FC-2026-77104-TX',
          val_id: 'VAL123456',
          value_a: 'FC-2026-77104',
        }).toString(),
      }),
      env
    );
    assert.equal(successRes.status, 302);
    assert.ok((successRes.headers.get('Location') || '').includes('/track?order=FC-2026-77104&payment=success'));
    assert.equal(orderRow.payment_verification_status, 'verified');
    assert.equal(orderRow.status, 'confirmed');
    assert.equal(txRow.status, 'validated');
    assert.equal(capiDispatchCount, 1);
    assert.equal(emailDispatchCount, 1);

    // Test 2: Duplicate valid callback -> safely deduplicated without duplicate Purchase/email
    const duplicateRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/ipn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FC-2026-77104-TX',
          val_id: 'VAL123456',
          value_a: 'FC-2026-77104',
        }).toString(),
      }),
      env
    );
    assert.equal(duplicateRes.status, 200);
    const dupBody = (await duplicateRes.json()) as { ok: boolean; deduplicated?: boolean };
    assert.equal(dupBody.ok, true);
    assert.equal(dupBody.deduplicated, true);
    assert.equal(capiDispatchCount, 1); // No duplicate CAPI call
    assert.equal(emailDispatchCount, 1); // No duplicate email call

    // Test 3: Delayed fail/cancel callback after successful verification -> verified state preserved
    const delayedCancelRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FC-2026-77104-TX',
          value_a: 'FC-2026-77104',
        }).toString(),
      }),
      env
    );
    assert.equal(delayedCancelRes.status, 302);
    assert.ok((delayedCancelRes.headers.get('Location') || '').includes('payment=success'));
    assert.equal(orderRow.payment_verification_status, 'verified');
    assert.equal(orderRow.status, 'confirmed');
    assert.equal(txRow.status, 'validated');

    // Test 4: Valid cancel callback for an UNVERIFIED transaction -> marks cancelled
    const unverifiedTxRow: Record<string, unknown> = {
      id: 'ptx-ssl-105',
      tran_id: 'FC-2026-77105-TX',
      order_id: 'ord-ssl-unverified-1',
      order_number: 'FC-2026-77105',
      gateway: 'sslcommerz',
      amount_bdt: 4920,
      currency: 'BDT',
      status: 'initiated',
    };
    const unverifiedOrderRow: Record<string, unknown> = {
      ...orderRow,
      id: 'ord-ssl-unverified-1',
      order_number: 'FC-2026-77105',
      payment_verification_status: 'awaiting_gateway',
      status: 'pending',
    };

    // Swap DB fetch to point to unverified order and transaction
    const oldFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const u = new URL(urlStr);
      if (u.pathname === '/rest/v1/payment_transactions') {
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(unverifiedTxRow, patch);
          return Response.json([unverifiedTxRow]);
        }
        return Response.json([unverifiedTxRow]);
      }
      if (u.pathname === '/rest/v1/orders') {
        if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
          const patch = JSON.parse(String(init?.body || '{}'));
          Object.assign(unverifiedOrderRow, patch);
          return Response.json([unverifiedOrderRow]);
        }
        return Response.json([unverifiedOrderRow]);
      }
      return oldFetch(input, init);
    }) as typeof fetch;

    const validCancelRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/payments/sslcommerz/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          tran_id: 'FC-2026-77105-TX',
          value_a: 'FC-2026-77105',
        }).toString(),
      }),
      env
    );
    assert.equal(validCancelRes.status, 302);
    assert.ok((validCancelRes.headers.get('Location') || '').includes('payment=cancelled'));
    assert.equal(unverifiedTxRow.status, 'cancelled');
    assert.equal(unverifiedOrderRow.payment_verification_status, 'failed');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Meta CAPI overrides client Purchase totalBDT with DB total and deduplicates repeats', async () => {
  const originalFetch = globalThis.fetch;
  resetMetaCapiPurchaseDedupeForTest();

  let sentMetaBody: Record<string, unknown> | null = null;
  let capiCalls = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const u = new URL(urlStr);

    if (u.pathname === '/rest/v1/orders') {
      if ((init?.method || 'GET').toUpperCase() === 'PATCH') {
        return Response.json([{}]);
      }
      if (u.search.includes('FC-2026-55555')) {
        return Response.json([
          {
            order_number: 'FC-2026-55555',
            total_bdt: 6200,
            status: 'confirmed',
            payment_method: 'card',
            payment_verification_status: 'verified',
            items: [{ productId: 'prod-1' }],
            customer_email: 'buyer@example.com',
            customer_phone: '01700001122',
            capi_purchase_sent_at: null,
          },
        ]);
      }
      if (u.search.includes('FC-2026-WAIT')) {
        return Response.json([
          {
            order_number: 'FC-2026-WAIT',
            total_bdt: 4920,
            status: 'pending',
            payment_method: 'card',
            payment_verification_status: 'awaiting_gateway',
            items: [{ productId: 'prod-1' }],
            capi_purchase_sent_at: null,
          },
        ]);
      }
      if (u.search.includes('FC-2026-FAIL')) {
        return Response.json([
          {
            order_number: 'FC-2026-FAIL',
            total_bdt: 4920,
            status: 'pending',
            payment_method: 'card',
            payment_verification_status: 'failed',
            items: [{ productId: 'prod-1' }],
            capi_purchase_sent_at: null,
          },
        ]);
      }
      if (u.search.includes('FC-2026-CANC')) {
        return Response.json([
          {
            order_number: 'FC-2026-CANC',
            total_bdt: 4920,
            status: 'cancelled',
            payment_method: 'card',
            payment_verification_status: 'verified',
            items: [{ productId: 'prod-1' }],
            capi_purchase_sent_at: null,
          },
        ]);
      }
      if (u.search.includes('FC-2026-MAN')) {
        return Response.json([
          {
            order_number: 'FC-2026-MAN',
            total_bdt: 4920,
            status: 'pending',
            payment_method: 'bkash',
            payment_verification_status: 'manual_unverified',
            items: [{ productId: 'prod-1' }],
            capi_purchase_sent_at: null,
          },
        ]);
      }
      if (u.search.includes('FC-2026-99002')) {
        return Response.json([
          {
            order_number: 'FC-2026-99002',
            total_bdt: 3850,
            status: 'pending',
            payment_method: 'cod',
            payment_verification_status: 'pending_cod',
            items: [{ productId: 'prod-1' }],
            capi_purchase_sent_at: null,
          },
        ]);
      }
      return Response.json([]);
    }

    if (u.pathname === '/rest/v1/site_settings') {
      return Response.json([]);
    }

    if (u.hostname === 'graph.facebook.com') {
      capiCalls += 1;
      sentMetaBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return Response.json({ events_received: 1 });
    }

    return Response.json({}, { status: 404 });
  }) as typeof fetch;

  try {
    const env = makeEnv();

    // Unknown order rejected
    const fakeRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName: 'Purchase',
          orderNumber: 'FC-2026-00000',
          valueBDT: 999999,
        }),
      }),
      env
    );
    assert.equal(fakeRes.status, 404);
    assert.equal(capiCalls, 0);

    // Real order uses authoritative DB value (6200) instead of tampered 1 BDT
    const firstRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName: 'Purchase',
          orderNumber: 'FC-2026-55555',
          valueBDT: 1,
        }),
      }),
      env
    );
    assert.equal(firstRes.status, 200);
    assert.equal(capiCalls, 1);
    const dataArr = (sentMetaBody as { data?: Array<{ event_id: string; custom_data: { value: number } }> } | null)?.data;
    assert.equal(dataArr?.[0].event_id, 'fc-purchase-FC-2026-55555');
    assert.equal(dataArr?.[0].custom_data.value, 6200);

    // Repeat Purchase event for same order is deduplicated without hitting Meta Graph API again
    const dupRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName: 'Purchase',
          orderNumber: 'FC-2026-55555',
          valueBDT: 6200,
        }),
      }),
      env
    );
    assert.equal(dupRes.status, 200);
    const dupJson = (await dupRes.json()) as { deduplicated?: boolean };
    assert.equal(dupJson.deduplicated, true);
    assert.equal(capiCalls, 1);

    // Unpaid / awaiting gateway order -> blocked (400)
    const waitRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: 'Purchase', orderNumber: 'FC-2026-WAIT' }),
      }),
      env
    );
    assert.equal(waitRes.status, 400);

    // Failed payment -> blocked (400)
    const failRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: 'Purchase', orderNumber: 'FC-2026-FAIL' }),
      }),
      env
    );
    assert.equal(failRes.status, 400);

    // Cancelled order -> blocked (400)
    const cancRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: 'Purchase', orderNumber: 'FC-2026-CANC' }),
      }),
      env
    );
    assert.equal(cancRes.status, 400);

    // Manual unverified -> blocked (400)
    const manRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: 'Purchase', orderNumber: 'FC-2026-MAN' }),
      }),
      env
    );
    assert.equal(manRes.status, 400);

    // Valid COD order -> allowed (200)
    const codRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: 'Purchase', orderNumber: 'FC-2026-99002' }),
      }),
      env
    );
    assert.equal(codRes.status, 200);

    // Missing database configuration -> fail closed (503)
    const noDbEnv = makeEnv({ SUPABASE_SERVICE_ROLE_KEY: '' });
    const noDbRes = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/tracking/meta-capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: 'Purchase', orderNumber: 'FC-2026-99003' }),
      }),
      noDbEnv
    );
    assert.equal(noDbRes.status, 503);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('PDF commercial invoice generator produces valid PDF-1.4 bytes and enforces phone auth on /api/orders/invoice', async () => {
  const ord = sampleOrder();
  const bytes = buildOrderInvoicePdfBytes(ord, { brandName: 'DP Studio' });
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.ok(text.includes('INV-FC-2026-99001'));
  assert.ok(text.includes('BDT 4,920'));

  // Route check via mockOrder in dev mode
  const devEnv = makeEnv({
    ENVIRONMENT: 'development',
    ENABLE_MOCK_FALLBACK: 'true',
    ALLOWED_ORIGINS: 'http://localhost:3000',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });
  const wrongPhoneRes = await handleWorkerRequest(
    new Request('http://localhost:3000/api/orders/invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: ord.orderNumber,
        phone: '01899999999',
        mockOrder: ord,
      }),
    }),
    devEnv
  );
  assert.equal(wrongPhoneRes.status, 403);

  const okRes = await handleWorkerRequest(
    new Request('http://localhost:3000/api/orders/invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: ord.orderNumber,
        phone: ord.customerPhone,
        mockOrder: ord,
      }),
    }),
    devEnv
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('Content-Type'), 'application/pdf');
  const pdfBuf = await okRes.arrayBuffer();
  assert.ok(new TextDecoder().decode(pdfBuf).startsWith('%PDF-1.4'));
});

test('transactional email reports unconfigured honestly, renders templates safely, and retries transient failures', async () => {
  const ord = sampleOrder();
  const rendered = renderOrderEmailTemplate({
    template: 'order_placed',
    order: { ...ord, customerName: '<script>alert(1)</script>' },
    appUrl: 'https://fuglucollection.com',
  });
  assert.ok(!rendered.html.includes('<script>alert(1)</script>'));
  assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.text.includes('FC-2026-99001'));

  const originalFetch = globalThis.fetch;
  let resendAttempts = 0;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/rest/v1/email_logs') {
      return Response.json({}, { status: 201 });
    }
    if (u.hostname === 'api.resend.com') {
      resendAttempts += 1;
      if (resendAttempts === 1) {
        return new Response('rate limit', { status: 500 });
      }
      return Response.json({ id: 'resend_ok_99' });
    }
    return Response.json({}, { status: 404 });
  }) as typeof fetch;

  try {
    // 1. Unconfigured provider -> honest status 'not_configured'
    const noKeyRes = await dispatchTransactionalEmail({
      template: 'order_placed',
      order: ord,
      env: makeEnv({ RESEND_API_KEY: '', POSTMARK_SERVER_TOKEN: '', EMAIL_WEBHOOK_URL: '' }),
    });
    assert.equal(noKeyRes.delivered, false);
    assert.equal(noKeyRes.status, 'not_configured');

    // 2. Resend with 500 -> retry -> 200 success
    const sentRes = await dispatchTransactionalEmail({
      template: 'order_confirmed',
      order: ord,
      env: makeEnv(),
      retries: 1,
    });
    assert.equal(sentRes.delivered, true);
    assert.equal(sentRes.status, 'sent');
    assert.equal(sentRes.attempts, 2);
    assert.equal(sentRes.providerMessageId, 'resend_ok_99');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('media magic-byte validator accepts verified PNG/JPEG/WebP, parses dimensions, and blocks SVG/script spoofing', () => {
  // Minimal valid PNG header with 320x240 IHDR
  const pngBytes = new Uint8Array(32);
  pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(pngBytes.buffer);
  view.setUint32(16, 320, false);
  view.setUint32(20, 240, false);

  const parsedPng = detectImageSignatureAndDimensions(pngBytes);
  assert.ok(parsedPng);
  assert.equal(parsedPng.mimeType, 'image/png');
  assert.equal(parsedPng.width, 320);
  assert.equal(parsedPng.height, 240);

  // Fake PNG extension hiding SVG/XSS payload -> rejected
  const svgPayload = new TextEncoder().encode('<svg onload="alert(1)"><script>x</script></svg>');
  assert.equal(detectImageSignatureAndDimensions(svgPayload), null);

  // Oversized buffer > 5MB -> rejected
  const huge = new Uint8Array(5 * 1024 * 1024 + 10);
  huge.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  assert.equal(detectImageSignatureAndDimensions(huge), null);
});

test('Edge SSR SEO injector handles category, product, JSON-LD XSS safety, and real HTTP 404', () => {
  const baseTemplate = `<!doctype html><html><head><title>Default</title><meta name="description" content="d" /><meta name="robots" content="index, follow" /><meta property="og:title" content="t" /><meta property="og:description" content="d" /><meta property="og:type" content="website" /><meta name="twitter:title" content="t" /><meta name="twitter:description" content="d" /></head><body><div id="root"></div></body></html>`;

  const snap = {
    cms: DEFAULT_CMS,
    tracking: DEFAULT_TRACKING,
    categories: DEFAULT_CATEGORIES,
    products: [
      {
        ...DEFAULT_PRODUCTS[0],
        titleEn: '</script><script>alert(1)</script> Emergency',
        seoTitle: '</script><script>alert(1)</script> Luxury Three Piece',
      },
    ],
    promoPages: DEFAULT_PROMO_PAGES,
  };

  const catHtml = injectSeoIntoHtml({
    templateHtml: baseTemplate,
    origin: 'https://fuglucollection.com',
    pathname: '/category/georgette-festive',
    snap,
  });
  assert.equal(catHtml.statusCode, 200);
  assert.ok(catHtml.html.includes('https://fuglucollection.com/category/georgette-festive'));
  assert.ok(catHtml.html.includes('"CollectionPage"'));

  const prodHtml = injectSeoIntoHtml({
    templateHtml: baseTemplate,
    origin: 'https://fuglucollection.com',
    pathname: `/product/${DEFAULT_PRODUCTS[0].slug}`,
    snap,
  });
  assert.equal(prodHtml.statusCode, 200);
  assert.ok(!prodHtml.html.includes('</script><script>alert(1)</script>'));
  assert.ok(prodHtml.html.includes('\\u003c/script>'));

  const missingHtml = injectSeoIntoHtml({
    templateHtml: baseTemplate,
    origin: 'https://fuglucollection.com',
    pathname: '/non-existent-boutique-route',
    snap,
  });
  assert.equal(missingHtml.statusCode, 404);
  assert.ok(missingHtml.html.includes('noindex, nofollow'));
});

test('/api/admin/* endpoints enforce DB-backed RBAC (401 anonymous, 403 non-admin, 200 admin)', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      const auth = new Headers(init?.headers).get('Authorization') || '';
      if (auth === 'Bearer admin-jwt') return Response.json({ id: 'uid-admin', email: 'a@fuglu.com', email_confirmed_at: '2026-01-01T00:00:00Z' });
      if (auth === 'Bearer customer-jwt') return Response.json({ id: 'uid-cust', email: 'c@fuglu.com', email_confirmed_at: '2026-01-01T00:00:00Z' });
      return Response.json({ error: 'bad jwt' }, { status: 401 });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json(u.search.includes('uid-admin') ? [{ uid: 'uid-admin', role: 'super_admin' }] : []);
    }
    if (u.pathname === '/rest/v1/email_logs') {
      return Response.json([{ id: 'eml-1', template: 'order_placed', status: 'sent' }]);
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeEnv();

    const anon = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/admin/email-logs'),
      env
    );
    assert.equal(anon.status, 401);

    const customer = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/admin/email-logs', {
        headers: { Authorization: 'Bearer customer-jwt' },
      }),
      env
    );
    assert.equal(customer.status, 403);

    const admin = await handleWorkerRequest(
      new Request('https://fuglucollection.com/api/admin/email-logs', {
        headers: { Authorization: 'Bearer admin-jwt' },
      }),
      env
    );
    assert.equal(admin.status, 200);
    const body = (await admin.json()) as { logs: unknown[] };
    assert.equal(body.logs.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('migration 008 and runtime model constants match production readiness requirements', () => {
  const mig008 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/008_production_readiness.sql'),
    'utf8'
  );
  assert.ok(mig008.includes('payment_transactions'));
  assert.ok(mig008.includes('email_logs'));
  assert.ok(mig008.includes('media_assets'));
  assert.ok(mig008.includes('sync_order_tracking_from_orders'));
  assert.ok(mig008.includes('capi_purchase_sent_at'));
  assert.ok(mig008.includes('awaiting_gateway'));

  const agentA = fs.readFileSync(path.resolve(process.cwd(), 'workers/agentA.ts'), 'utf8');
  const agentB = fs.readFileSync(path.resolve(process.cwd(), 'workers/agentB.ts'), 'utf8');
  const workerIdx = fs.readFileSync(path.resolve(process.cwd(), 'workers/index.ts'), 'utf8');
  assert.ok(agentA.includes("'gemini-4-hydrogen'"));
  assert.ok(agentB.includes("'gemini-4-hydrogen'"));
  assert.ok(workerIdx.includes("'gemini-4-hydrogen'"));
  assert.ok(!agentA.includes('gemini-2.5'));
  assert.ok(!agentB.includes('gemini-2.5'));
});

test('Atomic Product & Inventory Synchronization (save_product_atomic): successful create/update, variant removal, duplicate variants, and simulated failure rollback', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const env = makeEnv();
    const productRows = new Map<string, Record<string, unknown>>();
    const stockRows = new Map<string, Record<string, unknown>>();
    let simulateDbFailure = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const u = new URL(urlStr);

      if (u.pathname === '/auth/v1/user') {
        const auth = new Headers(init?.headers).get('Authorization') || '';
        if (auth === 'Bearer token-admin') {
          return Response.json({ id: 'uid-admin', email: 'admin@fuglu.com', email_confirmed_at: '2026-01-01T00:00:00Z' });
        }
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }

      if (u.pathname === '/rest/v1/admins') {
        return Response.json([{ uid: 'uid-admin', role: 'super_admin' }]);
      }

      if (u.pathname === '/rest/v1/categories') {
        return Response.json([{ id: 'cat-apparel', parent_id: null }]);
      }

      if (u.pathname === '/rest/v1/rpc/save_product_atomic') {
        if (simulateDbFailure) {
          return new Response('Database deadlock / check constraint violation', { status: 500 });
        }
        const body = JSON.parse(String(init?.body || '{}')) as { p_product: Record<string, unknown>; p_variants: Array<Record<string, unknown>> };
        const prod = body.p_product;
        const variants = body.p_variants || [];

        const prodId = String(prod.id || '');
        if (!prodId) {
          return Response.json({ message: 'Product ID is required.' }, { status: 400 });
        }

        // Check for duplicate variant IDs in payload
        const varIds = variants.map((v) => String(v.id || ''));
        const uniqueIds = new Set(varIds);
        if (uniqueIds.size !== varIds.length) {
          return Response.json({ message: 'Duplicate variant ID detected.' }, { status: 400 });
        }

        productRows.set(prodId, prod);

        // Reconcile stock rows without deleting before upserting replacements
        const incomingVariantIds = new Set(variants.map((v) => String(v.id)));
        for (const [stockKey, stockRow] of stockRows.entries()) {
          if (stockRow.product_id === prodId && !incomingVariantIds.has(String(stockRow.variant_id))) {
            stockRows.delete(stockKey);
          }
        }

        for (const v of variants) {
          const varId = String(v.id);
          const stockKey = `${prodId}_${varId}`;
          stockRows.set(stockKey, {
            id: stockKey,
            product_id: prodId,
            variant_id: varId,
            stock: Math.max(0, Number(v.stock || 0)),
            updated_at: new Date().toISOString(),
          });
        }

        return Response.json({ ok: true, productId: prodId, variantCount: variants.length });
      }

      return Response.json({ error: `Unexpected URL: ${urlStr}` }, { status: 404 });
    }) as typeof fetch;

    const createProductReq = async (payload: Record<string, unknown>, authHeader = 'Bearer token-admin') => {
      return handleWorkerRequest(
        new Request('https://fuglucollection.com/api/admin/products', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify(payload),
        }),
        env
      );
    };

    // 1. Successful Create with multiple variants
    const createRes = await createProductReq({
      id: 'prod-test-1',
      titleEn: 'Velvet Stitched Gown',
      categoryId: 'cat-apparel',
      priceBDT: 5500,
      variants: [
        { id: 'v-s', labelEn: 'Small', sku: 'GOWN-S', stock: 15 },
        { id: 'v-m', labelEn: 'Medium', sku: 'GOWN-M', stock: 25 },
      ],
    });
    assert.equal(createRes.status, 200);
    const createData = (await createRes.json()) as { ok: boolean };
    assert.equal(createData.ok, true);
    assert.equal(stockRows.size, 2);
    assert.equal(stockRows.get('prod-test-1_v-s')?.stock, 15);
    assert.equal(stockRows.get('prod-test-1_v-m')?.stock, 25);

    // 2. Successful Update with Variant Removal (removing 'v-m', adding 'v-l')
    const updateRes = await createProductReq({
      id: 'prod-test-1',
      titleEn: 'Velvet Stitched Gown (Updated)',
      categoryId: 'cat-apparel',
      priceBDT: 5500,
      variants: [
        { id: 'v-s', labelEn: 'Small', sku: 'GOWN-S', stock: 12 },
        { id: 'v-l', labelEn: 'Large', sku: 'GOWN-L', stock: 8 },
      ],
    });
    assert.equal(updateRes.status, 200);
    assert.equal(stockRows.size, 2); // 'v-m' should be safely removed, 'v-s' and 'v-l' kept
    assert.equal(stockRows.get('prod-test-1_v-s')?.stock, 12);
    assert.equal(stockRows.get('prod-test-1_v-l')?.stock, 8);
    assert.equal(stockRows.has('prod-test-1_v-m'), false);

    // 3. Duplicate Variants -> rejected with 400 error
    const duplicateVarRes = await createProductReq({
      id: 'prod-test-1',
      titleEn: 'Velvet Stitched Gown',
      categoryId: 'cat-apparel',
      priceBDT: 5500,
      variants: [
        { id: 'v-dup', labelEn: 'Standard 1', sku: 'DUP-1', stock: 10 },
        { id: 'v-dup', labelEn: 'Standard 2', sku: 'DUP-2', stock: 5 },
      ],
    });
    assert.equal(duplicateVarRes.status, 400);

    // 4. Simulated Database Failure / Rollback -> error returned, product/stock state uncorrupted
    simulateDbFailure = true;
    const failRes = await createProductReq({
      id: 'prod-fail-1',
      titleEn: 'Failed Product',
      categoryId: 'cat-apparel',
      priceBDT: 2000,
      variants: [{ id: 'v-fail', labelEn: 'One', sku: 'FAIL-1', stock: 5 }],
    });
    assert.equal(failRes.status, 400);
    assert.equal(productRows.has('prod-fail-1'), false);
    assert.equal(stockRows.has('prod-fail-1_v-fail'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('DP-prefixed customer and admin invoice PDF downloads succeed while malformed order numbers return 400', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      const auth = new Headers(init?.headers).get('Authorization') || '';
      if (auth === 'Bearer admin-jwt') {
        return Response.json({ id: 'uid-admin', email: 'a@dpfashion.com', email_confirmed_at: '2026-01-01T00:00:00Z' });
      }
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json([{ uid: 'uid-admin', role: 'super_admin' }]);
    }
    if (u.pathname === '/rest/v1/orders') {
      return Response.json([
        {
          id: 'ord-dp-1',
          order_number: 'DP-2026-10421',
          invoice_number: 'INV-DP-2026-10421',
          customer_uid: null,
          customer_name: 'Farhana Kabir',
          customer_phone: '01711223344',
          address: 'House 12, Banani',
          city: 'Dhaka',
          shipping_zone: 'dhaka',
          items: [
            {
              productId: 'prod-1',
              variantId: 'v-101-std',
              titleBn: 'নূর-এ-জার',
              titleEn: 'Noor-e-Zar Three-Piece',
              variantLabelBn: 'আনস্টিচড',
              variantLabelEn: 'Unstitched',
              imageUrl: '/src/assets/images/dp_georgette_embroidery_1796980745198.jpg',
              unitPriceBDT: 4850,
              quantity: 1,
            },
          ],
          subtotal_bdt: 4850,
          discount_bdt: 0,
          delivery_fee_bdt: 80,
          total_bdt: 4930,
          payment_method: 'cod',
          payment_verification_status: 'pending_cod',
          status: 'confirmed',
          created_at: '2026-12-10T10:00:00Z',
        },
      ]);
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeEnv();

    const customerDpRes = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/orders/invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: 'DP-2026-10421', phone: '01711223344' }),
      }),
      env
    );
    assert.equal(customerDpRes.status, 200);
    assert.equal(customerDpRes.headers.get('Content-Type'), 'application/pdf');
    assert.ok(
      (customerDpRes.headers.get('Content-Disposition') || '').includes('DP-Fashion-Invoice-DP-2026-10421.pdf')
    );

    const badFormatCustomer = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/orders/invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: 'INVALID-123', phone: '01711223344' }),
      }),
      env
    );
    assert.equal(badFormatCustomer.status, 400);

    const badFormatAdmin = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/admin/orders/BAD%20ID/invoice', {
        headers: { Authorization: 'Bearer admin-jwt' },
      }),
      env
    );
    assert.equal(badFormatAdmin.status, 400);

    const adminDpRes = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/admin/orders/DP-2026-10421/invoice', {
        headers: { Authorization: 'Bearer admin-jwt' },
      }),
      env
    );
    assert.equal(adminDpRes.status, 200);
    assert.ok(
      (adminDpRes.headers.get('Content-Disposition') || '').includes('DP-Fashion-Invoice-DP-2026-10421.pdf')
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Agent A rejects SVG uploads, catches malformed Gemini JSON safely, blocks unknown product targets, and syncs stock to both product_stock and products.variants', async () => {
  const originalFetch = globalThis.fetch;
  let geminiRawResponse = '';
  let patchedVariants: Array<Record<string, unknown>> | null = null;
  let upsertedStockRow: Record<string, unknown> | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      return Response.json({ id: 'uid-admin', email: 'admin@dpfashion.com', email_confirmed_at: '2026-01-01T00:00:00Z' });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json([{ uid: 'uid-admin', role: 'super_admin' }]);
    }
    if (u.hostname === 'generativelanguage.googleapis.com') {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: geminiRawResponse }],
            },
          },
        ],
      });
    }
    if (u.pathname === '/rest/v1/products' && (!init?.method || init.method === 'GET')) {
      return Response.json([
        {
          id: 'prod-1',
          title_en: 'Noor-e-Zar Three-Piece',
          title_bn: 'নূর-এ-জার',
          price_bdt: 4850,
          featured: true,
          variants: [{ id: 'v-101-std', labelEn: 'Unstitched', stock: 10 }],
        },
      ]);
    }
    if (u.pathname === '/rest/v1/product_stock' && init?.method === 'POST') {
      upsertedStockRow = JSON.parse(String(init.body || '{}')) as Record<string, unknown>;
      return Response.json([upsertedStockRow]);
    }
    if (u.pathname === '/rest/v1/products' && init?.method === 'PATCH') {
      const patch = JSON.parse(String(init.body || '{}')) as { variants?: Array<Record<string, unknown>> };
      patchedVariants = patch.variants || null;
      return Response.json([{ id: 'prod-1' }]);
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeEnv({ GEMINI_API_KEY: 'gm-test-key' });

    // 1. SVG base64 payload in analyze_product_image -> 400
    const svgRes = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/agent-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' },
        body: JSON.stringify({
          action: 'analyze_product_image',
          imageBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        }),
      }),
      env
    );
    assert.equal(svgRes.status, 400);

    // 2. Malformed Gemini response -> controlled 502 (not uncaught 500)
    geminiRawResponse = 'not valid json {';
    const malformedRes = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/agent-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' },
        body: JSON.stringify({ action: 'generate_seo', topic: 'Georgette Three Piece' }),
      }),
      env
    );
    assert.equal(malformedRes.status, 502);

    // 3. Unknown targetProductId hallucinated by model -> executed: false
    geminiRawResponse = JSON.stringify({
      commandType: 'update_price',
      targetProductId: 'prod-does-not-exist',
      priceBDT: 1999,
      message: 'Updated unknown product',
    });
    const hallucinatedRes = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/agent-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' },
        body: JSON.stringify({ action: 'cms_command', instruction: 'Update fake product price' }),
      }),
      env
    );
    assert.equal(hallucinatedRes.status, 200);
    const hallucinatedBody = (await hallucinatedRes.json()) as { executed: boolean };
    assert.equal(hallucinatedBody.executed, false);

    // 4. Valid update_stock -> syncs both product_stock AND products.variants
    geminiRawResponse = '```json\n{"commandType":"update_stock","targetProductId":"prod-1","stock":24,"message":"Stock set to 24."}\n```';
    const stockRes = await handleWorkerRequest(
      new Request('https://dpfashion.example/api/agent-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' },
        body: JSON.stringify({ action: 'cms_command', instruction: 'Set Noor-e-Zar stock to 24' }),
      }),
      env
    );
    assert.equal(stockRes.status, 200);
    const stockBody = (await stockRes.json()) as { executed: boolean };
    assert.equal(stockBody.executed, true);
    assert.equal(upsertedStockRow?.['stock'], 24);
    assert.equal(patchedVariants?.[0]?.['stock'], 24);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Preview and staging hostnames enforce noindex, nofollow and robots.txt Disallow: /', () => {
  const baseTemplate = `<!doctype html><html><head><title>Default</title><meta name="description" content="d" /><meta name="robots" content="index, follow" /><meta property="og:title" content="t" /><meta property="og:description" content="d" /><meta property="og:type" content="website" /><meta name="twitter:title" content="t" /><meta name="twitter:description" content="d" /></head><body><div id="root"></div></body></html>`;
  const snap = {
    cms: DEFAULT_CMS,
    tracking: DEFAULT_TRACKING,
    categories: DEFAULT_CATEGORIES,
    products: DEFAULT_PRODUCTS,
    promoPages: DEFAULT_PROMO_PAGES,
  };

  for (const stagingOrigin of [
    'https://dp-studio-store-front.dpstudio-soft.workers.dev',
    'https://preview.dpfashion.pages.dev',
    'http://localhost:3000',
  ]) {
    const htmlRes = injectSeoIntoHtml({
      templateHtml: baseTemplate,
      origin: stagingOrigin,
      pathname: '/',
      snap,
    });
    assert.ok(htmlRes.html.includes('content="noindex, nofollow"'), `Expected noindex on ${stagingOrigin}`);

    const robots = buildRobotsTxt(stagingOrigin);
    assert.equal(robots, 'User-agent: *\nDisallow: /\n');
  }
});

test('Stape URL normalizer blocks unsafe origins and TikTok event mapping maps conversions accurately', () => {
  assert.equal(normalizeStapeRelayUrl('https://sgtm.dpfashion.com/'), 'https://sgtm.dpfashion.com');
  assert.equal(normalizeStapeRelayUrl('https://sgtm.dpfashion.com/collect'), 'https://sgtm.dpfashion.com/collect');
  assert.equal(normalizeStapeRelayUrl('http://sgtm.dpfashion.com'), '');
  assert.equal(normalizeStapeRelayUrl('https://localhost:8080/collect'), '');
  assert.equal(normalizeStapeRelayUrl('https://127.0.0.1/collect'), '');
  assert.equal(normalizeStapeRelayUrl('https://169.254.169.254/latest'), '');

  assert.equal(mapEventToTikTokStandardName('Purchase'), 'CompletePayment');
  assert.equal(mapEventToTikTokStandardName('Lead'), 'SubmitForm');
  assert.equal(mapEventToTikTokStandardName('AddToCart'), 'AddToCart');
  assert.equal(mapEventToTikTokStandardName('PageView'), null);
});

test('Worker document route handler injects per-route SSR SEO HTML, HTTP 404, staging noindex, and passes through static assets', async () => {
  const originalFetch = globalThis.fetch;
  const htmlShell = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/rest/v1/categories') {
      return Response.json(
        DEFAULT_CATEGORIES.map((c) => ({
          id: c.id,
          slug: c.slug,
          parent_id: c.parentId ?? null,
          level: c.level ?? 0,
          name_bn: c.nameBn,
          name_en: c.nameEn,
          description_bn: c.descriptionBn,
          description_en: c.descriptionEn,
          image_url: c.imageUrl,
          sort_order: c.sortOrder,
          is_active: true,
          is_core: Boolean(c.isCore),
        }))
      );
    }
    if (u.pathname === '/rest/v1/products') {
      return Response.json(
        DEFAULT_PRODUCTS.map((p) => ({
          id: p.id,
          category_id: p.categoryId,
          subcategory_id: p.subcategoryId ?? null,
          slug: p.slug,
          title_bn: p.titleBn,
          title_en: p.titleEn,
          subtitle_bn: p.subtitleBn,
          subtitle_en: p.subtitleEn,
          description_bn: p.descriptionBn,
          description_en: p.descriptionEn,
          sku: p.sku,
          price_bdt: p.priceBDT,
          images: p.images,
          variants: p.variants,
          featured: p.featured,
          is_active: true,
          seo_title: p.seoTitle,
          seo_description: p.seoDescription,
          tags: p.tags,
        }))
      );
    }
    if (u.pathname === '/rest/v1/promo_pages') {
      return Response.json([]);
    }
    if (u.pathname === '/rest/v1/site_settings') {
      return Response.json([{ key: 'public', value: { cms: DEFAULT_CMS, tracking: DEFAULT_TRACKING } }]);
    }
    return Response.json([]);
  }) as typeof fetch;

  const prodEnv = makeEnv({
    ALLOWED_ORIGINS: 'https://dpfashion.com',
    APP_URL: 'https://dpfashion.com',
    ASSETS: {
      fetch: async (req: Request | string) => {
        const u = new URL(typeof req === 'string' ? req : req.url);
        if (u.pathname === '/assets/app.js') {
          return new Response('console.log("dp-fashion")', {
            status: 200,
            headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
          });
        }
        return new Response(htmlShell, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  });

  try {
    // 1. Homepage on custom domain -> 200, index, follow, canonical, JSON-LD
    const homeRes = await handleWorkerRequest(new Request('https://dpfashion.com/'), prodEnv);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes('<link rel="canonical" href="https://dpfashion.com/" />'));
    assert.ok(homeHtml.includes('<meta name="robots" content="index, follow" />'));
    assert.ok(homeHtml.includes('<script id="dp-jsonld" type="application/ld+json">'));

    // 2. Product detail route -> 200, product title + Product schema
    const firstProd = DEFAULT_PRODUCTS[0];
    const prodRes = await handleWorkerRequest(
      new Request(`https://dpfashion.com/product/${firstProd.slug}`),
      prodEnv
    );
    assert.equal(prodRes.status, 200);
    const prodHtml = await prodRes.text();
    assert.ok(prodHtml.includes(`https://dpfashion.com/product/${firstProd.slug}`));
    assert.ok(prodHtml.includes('"@type":"Product"'));

    // 3. Category route -> 200, CollectionPage schema
    const catRes = await handleWorkerRequest(
      new Request(`https://dpfashion.com/category/${DEFAULT_CATEGORIES[0].slug}`),
      prodEnv
    );
    assert.equal(catRes.status, 200);
    const catHtml = await catRes.text();
    assert.ok(catHtml.includes('"@type":"CollectionPage"'));

    // 4. Wholesale & collections routes -> 200
    const wholesaleRes = await handleWorkerRequest(new Request('https://dpfashion.com/wholesale'), prodEnv);
    assert.equal(wholesaleRes.status, 200);
    const collectionsRes = await handleWorkerRequest(new Request('https://dpfashion.com/collections'), prodEnv);
    assert.equal(collectionsRes.status, 200);

    // 5. Unknown route & malformed percent encoding -> real HTTP 404 + noindex, nofollow
    const missingRes = await handleWorkerRequest(new Request('https://dpfashion.com/non-existent-page'), prodEnv);
    assert.equal(missingRes.status, 404);
    const missingHtml = await missingRes.text();
    assert.ok(missingHtml.includes('<meta name="robots" content="noindex, nofollow" />'));

    const malformedUriRes = await handleWorkerRequest(new Request('https://dpfashion.com/product/%E0%A4'), prodEnv);
    assert.equal(malformedUriRes.status, 404);

    // 6. Private admin route -> noindex, nofollow + no-store
    const adminRes = await handleWorkerRequest(new Request('https://dpfashion.com/admin'), prodEnv);
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.headers.get('Cache-Control'), 'no-store, no-cache, must-revalidate');
    assert.ok((await adminRes.text()).includes('<meta name="robots" content="noindex, nofollow" />'));

    // 7. Staging workers.dev host -> noindex, nofollow even on homepage
    const stagingRes = await handleWorkerRequest(
      new Request('https://dp-studio-store-front.dpstudio-soft.workers.dev/'),
      prodEnv
    );
    assert.equal(stagingRes.status, 200);
    assert.ok((await stagingRes.text()).includes('<meta name="robots" content="noindex, nofollow" />'));

    // 8. Static JS asset bypasses HTML SSR injection cleanly
    const jsRes = await handleWorkerRequest(new Request('https://dpfashion.com/assets/app.js'), prodEnv);
    assert.equal(jsRes.status, 200);
    assert.equal(await jsRes.text(), 'console.log("dp-fashion")');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SQL migrations 001–009 have balanced $$ dollar-quoting, zero $; DO-block typos, and required Phase 2 DDL symbols', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.equal(files.length, 9, 'Expected 9 ordered SQL migration files');

  const combinedSql = files
    .map((file) => {
      const content = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const uncommented = content.replace(/--[^\n]*/g, '');
      const dollarPairs = uncommented.match(/\$\$/g) || [];
      assert.equal(
        dollarPairs.length % 2,
        0,
        `${file} has unbalanced $$ dollar-quote delimiters (${dollarPairs.length})`
      );
      assert.ok(
        !/^\s*(?:end\s*;)?\s*\$;\s*$/im.test(uncommented),
        `${file} contains invalid single-$ DO-block closing delimiter ($; instead of $$;)`
      );
      return content;
    })
    .join('\n');

  for (const requiredSymbol of [
    'is_dp_admin',
    'is_dp_super_admin',
    'initialize_first_super_admin',
    'manage_admin_account',
    'place_order_atomic',
    'save_product_atomic',
    'payment_transactions',
    'email_logs',
    'media_assets',
    'sync_order_tracking_from_orders',
  ]) {
    assert.ok(combinedSql.includes(requiredSymbol), `Missing required SQL symbol: ${requiredSymbol}`);
  }
});

test('Admin mutation/invoice routes return HTTP 400 cleanly on malformed URL percent-encoding', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (u.pathname === '/auth/v1/user') {
      return Response.json({ id: 'uid-admin', email: 'sakib.trisutro@gmail.com', email_confirmed_at: '2026-01-01T00:00:00Z' });
    }
    if (u.pathname === '/rest/v1/admins') {
      return Response.json([{ uid: 'uid-admin', role: 'super_admin' }]);
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const env = makeEnv();
    for (const [method, url] of [
      ['GET', 'https://dpfashion.com/api/admin/orders/%E0%A4/invoice'],
      ['DELETE', 'https://dpfashion.com/api/admin/categories/%E0%A4'],
      ['DELETE', 'https://dpfashion.com/api/admin/products/%E0%A4'],
      ['DELETE', 'https://dpfashion.com/api/admin/promo-codes/%E0%A4'],
      ['DELETE', 'https://dpfashion.com/api/admin/promo-pages/%E0%A4'],
    ] as const) {
      const res = await handleWorkerRequest(
        new Request(url, {
          method,
          headers: { Authorization: 'Bearer valid-admin-jwt' },
        }),
        env
      );
      assert.equal(res.status, 400, `Expected HTTP 400 for malformed ${method} ${url}, got ${res.status}`);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Meta Pixel Purchase client tracking event_id aligns with Server Meta CAPI deduplication key', () => {
  const checkoutSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CheckoutModal.tsx'),
    'utf8'
  );
  const metaTrackingSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/metaTracking.ts'),
    'utf8'
  );
  const metaCapiSource = fs.readFileSync(
    path.resolve(process.cwd(), 'workers/metaCapi.ts'),
    'utf8'
  );

  assert.ok(
    !checkoutSource.includes('dp-purchase-'),
    'CheckoutModal should not override Meta Purchase event_id with mismatched dp-purchase- prefix'
  );
  assert.ok(metaTrackingSource.includes('fc-purchase-${params.orderNumber}'));
  assert.ok(metaCapiSource.includes('fc-purchase-${orderNumber}'));
});

test('wrangler.jsonc run_worker_first avoids redundant positive routes, bypasses static assets, and pins wrangler', () => {
  const rawWrangler = fs.readFileSync(path.resolve(process.cwd(), 'wrangler.jsonc'), 'utf8');
  const parsed = JSON.parse(rawWrangler) as {
    name?: string;
    main?: string;
    assets?: {
      directory?: string;
      binding?: string;
      not_found_handling?: string;
      run_worker_first?: string[];
    };
    ratelimits?: Array<{ name?: string; namespace_id?: string }>;
    vars?: Record<string, string>;
  };

  assert.equal(parsed.name, 'dp-studio-store-front');
  assert.equal(parsed.main, 'workers/index.ts');
  assert.equal(parsed.assets?.directory, './dist');
  assert.equal(parsed.assets?.binding, 'ASSETS');
  assert.equal(parsed.assets?.not_found_handling, 'single-page-application');
  assert.equal(parsed.vars?.ENVIRONMENT, 'production');
  assert.equal(parsed.vars?.ENABLE_MOCK_FALLBACK, 'false');
  assert.equal(parsed.vars?.APP_URL, 'https://dpfashion.com');
  assert.equal(parsed.vars?.EMAIL_FROM, 'no-reply@mail.trisutro.bond');
  assert.equal(parsed.vars?.EMAIL_SENDER_NAME, 'DP Fashion');
  assert.equal(parsed.vars?.ALLOWED_ORIGINS, 'https://dpfashion.com,https://www.dpfashion.com');
  assert.ok('STAGING_HOSTNAMES' in (parsed.vars || {}), 'Expected STAGING_HOSTNAMES var for custom staging subdomain safety');
  assert.ok(parsed.ratelimits?.some((r) => r.name === 'RATE_LIMITER'));

  const rules = parsed.assets?.run_worker_first || [];
  assert.ok(rules.includes('/*'), 'Expected /* in assets.run_worker_first');

  const positiveRules = rules.filter((r) => r.startsWith('/'));
  assert.deepEqual(
    positiveRules,
    ['/*'],
    'Redundant narrower positive routes alongside /* must be removed to satisfy Wrangler validateStaticRoutingRules'
  );

  for (const requiredExclusion of ['!/assets/*', '!/src/assets/*', '!/*.js', '!/*.css', '!/*.map']) {
    assert.ok(rules.includes(requiredExclusion), `Expected static asset exclusion ${requiredExclusion}`);
  }
  assert.ok(!rules.includes('!/*.html'), 'HTML routes must invoke Worker for Edge SSR SEO');
  assert.ok(!rules.includes('!/*.txt'), '/robots.txt must invoke Worker for dynamic staging Disallow: /');
  assert.ok(!rules.includes('!/*.xml'), '/sitemap.xml must invoke Worker for dynamic catalog URLs');

  const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
    devDependencies?: Record<string, string>;
  };
  assert.ok(pkg.devDependencies?.wrangler, 'Expected wrangler pinned in devDependencies');
});

test('centralized domainConfig falls back safely on placeholders, enforces custom STAGING_HOSTNAMES noindex/robots, and blocks unverified placeholder EMAIL_FROM', async () => {
  const {
    isPlaceholderConfigValue,
    parseOriginAllowlist,
    resolveCanonicalAppOrigin,
    resolveConfiguredSenderEmail,
  } = await import('../src/lib/domainConfig');

  assert.equal(isPlaceholderConfigValue('https://<DPFASHION_STAGING_DOMAIN>'), true);
  assert.equal(isPlaceholderConfigValue('orders@<DPFASHION_PRODUCTION_DOMAIN>'), true);
  assert.equal(isPlaceholderConfigValue('https://stage.owner-controlled.net'), false);

  assert.equal(
    resolveCanonicalAppOrigin(
      'https://dp-studio-store-front.dpstudio-soft.workers.dev/api/orders/place',
      'https://<DPFASHION_STAGING_DOMAIN>'
    ),
    'https://dp-studio-store-front.dpstudio-soft.workers.dev'
  );
  assert.equal(
    resolveCanonicalAppOrigin(
      'https://dp-studio-store-front.dpstudio-soft.workers.dev/api/orders/place',
      'https://shop.owner-controlled.net'
    ),
    'https://shop.owner-controlled.net'
  );

  assert.deepEqual(
    parseOriginAllowlist('https://<DPFASHION_PRODUCTION_DOMAIN>, https://shop.owner-controlled.net/'),
    ['https://shop.owner-controlled.net']
  );

  assert.equal(resolveConfiguredSenderEmail('orders@<DPFASHION_PRODUCTION_DOMAIN>'), null);
  assert.equal(resolveConfiguredSenderEmail('orders@shop.owner-controlled.net'), 'orders@shop.owner-controlled.net');

  // Custom staging subdomain under an owner-controlled domain gets Disallow: / + noindex, nofollow
  assert.equal(
    buildRobotsTxt('https://dp-stage.owner-controlled.net', 'dp-stage.owner-controlled.net'),
    'User-agent: *\nDisallow: /\n'
  );
  // Placeholder <DPFASHION_STAGING_DOMAIN> does not break normal production robots
  assert.ok(
    buildRobotsTxt('https://shop.owner-controlled.net', '<DPFASHION_STAGING_DOMAIN>').includes(
      'Sitemap: https://shop.owner-controlled.net/sitemap.xml'
    )
  );

  const ord = sampleOrder();
  const placeholderSenderRes = await dispatchTransactionalEmail({
    template: 'order_placed',
    order: ord,
    env: makeEnv({
      RESEND_API_KEY: 're_live_mock_key',
      EMAIL_FROM: 'orders@<DPFASHION_PRODUCTION_DOMAIN>',
    }),
  });
  assert.equal(placeholderSenderRes.delivered, false);
  assert.equal(placeholderSenderRes.status, 'not_configured');
  assert.equal(placeholderSenderRes.provider, 'unconfigured_sender');
});



test('Agent B payment answers only advertise methods enabled and configured in CMS', () => {
  const config = {
    codEnabled: true,
    bkashEnabled: false,
    bkashNumber: '',
    nagadEnabled: false,
    nagadNumber: '',
    rocketEnabled: false,
    rocketNumber: '',
    cardEnabled: false,
    methods: {
      cod: { enabled: true, displayNameEn: 'Cash on Delivery', displayNameBn: 'ক্যাশ অন ডেলিভারি' },
      bkash: { enabled: false },
      nagad: { enabled: false },
      rocket: { enabled: false },
      card: { enabled: false, apiConnectionStatus: 'not_configured' },
    },
  };
  const codOnly = handleTier1PreCheck('payment methods', 'en', undefined, config);
  assert.equal(codOnly.handled, true);
  assert.equal(codOnly.reply, 'Currently available payment methods: Cash on Delivery.');

  const walletReady = handleTier1PreCheck('payment', 'en', undefined, {
    ...config,
    bkashEnabled: true,
    bkashNumber: '01700000000',
    methods: {
      ...config.methods,
      bkash: { enabled: true, accountNumber: '01700000000', displayNameEn: 'bKash' },
    },
  });
  assert.equal(walletReady.handled, true);
  assert.equal(walletReady.reply, 'Currently available payment methods: Cash on Delivery, bKash.');
});
