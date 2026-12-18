import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CATEGORIES, DEFAULT_CMS, DEFAULT_PRODUCTS, DEFAULT_PROMO_PAGES, DEFAULT_TRACKING } from './defaultSeed';
import {
  auditCatalogSeo,
  buildJsonLdGraphs,
  buildRobotsTxt,
  buildRouteSeo,
  buildXmlSitemap,
} from './seo';

test('buildRouteSeo generates canonical, product ogType, and noindex for private/404 routes', () => {
  const prod = DEFAULT_PRODUCTS[0];
  const productSeo = buildRouteSeo({
    route: 'product',
    lang: 'en',
    origin: 'https://shop.dpstudio.example',
    pathname: `/product/${prod.slug}`,
    cms: DEFAULT_CMS,
    activeProduct: prod,
  });
  assert.equal(productSeo.robots, 'index, follow');
  assert.equal(productSeo.ogType, 'product');
  assert.equal(productSeo.canonicalUrl, `https://shop.dpstudio.example/product/${prod.slug}`);
  assert.ok(productSeo.title.includes('DP Fashion'));
  assert.equal(
    productSeo.title.match(/DP Fashion/gi)?.length,
    1,
    'brand suffix should not be duplicated when seoTitle already includes it'
  );

  const wholesaleSeo = buildRouteSeo({
    route: 'wholesale',
    lang: 'en',
    origin: 'https://shop.dpstudio.example',
    pathname: '/wholesale',
    cms: DEFAULT_CMS,
  });
  assert.equal(wholesaleSeo.robots, 'index, follow');
  assert.ok(wholesaleSeo.title.includes('Wholesale'));

  const localSitemap = buildXmlSitemap({
    origin: 'http://localhost:3000',
    products: DEFAULT_PRODUCTS.slice(0, 1),
    promoPages: [],
  });
  assert.ok(localSitemap.includes('<urlset'));
  assert.ok(localSitemap.includes('http://localhost:3000/product/'));
  assert.ok(localSitemap.includes('http://localhost:3000/wholesale'));

  const unsafeSitemap = buildXmlSitemap({
    origin: 'http://169.254.169.254',
    products: DEFAULT_PRODUCTS.slice(0, 1),
    promoPages: [],
  });
  assert.equal(unsafeSitemap, '');

  const notFoundSeo = buildRouteSeo({
    route: 'not_found',
    lang: 'en',
    origin: 'https://shop.dpstudio.example',
    pathname: '/missing-page',
    cms: DEFAULT_CMS,
  });
  assert.equal(notFoundSeo.robots, 'noindex, nofollow');

  const adminSeo = buildRouteSeo({
    route: 'admin',
    lang: 'en',
    origin: 'https://shop.dpstudio.example',
    pathname: '/admin',
    cms: DEFAULT_CMS,
  });
  assert.equal(adminSeo.robots, 'noindex, nofollow');
});

test('buildJsonLdGraphs emits Organization, WebSite, Product, BreadcrumbList, and FAQPage schemas', () => {
  const prod = DEFAULT_PRODUCTS[0];
  const productGraphs = buildJsonLdGraphs({
    origin: 'https://shop.dpstudio.example',
    cms: DEFAULT_CMS,
    categories: DEFAULT_CATEGORIES,
    activeProduct: prod,
    route: 'product',
  });
  const types = productGraphs.map((g) => g['@type']);
  assert.ok(types.includes('Organization'));
  assert.ok(types.includes('WebSite'));
  assert.ok(types.includes('Product'));
  assert.ok(types.includes('BreadcrumbList'));

  const org = productGraphs.find((g) => g['@type'] === 'Organization') as Record<string, unknown>;
  assert.equal(org.name, 'DP Fashion');
  assert.equal(org.url, 'https://shop.dpstudio.example');

  const faqGraphs = buildJsonLdGraphs({
    origin: 'https://shop.dpstudio.example',
    cms: DEFAULT_CMS,
    categories: DEFAULT_CATEGORIES,
    route: 'faq',
  });
  assert.ok(faqGraphs.some((g) => g['@type'] === 'FAQPage'));
});

