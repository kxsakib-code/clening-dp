import {
  isCosmeticsCategory,
  type AdminAccountRecord,
  type AdminOrderAnalyticsReport,
  type AdminRole,
  type AgentPlatformConfig,
  type AnalyticsTrafficSummary,
  type Category,
  type CmsVersionEntry,
  type CustomerPublic,
  type EmailLogRecord,
  type Order,
  type OrderStatus,
  type OrderTrackingSummary,
  type PagedResult,
  type PaymentMethod,
  type PaymentVerificationStatus,
  type Product,
  type ProductColorOption,
  type ProductVariant,
  type PromoCode,
  type PromoPage,
  type PromoValidationResult,
  type ShippingZone,
  type SiteCMSConfig,
  type SupportTicket,
  type TrackingConfig,
} from './commerce';
import {
  DEFAULT_AGENT_CONFIG,
  DEFAULT_CATEGORIES,
  DEFAULT_CMS,
  DEFAULT_PRODUCTS,
  DEFAULT_PROMO_PAGES,
  DEFAULT_TRACKING,
} from './defaultSeed';
import {
  isSupabaseConfigured,
  supabase,
  type AppAuthUser,
} from './supabaseClient';
// TODO: REMOVE BEFORE PRODUCTION — Temporary local mock fallback layer
import {
  getMockSessionRole,
  getMockState,
  isMockUserObject,
  mockCreateSupportTicket,
  mockDeleteCategory,
  mockDeleteProduct,
  mockDeletePromo,
  mockDeletePromoCode,
  mockGetAdminAccounts,
  mockGetAdminRole,
  mockGetAnalyticsSummary,
  mockGetCustomerOrders,
  mockGetWishlist,
  mockManageAdminAccount,
  mockMergeWishlist,
  mockPlaceOrder,
  mockRecordAnalyticsEvent,
  mockSaveCategory,
  mockSaveCms,
  mockSaveIntegrations,
  mockSaveProduct,
  mockSavePromo,
  mockSavePromoCode,
  mockSaveWishlist,
  mockTrackOrder,
  mockUpdateCustomer,
  mockUpdateOrderStatus,
  mockUpdateTicketStatus,
  mockUpsertCustomer,
  mockValidatePromoCode,
  subscribeMockStore,
} from './mockStore';
import { evaluateFrontendMockAccess } from './mockAccess';

function makeSafeId(prefix: string, raw?: string): string {
  const clean = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 64);
  const suffix = Math.random().toString(36).slice(2, 8);
  return clean ? `${prefix}-${clean}-${suffix}`.slice(0, 120) : `${prefix}-${Date.now()}-${suffix}`;
}

export function isLocalMockModeEnabled(): boolean {
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? ((import.meta as { env?: Record<string, unknown> }).env ?? {})
      : {};
  const isDev = metaEnv.DEV === true;
  const isProdBuild = metaEnv.PROD === true;
  const environment =
    typeof metaEnv.VITE_ENVIRONMENT === 'string' ? metaEnv.VITE_ENVIRONMENT : undefined;
  const enableMockFallback =
    typeof metaEnv.VITE_ENABLE_MOCK_FALLBACK === 'string'
      ? metaEnv.VITE_ENABLE_MOCK_FALLBACK
      : undefined;
  const approvedPreviewHosts =
    typeof metaEnv.VITE_APPROVED_PREVIEW_HOSTS === 'string'
      ? metaEnv.VITE_APPROVED_PREVIEW_HOSTS
      : undefined;
  const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;

  return evaluateFrontendMockAccess({
    isDev,
    isProdBuild,
    environment,
    enableMockFallback,
    hostname,
    approvedPreviewHosts,
  });
}

function shouldUseMockMode(): boolean {
  if (!isLocalMockModeEnabled()) return false;
  return getMockSessionRole() !== 'none' || !isSupabaseConfigured() || !supabase;
}

export function isMockStoreActive(): boolean {
  return shouldUseMockMode();
}

function normalizePhoneDigits(raw: string): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2);
  if (digits.startsWith('88') && digits.length >= 12) return digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) return `0${digits}`;
  return digits;
}

async function getActiveBearerToken(): Promise<string | undefined> {
  if (!supabase) return undefined;
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  return data.session?.access_token || undefined;
}

async function fetchJsonWithTimeout<T>(
  input: string,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<{ ok: boolean; status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(input, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function purgeStorefrontEdgeCache(): Promise<void> {
  if (shouldUseMockMode()) return;
  try {
    const token = await getActiveBearerToken();
    if (!token) return;
    await fetch('/api/storefront/purge', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      keepalive: true,
    });
  } catch {
    // Non-blocking cache purge
  }
}

export function reportClientError(message: string, context = 'spa'): void {
  try {
    void fetch('/api/telemetry/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message.slice(0, 300),
        path: typeof window !== 'undefined' ? window.location.pathname : '/',
        context,
      }),
      keepalive: true,
    });
  } catch {
    // Non-blocking error telemetry
  }
}

// ---------- PostgreSQL Row Mappers ----------

interface DbCategoryRow {
  id: string;
  slug: string;
  parent_id?: string | null;
  level?: number | null;
  name_bn: string;
  name_en: string;
  description_bn?: string | null;
  description_en?: string | null;
  image_url?: string | null;
  sort_order?: number | null;
  is_active?: boolean | null;
  is_core?: boolean | null;
}

interface DbProductRow {
  id: string;
  category_id: string;
  subcategory_id?: string | null;
  slug: string;
  title_bn: string;
  title_en: string;
  subtitle_bn?: string | null;
  subtitle_en?: string | null;
  description_bn?: string | null;
  description_en?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  tags?: string[] | null;
  sizes?: string[] | null;
  colors?: string[] | null;
  color_options?: ProductColorOption[] | null;
  sku: string;
  price_bdt: number;
  compare_at_price_bdt?: number | null;
  images?: string[] | null;
  promo_video_url?: string | null;
  variants?: ProductVariant[] | null;
  featured?: boolean | null;
  is_active?: boolean | null;
  created_at?: string | null;
}

interface DbPromoRow {
  id: string;
  slug: string;
  title_bn: string;
  title_en: string;
  eyebrow_bn?: string | null;
  eyebrow_en?: string | null;
  subtitle_bn?: string | null;
  subtitle_en?: string | null;
  product_id: string;
  offer_price_bdt: number;
  benefits_bn?: string[] | null;
  benefits_en?: string[] | null;
  hero_image_url?: string | null;
  promo_video_caption_bn?: string | null;
  promo_video_caption_en?: string | null;
  is_published?: boolean | null;
}

interface DbPromoCodeRow {
  id: string;
  code: string;
  description_bn?: string | null;
  description_en?: string | null;
  discount_percent: number;
  min_order_bdt?: number | null;
  max_discount_bdt?: number | null;
  starts_at: string;
  expires_at: string;
  usage_limit?: number | null;
  used_count?: number | null;
  is_active?: boolean | null;
  created_at?: string | null;
}

interface DbOrderRow {
  id: string;
  order_number: string;
  invoice_number?: string | null;
  customer_uid?: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  address: string;
  city: string;
  shipping_zone: ShippingZone;
  items: Order['items'];
  subtotal_bdt: number;
  discount_bdt?: number | null;
  promo_code?: string | null;
  delivery_fee_bdt: number;
  total_bdt: number;
  payment_method: PaymentMethod;
  payment_reference?: string | null;
  payment_verification_status?: PaymentVerificationStatus | null;
  payment_gateway?: string | null;
  payment_tx_id?: string | null;
  paid_at?: string | null;
  status: OrderStatus;
  notes?: string | null;
  created_at?: string | null;
}

function mapCategoryFromRow(row: DbCategoryRow): Category {
  return {
    id: row.id,
    slug: row.slug,
    parentId: row.parent_id || null,
    level: typeof row.level === 'number' ? row.level : row.parent_id ? 1 : 0,
    nameBn: row.name_bn,
    nameEn: row.name_en,
    descriptionBn: row.description_bn || '',
    descriptionEn: row.description_en || '',
    imageUrl: row.image_url || '/src/assets/images/dp_georgette_embroidery_1796980745198.jpg',
    sortOrder: Number(row.sort_order ?? 10),
    isActive: row.is_active !== false,
    isCore: Boolean(row.is_core),
  };
}

