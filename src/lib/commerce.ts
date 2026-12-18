export type Language = 'bn' | 'en';

export type PaymentMethod = 'cod' | 'bkash' | 'nagad' | 'rocket' | 'card';
export type ShippingZone = 'dhaka' | 'outside_dhaka';
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentVerificationStatus =
  | 'pending_cod'
  | 'manual_unverified'
  | 'gateway_not_integrated'
  | 'awaiting_gateway'
  | 'verified'
  | 'failed'
  | 'refunded';

export type AdminRole = 'admin' | 'super_admin';

export interface ProductColorOption {
  name: string;
  nameBn?: string;
  hex?: string;
  images?: string[];
}

export interface ProductVariant {
  id: string;
  labelBn: string;
  labelEn: string;
  sku: string;
  stock: number;
  priceDeltaBDT?: number;
  size?: string;
  color?: string;
  colorBn?: string;
  colorHex?: string;
}

export interface Category {
  id: string;
  slug: string;
  parentId?: string | null;
  level?: number;
  nameBn: string;
  nameEn: string;
  descriptionBn: string;
  descriptionEn: string;
  imageUrl: string;
  sortOrder: number;
  isActive: boolean;
  isCore?: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  subcategoryId?: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  descriptionBn: string;
  descriptionEn: string;
  fabric?: string;
  fabricBn?: string;
  workType?: string;
  workTypeBn?: string;
  collection?: string;
  collectionBn?: string;
  pieceDetailsEn?: string;
  pieceDetailsBn?: string;
  seoTitle?: string;
  seoDescription?: string;
  tags?: string[];
  sizes?: string[];
  colors?: string[];
  colorOptions?: ProductColorOption[];
  sku: string;
  priceBDT: number;
  compareAtPriceBDT?: number;
  images: string[];
  promoVideoUrl?: string;
  variants: ProductVariant[];
  featured: boolean;
  isActive: boolean;
  createdAt?: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  titleBn: string;
  titleEn: string;
  variantLabelBn: string;
  variantLabelEn: string;
  color?: string;
  colorBn?: string;
  colorHex?: string;
  size?: string;
  imageUrl: string;
  unitPriceBDT: number;
  quantity: number;
  promoPageId?: string;
}

export interface FAQItem {
  id: string;
  questionBn: string;
  questionEn: string;
  answerBn: string;
  answerEn: string;
}

export interface PromoPage {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  eyebrowBn: string;
  eyebrowEn: string;
  subtitleBn: string;
  subtitleEn: string;
  productId: string;
  offerPriceBDT: number;
  benefitsBn: string[];
  benefitsEn: string[];
  heroImageUrl: string;
  promoVideoCaptionBn: string;
  promoVideoCaptionEn: string;
  isPublished: boolean;
}

export interface PromoCode {
  id: string;
  code: string;
  descriptionBn: string;
  descriptionEn: string;
  discountPercent: number;
  minOrderBDT: number;
  maxDiscountBDT?: number;
  startsAt: string;
  expiresAt: string;
  usageLimit?: number;
  usedCount: number;
  isActive: boolean;
  createdAt?: string;
}

export interface PromoValidationResult {
  valid: boolean;
  code: string;
  discountPercent: number;
  discountBDT: number;
  messageBn: string;
  messageEn: string;
}

export interface PaymentMethodSetting {
  enabled: boolean;
  displayNameBn: string;
  displayNameEn: string;
  accountNumber?: string;
  instructionsBn: string;
  instructionsEn: string;
  integrationMode: 'manual' | 'merchant_api';
  apiConnectionStatus: 'manual_only' | 'not_configured' | 'configured';
  environmentMode: 'test' | 'live';
}

export interface PaymentConfig {
  codEnabled: boolean;
  bkashEnabled: boolean;
  bkashNumber: string;
  nagadEnabled: boolean;
  nagadNumber: string;
  rocketEnabled: boolean;
  rocketNumber: string;
  cardEnabled: boolean;
  methods: {
    cod: PaymentMethodSetting;
    bkash: PaymentMethodSetting;
    nagad: PaymentMethodSetting;
    rocket: PaymentMethodSetting;
    card: PaymentMethodSetting;
  };
}

