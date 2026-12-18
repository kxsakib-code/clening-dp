import { handleAdminMutationOrQuery } from './adminApi';
import { handleAgentA } from './agentA';
import { handleAgentB, phonesMatchForTracking } from './agentB';
import {
  fetchWithTimeout,
  hasSupabaseServiceRole,
  isMockAuthUser,
  isMockFallbackAllowed,
  logWorkerEvent,
  resolveRequestMockHostname,
  supabaseRestGetOne,
  supabaseRestSelect,
  supabaseRestSelectPaged,
  supabaseRestUpsert,
  supabaseServiceRpc,
  verifyAdminAccess,
  verifySupabaseToken,
  verifyTurnstileToken,
  type WorkerEnv,
} from './supabaseAuth';
import {
  STOREFRONT_CACHE_URL,
  purgeStorefrontCaches,
  readCachedJson,
  writeCachedJson,
} from './cacheHelper';
import { dispatchTransactionalEmail } from './emailService';
import { handleMetaCapi } from './metaCapi';
import { buildOrderInvoicePdfBytes } from './pdfInvoice';
import {
  checkDistributedRateLimit,
  rateLimitExceededResponse,
} from './rateLimit';
import {
  getSslCommerzConfigStatus,
  handleSslCommerzCallback,
  initiateSslCommerzSession,
} from './sslcommerz';
import { renderDynamicSeoHtml } from './seoHtml';
import {
  calculateShippingFee,
  evaluatePromoCode,
  getProductColorOptions,
  isCosmeticsCategory,
  resolveColorHex,
  type Category,
  type Order,
  type ProductColorOption,
  type ProductVariant,
  type PromoCode,
} from '../src/lib/commerce';
import { DEFAULT_CATEGORIES, DEFAULT_CMS, DEFAULT_PRODUCTS, DEFAULT_PROMO_CODES, DEFAULT_PROMO_PAGES, DEFAULT_TRACKING } from '../src/lib/defaultSeed';
import {
  parseOriginAllowlist,
  resolveCanonicalAppOrigin,
  resolveConfiguredSenderEmail,
} from '../src/lib/domainConfig';
import { buildRobotsTxt, buildXmlSitemap } from '../src/lib/seo';

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store',
};

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

interface BufferedAnalyticsEvent {
  visitorId: string;
  sessionId: string;
  eventType: string;
  path: string;
  createdAt: string;
}

const workerAnalyticsBuffer: BufferedAnalyticsEvent[] = [];

function resolveCorsHeaders(request: Request, env: WorkerEnv): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowedList = parseOriginAllowlist(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN);

  const reqOrigin = new URL(request.url).origin;
  const allowOrigin =
    origin && (origin === reqOrigin || allowedList.includes(origin))
      ? origin
      : reqOrigin;

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function attachCors(response: Response, cors: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function sanitizeSearchFilter(raw: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9\u0980-\u09ff\s\-_+@]/g, '')
    .slice(0, 60);
}

function mapSupabasePromoRow(row: Record<string, unknown>): PromoCode {
  return {
    id: String(row.id || ''),
    code: String(row.code || '').toUpperCase(),
    descriptionBn: typeof row.description_bn === 'string' ? row.description_bn : '',
    descriptionEn: typeof row.description_en === 'string' ? row.description_en : '',
    discountPercent: Number(row.discount_percent || 0),
    minOrderBDT: Number(row.min_order_bdt || 0),
    maxDiscountBDT:
      row.max_discount_bdt === null || row.max_discount_bdt === undefined
        ? undefined
        : Number(row.max_discount_bdt),
    startsAt: typeof row.starts_at === 'string' ? row.starts_at : new Date(0).toISOString(),
    expiresAt:
      typeof row.expires_at === 'string'
        ? row.expires_at
        : new Date(Date.now() + 86400_000).toISOString(),
    usageLimit:
      row.usage_limit === null || row.usage_limit === undefined
        ? undefined
        : Number(row.usage_limit),
    usedCount: Number(row.used_count || 0),
    isActive: row.is_active !== false,
  };
}

function isMissingSchemaError(message?: string): boolean {
  const text = (message || '').toLowerCase();
  return (
    text.includes('pgrst205') ||
    text.includes('42p01') ||
    text.includes('could not find the table') ||
    text.includes('does not exist') ||
    /failed \(404\)|http 404/i.test(text)
  );
}

function buildPreviewStorefrontPayload(): Record<string, unknown> {
  return {
    configured: true,
    previewFallback: true,
    categories: DEFAULT_CATEGORIES.map((c) => ({
      id: c.id,
      slug: c.slug,
      parent_id: c.parentId ?? null,
      level: typeof c.level === 'number' ? c.level : c.parentId ? 1 : 0,
      name_bn: c.nameBn,
      name_en: c.nameEn,
      description_bn: c.descriptionBn || '',
      description_en: c.descriptionEn || '',
      image_url: c.imageUrl || null,
      sort_order: c.sortOrder,
      is_active: c.isActive !== false,
      is_core: Boolean(c.isCore),
    })),
    products: DEFAULT_PRODUCTS.map((p) => ({
      id: p.id,
      category_id: p.categoryId,
      subcategory_id: p.subcategoryId ?? null,
      slug: p.slug,
      title_bn: p.titleBn,
      title_en: p.titleEn,
      subtitle_bn: p.subtitleBn || '',
      subtitle_en: p.subtitleEn || '',
      description_bn: p.descriptionBn || '',
      description_en: p.descriptionEn || '',
      seo_title: p.seoTitle || '',
      seo_description: p.seoDescription || '',
      tags: p.tags || [],
      sizes: p.sizes || null,
      colors: p.colors || null,
      color_options: p.colorOptions || null,
      sku: p.sku,
      price_bdt: p.priceBDT,
      compare_at_price_bdt: p.compareAtPriceBDT ?? null,
      images: p.images || [],
      promo_video_url: p.promoVideoUrl ?? null,
      variants: p.variants || [],
      featured: p.featured !== false,
      is_active: p.isActive !== false,
      created_at: p.createdAt ?? null,
    })),
    productStock: DEFAULT_PRODUCTS.flatMap((p) =>
      (p.variants || []).map((v) => ({
        product_id: p.id,
        variant_id: v.id,
        stock: v.stock,
      }))
    ),
    promoPages: DEFAULT_PROMO_PAGES.map((pr) => ({
      id: pr.id,
      slug: pr.slug,
      title_bn: pr.titleBn,
      title_en: pr.titleEn,
      eyebrow_bn: pr.eyebrowBn,
      eyebrow_en: pr.eyebrowEn,
      subtitle_bn: pr.subtitleBn,
      subtitle_en: pr.subtitleEn,
      product_id: pr.productId,
      offer_price_bdt: pr.offerPriceBDT,
      benefits_bn: pr.benefitsBn,
      benefits_en: pr.benefitsEn,
      hero_image_url: pr.heroImageUrl,
      promo_video_caption_bn: pr.promoVideoCaptionBn,
      promo_video_caption_en: pr.promoVideoCaptionEn,
      is_published: pr.isPublished !== false,
    })),
    siteSettings: {
      cms: DEFAULT_CMS,
      tracking: DEFAULT_TRACKING,
      agentBEnabled: true,
    },
    cachedAt: new Date().toISOString(),
  };
}