function mapProductFromRow(row: DbProductRow, stockMap?: Map<string, number>): Product {
  const variants = Array.isArray(row.variants) ? row.variants : [];
  const isCosmetics = isCosmeticsCategory(row.category_id);
  return {
    id: row.id,
    categoryId: row.category_id,
    subcategoryId: row.subcategory_id || undefined,
    slug: row.slug,
    titleBn: row.title_bn,
    titleEn: row.title_en,
    subtitleBn: row.subtitle_bn || '',
    subtitleEn: row.subtitle_en || '',
    descriptionBn: row.description_bn || '',
    descriptionEn: row.description_en || '',
    seoTitle: row.seo_title || '',
    seoDescription: row.seo_description || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : undefined,
    colors: !isCosmetics && Array.isArray(row.colors) ? row.colors : undefined,
    colorOptions:
      !isCosmetics && Array.isArray(row.color_options) && row.color_options.length > 0
        ? row.color_options
        : undefined,
    sku: row.sku,
    priceBDT: Number(row.price_bdt),
    compareAtPriceBDT:
      typeof row.compare_at_price_bdt === 'number' ? Number(row.compare_at_price_bdt) : undefined,
    images:
      Array.isArray(row.images) && row.images.length > 0
        ? row.images
        : ['/src/assets/images/dp_georgette_embroidery_1796980745198.jpg'],
    promoVideoUrl: row.promo_video_url || undefined,
    variants: variants.map((v) => {
      const key = `${row.id}_${v.id}`;
      const liveStock = stockMap?.get(key);
      return typeof liveStock === 'number' ? { ...v, stock: liveStock } : v;
    }),
    featured: row.featured !== false,
    isActive: row.is_active !== false,
    createdAt: row.created_at || undefined,
  };
}

function mapPromoFromRow(row: DbPromoRow): PromoPage {
  return {
    id: row.id,
    slug: row.slug,
    titleBn: row.title_bn,
    titleEn: row.title_en,
    eyebrowBn: row.eyebrow_bn || 'বিশেষ প্রমোশনাল অফার',
    eyebrowEn: row.eyebrow_en || 'Exclusive Campaign Offer',
    subtitleBn: row.subtitle_bn || '',
    subtitleEn: row.subtitle_en || '',
    productId: row.product_id,
    offerPriceBDT: Number(row.offer_price_bdt),
    benefitsBn: Array.isArray(row.benefits_bn) ? row.benefits_bn : [],
    benefitsEn: Array.isArray(row.benefits_en) ? row.benefits_en : [],
    heroImageUrl: row.hero_image_url || '/src/assets/images/dp_georgette_embroidery_1796980745198.jpg',
    promoVideoCaptionBn: row.promo_video_caption_bn || '',
    promoVideoCaptionEn: row.promo_video_caption_en || '',
    isPublished: row.is_published !== false,
  };
}

function mapPromoCodeFromRow(row: DbPromoCodeRow): PromoCode {
  return {
    id: row.id,
    code: row.code,
    descriptionBn: row.description_bn || '',
    descriptionEn: row.description_en || '',
    discountPercent: Number(row.discount_percent),
    minOrderBDT: Number(row.min_order_bdt ?? 0),
    maxDiscountBDT:
      typeof row.max_discount_bdt === 'number' ? Number(row.max_discount_bdt) : undefined,
    startsAt: row.starts_at,
    expiresAt: row.expires_at,
    usageLimit: typeof row.usage_limit === 'number' ? Number(row.usage_limit) : undefined,
    usedCount: Number(row.used_count ?? 0),
    isActive: row.is_active !== false,
    createdAt: row.created_at || undefined,
  };
}