export interface SiteCMSConfig {
  brandNameEn: string;
  brandNameBn: string;
  logoText: string;
  logoImageUrl: string;
  taglineEn?: string;
  taglineBn?: string;
  announcementBn: string;
  announcementEn: string;
  heroTitleBn: string;
  heroTitleEn: string;
  heroSubtitleBn: string;
  heroSubtitleEn: string;
  heroCtaBn: string;
  heroCtaEn: string;
  heroSecondaryCtaBn?: string;
  heroSecondaryCtaEn?: string;
  heroImageUrl: string;
  featuredCategoriesTitleBn?: string;
  featuredCategoriesTitleEn?: string;
  featuredCategoriesSubtitleBn?: string;
  featuredCategoriesSubtitleEn?: string;
  featuredProductsTitleBn?: string;
  featuredProductsTitleEn?: string;
  featuredProductsSubtitleBn?: string;
  featuredProductsSubtitleEn?: string;
  storyEyebrowBn?: string;
  storyEyebrowEn?: string;
  storyTitleBn: string;
  storyTitleEn: string;
  storyBodyBn: string;
  storyBodyEn: string;
  footerTaglineBn?: string;
  footerTaglineEn?: string;
  dhakaDeliveryFee: number;
  outsideDhakaDeliveryFee: number;
  freeShippingThreshold: number;
  socialLinks: {
    facebookUrl: string;
    instagramUrl: string;
    whatsappNumber: string;
    messengerUsername: string;
  };
  paymentConfig: PaymentConfig;
  pages: {
    aboutBn: string;
    aboutEn: string;
    shippingPolicyBn?: string;
    shippingPolicyEn?: string;
    returnsPolicyBn?: string;
    returnsPolicyEn?: string;
    contactEmail: string;
    contactPhone: string;
    contactAddressBn: string;
    contactAddressEn: string;
    privacyBn: string;
    privacyEn: string;
    termsBn: string;
    termsEn: string;
    faqItems: FAQItem[];
  };
}

export interface CmsVersionEntry {
  id: string;
  label: string;
  savedAt: string;
  savedBy: string;
  cms: SiteCMSConfig;
}

export interface OrderItem {
  productId: string;
  variantId: string;
  titleBn: string;
  titleEn: string;
  variantLabel: string;
  color?: string;
  colorBn?: string;
  colorHex?: string;
  size?: string;
  sku: string;
  unitPriceBDT: number;
  quantity: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  invoiceNumber?: string;
  customerId?: string;
  customerUid?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  address: string;
  city: string;
  shippingZone: ShippingZone;
  items: OrderItem[];
  subtotalBDT: number;
  discountBDT?: number;
  promoCode?: string;
  deliveryFeeBDT: number;
  totalBDT: number;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  paymentVerificationStatus?: PaymentVerificationStatus;
  paymentGateway?: string;
  paymentTxId?: string;
  paidAt?: string;
  status: OrderStatus;
  notes?: string;
  createdAt: string;
}

export interface OrderTrackingSummary {
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentVerificationStatus: PaymentVerificationStatus;
  city: string;
  itemCount: number;
  items: Array<{
    titleBn: string;
    titleEn: string;
    variantLabel: string;
    color?: string;
    colorHex?: string;
    size?: string;
    quantity: number;
  }>;
  subtotalBDT: number;
  discountBDT?: number;
  promoCode?: string;
  deliveryFeeBDT: number;
  totalBDT: number;
  createdAt: string;
}

export interface CustomerPublic {
  id: string;
  uid?: string;
  name: string;
  email: string;
  phone: string;
  defaultAddress: string;
  defaultCity: string;
  createdAt: string;
}

