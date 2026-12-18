import {
  isValidPublicHttpUrl,
  type Category,
  type Product,
  type PromoPage,
  type SiteCMSConfig,
  type TrackingConfig,
} from './commerce';

export type SeoRoute =
  | 'home'
  | 'shop'
  | 'collections'
  | 'category'
  | 'product'
  | 'wholesale'
  | 'track'
  | 'wishlist'
  | 'account'
  | 'admin'
  | 'about'
  | 'faq'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'shipping'
  | 'returns'
  | 'promo'
  | 'not_found';

export interface RouteSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType: 'website' | 'product';
  ogImage: string;
}

export interface ProductSeoIssue {
  productId: string;
  titleEn: string;
  titleBn: string;
  slug: string;
  issues: Array<
    'missing_seo_title' | 'missing_seo_description' | 'short_description' | 'missing_tags'
  >;
}

export interface CatalogSeoAuditResult {
  totalActiveProducts: number;
  passedProducts: number;
  scorePercent: number;
  missingSeoTitleCount: number;
  missingSeoDescriptionCount: number;
  shortDescriptionCount: number;
  missingTagsCount: number;
  productIssues: ProductSeoIssue[];
  siteChecks: Array<{
    id: string;
    label: string;
    passed: boolean;
    detail: string;
  }>;
}

import { parseHostnameList } from './domainConfig';

const NOINDEX_ROUTES = new Set<SeoRoute>(['admin', 'account', 'wishlist', 'not_found']);