function mapOrderFromRow(row: DbOrderRow): Order {
  return {
    id: row.id,
    orderNumber: row.order_number,
    invoiceNumber: row.invoice_number || `INV-${row.order_number}`,
    customerUid: row.customer_uid || null,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email || undefined,
    address: row.address,
    city: row.city,
    shippingZone: row.shipping_zone,
    items: Array.isArray(row.items) ? row.items : [],
    subtotalBDT: Number(row.subtotal_bdt),
    discountBDT: typeof row.discount_bdt === 'number' ? Number(row.discount_bdt) : 0,
    promoCode: row.promo_code || undefined,
    deliveryFeeBDT: Number(row.delivery_fee_bdt),
    totalBDT: Number(row.total_bdt),
    paymentMethod: row.payment_method,
    paymentReference: row.payment_reference || undefined,
    paymentVerificationStatus: row.payment_verification_status || 'pending_cod',
    paymentGateway: row.payment_gateway || undefined,
    paymentTxId: row.payment_tx_id || undefined,
    paidAt: row.paid_at || undefined,
    status: row.status,
    notes: row.notes || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function mapCustomerFromRow(raw: Record<string, unknown>): CustomerPublic {
  return {
    id: String(raw.uid || ''),
    uid: String(raw.uid || ''),
    name: String(raw.name || ''),
    email: String(raw.email || ''),
    phone: String(raw.phone || ''),
    defaultAddress: String(raw.default_address || ''),
    defaultCity: String(raw.default_city || ''),
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

function mapTicketFromRow(raw: Record<string, unknown>): SupportTicket {
  return {
    id: String(raw.id || ''),
    source:
      raw.source === 'agent_b'
        ? 'agent_b'
        : raw.source === 'wholesale_inquiry'
          ? 'wholesale_inquiry'
          : 'contact_form',
    customerUid: typeof raw.customer_uid === 'string' ? raw.customer_uid : null,
    customerName: String(raw.customer_name || ''),
    customerContact: String(raw.customer_contact || ''),
    orderNumber: typeof raw.order_number === 'string' ? raw.order_number : undefined,
    question: String(raw.question || ''),
    agentReplySummary:
      typeof raw.agent_reply_summary === 'string' ? raw.agent_reply_summary : undefined,
    status: (raw.status as SupportTicket['status']) || 'open',
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

function mergePublicCms(rawCms?: Partial<SiteCMSConfig>): SiteCMSConfig {
  if (!rawCms) return DEFAULT_CMS;
  return {
    ...DEFAULT_CMS,
    ...rawCms,
    socialLinks: { ...DEFAULT_CMS.socialLinks, ...(rawCms.socialLinks || {}) },
    paymentConfig: {
      ...DEFAULT_CMS.paymentConfig,
      ...(rawCms.paymentConfig || {}),
      methods: {
        cod: {
          ...DEFAULT_CMS.paymentConfig.methods.cod,
          ...(rawCms.paymentConfig?.methods?.cod || {}),
        },
        bkash: {
          ...DEFAULT_CMS.paymentConfig.methods.bkash,
          ...(rawCms.paymentConfig?.methods?.bkash || {}),
        },
        nagad: {
          ...DEFAULT_CMS.paymentConfig.methods.nagad,
          ...(rawCms.paymentConfig?.methods?.nagad || {}),
        },
        rocket: {
          ...DEFAULT_CMS.paymentConfig.methods.rocket,
          ...(rawCms.paymentConfig?.methods?.rocket || {}),
        },
        card: {
          ...DEFAULT_CMS.paymentConfig.methods.card,
          ...(rawCms.paymentConfig?.methods?.card || {}),
        },
      },
    },
    pages: { ...DEFAULT_CMS.pages, ...(rawCms.pages || {}) },
  };
}

// ---------- Strict Database-Backed Admin RBAC ----------

const MOCK_UID_BLOCKLIST = new Set(['demo-admin-1', 'demo-cust-1', 'mock-admin-1']);

export async function checkIsAdmin(user: AppAuthUser | null): Promise<boolean> {
  if (!user || !user.email || !user.uid) return false;
  if (isMockUserObject(user) || MOCK_UID_BLOCKLIST.has(user.uid)) {
    return isLocalMockModeEnabled() && user.uid === 'demo-admin-1';
  }
  if (!supabase) {
    return false;
  }
  try {
    const { data: uidData, error: uidError } = await supabase
      .from('admins')
      .select('uid, email, role')
      .eq('uid', user.uid);

    if (!uidError && uidData) {
      if (uidData.length === 1) {
        const r = (uidData[0] as { role?: string }).role;
        return r === 'super_admin' || r === 'admin';
      }
      if (uidData.length > 1) {
        return false;
      }
    }

    if (user.emailVerified) {
      const { data: emailData, error: emailError } = await supabase
        .from('admins')
        .select('uid, email, role')
        .eq('email', user.email.toLowerCase());

      if (!emailError && emailData) {
        if (emailData.length === 1) {
          const r = (emailData[0] as { role?: string }).role;
          return r === 'super_admin' || r === 'admin';
        }
        if (emailData.length > 1) {
          return false;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

export async function ensureAdminRecordAndSeed(user: AppAuthUser): Promise<void> {
  if (!user.emailVerified) return;
  if (isMockUserObject(user) || !supabase) return;

  try {
    const { data: existingAdmin } = await supabase
      .from('admins')
      .select('uid')
      .eq('uid', user.uid)
      .maybeSingle();

    if (!existingAdmin?.uid) return;
    await bootstrapSupabaseIfEmpty();
  } catch (error) {
    reportClientError(
      error instanceof Error ? error.message : 'ensureAdminRecordAndSeed failed',
      'admin_seed'
    );
  }
}

export async function bootstrapSupabaseIfEmpty(): Promise<void> {
  if (!supabase) return;
  try {
    const { data: existingCats, error: catErr } = await supabase
      .from('categories')
      .select('id')
      .limit(1);
    if (catErr || (existingCats && existingCats.length > 0)) return;

    await supabase.from('categories').upsert(
      DEFAULT_CATEGORIES.map((cat) => ({
        id: cat.id,
        slug: cat.slug,
        parent_id: cat.parentId || null,
        level: cat.level ?? 0,
        name_bn: cat.nameBn,
        name_en: cat.nameEn,
        description_bn: cat.descriptionBn,
        description_en: cat.descriptionEn,
        image_url: cat.imageUrl,
        sort_order: cat.sortOrder,
        is_active: cat.isActive,
        is_core: Boolean(cat.isCore),
      }))
    );

    await supabase.from('products').upsert(
      DEFAULT_PRODUCTS.map((prod) => ({
        id: prod.id,
        category_id: prod.categoryId,
        subcategory_id: prod.subcategoryId || null,
        slug: prod.slug,
        title_bn: prod.titleBn,
        title_en: prod.titleEn,
        subtitle_bn: prod.subtitleBn,
        subtitle_en: prod.subtitleEn,
        description_bn: prod.descriptionBn,
        description_en: prod.descriptionEn,
        seo_title: prod.seoTitle || '',
        seo_description: prod.seoDescription || '',
        tags: prod.tags || [],
        sizes: prod.sizes || [],
        colors: prod.colors || [],
        color_options: prod.colorOptions || [],
        sku: prod.sku,
        price_bdt: prod.priceBDT,
        compare_at_price_bdt: prod.compareAtPriceBDT ?? null,
        images: prod.images,
        promo_video_url: prod.promoVideoUrl || null,
        variants: prod.variants,
        featured: prod.featured,
        is_active: prod.isActive,
      }))
    );

    const stockRows = DEFAULT_PRODUCTS.flatMap((prod) =>
      prod.variants.map((variant) => ({
        id: `${prod.id}_${variant.id}`,
        product_id: prod.id,
        variant_id: variant.id,
        stock: Math.max(0, Math.floor(variant.stock)),
      }))
    );
    if (stockRows.length > 0) {
      await supabase.from('product_stock').upsert(stockRows);
    }

    await supabase.from('promo_pages').upsert(
      DEFAULT_PROMO_PAGES.map((promo) => ({
        id: promo.id,
        slug: promo.slug,
        title_bn: promo.titleBn,
        title_en: promo.titleEn,
        eyebrow_bn: promo.eyebrowBn,
        eyebrow_en: promo.eyebrowEn,
        subtitle_bn: promo.subtitleBn,
        subtitle_en: promo.subtitleEn,
        product_id: promo.productId,
        offer_price_bdt: promo.offerPriceBDT,
        benefits_bn: promo.benefitsBn,
        benefits_en: promo.benefitsEn,
        hero_image_url: promo.heroImageUrl,
        promo_video_caption_bn: promo.promoVideoCaptionBn,
        promo_video_caption_en: promo.promoVideoCaptionEn,
        is_published: promo.isPublished,
      }))
    );

    await supabase.from('site_settings').upsert([
      {
        key: 'public',
        value: {
          kind: 'public_cms',
          cms: DEFAULT_CMS,
          agentBEnabled: DEFAULT_AGENT_CONFIG.agentB.enabled,
          tracking: {
            metaPixelId: DEFAULT_TRACKING.metaPixelId,
            gtmContainerId: DEFAULT_TRACKING.gtmContainerId,
            stapeServerUrl: DEFAULT_TRACKING.stapeServerUrl,
            tiktokPixelId: DEFAULT_TRACKING.tiktokPixelId,
            tiktokAdsEnabled: DEFAULT_TRACKING.tiktokAdsEnabled,
            ga4MeasurementId: DEFAULT_TRACKING.ga4MeasurementId,
            googleSiteVerification: DEFAULT_TRACKING.googleSiteVerification,
          },
        },
      },
      {
        key: 'admin_integrations',
        value: {
          kind: 'admin_integrations',
          tracking: DEFAULT_TRACKING,
          agentConfig: DEFAULT_AGENT_CONFIG,
        },
      },
    ]);
  } catch (error) {
    reportClientError(
      error instanceof Error ? error.message : 'bootstrapSupabaseIfEmpty failed',
      'admin_seed'
    );
  }
}

// ---------- Public Storefront Edge-Cached Fetch + Stock-Delta Realtime ----------

export function subscribePublicStorefront(callbacks: {
  onCategories: (cats: Category[]) => void;
  onProducts: (products: Product[]) => void;
  onPromoPages: (promos: PromoPage[]) => void;
  onCms: (cms: SiteCMSConfig, trackingPublic: Partial<TrackingConfig>, agentBEnabled: boolean) => void;
  onStockDelta?: (productId: string, variantId: string, stock: number) => void;
}): () => void {
  const unsubs: (() => void)[] = [];

  if (shouldUseMockMode()) {
    unsubs.push(
      subscribeMockStore((mockState) => {
        callbacks.onCategories(mockState.categories.filter((c) => c.isActive !== false));
        callbacks.onProducts(mockState.products.filter((p) => p.isActive !== false));
        callbacks.onPromoPages(mockState.promoPages.filter((p) => p.isPublished !== false));
        callbacks.onCms(
          mergePublicCms(mockState.cms),
          {
            metaPixelId: mockState.tracking.metaPixelId,
            gtmContainerId: mockState.tracking.gtmContainerId,
            stapeServerUrl: mockState.tracking.stapeServerUrl,
            tiktokPixelId: mockState.tracking.tiktokPixelId,
            tiktokAdsEnabled: mockState.tracking.tiktokAdsEnabled,
            ga4MeasurementId: mockState.tracking.ga4MeasurementId,
            googleSiteVerification: mockState.tracking.googleSiteVerification,
          },
          mockState.agentConfig.agentB.enabled !== false
        );
      })
    );
    return () => unsubs.forEach((u) => u());
  }

  if (!isSupabaseConfigured() || !supabase) {
    return () => {};
  }

  const client = supabase;
  let disposed = false;

  const applyStorefrontRows = (payload: {
    categories: DbCategoryRow[];
    products: DbProductRow[];
    productStock: Array<{ product_id?: string; variant_id?: string; stock?: number }>;
    promoPages: DbPromoRow[];
    siteValue: Record<string, unknown> | null;
  }) => {
    if (disposed) return;

    const stockMap = new Map<string, number>();
    for (const row of payload.productStock) {
      if (row.product_id && row.variant_id && typeof row.stock === 'number') {
        stockMap.set(`${row.product_id}_${row.variant_id}`, row.stock);
      }
    }

    if (payload.categories.length > 0) {
      callbacks.onCategories(payload.categories.map(mapCategoryFromRow));
    }
    if (payload.products.length > 0) {
      callbacks.onProducts(payload.products.map((p) => mapProductFromRow(p, stockMap)));
    }
    if (payload.promoPages.length > 0) {
      callbacks.onPromoPages(payload.promoPages.map(mapPromoFromRow));
    }
    if (payload.siteValue && typeof payload.siteValue.cms === 'object' && payload.siteValue.cms) {
      callbacks.onCms(
        mergePublicCms(payload.siteValue.cms as Partial<SiteCMSConfig>),
        (payload.siteValue.tracking as Partial<TrackingConfig>) || {},
        payload.siteValue.agentBEnabled !== false
      );
    }
  };

  let stockChannel: ReturnType<typeof client.channel> | null = null;

  const ensureStockSubscription = () => {
    if (disposed || stockChannel) return;
    // Subscribe ONLY to stock delta updates so catalog churn never triggers 5-table refetch storms
    stockChannel = client
      .channel('fuglu-live-stock')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'product_stock' },
        (payload) => {
          const nextRow = payload.new as {
            product_id?: string;
            variant_id?: string;
            stock?: number;
          } | null;
          if (
            nextRow?.product_id &&
            nextRow?.variant_id &&
            typeof nextRow.stock === 'number' &&
            callbacks.onStockDelta
          ) {
            callbacks.onStockDelta(nextRow.product_id, nextRow.variant_id, nextRow.stock);
          }
        }
      )
      .subscribe();
  };

  const loadLiveStorefront = async () => {
    if (disposed) return;
    try {
      const edgeRes = await fetchJsonWithTimeout<{
        configured?: boolean;
        previewFallback?: boolean;
        categories?: DbCategoryRow[];
        products?: DbProductRow[];
        productStock?: Array<{ product_id?: string; variant_id?: string; stock?: number }>;
        promoPages?: DbPromoRow[];
        siteSettings?: Record<string, unknown> | null;
      }>('/api/storefront', {}, 8000).catch(() => null);

      if (edgeRes && edgeRes.ok && edgeRes.data.configured) {
        applyStorefrontRows({
          categories: edgeRes.data.categories || [],
          products: edgeRes.data.products || [],
          productStock: edgeRes.data.productStock || [],
          promoPages: edgeRes.data.promoPages || [],
          siteValue: edgeRes.data.siteSettings || null,
        });
        if (!edgeRes.data.previewFallback) {
          ensureStockSubscription();
        }
        return;
      }

      const [catsRes, prodsRes, stockRes, promosRes, siteRes] = await Promise.all([
        client
          .from('categories')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        client.from('products').select('*').eq('is_active', true).order('created_at', { ascending: false }),
        client.from('product_stock').select('product_id, variant_id, stock').gte('stock', 0),
        client.from('promo_pages').select('*').eq('is_published', true),
        client.from('site_settings').select('value').eq('key', 'public').maybeSingle(),
      ]);

      const stockErrCode = (stockRes.error as { code?: string } | null)?.code;
      const missingPreviewSchema =
        isLocalMockModeEnabled() && (stockErrCode === 'PGRST205' || stockErrCode === '42P01');

      applyStorefrontRows({
        categories: (catsRes.data || []) as DbCategoryRow[],
        products: (prodsRes.data || []) as DbProductRow[],
        productStock: (stockRes.data || []) as Array<{
          product_id?: string;
          variant_id?: string;
          stock?: number;
        }>,
        promoPages: (promosRes.data || []) as DbPromoRow[],
        siteValue: ((siteRes.data as { value?: Record<string, unknown> } | null)?.value) || null,
      });

      if (!missingPreviewSchema) {
        ensureStockSubscription();
      }
    } catch (err) {
      reportClientError(
        err instanceof Error ? err.message : 'Storefront catalog load failed',
        'storefront_load'
      );
    }
  };

  void loadLiveStorefront();

  unsubs.push(() => {
    disposed = true;
    if (stockChannel) {
      void client.removeChannel(stockChannel);
      stockChannel = null;
    }
  });

  return () => unsubs.forEach((u) => u());
}

// ---------- Wishlist Sync (Guest <-> Customer Persistence) ----------

export async function fetchCustomerWishlist(uid: string): Promise<string[]> {
  if (shouldUseMockMode()) {
    return mockGetWishlist(uid);
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { data, error } = await supabase
    .from('wishlists')
    .select('product_ids')
    .eq('customer_uid', uid)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const list = (data as { product_ids?: string[] } | null)?.product_ids;
  return Array.isArray(list) ? list : [];
}

export async function saveCustomerWishlist(uid: string, productIds: string[]): Promise<string[]> {
  const unique = Array.from(new Set(productIds.filter(Boolean)));
  if (shouldUseMockMode()) {
    return mockSaveWishlist(uid, unique);
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { error } = await supabase.from('wishlists').upsert({
    customer_uid: uid,
    product_ids: unique,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return unique;
}

export async function mergeCustomerWishlistOnLogin(
  uid: string,
  guestProductIds: string[]
): Promise<string[]> {
  if (shouldUseMockMode()) {
    return mockMergeWishlist(uid, guestProductIds);
  }
  const existing = await fetchCustomerWishlist(uid);
  const merged = Array.from(new Set([...existing, ...guestProductIds.filter(Boolean)]));
  if (merged.length !== existing.length) {
    await saveCustomerWishlist(uid, merged);
  }
  return merged;
}

// ---------- Promo Validation ----------

export async function validatePromoCodeForCheckout(
  code: string,
  subtotalBDT: number
): Promise<PromoValidationResult> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) {
    return {
      valid: false,
      code: '',
      discountPercent: 0,
      discountBDT: 0,
      messageBn: 'প্রমো কোড লিখুন।',
      messageEn: 'Enter a promo code.',
    };
  }

  if (shouldUseMockMode()) {
    return mockValidatePromoCode(cleanCode, subtotalBDT);
  }

  const res = await fetchJsonWithTimeout<PromoValidationResult>(
    '/api/promo/validate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: cleanCode,
        subtotalBDT,
        ...(isLocalMockModeEnabled() ? { mockPromoCodes: getMockState().promoCodes } : {}),
      }),
    },
    8000
  );

  if (!res.ok && res.status >= 500) {
    throw new Error(
      (res.data as { error?: string }).error || 'Promo code verification is temporarily unavailable.'
    );
  }
  if (typeof res.data.valid === 'boolean') {
    return res.data;
  }
  throw new Error('Could not validate promo code.');
}

// ---------- First-Party Analytics ----------

export async function recordFirstPartyAnalyticsEvent(evt: {
  visitorId: string;
  sessionId: string;
  eventType: 'page_view' | 'session_start';
  path: string;
}): Promise<void> {
  if (shouldUseMockMode()) {
    mockRecordAnalyticsEvent(evt);
    return;
  }

  try {
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evt),
      keepalive: true,
    });
  } catch {
    // Non-blocking first-party telemetry
  }
}

export async function fetchAnalyticsTrafficSummary(
  authToken?: string,
  fromIso?: string,
  toIso?: string
): Promise<AnalyticsTrafficSummary> {
  if (shouldUseMockMode()) {
    return mockGetAnalyticsSummary();
  }
  if (!authToken) {
    throw new Error('Admin authentication required for analytics.');
  }

  const qs = new URLSearchParams();
  if (fromIso) qs.set('from', fromIso);
  if (toIso) qs.set('to', toIso);
  const query = qs.toString() ? `?${qs.toString()}` : '';

  const res = await fetchJsonWithTimeout<AnalyticsTrafficSummary & { error?: string }>(
    `/api/analytics/summary${query}`,
    {
      headers: { Authorization: `Bearer ${authToken}` },
    },
    10000
  );
  if (!res.ok || typeof res.data.totalVisitors !== 'number') {
    throw new Error(res.data.error || 'Failed to load traffic analytics.');
  }
  return res.data;
}

// ---------- Customer Profiles, Checkout & Secure Order Tracking ----------

export async function upsertCustomerProfile(user: AppAuthUser): Promise<CustomerPublic> {
  if (isMockUserObject(user)) {
    if (!isLocalMockModeEnabled()) {
      throw new Error('Mock sessions are disabled in this environment.');
    }
    return mockUpsertCustomer({
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
    });
  }
  if (shouldUseMockMode()) {
    return mockUpsertCustomer({
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
    });
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { data: existing, error } = await supabase
    .from('customers')
    .select('*')
    .eq('uid', user.uid)
    .maybeSingle();

  if (error) throw new Error(error.message);

  if (existing) {
    const row = existing as {
      uid: string;
      name: string;
      email: string;
      phone?: string | null;
      default_address?: string | null;
      default_city?: string | null;
      created_at?: string | null;
    };
    return {
      id: row.uid,
      uid: row.uid,
      name: row.name,
      email: row.email,
      phone: row.phone || '',
      defaultAddress: row.default_address || '',
      defaultCity: row.default_city || 'Dhaka',
      createdAt: row.created_at || new Date().toISOString(),
    };
  }

  const name = (user.displayName || user.email?.split('@')[0] || 'DP Fashion Client').slice(0, 120);
  const email = (user.email || '').slice(0, 160);

  const { error: insertError } = await supabase.from('customers').upsert({
    uid: user.uid,
    name,
    email,
    phone: '',
    default_address: '',
    default_city: 'Dhaka',
  });
  if (insertError) throw new Error(insertError.message);

  return {
    id: user.uid,
    uid: user.uid,
    name,
    email,
    phone: '',
    defaultAddress: '',
    defaultCity: 'Dhaka',
    createdAt: new Date().toISOString(),
  };
}

export async function updateCustomerProfile(
  uid: string,
  patch: { name: string; phone: string; defaultAddress: string; defaultCity: string }
): Promise<void> {
  if (shouldUseMockMode()) {
    mockUpdateCustomer(uid, patch);
    return;
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { error } = await supabase
    .from('customers')
    .update({
      name: patch.name.trim().slice(0, 120),
      phone: patch.phone.trim().slice(0, 32),
      default_address: patch.defaultAddress.trim().slice(0, 400),
      default_city: patch.defaultCity.trim().slice(0, 80) || 'Dhaka',
      updated_at: new Date().toISOString(),
    })
    .eq('uid', uid);
  if (error) throw new Error(error.message);
}

export async function fetchCustomerOrders(uid: string): Promise<Order[]> {
  if (shouldUseMockMode()) {
    return mockGetCustomerOrders(uid);
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('customer_uid', uid)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw new Error(error.message);
  return ((data || []) as DbOrderRow[]).map(mapOrderFromRow);
}

export async function placeOrderInSupabase(params: {
  customerUid: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  address: string;
  city: string;
  shippingZone: ShippingZone;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  promoCode?: string;
  notes?: string;
  idempotencyKey?: string;
  turnstileToken?: string;
  subtotalBDT?: number;
  deliveryFeeBDT?: number;
  totalBDT?: number;
  items: { productId: string; variantId: string; color?: string; quantity: number; promoPageId?: string }[];
  products: Product[];
  cms: SiteCMSConfig;
}): Promise<Order & { gatewayUrl?: string }> {
  if (shouldUseMockMode()) {
    return mockPlaceOrder(params);
  }

  if (params.items.length === 0 || params.items.length > 50) {
    throw new Error('Shopping bag must contain between 1 and 50 line items.');
  }

  const token = await getActiveBearerToken();
  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    order?: Order;
    gatewayUrl?: string;
    paymentGateway?: string;
    error?: string;
  }>(
    '/api/orders/place',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        customerEmail: params.customerEmail,
        address: params.address,
        city: params.city,
        shippingZone: params.shippingZone,
        paymentMethod: params.paymentMethod,
        paymentReference: params.paymentReference,
        promoCode: params.promoCode,
        notes: params.notes,
        idempotencyKey: params.idempotencyKey,
        turnstileToken: params.turnstileToken,
        subtotalBDT: params.subtotalBDT,
        deliveryFeeBDT: params.deliveryFeeBDT,
        totalBDT: params.totalBDT,
        items: params.items.map((it) => ({
          productId: it.productId,
          variantId: it.variantId,
          ...(it.color ? { color: it.color } : {}),
          quantity: it.quantity,
          ...(it.promoPageId ? { promoPageId: it.promoPageId } : {}),
        })),
      }),
    },
    15000
  );

  if (!res.ok || !res.data.order) {
    const msg = res.data.error || 'Checkout failed. Please review your bag and try again.';
    reportClientError(msg, 'checkout_place');
    throw new Error(msg);
  }

  return res.data.gatewayUrl
    ? { ...res.data.order, gatewayUrl: res.data.gatewayUrl }
    : res.data.order;
}

export async function trackOrderByNumber(
  orderNumber: string,
  phone: string
): Promise<OrderTrackingSummary | null> {
  const cleanOrder = orderNumber.trim().toUpperCase();
  const cleanPhone = normalizePhoneDigits(phone);
  if (!/^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/.test(cleanOrder) || cleanPhone.length < 6) {
    return null;
  }

  if (shouldUseMockMode()) {
    const state = getMockState();
    const matchedOrder = state.orders.find((o) => o.orderNumber.toUpperCase() === cleanOrder);
    if (!matchedOrder) return null;
    const storedPhone = normalizePhoneDigits(matchedOrder.customerPhone);
    if (storedPhone !== cleanPhone && storedPhone.slice(-8) !== cleanPhone.slice(-8)) {
      return null;
    }
    return mockTrackOrder(cleanOrder);
  }

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    tracking?: OrderTrackingSummary;
    error?: string;
  }>(
    '/api/orders/track',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: cleanOrder, phone: phone.trim() }),
    },
    10000
  );

  if (res.status === 404 || res.status === 400) {
    return null;
  }
  if (!res.ok || !res.data.tracking) {
    throw new Error(res.data.error || 'Unable to verify order tracking.');
  }
  return res.data.tracking;
}