export interface AdminAccountRecord {
  uid: string;
  email: string;
  role: AdminRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupportTicket {
  id: string;
  source: 'agent_b' | 'contact_form' | 'wholesale_inquiry';
  customerUid?: string | null;
  customerName: string;
  customerContact: string;
  orderNumber?: string;
  question: string;
  agentReplySummary?: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  contact: string;
  message: string;
  status: 'new' | 'reviewed' | 'resolved';
  createdAt: string;
}

export interface TrackingConfig {
  metaBusinessId: string;
  metaPixelId: string;
  metaCapiEnabled: boolean;
  gtmContainerId: string;
  stapeServerUrl: string;
  tiktokPixelId: string;
  tiktokAdsEnabled: boolean;
  ga4MeasurementId: string;
  googleSiteVerification?: string;
}

export interface TrackingEvent {
  id: string;
  eventName: 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase' | 'Lead';
  platform: 'Meta Pixel + CAPI' | 'GTM / Stape SS' | 'TikTok Events';
  valueBDT?: number;
  orderNumber?: string;
  metadata?: string;
  timestamp: string;
}

export interface AnalyticsEventRecord {
  id: string;
  visitorId: string;
  sessionId: string;
  eventType: 'page_view' | 'session_start';
  path: string;
  createdAt: string;
}

export interface AnalyticsTrafficSummary {
  totalVisitors: number;
  totalSessions: number;
  totalPageViews: number;
  todayVisitors: number;
  todaySessions: number;
  todayPageViews: number;
}

export interface AdminOrderAnalyticsReport {
  totalOrders: number;
  totalRevenue: number;
  todayOrders: number;
  todayPending: number;
  todayConfirmed: number;
  todayRevenue: number;
  monthlyOrders: number;
  monthlyPending: number;
  monthlyDelivered: number;
  monthlyRevenue: number;
  inTransitCount: number;
  totalCustomers: number;
  newCustomersInRange: number;
  rangeTotalOrders: number;
  rangeNonCancelledOrders: number;
  rangeRevenue: number;
  rangeDiscounts: number;
  statusBreakdown: Record<OrderStatus, number>;
  dailySeries: Array<{ day: string; orders: number; revenue: number }>;
  topProducts: Array<{
    productId: string;
    titleBn: string;
    titleEn: string;
    units: number;
    revenue: number;
  }>;
}

export interface PagedResult<T> {
  rows: T[];
  total: number;
  page: number;
  limit: number;
}

export interface EmailLogRecord {
  id: string;
  orderNumber?: string;
  template: string;
  recipient: string;
  provider: string;
  status: string;
  providerMessageId?: string;
  attempts: number;
  lastError?: string;
  createdAt: string;
}

export type AIProviderType =
  | 'gemini'
  | 'openai-compatible'
  | 'self-hosted-llm'
  | 'anthropic-compatible'
  | 'custom-webhook';

export interface AIProviderConfig {
  tenantId: string;
  activeProvider: AIProviderType;
  providerDisplayName: string;
  modelName: string;
  baseUrl: string;
  mcpServerUrl?: string;
  envSecretVarName: string;
  timeoutMs: number;
  maxRetries: number;
  dailyRequestLimit: number;
  requestsToday: number;
  tokensUsedToday: number;
  lastUsageDate: string;
  connectionStatus: 'untested' | 'connected' | 'error';
  lastTestedAt?: string;
  lastTestError?: string;
  systemInstructionBn: string;
  systemInstructionEn: string;
  features: {
    autoReply: boolean;
    stockAssistant: boolean;
    imageStudio: boolean;
    promoVideoStudio: boolean;
  };
}

export type AgentPermissionKey =
  | 'read_only'
  | 'content_editing'
  | 'product_management'
  | 'product_image_management'
  | 'inventory_management'
  | 'order_management'
  | 'customer_support_tools'
  | 'cms_management'
  | 'full_approved_website_management';

export interface AgentPlatformConfig {
  tenantId: string;
  managementMode: 'manual_and_assisted' | 'manual_only';
  agentA: {
    enabled: boolean;
    agentName: string;
    orchestrationEndpointUrl: string;
    requireApprovalForHighRisk: boolean;
    permissions: Record<AgentPermissionKey, boolean>;
  };
  agentB: {
    enabled: boolean;
    agentName: string;
    allowProductCatalogLookup: boolean;
    allowOrderLookupWithVerification: boolean;
    allowPolicyFaqLookup: boolean;
  };
  subscription: {
    planStatus: 'manual_mode' | 'self_hosted_pending' | 'active_rental' | 'suspended';
    planLabel: string;
    monthlyRequestQuota: number;
    monthlyTokenQuota: number;
    entitledAgents: {
      websiteManager: boolean;
      customerService: boolean;
    };
    billingIntegrationStatus: 'not_integrated';
    notes: string;
  };
}

export interface AgentAuditLogEntry {
  id: string;
  tenantId: string;
  agentIdentity: 'agent_a_website_manager' | 'agent_b_customer_service' | 'admin_manual';
  action: string;
  targetResource: string;
  timestamp: string;
  result: 'success' | 'denied' | 'pending_approval' | 'error';
  approvalStatus: 'not_required' | 'pending' | 'approved' | 'rejected';
  details?: string;
}

export interface AgentPendingApproval {
  id: string;
  tenantId: string;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  requestedBy: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  resolvedAt?: string;
}

export function calculateShippingFee(
  zone: ShippingZone,
  subtotalBDT: number,
  freeShippingThresholdBDT: number,
  dhakaFee = 70,
  outsideDhakaFee = 130
): number {
  if (subtotalBDT <= 0) return 0;
  if (freeShippingThresholdBDT > 0 && subtotalBDT >= freeShippingThresholdBDT) {
    return 0;
  }
  return zone === 'dhaka' ? dhakaFee : outsideDhakaFee;
}

export function calculateCartTotals(
  items: Pick<CartItem, 'unitPriceBDT' | 'quantity'>[],
  zone: ShippingZone,
  freeShippingThresholdBDT: number,
  dhakaFee = 70,
  outsideDhakaFee = 130,
  discountBDT = 0
) {
  const itemCount = items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
  const subtotalBDT = items.reduce(
    (sum, item) => sum + Math.max(0, item.unitPriceBDT) * Math.max(0, item.quantity),
    0
  );
  const appliedDiscount = Math.min(subtotalBDT, Math.max(0, Math.round(discountBDT)));
  const discountedSubtotal = Math.max(0, subtotalBDT - appliedDiscount);
  const deliveryFeeBDT = calculateShippingFee(
    zone,
    discountedSubtotal,
    freeShippingThresholdBDT,
    dhakaFee,
    outsideDhakaFee
  );
  const totalBDT = discountedSubtotal + deliveryFeeBDT;
  return {
    itemCount,
    subtotalBDT,
    discountBDT: appliedDiscount,
    deliveryFeeBDT,
    totalBDT,
  };
}

export function evaluatePromoCode(
  promo: PromoCode | null | undefined,
  subtotalBDT: number,
  nowMs = Date.now()
): PromoValidationResult {
  if (!promo || !promo.isActive) {
    return {
      valid: false,
      code: promo?.code || '',
      discountPercent: 0,
      discountBDT: 0,
      messageBn: 'প্রমো কোডটি সঠিক নয় বা বর্তমানে নিষ্ক্রিয়।',
      messageEn: 'Invalid or inactive promo code.',
    };
  }

  const startsMs = promo.startsAt ? Date.parse(promo.startsAt) : NaN;
  if (!Number.isNaN(startsMs) && nowMs < startsMs) {
    return {
      valid: false,
      code: promo.code,
      discountPercent: 0,
      discountBDT: 0,
      messageBn: 'এই প্রমো কোডের অফারটি এখনো শুরু হয়নি।',
      messageEn: 'This promo code is not active yet.',
    };
  }

  const expiresMs = promo.expiresAt ? Date.parse(promo.expiresAt) : NaN;
  if (!Number.isNaN(expiresMs) && nowMs > expiresMs) {
    return {
      valid: false,
      code: promo.code,
      discountPercent: 0,
      discountBDT: 0,
      messageBn: 'প্রমো কোডের মেয়াদ শেষ হয়ে গেছে।',
      messageEn: 'This promo code has expired.',
    };
  }

  if (
    typeof promo.usageLimit === 'number' &&
    promo.usageLimit > 0 &&
    promo.usedCount >= promo.usageLimit
  ) {
    return {
      valid: false,
      code: promo.code,
      discountPercent: 0,
      discountBDT: 0,
      messageBn: 'প্রমো কোড ব্যবহারের সীমা পূর্ণ হয়ে গেছে।',
      messageEn: 'Promo code usage limit has been reached.',
    };
  }

  const minOrder = Math.max(0, promo.minOrderBDT || 0);
  if (subtotalBDT < minOrder) {
    return {
      valid: false,
      code: promo.code,
      discountPercent: promo.discountPercent,
      discountBDT: 0,
      messageBn: `এই কোডটি ব্যবহারের জন্য ন্যূনতম ${formatBDT(minOrder, 'bn')} অর্ডার প্রয়োজন।`,
      messageEn: `Minimum order of ${formatBDT(minOrder, 'en')} required for this promo code.`,
    };
  }

  let discountBDT = Math.round((Math.max(0, subtotalBDT) * promo.discountPercent) / 100);
  if (typeof promo.maxDiscountBDT === 'number' && promo.maxDiscountBDT > 0) {
    discountBDT = Math.min(discountBDT, promo.maxDiscountBDT);
  }
  discountBDT = Math.min(subtotalBDT, Math.max(0, discountBDT));

  return {
    valid: true,
    code: promo.code,
    discountPercent: promo.discountPercent,
    discountBDT,
    messageBn: `${promo.code} প্রয়োগ হয়েছে (${promo.discountPercent}% ছাড়)।`,
    messageEn: `${promo.code} applied (${promo.discountPercent}% off).`,
  };
}

export function formatCartItemKey(
  productId: string,
  variantId: string,
  color?: string
): string {
  const cleanColor = (color || '').trim().toLowerCase();
  return cleanColor ? `${productId}__${variantId}__${cleanColor}` : `${productId}__${variantId}`;
}

export function getDescendantCategoryIds(
  categories: Pick<Category, 'id' | 'parentId'>[],
  rootCategoryId: string
): string[] {
  if (!rootCategoryId) return [];
  const visited = new Set<string>([rootCategoryId]);
  const queue: string[] = [rootCategoryId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const cat of categories) {
      if (cat.parentId === current && !visited.has(cat.id)) {
        visited.add(cat.id);
        queue.push(cat.id);
      }
    }
  }
  return Array.from(visited);
}