async function handleStorefrontGet(
  request: Request,
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const allowMock = isMockFallbackAllowed(env, reqHost);

  if (!env.SUPABASE_URL || (!env.SUPABASE_ANON_KEY && !env.SUPABASE_SERVICE_ROLE_KEY)) {
    if (allowMock) {
      return Response.json(buildPreviewStorefrontPayload(), {
        status: 200,
        headers: NO_STORE_HEADERS,
      });
    }
    return Response.json(
      { configured: false, error: 'Supabase storefront credentials are not configured.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const cached = await readCachedJson<Record<string, unknown>>(STOREFRONT_CACHE_URL);
  if (cached) {
    return Response.json(cached, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=30, s-maxage=45, stale-while-revalidate=90',
        'X-Fuglu-Cache': 'HIT',
      },
    });
  }

  let categories: Record<string, unknown>[] = [];
  let products: Record<string, unknown>[] = [];
  let productStock: Record<string, unknown>[] = [];
  let promoPages: Record<string, unknown>[] = [];
  let publicSettings: Record<string, unknown> | null = null;

  try {
    [categories, products, productStock, promoPages, publicSettings] = await Promise.all([
      supabaseRestSelect(
        'categories',
        'select=*&is_active=eq.true&order=sort_order.asc&limit=100',
        env
      ),
      supabaseRestSelect(
        'products',
        'select=*&is_active=eq.true&order=created_at.desc&limit=250',
        env
      ),
      supabaseRestSelect(
        'product_stock',
        'select=product_id,variant_id,stock&limit=1000',
        env
      ),
      supabaseRestSelect(
        'promo_pages',
        'select=*&is_published=eq.true&limit=50',
        env
      ),
      supabaseRestGetOne('site_settings', 'key=eq.public', env),
    ]);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'unknown';
    if (allowMock && isMissingSchemaError(errMsg)) {
      return Response.json(buildPreviewStorefrontPayload(), {
        status: 200,
        headers: NO_STORE_HEADERS,
      });
    }
    logWorkerEvent('error', 'storefront_supabase_unavailable', {
      error: errMsg,
    });
    return Response.json(
      { configured: false, error: 'Storefront database is temporarily unavailable.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const payload = {
    configured: true,
    categories,
    products,
    productStock,
    promoPages,
    siteSettings: publicSettings?.value || null,
    cachedAt: new Date().toISOString(),
  };

  if (categories.length > 0 || products.length > 0) {
    await writeCachedJson(STOREFRONT_CACHE_URL, payload, 45, ctx);
  }

  return Response.json(payload, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=30, s-maxage=45, stale-while-revalidate=90',
      'X-Fuglu-Cache': 'MISS',
    },
  });
}

async function handleStorefrontPurge(
  request: Request,
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const user = await verifySupabaseToken(request.headers.get('Authorization'), env, reqHost);
  if (!user) {
    return Response.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE_HEADERS });
  }
  const isAdmin = await verifyAdminAccess(user, env, reqHost);
  if (!isAdmin) {
    return Response.json({ error: 'Admin role required.' }, { status: 403, headers: NO_STORE_HEADERS });
  }

  await purgeStorefrontCaches(ctx);
  return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
}