export async function createSupportTicket(params: {
  source: 'agent_b' | 'contact_form' | 'wholesale_inquiry';
  customerUid?: string | null;
  customerName: string;
  customerContact: string;
  orderNumber?: string;
  question: string;
  agentReplySummary?: string;
  turnstileToken?: string;
}): Promise<string> {
  if (shouldUseMockMode()) {
    return mockCreateSupportTicket(params);
  }

  const questionPayload =
    params.source === 'wholesale_inquiry' && !params.question.startsWith('[Wholesale')
      ? `[Wholesale Inquiry] ${params.question}`
      : params.question;

  const token = await getActiveBearerToken();
  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    ticket?: { id: string };
    error?: string;
  }>(
    '/api/support/ticket',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        source: params.source === 'wholesale_inquiry' ? 'wholesale_inquiry' : 'contact_form',
        customerName: params.customerName,
        customerContact: params.customerContact,
        orderNumber: params.orderNumber,
        question: questionPayload,
        turnstileToken: params.turnstileToken,
      }),
    },
    10000
  );

  if (!res.ok || !res.data.ticket?.id) {
    throw new Error(res.data.error || 'Could not submit support request.');
  }
  return res.data.ticket.id;
}

// ==================== ADMIN CMS, PAGINATION & ANALYTICS ====================