test('buildRobotsTxt and buildXmlSitemap include active catalog and omit admin/private routes', () => {
  const robots = buildRobotsTxt('https://shop.dpstudio.example');
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Sitemap: https://shop.dpstudio.example/sitemap.xml'));

  const xml = buildXmlSitemap({
    origin: 'https://shop.dpstudio.example',
    products: [
      ...DEFAULT_PRODUCTS,
      { slug: 'hidden-draft', isActive: false },
    ],
    promoPages: DEFAULT_PROMO_PAGES,
  });
  assert.ok(xml.includes('https://shop.dpstudio.example/shop'));
  assert.ok(xml.includes('https://shop.dpstudio.example/wholesale'));
  assert.ok(xml.includes(`https://shop.dpstudio.example/product/${encodeURIComponent(DEFAULT_PRODUCTS[0].slug)}`));
  assert.ok(!xml.includes('hidden-draft'));
  assert.ok(!xml.includes('/admin'));
});

test('auditCatalogSeo flags missing product SEO metadata and computes readiness score', () => {
  const cleanResult = auditCatalogSeo({
    products: [
      {
        ...DEFAULT_PRODUCTS[0],
        seoTitle: 'Noor-e-Zar Georgette Three Piece',
        seoDescription: 'Factory-direct embroidered georgette three-piece from DP Fashion Bangladesh.',
        descriptionEn: 'Hand-finished unstitched three-piece ensemble with gold embroidery.',
        tags: ['three-piece', 'georgette'],
      },
    ],
    categories: DEFAULT_CATEGORIES,
    cms: DEFAULT_CMS,
    tracking: DEFAULT_TRACKING,
  });
  assert.equal(cleanResult.scorePercent, 100);
  assert.equal(cleanResult.productIssues.length, 0);

  const gapResult = auditCatalogSeo({
    products: [
      {
        ...DEFAULT_PRODUCTS[0],
        seoTitle: '',
        seoDescription: '',
        descriptionEn: 'Too short',
        tags: [],
      },
    ],
    categories: DEFAULT_CATEGORIES,
    cms: DEFAULT_CMS,
    tracking: DEFAULT_TRACKING,
  });
  assert.equal(gapResult.scorePercent, 0);
  assert.equal(gapResult.missingSeoTitleCount, 1);
  assert.equal(gapResult.missingSeoDescriptionCount, 1);
  assert.equal(gapResult.shortDescriptionCount, 1);
  assert.equal(gapResult.missingTagsCount, 1);
});

test('buildRouteSeo, buildJsonLdGraphs, and buildXmlSitemap support /category/:slug and /returns routes', () => {
  const topCat = DEFAULT_CATEGORIES.find((c) => c.slug === 'georgette-festive')!;
  const catSeo = buildRouteSeo({
    route: 'category',
    lang: 'en',
    origin: 'https://shop.dpstudio.example',
    pathname: `/category/${topCat.slug}`,
    cms: DEFAULT_CMS,
    activeCategory: topCat,
  });
  assert.equal(catSeo.robots, 'index, follow');
  assert.ok(catSeo.title.includes('Georgette & Festive Wear'));
  assert.equal(catSeo.canonicalUrl, `https://shop.dpstudio.example/category/${topCat.slug}`);

  const catGraphs = buildJsonLdGraphs({
    origin: 'https://shop.dpstudio.example',
    cms: DEFAULT_CMS,
    categories: DEFAULT_CATEGORIES,
    activeCategory: topCat,
    route: 'category',
  });
  assert.ok(catGraphs.some((g) => g['@type'] === 'CollectionPage'));
  assert.ok(catGraphs.some((g) => g['@type'] === 'BreadcrumbList'));

  const returnsSeo = buildRouteSeo({
    route: 'returns',
    lang: 'en',
    origin: 'https://shop.dpstudio.example',
    pathname: '/returns',
    cms: DEFAULT_CMS,
  });
  assert.equal(returnsSeo.robots, 'index, follow');
  assert.ok(returnsSeo.title.toLowerCase().includes('return'));

  const sitemapWithCategories = buildXmlSitemap({
    origin: 'https://shop.dpstudio.example',
    categories: DEFAULT_CATEGORIES,
    products: DEFAULT_PRODUCTS.slice(0, 1),
    promoPages: [],
  });
  assert.ok(
    sitemapWithCategories.includes(`https://shop.dpstudio.example/category/${encodeURIComponent(topCat.slug)}`)
  );
});
