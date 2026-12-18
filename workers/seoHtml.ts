import { DEFAULT_CATEGORIES, DEFAULT_CMS, DEFAULT_PRODUCTS, DEFAULT_PROMO_PAGES, DEFAULT_TRACKING } from '../src/lib/defaultSeed';
import { buildJsonLdGraphs, buildRouteSeo, type SeoRoute } from '../src/lib/seo';
import type { Category, Product, PromoPage, SiteCMSConfig, TrackingConfig } from '../src/lib/commerce';
import {
  hasSupabaseServiceRole,
  isMockFallbackAllowed,
  resolveRequestMockHostname,
  supabaseRestGetOne,
  supabaseRestSelect,
  type WorkerEnv,
} from './supabaseAuth';

interface StorefrontSeoSnapshot {
  cms: SiteCMSConfig;
  tracking: TrackingConfig;
  categories: Category[];
  products: Product[];
  promoPages: PromoPage[];
}

function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonLdSerialize(graphs: Record<string, unknown>[]): string {
  const payload = graphs.length === 1 ? graphs[0] : graphs;
  // Neutralize closing script tag breakout sequences
  return JSON.stringify(payload).replace(/</g, '\\u003c');
}

function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id || ''),
    categoryId: String(row.category_id || ''),
    subcategoryId: typeof row.subcategory_id === 'string' ? row.subcategory_id : undefined,
    slug: String(row.slug || ''),
    titleBn: String(row.title_bn || ''),
    titleEn: String(row.title_en || ''),
    subtitleBn: String(row.subtitle_bn || ''),
    subtitleEn: String(row.subtitle_en || ''),
    descriptionBn: String(row.description_bn || ''),
    descriptionEn: String(row.description_en || ''),
    sku: String(row.sku || ''),
    priceBDT: Number(row.price_bdt || 0),
    images: Array.isArray(row.images) ? (row.images as string[]) : [],
    variants: Array.isArray(row.variants) ? (row.variants as Product['variants']) : [],
    featured: row.featured !== false,
    isActive: row.is_active !== false,
    seoTitle: typeof row.seo_title === 'string' ? row.seo_title : undefined,
    seoDescription: typeof row.seo_description === 'string' ? row.seo_description : undefined,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : undefined,
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}

function mapCategory(row: Record<string, unknown>): Category {
  return {
    id: String(row.id || ''),
    slug: String(row.slug || ''),
    parentId: typeof row.parent_id === 'string' ? row.parent_id : null,
    level: typeof row.level === 'number' ? row.level : 0,
    nameBn: String(row.name_bn || ''),
    nameEn: String(row.name_en || ''),
    descriptionBn: String(row.description_bn || ''),
    descriptionEn: String(row.description_en || ''),
    imageUrl: String(row.image_url || ''),
    sortOrder: Number(row.sort_order || 10),
    isActive: row.is_active !== false,
    isCore: Boolean(row.is_core),
  };
}

function mapPromo(row: Record<string, unknown>): PromoPage {
  return {
    id: String(row.id || ''),
    slug: String(row.slug || ''),
    titleBn: String(row.title_bn || ''),
    titleEn: String(row.title_en || ''),
    eyebrowBn: String(row.eyebrow_bn || ''),
    eyebrowEn: String(row.eyebrow_en || ''),
    subtitleBn: String(row.subtitle_bn || ''),
    subtitleEn: String(row.subtitle_en || ''),
    productId: String(row.product_id || ''),
    offerPriceBDT: Number(row.offer_price_bdt || 0),
    benefitsBn: Array.isArray(row.benefits_bn) ? (row.benefits_bn as string[]) : [],
    benefitsEn: Array.isArray(row.benefits_en) ? (row.benefits_en as string[]) : [],
    heroImageUrl: String(row.hero_image_url || ''),
    promoVideoCaptionBn: String(row.promo_video_caption_bn || ''),
    promoVideoCaptionEn: String(row.promo_video_caption_en || ''),
    isPublished: row.is_published !== false,
  };
}