export async function fetchAdminBootstrapData(): Promise<{
  cms: SiteCMSConfig;
  cmsVersions: CmsVersionEntry[];
  categories: Category[];
  products: Product[];
  promoPages: PromoPage[];
  promoCodes: PromoCode[];
  tracking: TrackingConfig;
  agentConfig: AgentPlatformConfig;
}> {
  if (shouldUseMockMode()) {
    const m = getMockState();
    return {
      cms: mergePublicCms(m.cms),
      cmsVersions: m.cmsVersions,
      categories: m.categories,
      products: m.products,
      promoPages: m.promoPages,
      promoCodes: m.promoCodes,
      tracking: m.tracking,
      agentConfig: m.agentConfig,
    };
  }
  if (!supabase) {
    throw new Error('Supabase client is unavailable in this environment.');
  }

  const [catsRes, prodsRes, stockRes, promosRes, promoCodesRes, settingsRes] = await Promise.all([
    supabase.from('categories').select('*').order('sort_order', { ascending: true }),
    supabase.from('products').select('*').order('created_at', { ascending: false }),
    supabase.from('product_stock').select('product_id, variant_id, stock'),
    supabase.from('promo_pages').select('*'),
    supabase.from('promo_codes').select('*').order('created_at', { ascending: false }),
    supabase
      .from('site_settings')
      .select('key, value')
      .in('key', ['public', 'admin_integrations', 'cms_versions']),
  ]);

  if (catsRes.error) throw new Error(catsRes.error.message);
  if (prodsRes.error) throw new Error(prodsRes.error.message);
  if (settingsRes.error) throw new Error(settingsRes.error.message);

  const stockMap = new Map<string, number>();
  for (const s of (stockRes.data || []) as {
    product_id?: string;
    variant_id?: string;
    stock?: number;
  }[]) {
    if (s.product_id && s.variant_id && typeof s.stock === 'number') {
      stockMap.set(`${s.product_id}_${s.variant_id}`, s.stock);
    }
  }

  let pubData: { cms?: Partial<SiteCMSConfig>; cmsVersions?: CmsVersionEntry[] } = {};
  let intData: { tracking?: TrackingConfig; agentConfig?: AgentPlatformConfig } = {};
  let cmsVersions: CmsVersionEntry[] = [];
  for (const row of (settingsRes.data || []) as { key: string; value: Record<string, unknown> }[]) {
    if (row.key === 'public') {
      pubData = row.value as { cms?: Partial<SiteCMSConfig>; cmsVersions?: CmsVersionEntry[] };
      if (Array.isArray(pubData.cmsVersions) && cmsVersions.length === 0) {
        cmsVersions = pubData.cmsVersions;
      }
    }
    if (row.key === 'admin_integrations') {
      intData = row.value as { tracking?: TrackingConfig; agentConfig?: AgentPlatformConfig };
    }
    if (row.key === 'cms_versions' && Array.isArray(row.value?.versions)) {
      cmsVersions = row.value.versions as CmsVersionEntry[];
    }
  }

  return {
    cms: mergePublicCms(pubData.cms),
    cmsVersions,
    categories: ((catsRes.data || []) as DbCategoryRow[]).map(mapCategoryFromRow),
    products: ((prodsRes.data || []) as DbProductRow[]).map((p) => mapProductFromRow(p, stockMap)),
    promoPages: ((promosRes.data || []) as DbPromoRow[]).map(mapPromoFromRow),
    promoCodes: ((promoCodesRes.data || []) as DbPromoCodeRow[]).map(mapPromoCodeFromRow),
    tracking: intData.tracking || DEFAULT_TRACKING,
    agentConfig: intData.agentConfig || DEFAULT_AGENT_CONFIG,
  };
}