async function handlePromoValidate(request: Request, env: WorkerEnv): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const allowMock = isMockFallbackAllowed(env, reqHost);
  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
    subtotalBDT?: number;
    mockPromoCodes?: PromoCode[];
  };

  const normalized = (body.code || '').trim().toUpperCase();
  const subtotalBDT = Math.max(0, Number(body.subtotalBDT || 0));

  if (!normalized) {
    return Response.json(
      {
        valid: false,
        code: '',
        discountPercent: 0,
        discountBDT: 0,
        messageBn: 'প্রমো কোড লিখুন।',
        messageEn: 'Enter a promo code.',
      },
      { status: 400 }
    );
  }

  if (!hasSupabaseServiceRole(env) && !allowMock) {
    return Response.json(
      {
        valid: false,
        code: normalized,
        discountPercent: 0,
        discountBDT: 0,
        error: 'Promo code service is temporarily unavailable.',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  let matchedPromo: PromoCode | null = null;
  if (hasSupabaseServiceRole(env)) {
    try {
      const rows = await supabaseRestSelect(
        'promo_codes',
        `select=*&code=eq.${encodeURIComponent(normalized)}&limit=1`,
        env
      );
      if (rows[0]) {
        matchedPromo = mapSupabasePromoRow(rows[0]);
      }
    } catch (err) {
      if (!allowMock) {
        logWorkerEvent('error', 'promo_validate_supabase_unavailable', {
          error: err instanceof Error ? err.message : 'unknown',
        });
        return Response.json(
          {
            valid: false,
            code: normalized,
            discountPercent: 0,
            discountBDT: 0,
            error: 'Promo code verification is temporarily unavailable.',
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
    }
  }

  // TODO: REMOVE BEFORE PRODUCTION — fallback to mock/default promos ONLY when approved mock mode is enabled
  if (!matchedPromo && allowMock) {
    const pool =
      Array.isArray(body.mockPromoCodes) && body.mockPromoCodes.length > 0
        ? body.mockPromoCodes
        : DEFAULT_PROMO_CODES;
    matchedPromo = pool.find((p) => p.code.trim().toUpperCase() === normalized) || null;
  }

  const evaluation = evaluatePromoCode(matchedPromo, subtotalBDT);
  return Response.json(evaluation, { status: 200, headers: NO_STORE_HEADERS });
}

function generateOrderNumber(): string {
  const now = new Date();
  const yr = now.getUTCFullYear();
  const rand = Math.floor(10000 + Math.random() * 89999);
  return `DP-${yr}-${rand}`;
}

export function validatePaymentSubmission(params: {
  paymentMethod?: string;
  paymentReference?: string;
  customerEmail?: string;
  idempotencyKey?: string;
  sslcommerzConfigured?: boolean;
  cmsPaymentConfig?: {
    methods?: Record<string, { enabled?: boolean; apiConnectionStatus?: string }>;
  };
}): { ok: true } | { ok: false; error: string } {
  const email = (params.customerEmail || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please provide a valid customer email address.' };
  }

  const idem = (params.idempotencyKey || '').trim();
  if (idem && !/^[a-zA-Z0-9_-]{4,100}$/.test(idem)) {
    return { ok: false, error: 'Invalid checkout idempotency key.' };
  }

  const method = params.paymentMethod;
  const methodCfg = method ? params.cmsPaymentConfig?.methods?.[method] : undefined;
  if (methodCfg && methodCfg.enabled === false) {
    return { ok: false, error: 'Selected payment method is currently disabled.' };
  }
  if (method === 'card') {
    const gatewayReady =
      params.sslcommerzConfigured === true ||
      methodCfg?.apiConnectionStatus === 'configured';
    if (!gatewayReady) {
      return {
        ok: false,
        error:
          'Online card payment gateway is not configured yet. Please select Cash on Delivery or Mobile Wallet.',
      };
    }
  }
  if (method === 'bkash' || method === 'nagad' || method === 'rocket') {
    const ref = (params.paymentReference || '').trim();
    if (ref.length < 4) {
      return {
        ok: false,
        error: 'Please enter your Transaction ID or sender number (at least 4 characters).',
      };
    }
  }
  return { ok: true };
}

function isValidOptionalIsoDate(raw: string | null): boolean {
  if (!raw) return true;
  if (raw.length > 40) return false;
  return !Number.isNaN(Date.parse(raw));
}

async function handleOrderPlace(
  request: Request,
  env: WorkerEnv,
  ip: string,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response> {
  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Live checkout requires SUPABASE_SERVICE_ROLE_KEY configured on the server.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    address?: string;
    city?: string;
    shippingZone?: string;
    paymentMethod?: string;
    paymentReference?: string;
    notes?: string;
    promoCode?: string;
    idempotencyKey?: string;
    turnstileToken?: string;
    // Optional client-reported price hints checked purely for tamper rejection
    subtotalBDT?: number;
    deliveryFeeBDT?: number;
    totalBDT?: number;
    items?: Array<{
      productId?: string;
      variantId?: string;
      color?: string;
      quantity?: number;
      promoPageId?: string;
      unitPriceBDT?: number;
    }>;
  };

  const reqHost = resolveRequestMockHostname(request, env);
  const turnstileCheck = await verifyTurnstileToken(body.turnstileToken, ip, env, reqHost);
  if (!turnstileCheck.ok) {
    logWorkerEvent('warn', 'checkout_turnstile_failed', { ip, reason: turnstileCheck.reason });
    const status = turnstileCheck.status === 503 ? 503 : 403;
    const message =
      status === 503
        ? 'Security verification is misconfigured on server.'
        : 'Security verification failed. Please retry.';
    return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }

  const customerName = (body.customerName || '').trim().slice(0, 120);
  const customerPhone = (body.customerPhone || '').trim().slice(0, 40);
  const customerEmail = (body.customerEmail || '').trim().slice(0, 160);
  const address = (body.address || '').trim().slice(0, 360);
  const city = (body.city || '').trim().slice(0, 80);
  const shippingZone = body.shippingZone === 'outside_dhaka' ? 'outside_dhaka' : body.shippingZone === 'dhaka' ? 'dhaka' : null;
  const paymentMethod = body.paymentMethod;
  const validPayment =
    paymentMethod === 'cod' ||
    paymentMethod === 'bkash' ||
    paymentMethod === 'nagad' ||
    paymentMethod === 'rocket' ||
    paymentMethod === 'card';

  if (customerName.length < 2 || customerPhone.replace(/\D+/g, '').length < 6 || address.length < 5 || !city || !shippingZone || !validPayment) {
    return Response.json(
      { error: 'Please provide complete customer delivery and payment details.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const sslczStatus = getSslCommerzConfigStatus(env);
  const basicPaymentValidation = validatePaymentSubmission({
    paymentMethod,
    paymentReference: body.paymentReference,
    customerEmail,
    idempotencyKey: body.idempotencyKey,
    sslcommerzConfigured: sslczStatus.configured,
  });
  if (!basicPaymentValidation.ok) {
    return Response.json(
      { error: basicPaymentValidation.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    return Response.json(
      { error: 'Shopping bag must contain between 1 and 50 items.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Derive authenticated customerUid purely from verified bearer token (never trust body)
  const authHeader = request.headers.get('Authorization');
  let verifiedUid: string | null = null;
  if (authHeader) {
    const authUser = await verifySupabaseToken(authHeader, env, reqHost);
    if (authUser && !isMockAuthUser(authUser)) {
      verifiedUid = authUser.uid;
    }
  }

  const normalizedItems: Array<{
    productId: string;
    variantId: string;
    color?: string;
    quantity: number;
    promoPageId?: string;
    clientUnitPriceBDT?: number;
  }> = [];

  for (const item of body.items) {
    const productId = (item.productId || '').trim();
    const variantId = (item.variantId || '').trim();
    const color = typeof item.color === 'string' && item.color.trim() ? item.color.trim().slice(0, 60) : undefined;
    const quantity = Math.floor(Number(item.quantity || 0));
    if (!productId || !variantId || !Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
      return Response.json(
        { error: 'Invalid product variation or quantity in bag.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    normalizedItems.push({
      productId,
      variantId,
      ...(color ? { color } : {}),
      quantity,
      promoPageId: item.promoPageId ? String(item.promoPageId).trim() : undefined,
      clientUnitPriceBDT:
        typeof item.unitPriceBDT === 'number' && Number.isFinite(item.unitPriceBDT)
          ? item.unitPriceBDT
          : undefined,
    });
  }

  // Fast tamper rejection against authoritative product/promo/delivery records before RPC
  const uniqueProductIds = Array.from(new Set(normalizedItems.map((i) => i.productId)));
  const productInFilter = uniqueProductIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
  const promoPageIds = Array.from(
    new Set(normalizedItems.map((i) => i.promoPageId).filter((v): v is string => Boolean(v)))
  );
  const cleanPromoCode = (body.promoCode || '').trim().toUpperCase();

  let dbProducts: Array<Record<string, unknown>> = [];
  let dbCategoryRows: Array<Record<string, unknown>> = [];
  let dbSettings: Record<string, unknown> | null = null;
  let dbPromoPages: Array<Record<string, unknown>> = [];
  let dbPromoRows: Array<Record<string, unknown>> = [];
  try {
    [dbProducts, dbCategoryRows, dbSettings, dbPromoPages, dbPromoRows] = await Promise.all([
      supabaseRestSelect(
        'products',
        `select=id,category_id,title_en,price_bdt,colors,color_options,variants,is_active&id=in.(${encodeURIComponent(productInFilter)})`,
        env
      ),
      supabaseRestSelect('categories', 'select=id,parent_id&limit=100', env).catch(() => []),
      supabaseRestGetOne('site_settings', 'key=eq.public', env),
      promoPageIds.length > 0
        ? supabaseRestSelect(
            'promo_pages',
            `select=id,product_id,offer_price_bdt,is_published&is_published=eq.true&id=in.(${encodeURIComponent(
              promoPageIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',')
            )})`,
            env
          )
        : Promise.resolve([]),
      cleanPromoCode
        ? supabaseRestSelect('promo_codes', `select=*&code=eq.${encodeURIComponent(cleanPromoCode)}&limit=1`, env)
        : Promise.resolve([]),
    ]);
  } catch (err) {
    logWorkerEvent('error', 'checkout_supabase_unavailable', {
      ip,
      error: err instanceof Error ? err.message : String(err),
    });
    return Response.json(
      { error: 'Checkout verification service is temporarily unavailable. Please try again shortly.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const categoryNodes: Category[] = dbCategoryRows.map((c) => ({
    id: String(c.id || ''),
    parentId: typeof c.parent_id === 'string' ? c.parent_id : null,
    slug: '',
    nameBn: '',
    nameEn: '',
    descriptionBn: '',
    descriptionEn: '',
    imageUrl: '',
    sortOrder: 0,
    isActive: true,
  }));

  const prodMap = new Map(dbProducts.map((p) => [String(p.id), p]));
  const promoPageMap = new Map(dbPromoPages.map((pp) => [String(pp.id), pp]));

  let authoritativeSubtotal = 0;
  for (const item of normalizedItems) {
    const prod = prodMap.get(item.productId);
    if (!prod || prod.is_active === false) {
      return Response.json(
        { error: 'One or more selected products are no longer available.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const variants = Array.isArray(prod.variants)
      ? (prod.variants as Array<Record<string, unknown>>)
      : [];
    const matchedVariant = variants.find((v) => String(v.id || '') === item.variantId);
    if (!matchedVariant) {
      return Response.json(
        { error: `Invalid variation selected for ${String(prod.title_en || item.productId)}.` },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const categoryId = String(prod.category_id || '');
    const isCosmetics = isCosmeticsCategory(categoryId, categoryNodes);
    if (isCosmetics && item.color) {
      return Response.json(
        { error: `Color selection is not supported for cosmetics product ${String(prod.title_en || item.productId)}.` },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!isCosmetics && item.color) {
      const varColor = typeof matchedVariant.color === 'string' ? matchedVariant.color.trim() : '';
      if (varColor) {
        if (varColor.toLowerCase() !== item.color.toLowerCase()) {
          return Response.json(
            { error: `Selected color "${item.color}" does not match variation "${varColor}".` },
            { status: 400, headers: NO_STORE_HEADERS }
          );
        }
      } else {
        const allowedOptions = getProductColorOptions(
          {
            categoryId,
            colors: Array.isArray(prod.colors) ? (prod.colors as string[]) : undefined,
            colorOptions: Array.isArray(prod.color_options)
              ? (prod.color_options as ProductColorOption[])
              : undefined,
            variants: variants as unknown as ProductVariant[],
            images: Array.isArray(prod.images) ? (prod.images as string[]) : [],
          },
          categoryNodes
        );
        if (!allowedOptions.some((o) => o.name.toLowerCase() === item.color!.toLowerCase())) {
          return Response.json(
            { error: `Invalid color "${item.color}" selected for ${String(prod.title_en || item.productId)}.` },
            { status: 400, headers: NO_STORE_HEADERS }
          );
        }
      }
    }

    let basePrice = Number(prod.price_bdt || 0);
    if (item.promoPageId) {
      const pp = promoPageMap.get(item.promoPageId);
      if (!pp || String(pp.product_id) !== item.productId || pp.is_published !== true) {
        return Response.json(
          { error: 'Referenced promotional offer is no longer active.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const offerPrice = Number(pp.offer_price_bdt || 0);
      if (offerPrice > 0) basePrice = offerPrice;
    }

    const delta = Number(matchedVariant.priceDeltaBDT || 0);
    const authoritativeUnitPrice = Math.max(1, Math.round(basePrice + delta));

    if (
      item.clientUnitPriceBDT !== undefined &&
      Math.abs(item.clientUnitPriceBDT - authoritativeUnitPrice) > 1
    ) {
      logWorkerEvent('warn', 'checkout_price_tamper_rejected', {
        ip,
        productId: item.productId,
        submitted: item.clientUnitPriceBDT,
        authoritative: authoritativeUnitPrice,
      });
      return Response.json(
        { error: 'Submitted item price does not match current catalog pricing. Please refresh your bag.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    authoritativeSubtotal += authoritativeUnitPrice * item.quantity;
  }

  let authoritativeDiscount = 0;
  if (cleanPromoCode) {
    const promoEval = evaluatePromoCode(
      dbPromoRows[0] ? mapSupabasePromoRow(dbPromoRows[0]) : null,
      authoritativeSubtotal
    );
    if (!promoEval.valid) {
      return Response.json(
        { error: promoEval.messageEn },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    authoritativeDiscount = promoEval.discountBDT;
  }

  const cmsVal = ((dbSettings?.value as Record<string, unknown> | undefined)?.cms || {}) as Record<string, unknown>;
  const cmsPaymentValidation = validatePaymentSubmission({
    paymentMethod,
    paymentReference: body.paymentReference,
    customerEmail,
    idempotencyKey: body.idempotencyKey,
    sslcommerzConfigured: sslczStatus.configured,
    cmsPaymentConfig: cmsVal.paymentConfig as {
      methods?: Record<string, { enabled?: boolean; apiConnectionStatus?: string }>;
    },
  });
  if (!cmsPaymentValidation.ok) {
    return Response.json(
      { error: cmsPaymentValidation.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const dhakaFee = Math.max(0, Number(cmsVal.dhakaDeliveryFee ?? 70));
  const outsideFee = Math.max(0, Number(cmsVal.outsideDhakaDeliveryFee ?? 130));
  const freeThreshold = Math.max(0, Number(cmsVal.freeShippingThreshold ?? 5000));
  const authoritativeDeliveryFee = calculateShippingFee(
    shippingZone,
    Math.max(0, authoritativeSubtotal - authoritativeDiscount),
    freeThreshold,
    dhakaFee,
    outsideFee
  );
  const authoritativeTotal =
    Math.max(0, authoritativeSubtotal - authoritativeDiscount) + authoritativeDeliveryFee;

  if (
    (typeof body.subtotalBDT === 'number' && Math.abs(body.subtotalBDT - authoritativeSubtotal) > 1) ||
    (typeof body.deliveryFeeBDT === 'number' &&
      Math.abs(body.deliveryFeeBDT - authoritativeDeliveryFee) > 1) ||
    (typeof body.totalBDT === 'number' && Math.abs(body.totalBDT - authoritativeTotal) > 1)
  ) {
    logWorkerEvent('warn', 'checkout_totals_tamper_rejected', {
      ip,
      submittedTotal: body.totalBDT,
      authoritativeTotal,
    });
    return Response.json(
      { error: 'Submitted order totals do not match verified server pricing. Please refresh checkout.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const orderId = `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const orderNumber = generateOrderNumber();
  const paymentVerificationStatus =
    paymentMethod === 'cod'
      ? 'pending_cod'
      : paymentMethod === 'card'
        ? sslczStatus.configured
          ? 'awaiting_gateway'
          : 'gateway_not_integrated'
        : 'manual_unverified';

  const rpcRes = await supabaseServiceRpc<Record<string, unknown>>(
    'place_order_atomic',
    {
      p_order_id: orderId,
      p_order_number: orderNumber,
      p_customer_uid: verifiedUid,
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_customer_email: customerEmail,
      p_address: address,
      p_city: city,
      p_shipping_zone: shippingZone,
      p_items: normalizedItems.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        ...(i.color ? { color: i.color } : {}),
        quantity: i.quantity,
        ...(i.promoPageId ? { promoPageId: i.promoPageId } : {}),
      })),
      p_payment_method: paymentMethod,
      p_payment_reference: (body.paymentReference || '').trim().slice(0, 120),
      p_payment_verification_status: paymentVerificationStatus,
      p_notes: (body.notes || '').trim().slice(0, 600),
      p_promo_code: cleanPromoCode || null,
      p_idempotency_key: body.idempotencyKey ? String(body.idempotencyKey).trim().slice(0, 100) : null,
    },
    env,
    10000
  );

  if (!rpcRes.ok) {
    logWorkerEvent('warn', 'checkout_rpc_failed', {
      status: rpcRes.status,
      error: rpcRes.error,
    });
    const clientErr = rpcRes.status === 504 ? 504 : 400;
    return Response.json({ error: rpcRes.error }, { status: clientErr, headers: NO_STORE_HEADERS });
  }

  await purgeStorefrontCaches(ctx);
  const placedOrder = rpcRes.data as unknown as Order;
  if (!placedOrder.invoiceNumber && placedOrder.orderNumber) {
    placedOrder.invoiceNumber = `INV-${placedOrder.orderNumber}`;
  }

  const appOrigin = resolveCanonicalAppOrigin(request.url, env.APP_URL);

  if (placedOrder.customerEmail && !rpcRes.data.duplicate) {
    const emailTask = dispatchTransactionalEmail({
      template: 'order_placed',
      order: placedOrder,
      appUrl: appOrigin,
      env,
    }).catch(() => undefined);
    if (ctx?.waitUntil) ctx.waitUntil(emailTask);
    else await emailTask;
  }

  logWorkerEvent('info', 'checkout_order_placed', {
    orderNumber: placedOrder.orderNumber,
    duplicate: Boolean(rpcRes.data.duplicate),
    totalBDT: placedOrder.totalBDT,
  });

  if (paymentMethod === 'card' && sslczStatus.configured) {
    const sessionRes = await initiateSslCommerzSession({
      order: placedOrder,
      appOrigin,
      env,
    });
    if (!sessionRes.ok) {
      return Response.json(
        {
          ok: false,
          error: sessionRes.error,
          order: placedOrder,
        },
        { status: sessionRes.status, headers: NO_STORE_HEADERS }
      );
    }
    return Response.json(
      {
        ok: true,
        order: placedOrder,
        gatewayUrl: sessionRes.gatewayUrl,
        paymentGateway: 'sslcommerz',
        tranId: sessionRes.tranId,
      },
      { status: rpcRes.data.duplicate ? 200 : 201, headers: NO_STORE_HEADERS }
    );
  }

  return Response.json(
    { ok: true, order: placedOrder },
    { status: rpcRes.data.duplicate ? 200 : 201, headers: NO_STORE_HEADERS }
  );
}

async function handleOrderInvoicePdf(request: Request, env: WorkerEnv): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const allowMock = isMockFallbackAllowed(env, reqHost);
  if (!hasSupabaseServiceRole(env) && !allowMock) {
    return Response.json(
      { error: 'Order invoice service requires server database credentials.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    orderNumber?: string;
    phone?: string;
    mockOrder?: Order;
  };
  const orderNumber = (body.orderNumber || '').trim().toUpperCase();
  const phone = (body.phone || '').trim();

  if (!/^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/.test(orderNumber)) {
    return Response.json(
      { error: 'Valid order number (e.g. DP-2026-10421) is required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let verifiedOrder: Order | null = null;
  if (hasSupabaseServiceRole(env)) {
    let row: Record<string, unknown> | null = null;
    try {
      row = await supabaseRestGetOne(
        'orders',
        `order_number=eq.${encodeURIComponent(orderNumber)}&select=*`,
        env
      );
    } catch {
      return Response.json(
        { error: 'Order database is temporarily unavailable.' },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
    if (row) {
      const authHeader = request.headers.get('Authorization');
      const authUser = authHeader
        ? await verifySupabaseToken(authHeader, env, reqHost).catch(() => null)
        : null;
      const matchesUid =
        Boolean(authUser && !isMockAuthUser(authUser) && row.customer_uid && authUser.uid === String(row.customer_uid));
      const matchesPhone =
        phone.replace(/\D+/g, '').length >= 6 &&
        phonesMatchForTracking(phone, String(row.customer_phone || ''));
      if (!matchesUid && !matchesPhone) {
        return Response.json(
          { error: 'Order not found or authorization failed.' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
      verifiedOrder = {
        id: String(row.id || ''),
        orderNumber: String(row.order_number || orderNumber),
        invoiceNumber:
          typeof row.invoice_number === 'string' && row.invoice_number
            ? row.invoice_number
            : `INV-${orderNumber}`,
        customerUid: typeof row.customer_uid === 'string' ? row.customer_uid : null,
        customerName: String(row.customer_name || ''),
        customerPhone: String(row.customer_phone || ''),
        customerEmail: typeof row.customer_email === 'string' ? row.customer_email : undefined,
        address: String(row.address || ''),
        city: String(row.city || ''),
        shippingZone: row.shipping_zone === 'outside_dhaka' ? 'outside_dhaka' : 'dhaka',
        items: Array.isArray(row.items) ? (row.items as Order['items']) : [],
        subtotalBDT: Number(row.subtotal_bdt || 0),
        discountBDT: Number(row.discount_bdt || 0),
        promoCode: typeof row.promo_code === 'string' ? row.promo_code : undefined,
        deliveryFeeBDT: Number(row.delivery_fee_bdt || 0),
        totalBDT: Number(row.total_bdt || 0),
        paymentMethod: String(row.payment_method || 'cod') as Order['paymentMethod'],
        paymentReference:
          typeof row.payment_reference === 'string' ? row.payment_reference : undefined,
        paymentVerificationStatus: String(
          row.payment_verification_status || 'pending_cod'
        ) as Order['paymentVerificationStatus'],
        paymentGateway: typeof row.payment_gateway === 'string' ? row.payment_gateway : undefined,
        paymentTxId: typeof row.payment_tx_id === 'string' ? row.payment_tx_id : undefined,
        paidAt: typeof row.paid_at === 'string' ? row.paid_at : undefined,
        status: String(row.status || 'pending') as Order['status'],
        notes: typeof row.notes === 'string' ? row.notes : undefined,
        createdAt: String(row.created_at || new Date().toISOString()),
      };
    }
  } else if (allowMock && body.mockOrder) {
    if (body.mockOrder.orderNumber?.toUpperCase() === orderNumber) {
      const matchesPhone =
        phone.replace(/\D+/g, '').length >= 6 &&
        phonesMatchForTracking(phone, String(body.mockOrder.customerPhone || ''));
      if (matchesPhone) {
        verifiedOrder = body.mockOrder;
      }
    }
  }

  if (!verifiedOrder) {
    return Response.json(
      { error: 'Order not found or authorization failed.' },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const pdfBytes = buildOrderInvoicePdfBytes(verifiedOrder);
  return new Response(pdfBytes as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="DP-Fashion-Invoice-${verifiedOrder.orderNumber}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

async function handleOrderTrack(request: Request, env: WorkerEnv): Promise<Response> {
  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Order tracking requires server database credentials.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    orderNumber?: string;
    phone?: string;
  };
  const orderNumber = (body.orderNumber || '').trim().toUpperCase();
  const phone = (body.phone || '').trim();

  if (!/^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/.test(orderNumber) || phone.replace(/\D+/g, '').length < 6) {
    return Response.json(
      { error: 'Valid order number (e.g. DP-2026-10421) and phone number are required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let row: Record<string, unknown> | null = null;
  try {
    row = await supabaseRestGetOne(
      'orders',
      `order_number=eq.${encodeURIComponent(orderNumber)}&select=order_number,customer_phone,status,payment_method,payment_verification_status,city,items,subtotal_bdt,discount_bdt,promo_code,delivery_fee_bdt,total_bdt,created_at`,
      env
    );
  } catch {
    return Response.json(
      { error: 'Order tracking database is temporarily unavailable.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  if (!row || !phonesMatchForTracking(phone, String(row.customer_phone || ''))) {
    return Response.json(
      { error: 'Order not found or phone number did not match.' },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  const rawItems = Array.isArray(row.items)
    ? (row.items as Array<Record<string, unknown>>)
    : [];
  const itemCount = Math.max(
    1,
    rawItems.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0)
  );
  const trackingItems = rawItems.map((it) => {
    const color = typeof it.color === 'string' && it.color.trim() ? it.color.trim() : undefined;
    const colorHex =
      typeof it.colorHex === 'string' && it.colorHex.trim()
        ? it.colorHex.trim()
        : color
          ? resolveColorHex(color)
          : undefined;
    const size = typeof it.size === 'string' && it.size.trim() ? it.size.trim() : undefined;
    return {
      titleBn: String(it.titleBn || ''),
      titleEn: String(it.titleEn || ''),
      variantLabel: String(it.variantLabel || 'Standard'),
      ...(color ? { color, colorHex } : {}),
      ...(size ? { size } : {}),
      quantity: Math.max(1, Number(it.quantity || 1)),
    };
  });

  return Response.json(
    {
      ok: true,
      tracking: {
        orderNumber: String(row.order_number || orderNumber),
        status: String(row.status || 'pending'),
        paymentMethod: String(row.payment_method || 'cod'),
        paymentVerificationStatus: String(row.payment_verification_status || 'pending_cod'),
        city: String(row.city || ''),
        itemCount,
        items: trackingItems,
        subtotalBDT: Number(row.subtotal_bdt || 0),
        discountBDT: Number(row.discount_bdt || 0),
        promoCode: typeof row.promo_code === 'string' ? row.promo_code : undefined,
        deliveryFeeBDT: Number(row.delivery_fee_bdt || 0),
        totalBDT: Number(row.total_bdt || 0),
        createdAt: String(row.created_at || new Date().toISOString()),
      },
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

async function handleSupportTicketCreate(
  request: Request,
  env: WorkerEnv,
  ip: string
): Promise<Response> {
  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Support submissions require server database credentials.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    source?: string;
    customerName?: string;
    customerContact?: string;
    orderNumber?: string;
    question?: string;
    turnstileToken?: string;
  };
  const ticketSource: 'contact_form' | 'wholesale_inquiry' =
    body.source === 'wholesale_inquiry' ? 'wholesale_inquiry' : 'contact_form';

  const reqHost = resolveRequestMockHostname(request, env);
  const turnstileCheck = await verifyTurnstileToken(body.turnstileToken, ip, env, reqHost);
  if (!turnstileCheck.ok) {
    logWorkerEvent('warn', 'support_turnstile_failed', { ip, reason: turnstileCheck.reason });
    const status = turnstileCheck.status === 503 ? 503 : 403;
    const message =
      status === 503
        ? 'Security verification is misconfigured on server.'
        : 'Security verification failed.';
    return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }

  const customerName = (body.customerName || '').trim().slice(0, 120);
  const customerContact = (body.customerContact || '').trim().slice(0, 160);
  const orderNumber = body.orderNumber ? body.orderNumber.trim().slice(0, 40) : null;
  const question = (body.question || '').trim().slice(0, 2000);

  if (customerName.length < 2 || customerContact.length < 4 || question.length < 4) {
    return Response.json(
      { error: 'Please complete your name, contact details, and message.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const authHeader = request.headers.get('Authorization');
  let verifiedUid: string | null = null;
  if (authHeader) {
    const authUser = await verifySupabaseToken(authHeader, env, reqHost);
    if (authUser && !isMockAuthUser(authUser)) {
      verifiedUid = authUser.uid;
    }
  }

  const id = `tkt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = new Date().toISOString();
  const upsertRes = await supabaseRestUpsert({
    table: 'support_tickets',
    row: {
      id,
      source: ticketSource,
      customer_uid: verifiedUid,
      customer_name: customerName,
      customer_contact: customerContact,
      order_number: orderNumber,
      question,
      agent_reply_summary: null,
      status: 'open',
      created_at: createdAt,
    },
    env,
  });

  if (!upsertRes.ok) {
    return Response.json(
      { error: upsertRes.error || 'Could not submit support request.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return Response.json(
    {
      ok: true,
      ticket: {
        id,
        source: ticketSource,
        customerUid: verifiedUid,
        customerName,
        customerContact,
        orderNumber: orderNumber || undefined,
        question,
        status: 'open',
        createdAt,
      },
    },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}

async function handleAnalyticsTrack(request: Request, env: WorkerEnv): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    eventId?: string;
    visitorId?: string;
    sessionId?: string;
    eventType?: string;
    path?: string;
    productId?: string;
    orderNumber?: string;
  };

  const visitorId = (body.visitorId || '').trim().slice(0, 80);
  const sessionId = (body.sessionId || '').trim().slice(0, 80);
  const eventType = (body.eventType || 'page_view').trim().slice(0, 40);
  const path = (body.path || '/').trim().slice(0, 200);

  if (!visitorId || !sessionId) {
    return Response.json({ ok: false, error: 'Missing visitorId or sessionId.' }, { status: 400 });
  }

  const createdAt = new Date().toISOString();
  const reqHost = resolveRequestMockHostname(request, env);
  const allowMock = isMockFallbackAllowed(env, reqHost);

  const pushAnalyticsBuffer = () => {
    workerAnalyticsBuffer.push({ visitorId, sessionId, eventType, path, createdAt });
    if (workerAnalyticsBuffer.length > 1000) {
      workerAnalyticsBuffer.splice(0, workerAnalyticsBuffer.length - 1000);
    }
  };

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const id =
      body.eventId && /^[a-zA-Z0-9_-]{8,80}$/.test(body.eventId.trim())
        ? body.eventId.trim()
        : `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    const res = await supabaseRestUpsert({
      table: 'site_analytics_events',
      row: {
        id,
        visitor_id: visitorId,
        session_id: sessionId,
        event_type: eventType,
        path,
        product_id: body.productId ? String(body.productId).slice(0, 80) : null,
        order_number: body.orderNumber ? String(body.orderNumber).slice(0, 60) : null,
        created_at: createdAt,
      },
      env,
    }).catch((err) => ({ ok: false as const, error: err instanceof Error ? err.message : 'network' }));

    if (!res.ok) {
      if (allowMock && isMissingSchemaError(res.error)) {
        pushAnalyticsBuffer();
      } else {
        logWorkerEvent('warn', 'analytics_persist_failed', { eventType, path });
      }
    }
  } else if (allowMock) {
    pushAnalyticsBuffer();
  }

  return Response.json({ ok: true });
}

async function handleAnalyticsSummary(request: Request, env: WorkerEnv): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const authUser = await verifySupabaseToken(request.headers.get('Authorization'), env, reqHost);
  if (!authUser) {
    return Response.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE_HEADERS });
  }
  const isAdmin = await verifyAdminAccess(authUser, env, reqHost);
  if (!isAdmin) {
    return Response.json({ error: 'Admin role required.' }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const url = new URL(request.url);
  const fromParam = url.searchParams.get('from');
  const toParam = url.searchParams.get('to');
  if (!isValidOptionalIsoDate(fromParam) || !isValidOptionalIsoDate(toParam)) {
    return Response.json({ error: 'Invalid ISO date filter parameter.' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  if (hasSupabaseServiceRole(env)) {
    const rpcRes = await supabaseServiceRpc<Record<string, unknown>>(
      'get_analytics_summary',
      {
        p_from: fromParam || null,
        p_to: toParam || null,
      },
      env
    );
    if (rpcRes.ok && rpcRes.data) {
      return Response.json({ ok: true, ...rpcRes.data }, { status: 200, headers: NO_STORE_HEADERS });
    }
    logWorkerEvent('error', 'analytics_summary_rpc_failed', {
      error: rpcRes.ok ? 'empty' : rpcRes.error,
    });
    return Response.json(
      { error: rpcRes.ok ? 'Empty analytics response.' : rpcRes.error },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }

  if (!isMockFallbackAllowed(env, reqHost)) {
    return Response.json(
      { error: 'Analytics requires SUPABASE_SERVICE_ROLE_KEY configured.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const events = workerAnalyticsBuffer.filter((ev) => {
    if (fromParam && ev.createdAt < fromParam) return false;
    if (toParam && ev.createdAt > toParam) return false;
    return true;
  });

  const allVisitors = new Set<string>();
  const allSessions = new Set<string>();
  const todayVisitors = new Set<string>();
  const todaySessions = new Set<string>();
  let totalPageViews = 0;
  let todayPageViews = 0;

  for (const ev of events) {
    allVisitors.add(ev.visitorId);
    allSessions.add(ev.sessionId);
    if (ev.eventType === 'page_view') totalPageViews += 1;
    if (ev.createdAt.slice(0, 10) === todayIso) {
      todayVisitors.add(ev.visitorId);
      todaySessions.add(ev.sessionId);
      if (ev.eventType === 'page_view') todayPageViews += 1;
    }
  }

  return Response.json(
    {
      ok: true,
      totalVisitors: allVisitors.size,
      totalSessions: allSessions.size,
      totalPageViews,
      todayVisitors: todayVisitors.size,
      todaySessions: todaySessions.size,
      todayPageViews,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

async function requireAdmin(request: Request, env: WorkerEnv) {
  const reqHost = resolveRequestMockHostname(request, env);
  const authUser = await verifySupabaseToken(request.headers.get('Authorization'), env, reqHost);
  if (!authUser) {
    return { ok: false as const, res: Response.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE_HEADERS }) };
  }
  const isAdmin = await verifyAdminAccess(authUser, env, reqHost);
  if (!isAdmin) {
    return { ok: false as const, res: Response.json({ error: 'Admin role required.' }, { status: 403, headers: NO_STORE_HEADERS }) };
  }
  return { ok: true as const, user: authUser };
}

async function handleAdminPagedEndpoint(
  request: Request,
  env: WorkerEnv,
  resource: 'orders' | 'customers' | 'tickets'
): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.res;

  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Admin data endpoints require SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const url = new URL(request.url);
  const page = Math.max(1, Math.floor(Number(url.searchParams.get('page') || 1)));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get('limit') || 20))));
  const offset = (page - 1) * limit;
  const status = (url.searchParams.get('status') || '').trim();
  const search = sanitizeSearchFilter(url.searchParams.get('search'));

  const parts = ['select=*', 'order=created_at.desc', `limit=${limit}`, `offset=${offset}`];

  if (resource === 'orders') {
    if (status && status !== 'all' && ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'].includes(status)) {
      parts.push(`status=eq.${encodeURIComponent(status)}`);
    }
    if (search) {
      parts.push(
        `or=(order_number.ilike.*${encodeURIComponent(search)}*,customer_name.ilike.*${encodeURIComponent(search)}*,customer_phone.ilike.*${encodeURIComponent(search)}*)`
      );
    }
    const res = await supabaseRestSelectPaged('orders', parts.join('&'), env, auth.user.accessToken);
    return Response.json({ ok: true, ...res, page, limit }, { status: 200, headers: NO_STORE_HEADERS });
  }

  if (resource === 'customers') {
    if (search) {
      parts.push(
        `or=(name.ilike.*${encodeURIComponent(search)}*,email.ilike.*${encodeURIComponent(search)}*,phone.ilike.*${encodeURIComponent(search)}*)`
      );
    }
    const res = await supabaseRestSelectPaged('customers', parts.join('&'), env, auth.user.accessToken);
    return Response.json({ ok: true, ...res, page, limit }, { status: 200, headers: NO_STORE_HEADERS });
  }

  if (status && status !== 'all' && ['open', 'in_progress', 'resolved'].includes(status)) {
    parts.push(`status=eq.${encodeURIComponent(status)}`);
  }
  const res = await supabaseRestSelectPaged('support_tickets', parts.join('&'), env, auth.user.accessToken);
  return Response.json({ ok: true, ...res, page, limit }, { status: 200, headers: NO_STORE_HEADERS });
}

async function handleAdminAnalyticsReport(request: Request, env: WorkerEnv): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.res;

  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Admin analytics requires SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const url = new URL(request.url);
  const fromParam = url.searchParams.get('from');
  const toParam = url.searchParams.get('to');
  if (!isValidOptionalIsoDate(fromParam) || !isValidOptionalIsoDate(toParam)) {
    return Response.json({ error: 'Invalid ISO date filter parameter.' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const [orderAnalyticsRes, trafficRes] = await Promise.all([
    supabaseServiceRpc<Record<string, unknown>>(
      'get_admin_order_analytics',
      { p_from: fromParam || null, p_to: toParam || null },
      env
    ),
    supabaseServiceRpc<Record<string, unknown>>(
      'get_analytics_summary',
      { p_from: fromParam || null, p_to: toParam || null },
      env
    ),
  ]);

  if (!orderAnalyticsRes.ok) {
    return Response.json(
      { error: orderAnalyticsRes.error },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }

  return Response.json(
    {
      ok: true,
      orderAnalytics: orderAnalyticsRes.data,
      trafficSummary: trafficRes.ok
        ? trafficRes.data
        : {
            totalVisitors: 0,
            totalSessions: 0,
            totalPageViews: 0,
            todayVisitors: 0,
            todaySessions: 0,
            todayPageViews: 0,
          },
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

async function handleClientErrorTelemetry(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    message?: string;
    path?: string;
    context?: string;
  };
  logWorkerEvent('error', 'client_error', {
    message: String(body.message || 'Unknown error').slice(0, 300),
    path: String(body.path || '/').slice(0, 160),
    context: String(body.context || 'spa').slice(0, 80),
  });
  return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response> {
  const cors = resolveCorsHeaders(request, env);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const url = new URL(request.url);
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'local';

  if (url.pathname === '/robots.txt' && request.method === 'GET') {
    const stagingHosts = [env.STAGING_HOSTNAMES, env.APPROVED_PREVIEW_HOSTS]
      .filter(Boolean)
      .join(',');
    return attachCors(
      new Response(buildRobotsTxt(url.origin, stagingHosts), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      }),
      cors
    );
  }

  if (
    (url.pathname === '/sitemap.xml' || url.pathname === '/api/sitemap.xml') &&
    request.method === 'GET'
  ) {
    let categories: Array<{ slug: string; isActive?: boolean }> = [];
    let products: Array<{ slug: string; isActive?: boolean; updatedAt?: string; createdAt?: string }> = [];
    let promos: Array<{ slug: string; isPublished?: boolean }> = [];

    if (env.SUPABASE_URL && (env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY)) {
      const [dbCats, dbProds, dbPromos] = await Promise.all([
        supabaseRestSelect(
          'categories',
          'select=slug,is_active&is_active=eq.true&limit=100',
          env
        ).catch(() => []),
        supabaseRestSelect(
          'products',
          'select=slug,is_active,updated_at,created_at&is_active=eq.true&limit=250',
          env
        ).catch(() => []),
        supabaseRestSelect(
          'promo_pages',
          'select=slug,is_published&is_published=eq.true&limit=50',
          env
        ).catch(() => []),
      ]);
      categories = dbCats.map((c) => ({
        slug: String(c.slug || ''),
        isActive: c.is_active !== false,
      }));
      products = dbProds.map((p) => ({
        slug: String(p.slug || ''),
        isActive: p.is_active !== false,
        updatedAt: typeof p.updated_at === 'string' ? p.updated_at : undefined,
        createdAt: typeof p.created_at === 'string' ? p.created_at : undefined,
      }));
      promos = dbPromos.map((pr) => ({
        slug: String(pr.slug || ''),
        isPublished: pr.is_published !== false,
      }));
    } else if (isMockFallbackAllowed(env, resolveRequestMockHostname(request, env))) {
      categories = DEFAULT_CATEGORIES;
      products = DEFAULT_PRODUCTS;
      promos = DEFAULT_PROMO_PAGES;
    }

    return attachCors(
      new Response(buildXmlSitemap({ origin: url.origin, categories, products, promoPages: promos }), {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=1800, s-maxage=3600',
        },
      }),
      cors
    );
  }

  if (url.pathname === '/api/health' && request.method === 'GET') {
    return attachCors(
      Response.json({
        ok: true,
        runtime: 'dp-fashion-worker',
        geminiModel: env.GEMINI_MODEL || 'gemini-4-hydrogen',
        sslcommerz: getSslCommerzConfigStatus(env),
        emailConfigured: Boolean(
          resolveConfiguredSenderEmail(env.EMAIL_FROM) &&
            ((env.RESEND_API_KEY || '').trim() ||
              (env.POSTMARK_SERVER_TOKEN || '').trim() ||
              (env.EMAIL_WEBHOOK_URL || '').trim())
        ),
      }),
      cors
    );
  }

  if (url.pathname === '/api/storefront' && request.method === 'GET') {
    return attachCors(await handleStorefrontGet(request, env, ctx), cors);
  }

  if (url.pathname === '/api/storefront/purge' && request.method === 'POST') {
    return attachCors(await handleStorefrontPurge(request, env, ctx), cors);
  }

  if (url.pathname.startsWith('/api/payments/sslcommerz/')) {
    const action = url.pathname.replace('/api/payments/sslcommerz/', '') as
      | 'success'
      | 'fail'
      | 'cancel'
      | 'ipn';
    if (
      (action === 'success' || action === 'fail' || action === 'cancel' || action === 'ipn') &&
      (request.method === 'POST' || request.method === 'GET')
    ) {
      return attachCors(await handleSslCommerzCallback(request, action, env), cors);
    }
  }

  if (url.pathname === '/api/orders/place' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'orders-place',
      max: 15,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(
        rateLimitExceededResponse(rl, 'Too many checkout attempts. Please wait a moment.', NO_STORE_HEADERS),
        cors
      );
    }
    return attachCors(await handleOrderPlace(request, env, ip, ctx), cors);
  }

  if (url.pathname === '/api/orders/track' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'orders-track',
      max: 30,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(
        rateLimitExceededResponse(rl, 'Too many order lookup requests.', NO_STORE_HEADERS),
        cors
      );
    }
    return attachCors(await handleOrderTrack(request, env), cors);
  }

  if (url.pathname === '/api/orders/invoice' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'orders-invoice',
      max: 25,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(
        rateLimitExceededResponse(rl, 'Too many invoice download requests.', NO_STORE_HEADERS),
        cors
      );
    }
    return attachCors(await handleOrderInvoicePdf(request, env), cors);
  }

  if (url.pathname === '/api/support/ticket' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'support-ticket',
      max: 10,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(
        rateLimitExceededResponse(rl, 'Too many support submissions.', NO_STORE_HEADERS),
        cors
      );
    }
    return attachCors(await handleSupportTicketCreate(request, env, ip), cors);
  }

  if (url.pathname === '/api/agent-a' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'agent-a',
      max: 30,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(rateLimitExceededResponse(rl, 'Rate limit exceeded.', NO_STORE_HEADERS), cors);
    }
    return attachCors(await handleAgentA(request, env, ctx), cors);
  }

  if (url.pathname === '/api/agent-b' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'agent-b',
      max: 25,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(rateLimitExceededResponse(rl, 'Too many chat requests.', NO_STORE_HEADERS), cors);
    }
    return attachCors(await handleAgentB(request, env, ctx), cors);
  }

  if (url.pathname === '/api/tracking/meta-capi' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'meta-capi',
      max: 60,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(rateLimitExceededResponse(rl, 'Rate limit exceeded.', NO_STORE_HEADERS), cors);
    }
    return attachCors(await handleMetaCapi(request, env), cors);
  }

  if (url.pathname === '/api/promo/validate' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'promo-validate',
      max: 40,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(rateLimitExceededResponse(rl, 'Too many promo checks.', NO_STORE_HEADERS), cors);
    }
    return attachCors(await handlePromoValidate(request, env), cors);
  }

  if (url.pathname === '/api/analytics/track' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'analytics-track',
      max: 120,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(rateLimitExceededResponse(rl, 'Rate limit exceeded.', NO_STORE_HEADERS), cors);
    }
    return attachCors(await handleAnalyticsTrack(request, env), cors);
  }

  if (url.pathname === '/api/analytics/summary' && request.method === 'GET') {
    return attachCors(await handleAnalyticsSummary(request, env), cors);
  }

  if (url.pathname === '/api/admin/bootstrap-super-admin') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'admin-bootstrap',
      max: 10,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(
        rateLimitExceededResponse(rl, 'Too many bootstrap attempts.', NO_STORE_HEADERS),
        cors
      );
    }
  }

  if (url.pathname.startsWith('/api/admin/')) {
    const handledAdmin = await handleAdminMutationOrQuery(request, env, ctx);
    if (handledAdmin) {
      return attachCors(handledAdmin, cors);
    }
  }

  if (url.pathname === '/api/admin/orders' && request.method === 'GET') {
    return attachCors(await handleAdminPagedEndpoint(request, env, 'orders'), cors);
  }

  if (url.pathname === '/api/admin/customers' && request.method === 'GET') {
    return attachCors(await handleAdminPagedEndpoint(request, env, 'customers'), cors);
  }

  if (url.pathname === '/api/admin/tickets' && request.method === 'GET') {
    return attachCors(await handleAdminPagedEndpoint(request, env, 'tickets'), cors);
  }

  if (url.pathname === '/api/admin/analytics-report' && request.method === 'GET') {
    return attachCors(await handleAdminAnalyticsReport(request, env), cors);
  }

  if (url.pathname === '/api/telemetry/client-error' && request.method === 'POST') {
    const rl = await checkDistributedRateLimit({
      ip,
      bucket: 'client-error',
      max: 20,
      windowSeconds: 60,
      env,
      ctx,
    });
    if (!rl.allowed) {
      return attachCors(rateLimitExceededResponse(rl, 'Too many telemetry events.', NO_STORE_HEADERS), cors);
    }
    return attachCors(await handleClientErrorTelemetry(request), cors);
  }

  void fetchWithTimeout;
  if (env.ASSETS && typeof env.ASSETS.fetch === 'function' && !url.pathname.startsWith('/api/')) {
    const isDocumentRoute =
      (request.method === 'GET' || request.method === 'HEAD') &&
      !/\.[a-z0-9]{1,8}$/i.test(url.pathname);
    let assetReq = request;
    if (
      isDocumentRoute &&
      (request.headers.has('If-None-Match') || request.headers.has('If-Modified-Since'))
    ) {
      const strippedHeaders = new Headers(request.headers);
      strippedHeaders.delete('If-None-Match');
      strippedHeaders.delete('If-Modified-Since');
      assetReq = new Request(request.url, { method: 'GET', headers: strippedHeaders });
    }
    const assetRes = await env.ASSETS.fetch(assetReq);
    const contentType = assetRes.headers.get('Content-Type') || '';
    if (!isDocumentRoute || !contentType.includes('text/html')) {
      return assetRes;
    }

    const templateHtml = await assetRes.text();
    const { html, statusCode } = await renderDynamicSeoHtml({
      request,
      templateHtml,
      env,
    });
    const cleanPath = url.pathname.replace(/\/+$/, '') || '/';
    const isPrivateRoute =
      cleanPath === '/admin' ||
      cleanPath.startsWith('/admin/') ||
      cleanPath === '/account' ||
      cleanPath === '/wishlist' ||
      statusCode === 404;
    const headers = new Headers(assetRes.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set(
      'Cache-Control',
      isPrivateRoute ? 'no-store, no-cache, must-revalidate' : 'public, max-age=60, s-maxage=300'
    );
    return attachCors(
      new Response(request.method === 'HEAD' ? null : html, {
        status: statusCode,
        headers,
      }),
      cors
    );
  }
  return attachCors(Response.json({ error: 'Worker route not found.' }, { status: 404 }), cors);
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx?: { waitUntil?: (p: Promise<unknown>) => void }
  ): Promise<Response> {
    return handleWorkerRequest(request, env, ctx);
  },
};
