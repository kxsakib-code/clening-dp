// TODO: REMOVE BEFORE PRODUCTION
// Deterministic mock AI responses for Agent A (Admin CMS) and Agent B (Storefront Concierge)
// used in local development / AI Studio preview when GEMINI_API_KEY or live Supabase is absent.

import { DEFAULT_CATEGORIES, DEFAULT_CMS, DEFAULT_PRODUCTS } from '../src/lib/defaultSeed';
import { isMockFallbackAllowed, type WorkerEnv } from './supabaseAuth';

export function assertWorkerMockFallbackAllowed(
  guardCtx?: { env: WorkerEnv; requestHost?: string }
): void {
  if (guardCtx) {
    if (!isMockFallbackAllowed(guardCtx.env, guardCtx.requestHost)) {
      throw new Error('Mock AI fallback is disabled in production.');
    }
    return;
  }
  if (typeof process !== 'undefined' && process.env) {
    const nodeEnv = (process.env.NODE_ENV || '').trim().toLowerCase();
    const appEnv = (process.env.ENVIRONMENT || '').trim().toLowerCase();
    const flag = (process.env.ENABLE_MOCK_FALLBACK || '').trim().toLowerCase();
    if (nodeEnv === 'production' || appEnv === 'production' || flag === 'false') {
      throw new Error('Mock AI fallback is disabled in production.');
    }
  }
}

interface CatalogLikeProduct {
  id: string;
  categoryId: string;
  titleBn: string;
  titleEn: string;
  priceBDT: number;
  featured?: boolean;
  variants?: Array<{ id?: string; labelBn?: string; labelEn?: string; stock?: number }>;
}

interface CatalogLikeCategory {
  id: string;
  nameBn: string;
  nameEn: string;
}

const DEMO_TRACKING_SEED: Record<
  string,
  { orderNumber: string; status: string; paymentMethod: string; city: string; totalBDT: number }
> = {
  'DP-2026-10421': {
    orderNumber: 'DP-2026-10421',
    status: 'confirmed',
    paymentMethod: 'cod',
    city: 'Dhaka',
    totalBDT: 4720,
  },
  'DP-2026-10422': {
    orderNumber: 'DP-2026-10422',
    status: 'pending',
    paymentMethod: 'bkash',
    city: 'Chattogram',
    totalBDT: 2980,
  },
  'FC-2026-10421': {
    orderNumber: 'FC-2026-10421',
    status: 'confirmed',
    paymentMethod: 'cod',
    city: 'Dhaka',
    totalBDT: 4720,
  },
};