export async function fetchAdminOrdersPage(params: {
  page: number;
  limit: number;
  status?: string;
  search?: string;
  authToken?: string;
}): Promise<PagedResult<Order>> {
  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(100, params.limit));

  if (shouldUseMockMode()) {
    const all = getMockState().orders;
    const statusFiltered =
      params.status && params.status !== 'all'
        ? all.filter((o) => o.status === params.status)
        : all;
    const q = (params.search || '').trim().toLowerCase();
    const filtered = q
      ? statusFiltered.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.customerName.toLowerCase().includes(q) ||
            o.customerPhone.toLowerCase().includes(q)
        )
      : statusFiltered;
    const start = (page - 1) * limit;
    return {
      rows: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  const token = params.authToken || (await getActiveBearerToken());
  if (!token) throw new Error('Admin authentication required.');

  const qs = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.search?.trim()) qs.set('search', params.search.trim());

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    rows?: DbOrderRow[];
    total?: number;
    page?: number;
    limit?: number;
    error?: string;
  }>(
    `/api/admin/orders?${qs.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } },
    10000
  );

  if (!res.ok) throw new Error(res.data.error || 'Failed to load orders page.');
  return {
    rows: (res.data.rows || []).map(mapOrderFromRow),
    total: Number(res.data.total || 0),
    page: Number(res.data.page || page),
    limit: Number(res.data.limit || limit),
  };
}

export async function fetchAdminCustomersPage(params: {
  page: number;
  limit: number;
  search?: string;
  authToken?: string;
}): Promise<PagedResult<CustomerPublic>> {
  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(100, params.limit));

  if (shouldUseMockMode()) {
    const all = getMockState().customers;
    const q = (params.search || '').trim().toLowerCase();
    const filtered = q
      ? all.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q)
        )
      : all;
    const start = (page - 1) * limit;
    return {
      rows: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  const token = params.authToken || (await getActiveBearerToken());
  if (!token) throw new Error('Admin authentication required.');

  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (params.search?.trim()) qs.set('search', params.search.trim());

  const res = await fetchJsonWithTimeout<{
    rows?: Record<string, unknown>[];
    total?: number;
    page?: number;
    limit?: number;
    error?: string;
  }>(
    `/api/admin/customers?${qs.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } },
    10000
  );

  if (!res.ok) throw new Error(res.data.error || 'Failed to load customers page.');
  return {
    rows: (res.data.rows || []).map(mapCustomerFromRow),
    total: Number(res.data.total || 0),
    page: Number(res.data.page || page),
    limit: Number(res.data.limit || limit),
  };
}