export async function loadSeoSnapshot(
  env: WorkerEnv,
  requestHost?: string
): Promise<StorefrontSeoSnapshot> {
  if (env.SUPABASE_URL && (env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || hasSupabaseServiceRole(env))) {
    const [catRows, prodRows, promoRows, pubRow] = await Promise.all([
      supabaseRestSelect('categories', 'select=*&is_active=eq.true&order=sort_order.asc&limit=100', env).catch(() => []),
      supabaseRestSelect('products', 'select=*&is_active=eq.true&limit=250', env).catch(() => []),
      supabaseRestSelect('promo_pages', 'select=*&is_published=eq.true&limit=50', env).catch(() => []),
      supabaseRestGetOne('site_settings', 'key=eq.public', env).catch(() => null),
    ]);

    const pubVal = (pubRow?.value as Record<string, unknown> | undefined) || {};
    const cms = (pubVal.cms as SiteCMSConfig | undefined) || DEFAULT_CMS;
    const tracking = (pubVal.tracking as TrackingConfig | undefined) || DEFAULT_TRACKING;

    if (catRows.length > 0 || prodRows.length > 0 || pubRow) {
      return {
        cms,
        tracking,
        categories: catRows.length > 0 ? catRows.map(mapCategory) : DEFAULT_CATEGORIES,
        products: prodRows.length > 0 ? prodRows.map(mapProduct) : [],
        promoPages: promoRows.map(mapPromo),
      };
    }
  }

  if (isMockFallbackAllowed(env, requestHost)) {
    return {
      cms: DEFAULT_CMS,
      tracking: DEFAULT_TRACKING,
      categories: DEFAULT_CATEGORIES,
      products: DEFAULT_PRODUCTS,
      promoPages: DEFAULT_PROMO_PAGES,
    };
  }

  return {
    cms: DEFAULT_CMS,
    tracking: DEFAULT_TRACKING,
    categories: [],
    products: [],
    promoPages: [],
  };
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function resolvePathToSeoContext(
  pathname: string,
  snap: StorefrontSeoSnapshot
): {
  route: SeoRoute;
  statusCode: 200 | 404;
  activeProduct?: Product | null;
  activePromo?: PromoPage | null;
  activeCategory?: Category | null;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean.startsWith('/product/')) {
    const slug = safeDecodeURIComponent(clean.slice('/product/'.length));
    if (!slug) {
      return { route: 'not_found', statusCode: 404 };
    }
    const found = snap.products.find((p) => p.slug === slug && p.isActive !== false);
    if (!found) {
      return { route: 'not_found', statusCode: 404 };
    }
    return { route: 'product', statusCode: 200, activeProduct: found };
  }

  if (clean.startsWith('/category/')) {
    const slug = safeDecodeURIComponent(clean.slice('/category/'.length));
    if (!slug) {
      return { route: 'not_found', statusCode: 404 };
    }
    const foundCat = snap.categories.find((c) => c.slug === slug && c.isActive !== false);
    if (!foundCat) {
      return { route: 'not_found', statusCode: 404 };
    }
    return { route: 'category', statusCode: 200, activeCategory: foundCat };
  }

  if (clean === '/promo' || clean.startsWith('/promo/')) {
    if (clean === '/promo') {
      return { route: 'promo', statusCode: 200, activePromo: snap.promoPages[0] || null };
    }
    const slug = safeDecodeURIComponent(clean.slice('/promo/'.length));
    if (!slug) {
      return { route: 'not_found', statusCode: 404 };
    }
    const foundPromo = snap.promoPages.find((p) => p.slug === slug && p.isPublished !== false);
    if (!foundPromo) {
      return { route: 'not_found', statusCode: 404 };
    }
    return { route: 'promo', statusCode: 200, activePromo: foundPromo };
  }

  if (clean === '/admin/login' || clean === '/admin') {
    return { route: 'admin', statusCode: 200 };
  }

  const exactMap: Record<string, SeoRoute> = {
    '/': 'home',
    '/shop': 'shop',
    '/collections': 'collections',
    '/wholesale': 'wholesale',
    '/wishlist': 'wishlist',
    '/track': 'track',
    '/about': 'about',
    '/faq': 'faq',
    '/contact': 'contact',
    '/shipping': 'shipping',
    '/returns': 'returns',
    '/privacy': 'privacy',
    '/terms': 'terms',
    '/account': 'account',
  };

  const matched = exactMap[clean];
  if (matched) {
    return { route: matched, statusCode: 200 };
  }

  return { route: 'not_found', statusCode: 404 };
}

