import {
  isCosmeticsCategory,
  type AgentPlatformConfig,
  type Category,
  type Order,
  type OrderStatus,
  type PaymentVerificationStatus,
  type Product,
  type PromoCode,
  type PromoPage,
  type SiteCMSConfig,
  type SupportTicket,
  type TrackingConfig,
} from '../src/lib/commerce';
import { purgeStorefrontCaches } from './cacheHelper';
import { dispatchTransactionalEmail, type EmailTemplateKey } from './emailService';
import { resolveCanonicalAppOrigin } from '../src/lib/domainConfig';
import { handleAdminMediaUpload } from './mediaPipeline';
import { buildOrderInvoicePdfBytes } from './pdfInvoice';
import {
  hasSupabaseServiceRole,
  isMockAuthUser,
  logWorkerEvent,
  resolveRequestMockHostname,
  supabaseRestDelete,
  supabaseRestGetOne,
  supabaseRestSelect,
  supabaseRestUpdate,
  supabaseRestUpsert,
  supabaseServiceRpc,
  verifyAdminRole,
  verifySupabaseToken,
  type VerifiedSupabaseUser,
  type WorkerEnv,
} from './supabaseAuth';

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store',
};

const VALID_ORDER_STATUSES = new Set<OrderStatus>([
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
]);

const VALID_PAYMENT_VERIFICATION = new Set<PaymentVerificationStatus>([
  'pending_cod',
  'manual_unverified',
  'gateway_not_integrated',
  'awaiting_gateway',
  'verified',
  'failed',
  'refunded',
]);

const VALID_TICKET_STATUSES = new Set<SupportTicket['status']>(['open', 'in_progress', 'resolved']);

async function requireAuthenticatedAdmin(request: Request, env: WorkerEnv): Promise<
  | { ok: true; user: VerifiedSupabaseUser; role: 'super_admin' | 'admin' }
  | { ok: false; res: Response }
> {
  const reqHost = resolveRequestMockHostname(request, env);
  const authUser = await verifySupabaseToken(request.headers.get('Authorization'), env, reqHost);
  if (!authUser) {
    return {
      ok: false,
      res: Response.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE_HEADERS }),
    };
  }
  const role = await verifyAdminRole(authUser, env, reqHost);
  if (!role) {
    return {
      ok: false,
      res: Response.json({ error: 'Admin role required.' }, { status: 403, headers: NO_STORE_HEADERS }),
    };
  }
  return { ok: true, user: authUser, role };
}

function buildSlug(raw: string | undefined, fallback: string): string {
  const clean = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return clean || fallback;
}

function safeDecodeURIComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function makeId(prefix: string, raw?: string): string {
  const clean = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 7);
  return clean ? `${prefix}-${clean}-${suffix}` : `${prefix}-${Date.now()}-${suffix}`;
}