export function isCosmeticsCategory(
  categoryId: string,
  categories?: Pick<Category, 'id' | 'parentId'>[]
): boolean {
  if (!categoryId) return false;
  if (categoryId === 'cat-cosmetics' || categoryId.startsWith('cat-cos-')) {
    return true;
  }
  if (!categories || categories.length === 0) return false;
  let curr: string | null | undefined = categoryId;
  const seen = new Set<string>();
  while (curr && !seen.has(curr)) {
    seen.add(curr);
    if (curr === 'cat-cosmetics' || curr.startsWith('cat-cos-')) return true;
    const node = categories.find((c) => c.id === curr);
    curr = node?.parentId;
  }
  return false;
}

const COLOR_HEX_MAP: Record<string, string> = {
  charcoal: '#25282C',
  ink: '#25282C',
  'ink charcoal': '#25282C',
  obsidian: '#1E2024',
  'obsidian black': '#1E2024',
  black: '#25282C',
  gold: '#C6A15B',
  'warm gold': '#C6A15B',
  champagne: '#D4B87C',
  'champagne gold': '#D4B87C',
  ivory: '#EDE9DF',
  paper: '#F7F7F4',
  cream: '#EFECE3',
  sand: '#D8CFC0',
  beige: '#D7CBB8',
  emerald: '#274E42',
  'cypress emerald': '#274E42',
  sage: '#7B8C7E',
  olive: '#58604A',
  burgundy: '#61262D',
  maroon: '#6A252D',
  rose: '#A86F6D',
  blush: '#C89E96',
  plum: '#4A3142',
  navy: '#2B3544',
  'midnight navy': '#2B3544',
  teal: '#2D5458',
};