export function injectSeoIntoHtml(params: {
  templateHtml: string;
  origin: string;
  pathname: string;
  snap: StorefrontSeoSnapshot;
  lang?: 'bn' | 'en';
  stagingHostnames?: string;
}): { html: string; statusCode: 200 | 404 } {
  const ctx = resolvePathToSeoContext(params.pathname, params.snap);
  const seo = buildRouteSeo({
    route: ctx.route,
    lang: params.lang || 'en',
    origin: params.origin,
    pathname: params.pathname,
    cms: params.snap.cms,
    activeProduct: ctx.activeProduct,
    activePromo: ctx.activePromo,
    activeCategory: ctx.activeCategory,
    stagingHostnames: params.stagingHostnames,
  });

  const graphs = buildJsonLdGraphs({
    origin: params.origin,
    cms: params.snap.cms,
    categories: params.snap.categories,
    activeProduct: ctx.activeProduct,
    activeCategory: ctx.activeCategory,
    route: ctx.route,
  });

  let html = params.templateHtml;

  const hasTitle = /<title>[\s\S]*?<\/title>/i.test(html);
  const hasDesc = /<meta\s+name="description"[\s\S]*?>/i.test(html);
  const hasRobots = /<meta\s+name="robots"[\s\S]*?>/i.test(html);

  // Replace existing title and meta tags safely
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(seo.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?>/i,
    `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="robots"[\s\S]*?>/i,
    `<meta name="robots" content="${escapeHtmlAttr(seo.robots)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(seo.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(seo.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:type"[\s\S]*?>/i,
    `<meta property="og:type" content="${escapeHtmlAttr(seo.ogType)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"[\s\S]*?>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"[\s\S]*?>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(seo.description)}" />`
  );

  // Clean previous dynamic head tags if running on cached HTML
  html = html.replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  html = html.replace(/<meta\s+property="og:url"[^>]*>\s*/gi, '');
  html = html.replace(/<meta\s+property="og:image"[^>]*>\s*/gi, '');
  html = html.replace(/<meta\s+name="twitter:image"[^>]*>\s*/gi, '');
  html = html.replace(/<meta\s+name="google-site-verification"[^>]*>\s*/gi, '');
  html = html.replace(/<script[^>]*id="dp-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const injectedHeadParts = [
    !hasTitle ? `<title>${escapeHtmlText(seo.title)}</title>` : '',
    !hasDesc ? `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />` : '',
    !hasRobots ? `<meta name="robots" content="${escapeHtmlAttr(seo.robots)}" />` : '',
    `<link rel="canonical" href="${escapeHtmlAttr(seo.canonicalUrl)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(seo.canonicalUrl)}" />`,
    seo.ogImage ? `<meta property="og:image" content="${escapeHtmlAttr(seo.ogImage)}" />` : '',
    seo.ogImage ? `<meta name="twitter:image" content="${escapeHtmlAttr(seo.ogImage)}" />` : '',
    params.snap.tracking.googleSiteVerification
      ? `<meta name="google-site-verification" content="${escapeHtmlAttr(params.snap.tracking.googleSiteVerification)}" />`
      : '',
    `<script id="dp-jsonld" type="application/ld+json">${safeJsonLdSerialize(graphs)}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');

  html = html.replace('</head>', `    ${injectedHeadParts}\n  </head>`);
  return { html, statusCode: ctx.statusCode };
}

export async function renderDynamicSeoHtml(params: {
  request: Request;
  templateHtml: string;
  env: WorkerEnv;
}): Promise<{ html: string; statusCode: 200 | 404 }> {
  const url = new URL(params.request.url);
  const reqHost = resolveRequestMockHostname(params.request, params.env);
  const snap = await loadSeoSnapshot(params.env, reqHost);
  const stagingHostnames = [params.env.STAGING_HOSTNAMES, params.env.APPROVED_PREVIEW_HOSTS]
    .filter(Boolean)
    .join(',');
  return injectSeoIntoHtml({
    templateHtml: params.templateHtml,
    origin: url.origin,
    pathname: url.pathname,
    snap,
    stagingHostnames,
  });
}