async function handleAdminBootstrapRoute(
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const authUser = await verifySupabaseToken(request.headers.get('Authorization'), env, reqHost);
  if (!authUser || isMockAuthUser(authUser)) {
    return Response.json(
      { error: 'Valid Supabase authentication is required.' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Initial Super Admin bootstrap requires SUPABASE_SERVICE_ROLE_KEY on the server.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const expectedEmail = (env.INITIAL_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const emailConfigured = Boolean(expectedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expectedEmail));
  const callerEmail = (authUser.email || '').trim().toLowerCase();

  let existingAdmins: Array<Record<string, unknown>> = [];
  try {
    existingAdmins = await supabaseRestSelect('admins', 'select=uid,role&limit=2', env);
  } catch {
    return Response.json(
      { error: 'Administrator registry is temporarily unavailable.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const bootstrapped = existingAdmins.length > 0;
  const emailMatches = emailConfigured && callerEmail !== '' && callerEmail === expectedEmail;
  const eligible = !bootstrapped && emailMatches && Boolean(authUser.emailVerified);

  if (request.method === 'GET') {
    return Response.json(
      {
        ok: true,
        bootstrapped,
        eligible,
        emailConfigured,
        emailVerified: Boolean(authUser.emailVerified),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: NO_STORE_HEADERS });
  }

  if (!emailConfigured) {
    return Response.json(
      { error: 'INITIAL_SUPER_ADMIN_EMAIL is not configured on the server.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  if (!authUser.emailVerified) {
    return Response.json(
      { error: 'Please verify your email address before claiming Super Admin access.' },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (!emailMatches) {
    logWorkerEvent('warn', 'admin_bootstrap_unauthorized_attempt', {
      uid: authUser.uid,
    });
    return Response.json(
      { error: 'This account is not authorized to initialize the primary Super Admin.' },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (bootstrapped) {
    return Response.json(
      {
        error:
          'Initial Super Admin has already been initialized. An existing Super Admin must grant additional admin roles.',
      },
      { status: 409, headers: NO_STORE_HEADERS }
    );
  }

  const rpcRes = await supabaseServiceRpc<Record<string, unknown>>(
    'initialize_first_super_admin',
    {
      p_uid: authUser.uid,
      p_expected_email: expectedEmail,
    },
    env,
    10000
  );

  if (!rpcRes.ok) {
    const errMsg = rpcRes.error || 'Failed to initialize primary Super Admin.';
    const status = errMsg.toLowerCase().includes('already') ? 409 : 400;
    return Response.json({ error: errMsg }, { status, headers: NO_STORE_HEADERS });
  }

  logWorkerEvent('info', 'admin_super_admin_bootstrapped', {
    uid: authUser.uid,
    role: 'super_admin',
  });

  return Response.json(
    {
      ok: true,
      admin: {
        uid: authUser.uid,
        email: expectedEmail,
        role: 'super_admin',
      },
    },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}

export async function handleAdminMutationOrQuery(
  request: Request,
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response | null> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === '/api/admin/bootstrap-super-admin') {
    return handleAdminBootstrapRoute(request, env);
  }

  // Match only new Admin mutation/media/email/invoice routes; existing GET endpoints remain in workers/index.ts
  const isNewAdminRoute =
    pathname === '/api/admin/cms' ||
    pathname === '/api/admin/integrations' ||
    pathname === '/api/admin/categories' ||
    pathname.startsWith('/api/admin/categories/') ||
    pathname === '/api/admin/products' ||
    pathname.startsWith('/api/admin/products/') ||
    pathname === '/api/admin/promo-codes' ||
    pathname.startsWith('/api/admin/promo-codes/') ||
    pathname === '/api/admin/promo-pages' ||
    pathname.startsWith('/api/admin/promo-pages/') ||
    pathname === '/api/admin/orders/status' ||
    pathname === '/api/admin/tickets/status' ||
    pathname === '/api/admin/media/upload' ||
    pathname === '/api/admin/email-logs' ||
    (pathname.startsWith('/api/admin/orders/') && pathname.endsWith('/invoice'));

  if (!isNewAdminRoute) return null;

  const auth = await requireAuthenticatedAdmin(request, env);
  if (!auth.ok) return auth.res;

  if (!hasSupabaseServiceRole(env)) {
    return Response.json(
      { error: 'Live Admin API routes require SUPABASE_SERVICE_ROLE_KEY configured on the server.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  // 1. Admin Media Upload (Magic bytes + dimensions + media_assets)
  if (pathname === '/api/admin/media/upload' && request.method === 'POST') {
    return handleAdminMediaUpload(request, auth.user, env);
  }

  // 2. Admin Email Delivery Logs
  if (pathname === '/api/admin/email-logs' && request.method === 'GET') {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 30)));
    const rows = await supabaseRestSelect(
      'email_logs',
      `select=*&order=created_at.desc&limit=${limit}`,
      env
    );
    const logs = rows.map((r) => ({
      id: String(r.id || ''),
      orderNumber: typeof r.order_number === 'string' ? r.order_number : undefined,
      template: String(r.template || ''),
      recipient: String(r.recipient || ''),
      provider: String(r.provider || 'unconfigured'),
      status: String(r.status || 'not_configured'),
      providerMessageId:
        typeof r.provider_message_id === 'string' ? r.provider_message_id : undefined,
      attempts: Number(r.attempts || 1),
      lastError: typeof r.last_error === 'string' ? r.last_error : undefined,
      createdAt: String(r.created_at || ''),
    }));
    return Response.json({ ok: true, logs }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 3. Admin Commercial PDF Invoice Download
  if (pathname.startsWith('/api/admin/orders/') && pathname.endsWith('/invoice') && request.method === 'GET') {
    const seg = pathname.slice('/api/admin/orders/'.length, -'/invoice'.length);
    const decodedSeg = safeDecodeURIComponent(seg);
    if (decodedSeg === null) {
      return Response.json(
        { error: 'Malformed URL parameter encoding.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const orderNumber = decodedSeg.trim().toUpperCase();
    if (!/^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/.test(orderNumber)) {
      return Response.json(
        { error: 'Valid order number (e.g. DP-2026-10421) is required.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const row = await supabaseRestGetOne(
      'orders',
      `order_number=eq.${encodeURIComponent(orderNumber)}`,
      env
    );
    if (!row) {
      return Response.json({ error: 'Order not found.' }, { status: 404, headers: NO_STORE_HEADERS });
    }
    const order: Order = {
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
      paymentTxId: typeof row.payment_tx_id === 'string' ? row.payment_tx_id : undefined,
      status: String(row.status || 'pending') as Order['status'],
      notes: typeof row.notes === 'string' ? row.notes : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
    };
    const pdfBytes = buildOrderInvoicePdfBytes(order);
    return new Response(pdfBytes as unknown as BodyInit, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="DP-Fashion-Invoice-${order.orderNumber}.pdf"`,
      },
    });
  }

  // 4. Save CMS & Version History
  if (pathname === '/api/admin/cms' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      cms?: SiteCMSConfig;
      trackingPublic?: Partial<TrackingConfig>;
      versionMeta?: { label?: string; savedBy?: string };
    };
    if (!body.cms || typeof body.cms !== 'object') {
      return Response.json({ error: 'Valid CMS configuration is required.' }, { status: 400 });
    }
    const existingPublic = await supabaseRestGetOne('site_settings', 'key=eq.public', env);
    const prevVal = (existingPublic?.value as Record<string, unknown> | undefined) || {};
    const prevTracking = (prevVal.tracking as Record<string, unknown> | undefined) || {};
    const nextTracking = body.trackingPublic
      ? { ...prevTracking, ...body.trackingPublic }
      : prevTracking;
    const prevHistory = Array.isArray(prevVal.cmsVersions)
      ? (prevVal.cmsVersions as Array<Record<string, unknown>>)
      : [];

    const entry = {
      id: makeId('ver'),
      label:
        (body.versionMeta?.label || `Published Snapshot (${new Date().toLocaleTimeString()})`).slice(0, 140),
      savedAt: new Date().toISOString(),
      savedBy: (body.versionMeta?.savedBy || auth.user.email || 'DP Fashion Admin').slice(0, 120),
      cms: body.cms,
    };
    const nextHistory = [entry, ...prevHistory].slice(0, 15);

    const upsertRes = await supabaseRestUpsert({
      table: 'site_settings',
      row: {
        key: 'public',
        value: {
          ...prevVal,
          cms: body.cms,
          tracking: nextTracking,
          cmsVersions: nextHistory,
        },
        updated_at: new Date().toISOString(),
      },
      env,
    });
    if (!upsertRes.ok) {
      return Response.json({ error: upsertRes.error || 'Failed to save CMS.' }, { status: 500 });
    }

    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      role: auth.role,
      action: 'save_cms',
    });
    return Response.json({ ok: true, versions: nextHistory }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 5. Save Integrations & Public Analytics/Agent Flags
  if (pathname === '/api/admin/integrations' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      tracking?: TrackingConfig;
      agentConfig?: AgentPlatformConfig;
      cms?: SiteCMSConfig;
    };
    if (!body.tracking || !body.agentConfig || !body.cms) {
      return Response.json({ error: 'Missing tracking, agentConfig, or cms payload.' }, { status: 400 });
    }

    const existingPublic = await supabaseRestGetOne('site_settings', 'key=eq.public', env);
    const prevVal = (existingPublic?.value as Record<string, unknown> | undefined) || {};

    const publicTracking: Partial<TrackingConfig> = {
      metaBusinessId: body.tracking.metaBusinessId,
      metaPixelId: body.tracking.metaPixelId,
      metaCapiEnabled: body.tracking.metaCapiEnabled,
      gtmContainerId: body.tracking.gtmContainerId,
      stapeServerUrl: body.tracking.stapeServerUrl,
      tiktokPixelId: body.tracking.tiktokPixelId,
      tiktokAdsEnabled: body.tracking.tiktokAdsEnabled,
      ga4MeasurementId: body.tracking.ga4MeasurementId,
      googleSiteVerification: body.tracking.googleSiteVerification || '',
    };

    const [intRes, pubRes] = await Promise.all([
      supabaseRestUpsert({
        table: 'site_settings',
        row: {
          key: 'admin_integrations',
          value: { tracking: body.tracking, agentConfig: body.agentConfig },
          updated_at: new Date().toISOString(),
        },
        env,
      }),
      supabaseRestUpsert({
        table: 'site_settings',
        row: {
          key: 'public',
          value: {
            ...prevVal,
            cms: body.cms,
            tracking: publicTracking,
            agentBEnabled: body.agentConfig.agentB.enabled,
          },
          updated_at: new Date().toISOString(),
        },
        env,
      }),
    ]);

    if (!intRes.ok || !pubRes.ok) {
      return Response.json(
        { error: intRes.error || pubRes.error || 'Failed to save integrations.' },
        { status: 500 }
      );
    }

    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      role: auth.role,
      action: 'save_integrations',
    });
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 6. Categories Upsert & Delete
  if (pathname === '/api/admin/categories' && request.method === 'POST') {
    const cat = (await request.json().catch(() => ({}))) as Partial<Category>;
    if (!cat.nameEn?.trim() && !cat.nameBn?.trim()) {
      return Response.json({ error: 'Category name is required.' }, { status: 400 });
    }
    const id = cat.id || makeId('cat', cat.nameEn || cat.nameBn);
    const slug = buildSlug(cat.slug || cat.nameEn, id);
    const parentId = cat.parentId || null;
    const level = typeof cat.level === 'number' ? cat.level : parentId ? 1 : 0;

    const row = {
      id,
      slug,
      parent_id: parentId,
      level,
      name_bn: (cat.nameBn || cat.nameEn || '').trim().slice(0, 140),
      name_en: (cat.nameEn || cat.nameBn || '').trim().slice(0, 140),
      description_bn: (cat.descriptionBn || '').trim().slice(0, 600),
      description_en: (cat.descriptionEn || '').trim().slice(0, 600),
      image_url: cat.imageUrl || '/src/assets/images/dp_festive_three_piece_1796980745547.jpg',
      sort_order: Number(cat.sortOrder) || 10,
      is_active: cat.isActive !== false,
      is_core: Boolean(cat.isCore),
      updated_at: new Date().toISOString(),
    };

    const res = await supabaseRestUpsert({ table: 'categories', row, env });
    if (!res.ok) {
      return Response.json({ error: res.error || 'Failed to save category.' }, { status: 400 });
    }

    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      action: 'save_category',
      categoryId: id,
    });

    return Response.json(
      {
        ok: true,
        category: {
          id,
          slug,
          parentId,
          level,
          nameBn: row.name_bn,
          nameEn: row.name_en,
          descriptionBn: row.description_bn,
          descriptionEn: row.description_en,
          imageUrl: row.image_url,
          sortOrder: row.sort_order,
          isActive: row.is_active,
          isCore: row.is_core,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (pathname.startsWith('/api/admin/categories/') && request.method === 'DELETE') {
    const decodedCategoryId = safeDecodeURIComponent(pathname.slice('/api/admin/categories/'.length));
    if (decodedCategoryId === null || !decodedCategoryId.trim()) {
      return Response.json({ error: 'Valid category ID is required.' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const categoryId = decodedCategoryId.trim();
    const existing = await supabaseRestGetOne('categories', `id=eq.${encodeURIComponent(categoryId)}`, env);
    if (!existing) {
      return Response.json({ error: 'Category not found.' }, { status: 404 });
    }
    if (existing.is_core) {
      return Response.json(
        { error: 'Core DP Fashion categories cannot be deleted.' },
        { status: 400 }
      );
    }
    const children = await supabaseRestSelect(
      'categories',
      `select=id&parent_id=eq.${encodeURIComponent(categoryId)}&limit=1`,
      env
    );
    if (children.length > 0) {
      return Response.json(
        { error: 'Please reassign or delete child subcategories first.' },
        { status: 409 }
      );
    }

    const del = await supabaseRestDelete({
      table: 'categories',
      filterQuery: `id=eq.${encodeURIComponent(categoryId)}`,
      env,
    });
    if (!del.ok) {
      return Response.json(
        { error: del.error || 'Cannot delete category referenced by products.' },
        { status: 409 }
      );
    }
    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      action: 'delete_category',
      categoryId,
    });
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 7. Products Upsert & Delete
  if (pathname === '/api/admin/products' && request.method === 'POST') {
    const prod = (await request.json().catch(() => ({}))) as Partial<Product>;
    if (!prod.titleEn?.trim() && !prod.titleBn?.trim()) {
      return Response.json({ error: 'Product title is required.' }, { status: 400 });
    }
    if (!prod.categoryId?.trim()) {
      return Response.json({ error: 'Category ID is required.' }, { status: 400 });
    }

    const id = prod.id || makeId('prod', prod.titleEn || prod.titleBn);
    const slug = buildSlug(prod.slug || prod.titleEn, id);

    const catRows = await supabaseRestSelect('categories', 'select=id,parent_id&limit=100', env);
    const cats = catRows.map((c) => ({
      id: String(c.id || ''),
      parentId: typeof c.parent_id === 'string' ? c.parent_id : null,
    })) as Category[];
    const isCosmetics = isCosmeticsCategory(prod.categoryId, cats);

    const rawVariants =
      Array.isArray(prod.variants) && prod.variants.length > 0
        ? prod.variants.slice(0, 30)
        : [
            {
              id: makeId('v', 'std'),
              labelBn: 'স্ট্যান্ডার্ড',
              labelEn: 'Standard',
              sku: `${prod.sku || 'DP'}-STD`,
              stock: 10,
            },
          ];

    const variants = rawVariants.map((v) => {
      const next = {
        ...v,
        stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
      };
      if (isCosmetics) {
        delete next.color;
        delete next.colorBn;
        delete next.colorHex;
      }
      return next;
    });

    const colorOptions = isCosmetics
      ? []
      : (Array.isArray(prod.colorOptions) ? prod.colorOptions : [])
          .map((c) => ({
            name: (c.name || '').trim().slice(0, 60),
            ...(c.nameBn?.trim() ? { nameBn: c.nameBn.trim().slice(0, 80) } : {}),
            ...(c.hex?.trim() ? { hex: c.hex.trim().slice(0, 16) } : {}),
            images: Array.isArray(c.images) ? c.images.filter(Boolean).slice(0, 8) : [],
          }))
          .filter((c) => Boolean(c.name))
          .slice(0, 20);

    const mergedColors = isCosmetics
      ? []
      : Array.from(
          new Set([
            ...colorOptions.map((c) => c.name),
            ...(Array.isArray(prod.colors) ? prod.colors.map((c) => c.trim()).filter(Boolean) : []),
          ])
        ).slice(0, 20);

    const row = {
      id,
      category_id: prod.categoryId.trim(),
      subcategory_id: prod.subcategoryId || null,
      slug,
      title_bn: (prod.titleBn || prod.titleEn || '').trim().slice(0, 200),
      title_en: (prod.titleEn || prod.titleBn || '').trim().slice(0, 200),
      subtitle_bn: (prod.subtitleBn || '').trim().slice(0, 300),
      subtitle_en: (prod.subtitleEn || '').trim().slice(0, 300),
      description_bn: (prod.descriptionBn || '').trim().slice(0, 3000),
      description_en: (prod.descriptionEn || '').trim().slice(0, 3000),
      seo_title: (prod.seoTitle || '').trim().slice(0, 180),
      seo_description: (prod.seoDescription || '').trim().slice(0, 360),
      tags: Array.isArray(prod.tags) ? prod.tags.slice(0, 20) : [],
      sizes: Array.isArray(prod.sizes) ? prod.sizes.slice(0, 20) : [],
      colors: mergedColors,
      color_options: colorOptions,
      sku: (prod.sku || `DP-${Date.now().toString().slice(-4)}`).trim().slice(0, 64),
      price_bdt: Math.max(1, Number(prod.priceBDT || 1)),
      compare_at_price_bdt: prod.compareAtPriceBDT ? Number(prod.compareAtPriceBDT) : null,
      images:
        Array.isArray(prod.images) && prod.images.length > 0
          ? prod.images.slice(0, 10)
          : ['/src/assets/images/dp_georgette_embroidery_1796980745198.jpg'],
      promo_video_url: prod.promoVideoUrl || null,
      variants,
      featured: prod.featured !== false,
      is_active: prod.isActive !== false,
      updated_at: new Date().toISOString(),
    };

    // Invoke atomic PostgreSQL function save_product_atomic via service role RPC
    const atomicRes = await supabaseServiceRpc<{ ok: boolean; productId: string; variantCount: number }>(
      'save_product_atomic',
      {
        p_product: row,
        p_variants: variants,
      },
      env,
      12000
    );

    if (!atomicRes.ok) {
      logWorkerEvent('error', 'admin_product_atomic_save_failed', {
        productId: id,
        error: atomicRes.error,
      });
      return Response.json(
        { error: atomicRes.error || 'Failed to save product and synchronize inventory atomically.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      action: 'save_product_atomic',
      productId: id,
    });

    return Response.json(
      {
        ok: true,
        product: {
          ...prod,
          id,
          slug,
          variants,
          colors: mergedColors.length > 0 ? mergedColors : undefined,
          colorOptions: colorOptions.length > 0 ? colorOptions : undefined,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (pathname.startsWith('/api/admin/products/') && request.method === 'DELETE') {
    const decodedProductId = safeDecodeURIComponent(pathname.slice('/api/admin/products/'.length));
    if (decodedProductId === null || !decodedProductId.trim()) {
      return Response.json({ error: 'Valid product ID is required.' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const productId = decodedProductId.trim();
    const linkedPromo = await supabaseRestSelect(
      'promo_pages',
      `select=id,title_en&product_id=eq.${encodeURIComponent(productId)}&limit=1`,
      env
    );
    if (linkedPromo.length > 0) {
      return Response.json(
        {
          error: `Cannot delete product while promotional funnel "${String(linkedPromo[0].title_en || linkedPromo[0].id)}" references it. Delete or reassign that promo page first.`,
        },
        { status: 409 }
      );
    }

    await supabaseRestDelete({
      table: 'product_stock',
      filterQuery: `product_id=eq.${encodeURIComponent(productId)}`,
      env,
    }).catch(() => undefined);

    const delRes = await supabaseRestDelete({
      table: 'products',
      filterQuery: `id=eq.${encodeURIComponent(productId)}`,
      env,
    });
    if (!delRes.ok) {
      return Response.json({ error: delRes.error || 'Failed to delete product.' }, { status: 400 });
    }

    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      action: 'delete_product',
      productId,
    });
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 8. Promo Codes CRUD
  if (pathname === '/api/admin/promo-codes' && request.method === 'POST') {
    const promo = (await request.json().catch(() => ({}))) as Partial<PromoCode>;
    const cleanCode = (promo.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 32);
    if (!cleanCode) {
      return Response.json({ error: 'Promo code cannot be empty.' }, { status: 400 });
    }
    const id = promo.id || makeId('code', cleanCode);
    const nowIso = new Date().toISOString();
    const row = {
      id,
      code: cleanCode,
      description_bn: (promo.descriptionBn || '').trim().slice(0, 240),
      description_en: (promo.descriptionEn || '').trim().slice(0, 240),
      discount_percent: Math.max(1, Math.min(90, Math.round(Number(promo.discountPercent) || 10))),
      min_order_bdt: Math.max(0, Math.round(Number(promo.minOrderBDT) || 0)),
      max_discount_bdt:
        typeof promo.maxDiscountBDT === 'number' && promo.maxDiscountBDT > 0
          ? Math.round(promo.maxDiscountBDT)
          : null,
      starts_at: promo.startsAt || nowIso,
      expires_at: promo.expiresAt || new Date(Date.now() + 30 * 86400_000).toISOString(),
      usage_limit:
        typeof promo.usageLimit === 'number' && promo.usageLimit > 0
          ? Math.round(promo.usageLimit)
          : null,
      is_active: promo.isActive !== false,
      updated_at: nowIso,
    };

    const res = await supabaseRestUpsert({ table: 'promo_codes', row, env });
    if (!res.ok) {
      return Response.json({ error: res.error || 'Failed to save promo code.' }, { status: 400 });
    }
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      action: 'save_promo_code',
      promoId: id,
    });
    return Response.json(
      {
        ok: true,
        promoCode: {
          id,
          code: cleanCode,
          descriptionBn: row.description_bn,
          descriptionEn: row.description_en,
          discountPercent: row.discount_percent,
          minOrderBDT: row.min_order_bdt,
          maxDiscountBDT: row.max_discount_bdt ?? undefined,
          startsAt: row.starts_at,
          expiresAt: row.expires_at,
          usageLimit: row.usage_limit ?? undefined,
          usedCount: promo.usedCount || 0,
          isActive: row.is_active,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (pathname.startsWith('/api/admin/promo-codes/') && request.method === 'DELETE') {
    const decodedId = safeDecodeURIComponent(pathname.slice('/api/admin/promo-codes/'.length));
    if (decodedId === null || !decodedId.trim()) {
      return Response.json({ error: 'Valid promo code ID is required.' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const id = decodedId.trim();
    const res = await supabaseRestDelete({
      table: 'promo_codes',
      filterQuery: `id=eq.${encodeURIComponent(id)}`,
      env,
    });
    if (!res.ok) {
      return Response.json({ error: res.error || 'Failed to delete promo code.' }, { status: 400 });
    }
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 9. Promo Pages CRUD
  if (pathname === '/api/admin/promo-pages' && request.method === 'POST') {
    const promo = (await request.json().catch(() => ({}))) as Partial<PromoPage>;
    if (!promo.titleEn?.trim() && !promo.titleBn?.trim()) {
      return Response.json({ error: 'Promo campaign title is required.' }, { status: 400 });
    }
    const id = promo.id || makeId('promo', promo.titleEn || promo.titleBn);
    const slug = buildSlug(promo.slug || promo.titleEn, id);
    const row = {
      id,
      slug,
      title_bn: (promo.titleBn || promo.titleEn || '').trim().slice(0, 200),
      title_en: (promo.titleEn || promo.titleBn || '').trim().slice(0, 200),
      eyebrow_bn: (promo.eyebrowBn || 'বিশেষ প্রমোশনাল অফার').slice(0, 160),
      eyebrow_en: (promo.eyebrowEn || 'Exclusive Campaign Offer').slice(0, 160),
      subtitle_bn: (promo.subtitleBn || '').slice(0, 500),
      subtitle_en: (promo.subtitleEn || '').slice(0, 500),
      product_id: promo.productId || '',
      offer_price_bdt: Math.max(1, Number(promo.offerPriceBDT) || 3500),
      benefits_bn: Array.isArray(promo.benefitsBn) ? promo.benefitsBn.slice(0, 10) : [],
      benefits_en: Array.isArray(promo.benefitsEn) ? promo.benefitsEn.slice(0, 10) : [],
      hero_image_url:
        promo.heroImageUrl || '/src/assets/images/dp_georgette_embroidery_1796980745198.jpg',
      promo_video_caption_bn: promo.promoVideoCaptionBn || '',
      promo_video_caption_en: promo.promoVideoCaptionEn || '',
      is_published: promo.isPublished !== false,
      updated_at: new Date().toISOString(),
    };

    const res = await supabaseRestUpsert({ table: 'promo_pages', row, env });
    if (!res.ok) {
      return Response.json({ error: res.error || 'Failed to save promo page.' }, { status: 400 });
    }
    await purgeStorefrontCaches(ctx);
    return Response.json(
      { ok: true, promoPage: { ...promo, id, slug } },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (pathname.startsWith('/api/admin/promo-pages/') && request.method === 'DELETE') {
    const decodedPromoId = safeDecodeURIComponent(pathname.slice('/api/admin/promo-pages/'.length));
    if (decodedPromoId === null || !decodedPromoId.trim()) {
      return Response.json({ error: 'Valid promo page ID is required.' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const promoId = decodedPromoId.trim();
    const res = await supabaseRestDelete({
      table: 'promo_pages',
      filterQuery: `id=eq.${encodeURIComponent(promoId)}`,
      env,
    });
    if (!res.ok) {
      return Response.json({ error: res.error || 'Failed to delete promo page.' }, { status: 400 });
    }
    await purgeStorefrontCaches(ctx);
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 10. Order Status & Payment Verification Update (+ Automatic Transactional Email)
  if (pathname === '/api/admin/orders/status' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      orderId?: string;
      orderNumber?: string;
      status?: OrderStatus;
      paymentVerificationStatus?: PaymentVerificationStatus;
    };

    if (!body.orderId && !body.orderNumber) {
      return Response.json({ error: 'orderId or orderNumber is required.' }, { status: 400 });
    }
    if (body.status && !VALID_ORDER_STATUSES.has(body.status)) {
      return Response.json({ error: 'Invalid order status value.' }, { status: 400 });
    }
    if (
      body.paymentVerificationStatus &&
      !VALID_PAYMENT_VERIFICATION.has(body.paymentVerificationStatus)
    ) {
      return Response.json({ error: 'Invalid payment verification status.' }, { status: 400 });
    }

    const filter = body.orderId
      ? `id=eq.${encodeURIComponent(body.orderId)}`
      : `order_number=eq.${encodeURIComponent(String(body.orderNumber).toUpperCase())}`;

    const existingRow = await supabaseRestGetOne('orders', filter, env);
    if (!existingRow) {
      return Response.json({ error: 'Order not found.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { updated_at: now };
    if (body.status) patch.status = body.status;
    if (body.paymentVerificationStatus) {
      patch.payment_verification_status = body.paymentVerificationStatus;
      if (body.paymentVerificationStatus === 'verified' && !existingRow.paid_at) {
        patch.paid_at = now;
      }
    }

    const ordUpdate = await supabaseRestUpdate({ table: 'orders', filterQuery: filter, patch, env });
    if (!ordUpdate.ok) {
      return Response.json({ error: ordUpdate.error || 'Failed to update order.' }, { status: 500 });
    }

    const ordNum = String(existingRow.order_number || body.orderNumber || '');
    const trackingPatch: Record<string, unknown> = { updated_at: now };
    if (body.status) trackingPatch.status = body.status;
    if (body.paymentVerificationStatus) {
      trackingPatch.payment_verification_status = body.paymentVerificationStatus;
    }
    await supabaseRestUpdate({
      table: 'order_tracking',
      filterQuery: `order_number=eq.${encodeURIComponent(ordNum)}`,
      patch: trackingPatch,
      env,
    }).catch(() => undefined);

    // Dispatch transactional email on meaningful lifecycle transitions
    const prevStatus = String(existingRow.status || 'pending');
    const nextStatus = body.status || (prevStatus as OrderStatus);
    const templateMap: Partial<Record<OrderStatus, EmailTemplateKey>> = {
      confirmed: 'order_confirmed',
      shipped: 'order_shipped',
      delivered: 'order_delivered',
      cancelled: 'order_cancelled',
    };
    const templateToSend =
      body.status && body.status !== prevStatus ? templateMap[body.status] : undefined;

    if (templateToSend) {
      const orderObj: Order = {
        id: String(existingRow.id || ''),
        orderNumber: ordNum,
        customerUid: typeof existingRow.customer_uid === 'string' ? existingRow.customer_uid : null,
        customerName: String(existingRow.customer_name || ''),
        customerPhone: String(existingRow.customer_phone || ''),
        customerEmail:
          typeof existingRow.customer_email === 'string' ? existingRow.customer_email : undefined,
        address: String(existingRow.address || ''),
        city: String(existingRow.city || ''),
        shippingZone: existingRow.shipping_zone === 'outside_dhaka' ? 'outside_dhaka' : 'dhaka',
        items: Array.isArray(existingRow.items) ? (existingRow.items as Order['items']) : [],
        subtotalBDT: Number(existingRow.subtotal_bdt || 0),
        discountBDT: Number(existingRow.discount_bdt || 0),
        deliveryFeeBDT: Number(existingRow.delivery_fee_bdt || 0),
        totalBDT: Number(existingRow.total_bdt || 0),
        paymentMethod: String(existingRow.payment_method || 'cod') as Order['paymentMethod'],
        paymentVerificationStatus: (body.paymentVerificationStatus ||
          String(existingRow.payment_verification_status || 'pending_cod')) as PaymentVerificationStatus,
        status: nextStatus,
        createdAt: String(existingRow.created_at || now),
      };
      const emailTask = dispatchTransactionalEmail({
        template: templateToSend,
        order: orderObj,
        appUrl: resolveCanonicalAppOrigin(request.url, env.APP_URL),
        env,
      });
      if (ctx?.waitUntil) ctx.waitUntil(emailTask);
      else await emailTask;
    }

    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: auth.user.uid,
      action: 'update_order_status',
      orderNumber: ordNum,
      status: body.status,
      paymentVerificationStatus: body.paymentVerificationStatus,
    });

    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  // 11. Support Ticket Status Update
  if (pathname === '/api/admin/tickets/status' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      ticketId?: string;
      status?: SupportTicket['status'];
    };
    if (!body.ticketId || !body.status || !VALID_TICKET_STATUSES.has(body.status)) {
      return Response.json({ error: 'Valid ticketId and status are required.' }, { status: 400 });
    }
    const res = await supabaseRestUpdate({
      table: 'support_tickets',
      filterQuery: `id=eq.${encodeURIComponent(body.ticketId)}`,
      patch: { status: body.status, updated_at: new Date().toISOString() },
      env,
    });
    if (!res.ok) {
      return Response.json({ error: res.error || 'Failed to update ticket.' }, { status: 500 });
    }
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }

  return null;
}