export function resolveColorHex(colorName?: string): string {
  if (!colorName) return '#25282C';
  const key = colorName.trim().toLowerCase();
  if (COLOR_HEX_MAP[key]) return COLOR_HEX_MAP[key];
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(key)) return key;
  for (const [k, hex] of Object.entries(COLOR_HEX_MAP)) {
    if (key.includes(k)) return hex;
  }
  return '#7D7466';
}

export function getProductColorOptions(
  product: Pick<Product, 'categoryId' | 'colors' | 'colorOptions' | 'variants' | 'images'>,
  categories?: Pick<Category, 'id' | 'parentId'>[]
): ProductColorOption[] {
  if (isCosmeticsCategory(product.categoryId, categories)) {
    return [];
  }

  const byKey = new Map<string, ProductColorOption>();
  const ensureEntry = (name: string, patch?: Partial<ProductColorOption>) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const prev = byKey.get(key);
    byKey.set(key, {
      name: prev?.name || clean,
      nameBn: patch?.nameBn || prev?.nameBn,
      hex: patch?.hex || prev?.hex || resolveColorHex(clean),
      images:
        patch?.images && patch.images.length > 0
          ? patch.images
          : prev?.images && prev.images.length > 0
            ? prev.images
            : [],
    });
  };

  for (const opt of product.colorOptions || []) {
    ensureEntry(opt.name, opt);
  }
  for (const colorName of product.colors || []) {
    ensureEntry(colorName);
  }
  for (const variant of product.variants || []) {
    if (variant.color) {
      ensureEntry(variant.color, {
        nameBn: variant.colorBn,
        hex: variant.colorHex,
      });
    }
  }

  return Array.from(byKey.values());
}