export async function fetchAdminTicketsPage(params: {
  page: number;
  limit: number;
  status?: string;
  authToken?: string;
}): Promise<PagedResult<SupportTicket>> {
  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(100, params.limit));

  if (shouldUseMockMode()) {
    const all = getMockState().supportTickets;
    const filtered =
      params.status && params.status !== 'all'
        ? all.filter((t) => t.status === params.status)
        : all;
    const start = (page - 1) * limit;
    return {
      rows: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  const token = params.authToken || (await getActiveBearerToken());
  if (!token) throw new Error('Admin authentication required.');

  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (params.status && params.status !== 'all') qs.set('status', params.status);

  const res = await fetchJsonWithTimeout<{
    rows?: Record<string, unknown>[];
    total?: number;
    page?: number;
    limit?: number;
    error?: string;
  }>(
    `/api/admin/tickets?${qs.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } },
    10000
  );

  if (!res.ok) throw new Error(res.data.error || 'Failed to load support tickets.');
  return {
    rows: (res.data.rows || []).map(mapTicketFromRow),
    total: Number(res.data.total || 0),
    page: Number(res.data.page || page),
    limit: Number(res.data.limit || limit),
  };
}

export async function fetchAdminAnalyticsReport(params: {
  fromIso: string;
  toIso: string;
  authToken?: string;
}): Promise<{
  orderAnalytics: AdminOrderAnalyticsReport;
  trafficSummary: AnalyticsTrafficSummary;
}> {
  if (shouldUseMockMode()) {
    const m = getMockState();
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const monthKey = now.toISOString().slice(0, 7);
    const fromMs = Date.parse(params.fromIso);
    const toMs = Date.parse(params.toIso);

    const statusBreakdown: Record<OrderStatus, number> = {
      pending: 0,
      confirmed: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };

    const dailyMap = new Map<string, { day: string; orders: number; revenue: number }>();
    const prodMap = new Map<
      string,
      { productId: string; titleBn: string; titleEn: string; units: number; revenue: number }
    >();

    let totalRevenue = 0;
    let todayOrders = 0;
    let todayPending = 0;
    let todayConfirmed = 0;
    let todayRevenue = 0;
    let monthlyOrders = 0;
    let monthlyPending = 0;
    let monthlyDelivered = 0;
    let monthlyRevenue = 0;
    let inTransitCount = 0;
    let rangeTotalOrders = 0;
    let rangeNonCancelledOrders = 0;
    let rangeRevenue = 0;
    let rangeDiscounts = 0;

    for (const o of m.orders) {
      if (o.status !== 'cancelled') totalRevenue += o.totalBDT;
      if (o.status === 'confirmed' || o.status === 'shipped') inTransitCount += 1;
      if (o.createdAt.slice(0, 10) === todayKey) {
        todayOrders += 1;
        if (o.status === 'pending') todayPending += 1;
        if (o.status === 'confirmed') todayConfirmed += 1;
        if (o.status !== 'cancelled') todayRevenue += o.totalBDT;
      }
      if (o.createdAt.slice(0, 7) === monthKey) {
        monthlyOrders += 1;
        if (o.status === 'pending') monthlyPending += 1;
        if (o.status === 'delivered') monthlyDelivered += 1;
        if (o.status !== 'cancelled') monthlyRevenue += o.totalBDT;
      }

      const ms = Date.parse(o.createdAt);
      if (ms >= fromMs && ms <= toMs) {
        rangeTotalOrders += 1;
        statusBreakdown[o.status] += 1;
        if (o.status !== 'cancelled') {
          rangeNonCancelledOrders += 1;
          rangeRevenue += o.totalBDT;
          rangeDiscounts += o.discountBDT || 0;

          const day = o.createdAt.slice(0, 10);
          const dEntry = dailyMap.get(day) || { day, orders: 0, revenue: 0 };
          dEntry.orders += 1;
          dEntry.revenue += o.totalBDT;
          dailyMap.set(day, dEntry);

          for (const it of o.items) {
            const prev = prodMap.get(it.productId) || {
              productId: it.productId,
              titleBn: it.titleBn,
              titleEn: it.titleEn,
              units: 0,
              revenue: 0,
            };
            prev.units += it.quantity;
            prev.revenue += it.unitPriceBDT * it.quantity;
            prodMap.set(it.productId, prev);
          }
        }
      }
    }

    const newCustomersInRange = m.customers.filter((c) => {
      const ms = Date.parse(c.createdAt);
      return ms >= fromMs && ms <= toMs;
    }).length;

    return {
      orderAnalytics: {
        totalOrders: m.orders.length,
        totalRevenue,
        todayOrders,
        todayPending,
        todayConfirmed,
        todayRevenue,
        monthlyOrders,
        monthlyPending,
        monthlyDelivered,
        monthlyRevenue,
        inTransitCount,
        totalCustomers: m.customers.length,
        newCustomersInRange,
        rangeTotalOrders,
        rangeNonCancelledOrders,
        rangeRevenue,
        rangeDiscounts,
        statusBreakdown,
        dailySeries: Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
        topProducts: Array.from(prodMap.values())
          .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
          .slice(0, 8),
      },
      trafficSummary: mockGetAnalyticsSummary(),
    };
  }

  const token = params.authToken || (await getActiveBearerToken());
  if (!token) throw new Error('Admin authentication required.');

  const qs = new URLSearchParams({
    from: params.fromIso,
    to: params.toIso,
  });

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    orderAnalytics?: AdminOrderAnalyticsReport;
    trafficSummary?: AnalyticsTrafficSummary;
    error?: string;
  }>(
    `/api/admin/analytics-report?${qs.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } },
    12000
  );

  if (!res.ok || !res.data.orderAnalytics || !res.data.trafficSummary) {
    throw new Error(res.data.error || 'Failed to load server analytics report.');
  }
  return {
    orderAnalytics: res.data.orderAnalytics,
    trafficSummary: res.data.trafficSummary,
  };
}

export async function fetchAdminDashboardData() {
  const [bootstrap, ordersPage, customersPage, ticketsPage] = await Promise.all([
    fetchAdminBootstrapData(),
    fetchAdminOrdersPage({ page: 1, limit: 20 }),
    fetchAdminCustomersPage({ page: 1, limit: 20 }),
    fetchAdminTicketsPage({ page: 1, limit: 20 }),
  ]);
  return {
    ...bootstrap,
    orders: ordersPage.rows,
    customers: customersPage.rows,
    supportTickets: ticketsPage.rows,
  };
}

export async function saveAdminCms(
  cms: SiteCMSConfig,
  trackingPublic?: Partial<TrackingConfig>,
  versionMeta?: { label?: string; savedBy?: string }
): Promise<CmsVersionEntry[]> {
  if (shouldUseMockMode()) {
    return mockSaveCms(cms, trackingPublic, versionMeta);
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    versions?: CmsVersionEntry[];
    error?: string;
  }>(
    '/api/admin/cms',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ cms, trackingPublic, versionMeta }),
    },
    15000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to save CMS settings.');
  return res.data.versions || [];
}

export async function saveAdminIntegrations(params: {
  tracking: TrackingConfig;
  agentConfig: AgentPlatformConfig;
  cms: SiteCMSConfig;
}): Promise<void> {
  if (shouldUseMockMode()) {
    mockSaveIntegrations(params);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    '/api/admin/integrations',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    },
    15000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to save integrations.');
}

export async function saveCategoryInSupabase(
  cat: Omit<Category, 'id'> & { id?: string }
): Promise<Category> {
  if (shouldUseMockMode()) {
    return mockSaveCategory(cat);
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    category?: Category;
    error?: string;
  }>(
    '/api/admin/categories',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(cat),
    },
    12000
  );
  if (!res.ok || !res.data.category) {
    throw new Error(res.data.error || 'Failed to save category.');
  }
  return res.data.category;
}