function normalizeOrigin(origin: string): string {
  const raw = (origin || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function isPreviewOrStagingOrigin(
  origin: string,
  stagingHostnamesCsv?: string
): boolean {
  const clean = normalizeOrigin(origin);
  if (!clean) return false;
  try {
    const host = new URL(clean).hostname.toLowerCase();
    const customStagingHosts = parseHostnameList(stagingHostnamesCsv);
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.workers.dev') ||
      host.endsWith('.run.app') ||
      host.startsWith('staging.') ||
      host.startsWith('preview.') ||
      customStagingHosts.has(host)
    );
  } catch {
    return false;
  }
}

function normalizePathname(pathname: string): string {
  const raw = (pathname || '/').trim().split('?')[0].split('#')[0];
  if (!raw) return '/';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export function resolveAbsoluteAssetUrl(url: string | undefined, origin: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (isValidPublicHttpUrl(trimmed)) return trimmed;
  const cleanOrigin = normalizeOrigin(origin);
  if (!cleanOrigin) return trimmed;
  return trimmed.startsWith('/') ? `${cleanOrigin}${trimmed}` : `${cleanOrigin}/${trimmed}`;
}

export function buildRouteSeo(params: {
  route: SeoRoute;
  lang: 'bn' | 'en';
  origin: string;
  pathname: string;
  cms: SiteCMSConfig;
  activeProduct?: Product | null;
  activePromo?: PromoPage | null;
  activeCategory?: Category | null;
  stagingHostnames?: string;
}): RouteSeoMetadata {
  const {
    route,
    lang,
    origin,
    pathname,
    cms,
    activeProduct,
    activePromo,
    activeCategory,
    stagingHostnames,
  } = params;
  const cleanOrigin = normalizeOrigin(origin);
  const cleanPath = normalizePathname(pathname);
  const canonicalUrl = cleanOrigin ? `${cleanOrigin}${cleanPath}` : cleanPath;
  const isStagingOrigin = isPreviewOrStagingOrigin(cleanOrigin, stagingHostnames);
  const robots: 'index, follow' | 'noindex, nofollow' =
    isStagingOrigin || NOINDEX_ROUTES.has(route) ? 'noindex, nofollow' : 'index, follow';

  const brandName = cms.brandNameEn || 'DP Fashion';
  const defaultOgImage = resolveAbsoluteAssetUrl(
    cms.heroImageUrl || '/src/assets/images/dp_hero_editorial_1796980745036.jpg',
    cleanOrigin
  );

  if (activeProduct) {
    const rawProductTitle =
      activeProduct.seoTitle?.trim() ||
      (lang === 'bn' ? activeProduct.titleBn : activeProduct.titleEn);
    const title = rawProductTitle.toLowerCase().includes(brandName.toLowerCase())
      ? rawProductTitle
      : `${rawProductTitle} | ${brandName}`;
    const productDesc =
      activeProduct.seoDescription?.trim() ||
      (lang === 'bn'
        ? activeProduct.subtitleBn || activeProduct.descriptionBn
        : activeProduct.subtitleEn || activeProduct.descriptionEn
      ).slice(0, 160);

    return {
      title,
      description:
        productDesc ||
        `${activeProduct.titleEn} — Factory-direct Pakistani-inspired unstitched three-piece from ${brandName} in Bangladesh.`,
      canonicalUrl,
      robots: isStagingOrigin ? 'noindex, nofollow' : 'index, follow',
      ogType: 'product',
      ogImage: resolveAbsoluteAssetUrl(activeProduct.images[0], cleanOrigin) || defaultOgImage,
    };
  }

  if (route === 'promo' && activePromo) {
    const pTitle = lang === 'bn' ? activePromo.titleBn : activePromo.titleEn;
    const promoFullTitle = pTitle.toLowerCase().includes(brandName.toLowerCase())
      ? pTitle
      : `${pTitle} | ${brandName}`;
    const pDesc = (lang === 'bn' ? activePromo.subtitleBn : activePromo.subtitleEn).slice(0, 160);
    return {
      title: promoFullTitle,
      description: pDesc || `${pTitle} — Retail campaign offer at ${brandName}.`,
      canonicalUrl,
      robots: isStagingOrigin ? 'noindex, nofollow' : 'index, follow',
      ogType: 'website',
      ogImage: resolveAbsoluteAssetUrl(activePromo.heroImageUrl, cleanOrigin) || defaultOgImage,
    };
  }

  if ((route === 'category' || route === 'shop' || route === 'collections') && activeCategory) {
    const catName = lang === 'bn' ? activeCategory.nameBn : activeCategory.nameEn;
    const catDesc = (
      lang === 'bn' ? activeCategory.descriptionBn : activeCategory.descriptionEn
    ).trim();
    return {
      title: `${catName} | ${brandName}`,
      description:
        catDesc ||
        (lang === 'bn'
          ? `${brandName}-এর ${activeCategory.nameBn} কালেকশন দেখুন ও রিটেল অর্ডার করুন।`
          : `Shop curated ${activeCategory.nameEn} unstitched three-piece sets from ${brandName} with nationwide delivery in Bangladesh.`),
      canonicalUrl,
      robots: isStagingOrigin ? 'noindex, nofollow' : 'index, follow',
      ogType: 'website',
      ogImage: resolveAbsoluteAssetUrl(activeCategory.imageUrl, cleanOrigin) || defaultOgImage,
    };
  }

  const routeMetaMap: Record<
    Exclude<SeoRoute, 'product' | 'promo' | 'category'>,
    { title: string; description: string }
  > = {
    home: {
      title: `${brandName} — ${lang === 'bn' ? cms.taglineBn : cms.taglineEn}`,
      description:
        lang === 'bn'
          ? `${brandName} — নিজস্ব কারখানায় তৈরি জর্জেট, সুইস লন ও কটন আনস্টিচড থ্রি-পিস রিটেল কালেকশন।`
          : `${brandName} — Manufacturer-direct Pakistani-inspired Unstitched Three Piece collections in Georgette, Swiss Lawn, and Cotton across Bangladesh.`,
    },
    shop: {
      title: `${lang === 'bn' ? 'সকল থ্রি-পিস সংগ্রহ' : 'Shop Three Piece'} | ${brandName}`,
      description:
        lang === 'bn'
          ? `${brandName}-এর জর্জেট, লন ও কটন আনস্টিচড থ্রি-পিস কালেকশন ব্রাউজ করুন।`
          : `Explore Georgette, Swiss Lawn, and Cotton unstitched three-piece ensembles curated by ${brandName}.`,
    },
    collections: {
      title: `${lang === 'bn' ? 'কালেকশনসমূহ' : 'Collections'} | ${brandName}`,
      description:
        lang === 'bn'
          ? `${brandName}-এর সিগনেচার থ্রি-পিস কালেকশন, ফ্যাব্রিক ও কারুকাজ অনুযায়ী দেখুন।`
          : `Discover signature Three Piece collections crafted in ${brandName}'s Bangladesh textile facility.`,
    },
    wholesale: {
      title: `${lang === 'bn' ? 'হোলসেল ও কারখানা অনুসন্ধান' : 'Factory & Wholesale Inquiries'} | ${brandName}`,
      description:
        lang === 'bn'
          ? `শো-রুম, বুটিক ও পাইকারি ক্রেতাদের জন্য ${brandName} নিজস্ব কারখানা থেকে সরাসরি হোলসেল যোগাযোগ।`
          : `Direct wholesale & showroom manufacturing inquiries with ${brandName} (New Digital Point), Bangladesh.`,
    },
    track: {
      title: `${lang === 'bn' ? 'অর্ডার ট্র্যাকিং' : 'Track Order'} | ${brandName}`,
      description:
        lang === 'bn'
          ? `আপনার ${brandName} রিটেল অর্ডারের বর্তমান অবস্থা যাচাই করুন।`
          : `Track your ${brandName} order status with your order number and checkout phone.`,
    },
    wishlist: {
      title: `${lang === 'bn' ? 'পছন্দের তালিকা' : 'Wishlist'} | ${brandName}`,
      description: `Saved items in your ${brandName} wishlist.`,
    },
    account: {
      title: `${lang === 'bn' ? 'কাস্টমার অ্যাকাউন্ট' : 'Customer Account'} | ${brandName}`,
      description: `Manage retail orders and delivery details on ${brandName}.`,
    },
    admin: {
      title: `Admin Console | ${brandName}`,
      description: `${brandName} internal store administration console.`,
    },
    about: {
      title: `${lang === 'bn' ? 'আমাদের সম্পর্কে' : 'About Our Factory'} | ${brandName}`,
      description:
        lang === 'bn'
          ? `${brandName}-এর নিজস্ব গার্মেন্টস কারখানা, বুনন ও এমব্রয়ডারি গল্প জানুন।`
          : `Learn about ${brandName}'s Bangladesh garment facility, embroidery craft, and factory-direct retail philosophy.`,
    },
    faq: {
      title: `${lang === 'bn' ? 'সাধারণ জিজ্ঞাসা' : 'FAQ'} | ${brandName}`,
      description:
        lang === 'bn'
          ? 'কাপড়ের মাপ, ডেলিভারি, পেমেন্ট ও হোলসেল যোগাযোগ সম্পর্কে সাধারণ প্রশ্নের উত্তর।'
          : `Answers to common questions about fabric yardage, retail delivery, payments, and wholesale contact at ${brandName}.`,
    },
    contact: {
      title: `${lang === 'bn' ? 'যোগাযোগ' : 'Contact Us'} | ${brandName}`,
      description:
        lang === 'bn'
          ? `${brandName} রিটেল ও হোলসেল ডেস্কের সাথে যোগাযোগ করুন।`
          : `Get in touch with ${brandName} retail support or factory wholesale desk in Dhaka, Bangladesh.`,
    },
    shipping: {
      title: `${lang === 'bn' ? 'ডেলিভারি ও এক্সচেঞ্জ' : 'Shipping & Returns'} | ${brandName}`,
      description: `Delivery coverage across Bangladesh and 3-day exchange policy at ${brandName}.`,
    },
    returns: {
      title: `${lang === 'bn' ? 'রিটার্ন ও এক্সচেঞ্জ নীতি' : 'Returns & Exchange Policy'} | ${brandName}`,
      description: `3-day uncut exchange and return policy details at ${brandName}.`,
    },
    privacy: {
      title: `${lang === 'bn' ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'} | ${brandName}`,
      description: `Privacy and data protection policy for ${brandName}.`,
    },
    terms: {
      title: `${lang === 'bn' ? 'শর্তাবলী' : 'Terms & Conditions'} | ${brandName}`,
      description: `Retail terms and wholesale inquiry guidelines at ${brandName}.`,
    },
    not_found: {
      title: `404 Not Found | ${brandName}`,
      description: `The requested page could not be found on ${brandName}.`,
    },
  };

  const entry =
    routeMetaMap[
      route === 'product' || route === 'promo' || route === 'category' ? 'shop' : route
    ];
  return {
    title: entry.title,
    description: entry.description,
    canonicalUrl,
    robots,
    ogType: 'website',
    ogImage: defaultOgImage,
  };
}

export function buildJsonLdGraphs(params: {
  origin: string;
  cms: SiteCMSConfig;
  categories: Category[];
  activeProduct?: Product | null;
  activeCategory?: Category | null;
  route: SeoRoute;
}): Record<string, unknown>[] {
  const cleanOrigin = normalizeOrigin(params.origin);
  const brandName = params.cms.brandNameEn || 'DP Fashion';
  const sameAs = [
    params.cms.socialLinks?.facebookUrl,
    params.cms.socialLinks?.instagramUrl,
  ].filter((u): u is string => Boolean(u && isValidPublicHttpUrl(u)));

  const graphs: Record<string, unknown>[] = [];

  if (cleanOrigin) {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: brandName,
      url: cleanOrigin,
      ...(params.cms.logoImageUrl
        ? { logo: resolveAbsoluteAssetUrl(params.cms.logoImageUrl, cleanOrigin) }
        : {}),
      ...(params.cms.pages?.contactEmail ? { email: params.cms.pages.contactEmail } : {}),
      ...(params.cms.pages?.contactPhone ? { telephone: params.cms.pages.contactPhone } : {}),
      ...(sameAs.length > 0 ? { sameAs } : {}),
    });

    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: brandName,
      url: cleanOrigin,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${cleanOrigin}/shop?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
  }

  if (params.activeProduct) {
    const p = params.activeProduct;
    const totalStock = p.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
    const cat = params.categories.find((c) => c.id === p.categoryId);
    const productUrl = cleanOrigin ? `${cleanOrigin}/product/${p.slug}` : `/product/${p.slug}`;

    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.titleEn,
      description: p.seoDescription || p.descriptionEn || p.subtitleEn,
      sku: p.sku,
      image: p.images.map((img) => resolveAbsoluteAssetUrl(img, cleanOrigin)).filter(Boolean),
      brand: {
        '@type': 'Brand',
        name: brandName,
      },
      ...(cat ? { category: cat.nameEn } : {}),
      offers: {
        '@type': 'Offer',
        priceCurrency: 'BDT',
        price: p.priceBDT,
        availability:
          totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: productUrl,
      },
    });

    if (cleanOrigin) {
      graphs.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: cleanOrigin,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: cat ? cat.nameEn : 'Shop',
            item: `${cleanOrigin}/shop`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: p.titleEn,
            item: productUrl,
          },
        ],
      });
    }
  } else if (params.activeCategory && cleanOrigin) {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: params.activeCategory.nameEn,
      description: params.activeCategory.descriptionEn || undefined,
      url: `${cleanOrigin}/category/${encodeURIComponent(params.activeCategory.slug)}`,
    });
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: cleanOrigin },
        { '@type': 'ListItem', position: 2, name: 'Shop', item: `${cleanOrigin}/shop` },
        {
          '@type': 'ListItem',
          position: 3,
          name: params.activeCategory.nameEn,
          item: `${cleanOrigin}/category/${encodeURIComponent(params.activeCategory.slug)}`,
        },
      ],
    });
  } else if (params.route === 'faq') {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What are the retail delivery charges across Bangladesh?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: `Inside Dhaka delivery is BDT ${params.cms.dhakaDeliveryFee} and outside Dhaka is BDT ${params.cms.outsideDhakaDeliveryFee}. Orders over BDT ${params.cms.freeShippingThreshold} qualify for complimentary shipping.`,
          },
        },
        {
          '@type': 'Question',
          name: 'What is the exchange policy?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Uncut, unwashed unstitched items with original tags may be exchanged within 3 days of delivery.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can wholesale buyers request bulk factory quotes?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. This storefront handles retail checkout only; boutique owners and wholesale buyers can submit an inquiry on the Wholesale page or contact our factory desk via WhatsApp.',
          },
        },
      ],
    });
  }

  return graphs;
}