function findBestMatchingProduct(
  text: string,
  products: CatalogLikeProduct[]
): CatalogLikeProduct | undefined {
  const q = text.toLowerCase();
  let best: CatalogLikeProduct | undefined;
  let bestScore = 0;

  for (const p of products) {
    const tokens = `${p.titleEn} ${p.titleBn} ${p.id}`
      .toLowerCase()
      .split(/[^a-z0-9\u0980-\u09ff]+/)
      .filter((tok) => tok.length >= 3);
    let score = 0;
    for (const tok of tokens) {
      if (q.includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore > 0 ? best : products[0];
}

export function buildMockAgentAResponse(
  body: {
    action?: 'generate_seo' | 'cms_command' | 'test_connection' | 'analyze_product_image';
    topic?: string;
    categoryName?: string;
    instruction?: string;
    lang?: 'bn' | 'en';
    mockContext?: {
      products?: CatalogLikeProduct[];
      categories?: CatalogLikeCategory[];
    };
  },
  guardCtx?: { env: WorkerEnv; requestHost?: string }
) {
  assertWorkerMockFallbackAllowed(guardCtx);
  const model = 'gemini-4-hydrogen (mock-mode)';

  if (body.action === 'test_connection') {
    return {
      ok: true,
      mock: true,
      model,
      text: 'Agent A test-mode worker is active and ready for SEO generation and CMS commands.',
    };
  }

  if (body.action === 'analyze_product_image') {
    return {
      ok: true,
      mock: true,
      savedAsDraft: true,
      productId: 'prod-draft-mock',
      analyzedProduct: {
        titleEn: 'Zayra Embroidered Georgette Three-Piece',
        titleBn: 'জায়রা এমব্রয়ডার্ড জর্জেট থ্রি-পিস',
        shortDescriptionEn: 'Unstitched georgette three-piece with antique gold zari embroidery.',
        shortDescriptionBn: 'অ্যান্টিক গোল্ড জারি এমব্রয়ডারিসহ আনস্টিচড জর্জেট থ্রি-পিস।',
        longDescriptionEn: 'Factory-direct Pakistani-inspired unstitched three-piece ensemble woven for festive occasions.',
        longDescriptionBn: 'নিজস্ব কারখানায় তৈরি উৎসবমুখর পাকিস্তানি-অনুপ্রাণিত আনস্টিচড থ্রি-পিস।',
        category: 'Georgette & Festive Wear',
        color: 'Ink Charcoal',
        pattern: 'Floral Embroidery',
        material: 'Georgette',
        style: 'Pakistani Unstitched 3-Piece',
        seoTags: ['georgette', 'three piece', 'dp fashion', 'unstitched'],
        suggestedPriceBDT: 4650,
      },
    };
  }

  if (body.action === 'generate_seo') {
    const topic = (body.topic || 'Signature Three-Piece').trim();
    const catName = (body.categoryName || 'Unstitched Three-Piece').trim();
    const cleanSlugWords = topic
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
      .slice(0, 5);

    return {
      ok: true,
      mock: true,
      model,
      seoPack: {
        titleBn: `DP Fashion ${topic} — ফ্যাক্টরি এডিশন`,
        titleEn: `${topic} — DP Fashion Edition`,
        subtitleBn: `${catName} কালেকশনের নিখুঁত কারুকাজ ও আধুনিক আভিজাত্য`,
        subtitleEn: `Factory-direct ${catName} craftsmanship with tailored drape`,
        descriptionBn: `DP Fashion-এর "${topic}" তৈরি হয়েছে নিজস্ব কারখানার বাছাইকৃত কাপড় ও সূক্ষ্ম নকশায়।`,
        descriptionEn: `Designed for modern occasions in Bangladesh, "${topic}" blends factory-direct quality with Pakistani-inspired unstitched artistry from DP Fashion.`,
        seoTitle: `${topic} | DP Fashion Bangladesh`,
        seoDescription: `Shop ${topic} from DP Fashion's ${catName} collection with nationwide retail delivery across Bangladesh.`,
        tags: cleanSlugWords.length > 0 ? [...cleanSlugWords, 'dpfashion'] : ['dpfashion', 'threepiece', 'unstitched'],
      },
    };
  }

  const instruction = (body.instruction || '').trim();
  const q = instruction.toLowerCase();
  const products: CatalogLikeProduct[] =
    body.mockContext?.products && body.mockContext.products.length > 0
      ? body.mockContext.products
      : DEFAULT_PRODUCTS;
  const categories: CatalogLikeCategory[] =
    body.mockContext?.categories && body.mockContext.categories.length > 0
      ? body.mockContext.categories
      : DEFAULT_CATEGORIES;

  const target = findBestMatchingProduct(instruction, products);
  const numberMatch = /(\d{2,6})/.exec(instruction.replace(/,/g, ''));
  const parsedNumber = numberMatch ? Number(numberMatch[1]) : undefined;

  if ((q.includes('create') || q.includes('add product')) && parsedNumber) {
    const titleMatch = /(?:create|add)\s+(?:product\s+)?["']?([^"'\d]+?)["']?(?:\s+at|\s+price|\s+for|\s+\d|$)/i.exec(
      instruction
    );
    const titleEn = titleMatch?.[1]?.trim() || 'Factory-Direct Three-Piece Edition';
    const summary = `Created "${titleEn}" at BDT ${parsedNumber} in mock store.`;
    const plan = {
      commandType: 'create_product',
      summary,
      categoryId: categories[0]?.id || 'cat-georgette',
      titleEn,
      titleBn: titleEn,
      priceBDT: parsedNumber,
      stock: 10,
      featured: true,
    };
    return {
      ok: true,
      mock: true,
      executed: true,
      commandType: plan.commandType,
      message: summary,
      mockPlan: plan,
    };
  }

  if (target && (q.includes('price') || q.includes('দাম')) && parsedNumber && parsedNumber > 0) {
    const summary = `Updated price of "${target.titleEn}" to BDT ${parsedNumber}.`;
    const plan = {
      commandType: 'update_price',
      summary,
      targetProductId: target.id,
      priceBDT: parsedNumber,
    };
    return {
      ok: true,
      mock: true,
      executed: true,
      commandType: plan.commandType,
      message: summary,
      affectedProductId: target.id,
      mockPlan: plan,
    };
  }

  if (target && (q.includes('stock') || q.includes('qty') || q.includes('স্টক')) && parsedNumber !== undefined) {
    const firstVarId = target.variants?.[0]?.id;
    const summary = `Set stock of "${target.titleEn}" to ${parsedNumber} units.`;
    const plan = {
      commandType: 'update_stock',
      summary,
      targetProductId: target.id,
      targetVariantId: firstVarId,
      stock: parsedNumber,
    };
    return {
      ok: true,
      mock: true,
      executed: true,
      commandType: plan.commandType,
      message: summary,
      affectedProductId: target.id,
      mockPlan: plan,
    };
  }

  if (target && q.includes('feature')) {
    const featured = !q.includes('unfeature') && !q.includes('remove');
    const summary = `${featured ? 'Featured' : 'Unfeatured'} "${target.titleEn}" on storefront.`;
    const plan = {
      commandType: 'toggle_featured',
      summary,
      targetProductId: target.id,
      featured,
    };
    return {
      ok: true,
      mock: true,
      executed: true,
      commandType: plan.commandType,
      message: summary,
      affectedProductId: target.id,
      mockPlan: plan,
    };
  }

  if (
    target &&
    (q.includes('delete product') ||
      (q.includes('delete') && !q.includes('feature')) ||
      q.includes('মুছে'))
  ) {
    const summary = `Deleted "${target.titleEn}" from mock catalog.`;
    const plan = {
      commandType: 'delete_product',
      summary,
      targetProductId: target.id,
    };
    return {
      ok: true,
      mock: true,
      executed: true,
      commandType: plan.commandType,
      message: summary,
      affectedProductId: target.id,
      mockPlan: plan,
    };
  }

  return {
    ok: true,
    mock: true,
    executed: false,
    commandType: 'answer_only',
    message: `Mock Agent A processed "${instruction}". Try commands like "Update price of Zayra Botanical Printed Swiss Lawn to 2950" or "Set stock of Noor-e-Zar to 20".`,
  };
}

export function buildMockAgentBResponse(
  body: {
    message?: string;
    lang?: 'bn' | 'en';
    orderNumber?: string;
    mockContext?: {
      products?: CatalogLikeProduct[];
      categories?: CatalogLikeCategory[];
      dhakaDeliveryFee?: number;
      outsideDhakaDeliveryFee?: number;
      freeShippingThreshold?: number;
      orderTracking?: {
        orderNumber: string;
        status: string;
        paymentMethod: string;
        city: string;
        totalBDT: number;
      } | null;
    };
  },
  guardCtx?: { env: WorkerEnv; requestHost?: string }
) {
  assertWorkerMockFallbackAllowed(guardCtx);
  const lang = body.lang === 'en' ? 'en' : 'bn';
  const msg = (body.message || '').trim();
  const q = msg.toLowerCase();

  const products: CatalogLikeProduct[] =
    body.mockContext?.products && body.mockContext.products.length > 0
      ? body.mockContext.products
      : DEFAULT_PRODUCTS;

  const dhakaFee = body.mockContext?.dhakaDeliveryFee ?? DEFAULT_CMS.dhakaDeliveryFee;
  const outsideFee = body.mockContext?.outsideDhakaDeliveryFee ?? DEFAULT_CMS.outsideDhakaDeliveryFee;
  const freeThreshold =
    body.mockContext?.freeShippingThreshold ?? DEFAULT_CMS.freeShippingThreshold;

  const orderMatch = /(?:DP|FC)-\d{4}-\d{4,8}/i.exec(body.orderNumber || msg);
  const trackingObj =
    body.mockContext?.orderTracking ||
    (orderMatch ? DEMO_TRACKING_SEED[orderMatch[0].toUpperCase()] : null);

  const needsSupportTicket =
    /(refund|damage|broken|complaint|human|agent|support|custom|bulk|wholesale|exchange|রিফান্ড|সমস্যা|অভিযোগ|পাইকারি|হোলসেল|কথা বলতে)/i.test(
      msg
    );
  const ticketId = needsSupportTicket
    ? `tkt-mock-${Date.now().toString(36)}`
    : null;

  if (trackingObj) {
    const reply =
      lang === 'bn'
        ? `অর্ডার নম্বর ${trackingObj.orderNumber}-এর বর্তমান স্ট্যাটাস: ${trackingObj.status.toUpperCase()} (${trackingObj.city}, মোট ৳ ${trackingObj.totalBDT.toLocaleString()}, পেমেন্ট: ${trackingObj.paymentMethod.toUpperCase()})।`
        : `Order ${trackingObj.orderNumber} is currently ${trackingObj.status.toUpperCase()} for delivery to ${trackingObj.city} (Total BDT ${trackingObj.totalBDT.toLocaleString()}, method: ${trackingObj.paymentMethod.toUpperCase()}).`;
    return {
      ok: true,
      mock: true,
      reply,
      recommendedProductIds: [],
      needsSupportTicket,
      ticketId,
      model: 'gemini-4-hydrogen (mock-mode)',
    };
  }

  const scored = products
    .map((p) => {
      const hay = `${p.titleEn} ${p.titleBn} ${p.categoryId}`.toLowerCase();
      let score = 0;

      const words = `${p.titleEn} ${p.titleBn}`
        .toLowerCase()
        .split(/[^a-z0-9\u0980-\u09ff]+/)
        .filter((w) => w.length >= 3);
      for (const word of words) {
        if (q.includes(word)) score += 2;
      }

      if (
        p.categoryId === 'cat-georgette' &&
        /(georgette|zari|sequin|organza|party|festive|জর্জেট|জারি|পার্টি)/i.test(q)
      ) {
        score += 4;
      }
      if (
        p.categoryId === 'cat-lawn' &&
        /(lawn|swiss|print|printed|লন|প্রিন্ট|প্রিন্টেড)/i.test(q)
      ) {
        score += 4;
      }
      if (
        p.categoryId === 'cat-cotton' &&
        /(cotton|chikankari|কটন|চিকনকারি)/i.test(q)
      ) {
        score += 4;
      }
      if (hay.includes('embroid') && q.includes('embroid')) {
        score += 1;
      }

      return { product: p, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.product);

  let matched = scored;

  if (matched.length === 0) {
    matched = products.slice(0, 2);
  } else {
    matched = matched.slice(0, 3);
  }

  const lines = matched
    .map((p) => {
      const totalStock = (p.variants || []).reduce((s, v) => s + Math.max(0, Number(v.stock || 0)), 0);
      return lang === 'bn'
        ? `• ${p.titleBn} — ৳ ${p.priceBDT.toLocaleString()} (স্টক: ${totalStock}টি)`
        : `• ${p.titleEn} — BDT ${p.priceBDT.toLocaleString()} (Stock: ${totalStock})`;
    })
    .join('\n');

  let reply = '';
  if (needsSupportTicket) {
    reply =
      lang === 'bn'
        ? `আপনার বিষয়টি গুরুত্বসহকারে গ্রহণ করা হয়েছে এবং আমাদের টিমের জন্য একটি টিকিট (${ticketId}) তৈরি করা হয়েছে। হোলসেল বা বাল্ক অনুসন্ধানের জন্য আমাদের হোলসেল পেজ থেকেও সরাসরি যোগাযোগ করতে পারেন।`
        : `Thank you for reaching out. We have opened ticket ${ticketId} for our DP Fashion team to follow up promptly. For boutique/bulk wholesale orders, you can also submit details on our Wholesale Inquiry page.`;
  } else if (/(delivery|shipping|charge|cod|bkash|nagad|ডেলিভারি|চার্জ|বিকাশ)/i.test(q)) {
    reply =
      lang === 'bn'
        ? `ঢাকার ভেতরে ডেলিভারি চার্জ ৳ ${dhakaFee} এবং ঢাকার বাইরে ৳ ${outsideFee}। ৳ ${freeThreshold.toLocaleString()}+ রিটেল অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি! ক্যাশ অন ডেলিভারি ও বিকাশ/নগদ/রকেট সুবিধা চালু আছে।`
        : `Retail delivery is BDT ${dhakaFee} inside Dhaka and BDT ${outsideFee} nationwide (free on orders over BDT ${freeThreshold.toLocaleString()}). Cash on Delivery, bKash, Nagad, and Rocket are supported.`;
  } else {
    reply =
      lang === 'bn'
        ? `DP Fashion-এ আপনার পছন্দের জন্য এই আনস্টিচড থ্রি-পিসগুলো বর্তমানে স্টকে রয়েছে:\n${lines}\n\nঢাকায় ডেলিভারি ৳ ${dhakaFee} এবং ৳ ${freeThreshold.toLocaleString()}+ অর্ডারে ফ্রি ডেলিভারি।`
        : `Here are matching Unstitched Three-Piece sets currently in stock at DP Fashion:\n${lines}\n\nInside Dhaka delivery is BDT ${dhakaFee} (free over BDT ${freeThreshold.toLocaleString()}).`;
  }

  return {
    ok: true,
    mock: true,
    reply,
    recommendedProductIds: matched.map((p) => p.id),
    needsSupportTicket,
    ticketId,
    model: 'gemini-4-hydrogen (mock-mode)',
  };
}