export async function deleteCategoryInSupabase(categoryId: string): Promise<void> {
  if (shouldUseMockMode()) {
    mockDeleteCategory(categoryId);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    `/api/admin/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
    12000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to delete category.');
}

export async function saveProductInSupabase(
  prod: Omit<Product, 'id'> & { id?: string }
): Promise<Product> {
  if (shouldUseMockMode()) {
    return mockSaveProduct(prod);
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    product?: Product;
    error?: string;
  }>(
    '/api/admin/products',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(prod),
    },
    15000
  );
  if (!res.ok || !res.data.product) {
    throw new Error(res.data.error || 'Failed to save product.');
  }
  return res.data.product;
}

export async function deleteProductInSupabase(productId: string): Promise<void> {
  if (shouldUseMockMode()) {
    mockDeleteProduct(productId);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    `/api/admin/products/${encodeURIComponent(productId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
    12000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to delete product.');
}

export async function savePromoCodeInSupabase(
  promo: Omit<PromoCode, 'id' | 'usedCount'> & { id?: string; usedCount?: number }
): Promise<PromoCode> {
  if (shouldUseMockMode()) {
    return mockSavePromoCode(promo);
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    promoCode?: PromoCode;
    error?: string;
  }>(
    '/api/admin/promo-codes',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(promo),
    },
    12000
  );
  if (!res.ok || !res.data.promoCode) {
    throw new Error(res.data.error || 'Failed to save promo code.');
  }
  return res.data.promoCode;
}

export async function deletePromoCodeInSupabase(promoCodeId: string): Promise<void> {
  if (shouldUseMockMode()) {
    mockDeletePromoCode(promoCodeId);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    `/api/admin/promo-codes/${encodeURIComponent(promoCodeId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
    12000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to delete promo code.');
}

export async function updateOrderStatusInSupabase(params: {
  orderId: string;
  orderNumber: string;
  status?: OrderStatus;
  paymentVerificationStatus?: PaymentVerificationStatus;
}): Promise<void> {
  if (shouldUseMockMode()) {
    mockUpdateOrderStatus(params);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    '/api/admin/orders/status',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    },
    12000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to update order status.');
}

export async function updateSupportTicketStatusInSupabase(
  ticketId: string,
  status: SupportTicket['status']
): Promise<void> {
  if (shouldUseMockMode()) {
    mockUpdateTicketStatus(ticketId, status);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    '/api/admin/tickets/status',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ticketId, status }),
    },
    12000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to update ticket status.');
}

export async function savePromoPageInSupabase(
  promo: Omit<PromoPage, 'id'> & { id?: string }
): Promise<PromoPage> {
  if (shouldUseMockMode()) {
    return mockSavePromo(promo);
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    promoPage?: PromoPage;
    error?: string;
  }>(
    '/api/admin/promo-pages',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(promo),
    },
    12000
  );
  if (!res.ok || !res.data.promoPage) {
    throw new Error(res.data.error || 'Failed to save promo page.');
  }
  return res.data.promoPage;
}

export async function deletePromoPageInSupabase(promoId: string): Promise<void> {
  if (shouldUseMockMode()) {
    mockDeletePromo(promoId);
    return;
  }
  const token = await getActiveBearerToken();
  if (!token) throw new Error('Admin authentication required.');

  const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
    `/api/admin/promo-pages/${encodeURIComponent(promoId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
    12000
  );
  if (!res.ok) throw new Error(res.data.error || 'Failed to delete promo page.');
}

export async function downloadOrderInvoicePdf(params: {
  orderNumber: string;
  phone?: string;
  mockOrder?: Order;
  isAdmin?: boolean;
}): Promise<void> {
  const cleanNum = params.orderNumber.trim().toUpperCase();
  const token = await getActiveBearerToken();

  let res: Response;
  if (params.isAdmin && !shouldUseMockMode()) {
    if (!token) throw new Error('Admin authentication required.');
    res = await fetch(`/api/admin/orders/${encodeURIComponent(cleanNum)}/invoice`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  } else {
    res = await fetch('/api/orders/invoice', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        orderNumber: cleanNum,
        phone: params.phone,
        ...(shouldUseMockMode()
          ? {
              mockOrder:
                params.mockOrder ||
                getMockState().orders.find((o) => o.orderNumber.toUpperCase() === cleanNum),
            }
          : {}),
      }),
    });
  }

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || 'Could not generate invoice PDF.');
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `DP-Fashion-Invoice-${cleanNum}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export async function fetchAdminEmailLogs(limit = 30): Promise<EmailLogRecord[]> {
  if (shouldUseMockMode()) return [];
  const token = await getActiveBearerToken();
  if (!token) return [];
  const res = await fetchJsonWithTimeout<{ ok?: boolean; logs?: EmailLogRecord[] }>(
    `/api/admin/email-logs?limit=${encodeURIComponent(String(limit))}`,
    { headers: { Authorization: `Bearer ${token}` } },
    10000
  );
  return res.ok && Array.isArray(res.data.logs) ? res.data.logs : [];
}

export async function fetchGatewayHealthStatus(): Promise<{
  geminiModel?: string;
  sslcommerz?: { configured: boolean; sandbox: boolean; baseUrl: string };
  emailConfigured?: boolean;
} | null> {
  const res = await fetchJsonWithTimeout<{
    geminiModel?: string;
    sslcommerz?: { configured: boolean; sandbox: boolean; baseUrl: string };
    emailConfigured?: boolean;
  }>('/api/health', {}, 6000).catch(() => null);
  return res?.ok ? res.data : null;
}

// ---------- Admin RBAC & Full CSV Export Helpers ----------

export async function fetchAdminAccounts(): Promise<AdminAccountRecord[]> {
  if (shouldUseMockMode()) {
    return mockGetAdminAccounts();
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { data, error } = await supabase
    .from('admins')
    .select('uid, email, role, created_at, updated_at')
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    uid: String(row.uid || ''),
    email: String(row.email || ''),
    role: row.role === 'super_admin' ? 'super_admin' : 'admin',
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  }));
}

export async function fetchCurrentAdminRole(uid: string, email?: string, emailVerified?: boolean): Promise<AdminRole | null> {
  if (shouldUseMockMode()) {
    return mockGetAdminRole(uid);
  }
  if (!supabase || (!uid && !email) || MOCK_UID_BLOCKLIST.has(uid)) return null;

  try {
    if (uid) {
      const { data: uidData, error: uidError } = await supabase
        .from('admins')
        .select('role')
        .eq('uid', uid);

      if (!uidError && uidData) {
        if (uidData.length === 1) {
          const r = (uidData[0] as { role?: string }).role;
          if (r === 'super_admin') return 'super_admin';
          if (r === 'admin') return 'admin';
          return null;
        }
        if (uidData.length > 1) {
          return null;
        }
      }
    }

    if (email && emailVerified) {
      const { data: emailData, error: emailError } = await supabase
        .from('admins')
        .select('role')
        .eq('email', email.toLowerCase());

      if (!emailError && emailData) {
        if (emailData.length === 1) {
          const r = (emailData[0] as { role?: string }).role;
          if (r === 'super_admin') return 'super_admin';
          if (r === 'admin') return 'admin';
          return null;
        }
        if (emailData.length > 1) {
          return null;
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

export interface AdminBootstrapStatus {
  ok: boolean;
  bootstrapped: boolean;
  eligible: boolean;
  emailConfigured: boolean;
  emailVerified: boolean;
}

export async function fetchAdminBootstrapStatus(
  authToken?: string
): Promise<AdminBootstrapStatus | null> {
  if (shouldUseMockMode()) return null;
  const token = authToken || (await getActiveBearerToken());
  if (!token) return null;
  const res = await fetchJsonWithTimeout<AdminBootstrapStatus>(
    '/api/admin/bootstrap-super-admin',
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
    8000
  ).catch(() => null);
  return res?.ok ? res.data : null;
}

export async function claimInitialSuperAdmin(authToken?: string): Promise<{
  uid: string;
  email: string;
  role: AdminRole;
}> {
  const token = authToken || (await getActiveBearerToken());
  if (!token) {
    throw new Error('Authentication required before initializing Super Admin.');
  }
  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    admin?: { uid: string; email: string; role: AdminRole };
    error?: string;
  }>(
    '/api/admin/bootstrap-super-admin',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
    10000
  );
  if (!res.ok || !res.data.admin) {
    throw new Error(res.data.error || 'Unable to initialize primary Super Admin account.');
  }
  return res.data.admin;
}

export async function manageAdminAccount(params: {
  targetUid: string;
  targetEmail: string;
  role: AdminRole;
  action: 'upsert' | 'delete';
}): Promise<AdminAccountRecord[]> {
  if (shouldUseMockMode()) {
    return mockManageAdminAccount(params);
  }
  if (!supabase) throw new Error('Supabase client is unavailable.');

  const { error } = await supabase.rpc('manage_admin_account', {
    p_target_uid: params.targetUid.trim(),
    p_target_email: params.targetEmail.trim().toLowerCase(),
    p_role: params.role,
    p_action: params.action,
  });

  if (error) throw new Error(error.message);
  return fetchAdminAccounts();
}

export async function fetchAllAdminOrdersForExport(params?: {
  status?: string;
  search?: string;
}): Promise<Order[]> {
  const collected: Order[] = [];
  let page = 1;
  while (page <= 10) {
    const res = await fetchAdminOrdersPage({
      page,
      limit: 100,
      status: params?.status,
      search: params?.search,
    });
    collected.push(...res.rows);
    if (collected.length >= res.total || res.rows.length < 100) break;
    page += 1;
  }
  return collected;
}

export async function fetchAllAdminCustomersForExport(params?: {
  search?: string;
}): Promise<CustomerPublic[]> {
  const collected: CustomerPublic[] = [];
  let page = 1;
  while (page <= 10) {
    const res = await fetchAdminCustomersPage({
      page,
      limit: 100,
      search: params?.search,
    });
    collected.push(...res.rows);
    if (collected.length >= res.total || res.rows.length < 100) break;
    page += 1;
  }
  return collected;
}