export function buildRobotsTxt(origin?: string, stagingHostnamesCsv?: string): string {
  const cleanOrigin = origin ? normalizeOrigin(origin) : '';
  if (cleanOrigin && isPreviewOrStagingOrigin(cleanOrigin, stagingHostnamesCsv)) {
    return 'User-agent: *\nDisallow: /\n';
  }
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /wishlist',
    'Disallow: /api/',
  ];
  if (cleanOrigin) {
    lines.push(`Sitemap: ${cleanOrigin}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildXmlSitemap(params: {
  origin: string;
  categories?: Array<{ slug: string; isActive?: boolean }>;
  products: Array<{ slug: string; isActive?: boolean; updatedAt?: string; createdAt?: string }>;
  promoPages: Array<{ slug: string; isPublished?: boolean }>;
}): string {
  const cleanOrigin = normalizeOrigin(params.origin);
  if (!cleanOrigin) return '';

  const staticPaths = [
    { path: '/', priority: '1.0', changefreq: 'daily' },
    { path: '/shop', priority: '0.9', changefreq: 'daily' },
    { path: '/collections', priority: '0.85', changefreq: 'weekly' },
    { path: '/wholesale', priority: '0.8', changefreq: 'monthly' },
    { path: '/track', priority: '0.6', changefreq: 'weekly' },
    { path: '/about', priority: '0.5', changefreq: 'monthly' },
    { path: '/faq', priority: '0.5', changefreq: 'monthly' },
    { path: '/contact', priority: '0.5', changefreq: 'monthly' },
    { path: '/shipping', priority: '0.5', changefreq: 'monthly' },
    { path: '/returns', priority: '0.5', changefreq: 'monthly' },
    { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
    { path: '/terms', priority: '0.3', changefreq: 'yearly' },
  ];

  const entries: string[] = [];
  for (const item of staticPaths) {
    entries.push(
      `  <url>\n    <loc>${escapeXml(`${cleanOrigin}${item.path}`)}</loc>\n    <changefreq>${item.changefreq}</changefreq>\n    <priority>${item.priority}</priority>\n  </url>`
    );
  }

  if (Array.isArray(params.categories)) {
    for (const category of params.categories) {
      if (category.isActive === false || !category.slug) continue;
      const loc = `${cleanOrigin}/category/${encodeURIComponent(category.slug)}`;
      entries.push(
        `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.85</priority>\n  </url>`
      );
    }
  }

  for (const product of params.products) {
    if (product.isActive === false || !product.slug) continue;
    const loc = `${cleanOrigin}/product/${encodeURIComponent(product.slug)}`;
    const lastmodRaw = product.updatedAt || product.createdAt;
    const lastmod =
      lastmodRaw && !Number.isNaN(Date.parse(lastmodRaw))
        ? `\n    <lastmod>${new Date(lastmodRaw).toISOString().slice(0, 10)}</lastmod>`
        : '';
    entries.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod}\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`
    );
  }

  for (const promo of params.promoPages) {
    if (promo.isPublished === false || !promo.slug) continue;
    const loc = `${cleanOrigin}/promo/${encodeURIComponent(promo.slug)}`;
    entries.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

export function auditCatalogSeo(params: {
  products: Product[];
  categories: Category[];
  cms: SiteCMSConfig;
  tracking: TrackingConfig;
}): CatalogSeoAuditResult {
  const activeProducts = params.products.filter((p) => p.isActive !== false);
  let missingSeoTitleCount = 0;
  let missingSeoDescriptionCount = 0;
  let shortDescriptionCount = 0;
  let missingTagsCount = 0;
  let passedProducts = 0;
  const productIssues: ProductSeoIssue[] = [];

  for (const prod of activeProducts) {
    const issues: ProductSeoIssue['issues'] = [];
    if (!prod.seoTitle || !prod.seoTitle.trim()) {
      issues.push('missing_seo_title');
      missingSeoTitleCount += 1;
    }
    if (!prod.seoDescription || !prod.seoDescription.trim()) {
      issues.push('missing_seo_description');
      missingSeoDescriptionCount += 1;
    }
    if ((prod.descriptionEn || '').trim().length < 24) {
      issues.push('short_description');
      shortDescriptionCount += 1;
    }
    if (!Array.isArray(prod.tags) || prod.tags.length === 0) {
      issues.push('missing_tags');
      missingTagsCount += 1;
    }
    if (issues.length === 0) {
      passedProducts += 1;
    } else {
      productIssues.push({
        productId: prod.id,
        titleEn: prod.titleEn,
        titleBn: prod.titleBn,
        slug: prod.slug,
        issues,
      });
    }
  }

  const scorePercent =
    activeProducts.length > 0 ? Math.round((passedProducts / activeProducts.length) * 100) : 100;

  const siteChecks = [
    {
      id: 'brand_tagline',
      label: 'Brand Tagline Configured',
      passed: Boolean(params.cms.taglineEn?.trim() && params.cms.taglineBn?.trim()),
      detail: 'Bilingual brand taglines supply dynamic default meta descriptions.',
    },
    {
      id: 'active_categories',
      label: 'Active Product Categories',
      passed: params.categories.some((c) => c.isActive !== false),
      detail: `${params.categories.filter((c) => c.isActive !== false).length} active categories indexed.`,
    },
    {
      id: 'search_console',
      label: 'Google Search Console Token',
      passed: Boolean(params.tracking.googleSiteVerification?.trim()),
      detail: params.tracking.googleSiteVerification?.trim()
        ? 'Site verification meta tag is active.'
        : 'Optional — paste your Search Console verification token when ready.',
    },
    {
      id: 'analytics_tracking',
      label: 'Analytics / Tag Tracking IDs',
      passed: Boolean(
        params.tracking.ga4MeasurementId?.trim() ||
          params.tracking.gtmContainerId?.trim() ||
          params.tracking.metaPixelId?.trim()
      ),
      detail: 'Tracks storefront visits, search queries, and conversion funnel events.',
    },
  ];

  return {
    totalActiveProducts: activeProducts.length,
    passedProducts,
    scorePercent,
    missingSeoTitleCount,
    missingSeoDescriptionCount,
    shortDescriptionCount,
    missingTagsCount,
    productIssues,
    siteChecks,
  };
}