export function getImagesForProductColor(
  product: Pick<Product, 'categoryId' | 'images' | 'colorOptions' | 'variants'>,
  colorName?: string,
  categories?: Pick<Category, 'id' | 'parentId'>[]
): string[] {
  const baseImages = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
  if (!colorName || isCosmeticsCategory(product.categoryId, categories)) {
    return baseImages;
  }
  const clean = colorName.trim().toLowerCase();
  const matched = (product.colorOptions || []).find(
    (opt) => opt.name.trim().toLowerCase() === clean
  );
  if (matched?.images && matched.images.length > 0) {
    const merged = Array.from(new Set([...matched.images.filter(Boolean), ...baseImages]));
    return merged;
  }
  return baseImages;
}

export function getVariantsForColor(
  product: Pick<Product, 'categoryId' | 'variants'>,
  colorName?: string,
  categories?: Pick<Category, 'id' | 'parentId'>[]
): ProductVariant[] {
  const all = Array.isArray(product.variants) ? product.variants : [];
  if (!colorName || isCosmeticsCategory(product.categoryId, categories)) {
    return all;
  }
  const hasAnyVariantColor = all.some((v) => Boolean(v.color?.trim()));
  if (!hasAnyVariantColor) {
    return all;
  }
  const clean = colorName.trim().toLowerCase();
  return all.filter((v) => (v.color || '').trim().toLowerCase() === clean);
}

export function isColorInStock(
  product: Pick<Product, 'categoryId' | 'variants'>,
  colorName: string,
  categories?: Pick<Category, 'id' | 'parentId'>[]
): boolean {
  const matching = getVariantsForColor(product, colorName, categories);
  return matching.some((v) => v.stock > 0);
}

export function findBestVariantForColor(
  product: Pick<Product, 'categoryId' | 'variants'>,
  colorName: string,
  preferred?: string | ProductVariant,
  categories?: Pick<Category, 'id' | 'parentId'>[]
): ProductVariant | undefined {
  const matching = getVariantsForColor(product, colorName, categories);
  if (matching.length === 0) return product.variants[0];
  const preferredSize = typeof preferred === 'string' ? preferred : preferred?.size;
  const preferredLabel = typeof preferred === 'string' ? preferred : preferred?.labelEn;
  if (preferredSize) {
    const exactSize = matching.find(
      (v) => v.size?.toLowerCase() === preferredSize.toLowerCase() && v.stock > 0
    );
    if (exactSize) return exactSize;
  }
  if (preferredLabel) {
    const exactLabel = matching.find(
      (v) => v.labelEn.toLowerCase() === preferredLabel.toLowerCase() && v.stock > 0
    );
    if (exactLabel) return exactLabel;
  }
  return matching.find((v) => v.stock > 0) || matching[0];
}

export function getTotalProductStock(product: Pick<Product, 'variants'>): number {
  return product.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
}

export function formatBDT(amount: number, lang: Language = 'bn'): string {
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return lang === 'bn' ? `৳ ${formatted}` : `BDT ${formatted}`;
}

export function maskSecretValue(secret: string | undefined): string {
  if (!secret || secret.length === 0) return '';
  if (secret.length <= 6) return '••••••';
  return `${secret.slice(0, 4)}••••${secret.slice(-2)}`;
}

export function isValidPublicHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (/^10\./.test(host) || /^192\.168\./.test(host)) return false;
    const match172 = /^172\.(\d+)\./.exec(host);
    if (match172) {
      const second = Number(match172[1]);
      if (second >= 16 && second <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSafeMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/') || url.startsWith('/uploads/')) return true;
  if (url.startsWith('data:image/') || url.startsWith('data:video/')) return true;
  return isValidPublicHttpUrl(url);
}

export const HIGH_RISK_AGENT_TOOLS = new Set([
  'delete_product',
  'update_payment_config',
  'update_order_status',
  'publish_major_cms',
  'modify_customer_data',
  'refund_order',
]);

export function isAgentToolAuthorized(
  permissions: Record<AgentPermissionKey, boolean>,
  requiredPermission: AgentPermissionKey
): boolean {
  if (permissions.full_approved_website_management) {
    return true;
  }
  if (requiredPermission === 'read_only') {
    return Boolean(
      permissions.read_only ||
        permissions.content_editing ||
        permissions.product_management ||
        permissions.inventory_management ||
        permissions.order_management ||
        permissions.cms_management
    );
  }
  return Boolean(permissions[requiredPermission]);
}
