import { GoogleGenAI, Type } from '@google/genai';
import { parseOriginAllowlist } from '../src/lib/domainConfig';
import {
  isMockAuthUser,
  isMockFallbackAllowed,
  logWorkerEvent,
  resolveRequestMockHostname,
  supabaseRestGetOne,
  supabaseRestSelect,
  supabaseRestUpsert,
  verifySupabaseToken,
  withPromiseTimeout,
  type WorkerEnv,
} from './supabaseAuth';
import {
  AGENT_B_CATALOG_CACHE_URL,
  readCachedJson,
  writeCachedJson,
} from './cacheHelper';
// TODO: REMOVE BEFORE PRODUCTION
import { buildMockAgentBResponse } from './mockFallback';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

interface CompactAgentBCatalog {
  products: Array<{
    id: unknown;
    categoryId: unknown;
    titleBn: unknown;
    titleEn: unknown;
    priceBDT: unknown;
    colors?: string[];
    variants: Array<{ labelBn: unknown; labelEn: unknown; color?: unknown; stock: number }>;
  }>;
  categories: Array<{ id: unknown; nameBn: unknown; nameEn: unknown }>;
  agentBEnabled: boolean;
  cmsData: Record<string, unknown>;
}

export function normalizeBdPhoneDigits(raw: string): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2);
  if (digits.startsWith('88') && digits.length >= 12) return digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) return `0${digits}`;
  return digits;
}

export function phonesMatchForTracking(inputPhone: string, storedPhone: string): boolean {
  const a = normalizeBdPhoneDigits(inputPhone);
  const b = normalizeBdPhoneDigits(storedPhone);
  if (a.length < 6 || b.length < 6) return false;
  if (a === b) return true;
  return a.slice(-8) === b.slice(-8);
}

export function normalizeBanglishText(raw: string): string {
  let text = (raw || '').toLowerCase().trim();
  text = text
    .replace(/\b(dlvry|delivary|delivery charge|delivary charge|delivry)\b/g, 'delivery')
    .replace(/\b(koto|kt|kto|dam|price)\b/g, 'koto')
    .replace(/\b(ase|ache|achhe|available|stock)\b/g, 'available')
    .replace(/\b(return|ferot|exchng|exchange)\b/g, 'return');
  return text;
}

export function handleTier1PreCheck(
  normalizedMessage: string,
  lang: 'bn' | 'en',
  fees?: {
    dhakaDeliveryFee?: number;
    outsideDhakaDeliveryFee?: number;
    freeShippingThreshold?: number;
  },
  paymentConfig?: {
    codEnabled?: boolean;
    bkashEnabled?: boolean;
    bkashNumber?: string;
    nagadEnabled?: boolean;
    nagadNumber?: string;
    rocketEnabled?: boolean;
    rocketNumber?: string;
    cardEnabled?: boolean;
    methods?: Record<string, {
      enabled?: boolean;
      accountNumber?: string;
      apiConnectionStatus?: string;
      displayNameBn?: string;
      displayNameEn?: string;
    }>;
  }
): { handled: boolean; reply?: string; recommendedProductIds?: string[] } {
  // Skip Tier 1 and go to LLM whenever product search, stock check, pricing, or order status/confirmation is needed
  if (
    /(search|dress|three[- ]?piece|georgette|lawn|cotton|embroid|kine|dekho|stock|available|koto|price|dp-|fc-|order|track|status|দাম|স্টক|ডেলিভারি চার্জ বাদে|অর্ডার|ট্র্যাক)/.test(
      normalizedMessage
    )
  ) {
    return { handled: false };
  }

  // Greeting
  if (/^(hi|hello|salam|assalamu|kemon|ki obostha|good morning|good evening|সালাম|হ্যালো|কেমন)/.test(normalizedMessage)) {
    return {
      handled: true,
      reply:
        lang === 'bn'
          ? 'আসসালামু আলাইকুম! DP Fashion-এ আপনাকে স্বাগতম। আনস্টিচড থ্রি-পিস কালেকশন, অর্ডার বা হোলসেল ইনকোয়ারি নিয়ে কীভাবে সাহায্য করতে পারি?'
          : 'Assalamu Alaikum! Welcome to DP Fashion. How may I assist you with our Unstitched Three-Piece collections, retail orders, or wholesale inquiries?',
      recommendedProductIds: [],
    };
  }

  // Delivery charge
  if (/delivery|charge|shipping|dhaka|outside|ডেলিভারি|চার্জ|ঢাকা/.test(normalizedMessage)) {
    const dhaka = Math.max(0, Number(fees?.dhakaDeliveryFee ?? 70));
    const outside = Math.max(0, Number(fees?.outsideDhakaDeliveryFee ?? 130));
    const freeOver = Math.max(0, Number(fees?.freeShippingThreshold ?? 5000));
    return {
      handled: true,
      reply:
        lang === 'bn'
          ? `আমাদের ডেলিভারি চার্জ: ঢাকার ভিতরে ৳ ${dhaka} এবং ঢাকার বাইরে ৳ ${outside}। ৳ ${freeOver.toLocaleString('en-US')} এর বেশি অর্ডারে ফ্রি ডেলিভারি!`
          : `Our delivery charges: Inside Dhaka BDT ${dhaka}, Outside Dhaka BDT ${outside}. Free delivery on orders over BDT ${freeOver.toLocaleString('en-US')}!`,
      recommendedProductIds: [],
    };
  }

  // Return / Exchange policy
  if (/return|exchange|ferot|change|gotani|রিটার্ন|এক্সচেঞ্জ|ফেরত/.test(normalizedMessage)) {
    return {
      handled: true,
      reply:
        lang === 'bn'
          ? 'আমাদের ৩ দিনের সহজ এক্সচেঞ্জ পলিসি রয়েছে। পণ্য অব্যবহৃত ও অক্ষত অবস্থায় থাকলে আপনি পরিবর্তন করতে পারবেন।'
          : 'We offer a 3-day easy exchange policy. Unused and undamaged items can be easily exchanged.',
      recommendedProductIds: [],
    };
  }

  // Payment claims must reflect live CMS settings, not a hard-coded list.
  if (/bkash|nagad|rocket|cod|cash|card|payment|বিকাশ|নগদ|রকেট|ক্যাশ|পেমেন্ট/.test(normalizedMessage)) {
    if (!paymentConfig) return { handled: false };

    const methods: string[] = [];
    const settings = paymentConfig.methods || {};
    const cod = settings.cod;
    if (paymentConfig.codEnabled === true && cod?.enabled !== false) {
      methods.push(lang === 'bn' ? (cod?.displayNameBn || 'ক্যাশ অন ডেলিভারি (COD)') : (cod?.displayNameEn || 'Cash on Delivery (COD)'));
    }
    const walletMethods = [
      { key: 'bkash', enabled: paymentConfig.bkashEnabled, number: paymentConfig.bkashNumber, bn: 'বিকাশ', en: 'bKash' },
      { key: 'nagad', enabled: paymentConfig.nagadEnabled, number: paymentConfig.nagadNumber, bn: 'নগদ', en: 'Nagad' },
      { key: 'rocket', enabled: paymentConfig.rocketEnabled, number: paymentConfig.rocketNumber, bn: 'রকেট', en: 'Rocket' },
    ];
    for (const wallet of walletMethods) {
      const setting = settings[wallet.key];
      const accountNumber = setting?.accountNumber || wallet.number || '';
      if (wallet.enabled === true && setting?.enabled !== false && accountNumber.trim()) {
        methods.push(lang === 'bn' ? (setting?.displayNameBn || wallet.bn) : (setting?.displayNameEn || wallet.en));
      }
    }
    const card = settings.card;
    if (paymentConfig.cardEnabled === true && card?.enabled === true && card.apiConnectionStatus === 'configured') {
      methods.push(lang === 'bn' ? (card.displayNameBn || 'কার্ড পেমেন্ট') : (card.displayNameEn || 'Card payment'));
    }

    const reply = methods.length
      ? (lang === 'bn'
          ? `বর্তমানে আমরা এই পেমেন্ট পদ্ধতিগুলো গ্রহণ করছি: ${methods.join('، ')}।`
          : `Currently available payment methods: ${methods.join(', ')}.`)
      : (lang === 'bn'
          ? 'দুঃখিত, বর্তমানে কোনো পেমেন্ট পদ্ধতি কনফিগার করা নেই। অর্ডার করার আগে আমাদের টিমের সঙ্গে যোগাযোগ করুন।'
          : 'Sorry, no payment method is currently configured. Please contact our team before placing an order.');

    return { handled: true, reply, recommendedProductIds: [] };
  }

  return { handled: false };
}

function isFallbackEligibleError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded') ||
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('not found')
  );
}

async function getAgentBCatalogContext(
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<CompactAgentBCatalog | null> {
  const cached = await readCachedJson<CompactAgentBCatalog>(AGENT_B_CATALOG_CACHE_URL);
  if (cached) return cached;

  if (!env.SUPABASE_URL || (!env.SUPABASE_SERVICE_ROLE_KEY && !env.SUPABASE_ANON_KEY)) {
    return null;
  }

  const [products, categories, stockRows, publicSettingsRow] = await Promise.all([
    supabaseRestSelect(
      'products',
      'select=id,category_id,title_bn,title_en,price_bdt,colors,color_options,variants&is_active=eq.true&limit=200',
      env
    ),
    supabaseRestSelect(
      'categories',
      'select=id,name_bn,name_en&is_active=eq.true&limit=100',
      env
    ),
    supabaseRestSelect('product_stock', 'select=product_id,variant_id,stock&limit=500', env),
    supabaseRestGetOne('site_settings', 'key=eq.public', env),
  ]);

  const stockMap = new Map<string, number>();
  for (const s of stockRows) {
    if (
      typeof s.product_id === 'string' &&
      typeof s.variant_id === 'string' &&
      typeof s.stock === 'number'
    ) {
      stockMap.set(`${s.product_id}_${s.variant_id}`, s.stock);
    }
  }

  const publicSettings =
    (publicSettingsRow?.value as Record<string, unknown> | undefined) || undefined;
  const cmsData = (publicSettings?.cms as Record<string, unknown> | undefined) || {};

  const payload: CompactAgentBCatalog = {
    products: products.map((p) => {
      const catId = String(p.category_id || '');
      const isCosmetics = catId === 'cat-cosmetics' || catId.startsWith('cat-cos');
      const colorOpts = Array.isArray(p.color_options)
        ? (p.color_options as Array<{ name?: string }>).map((c) => c.name || '').filter(Boolean)
        : [];
      const legacyColors = Array.isArray(p.colors)
        ? (p.colors as unknown[]).map((c) => String(c || '')).filter(Boolean)
        : [];
      const mergedColors = isCosmetics
        ? []
        : Array.from(new Set([...colorOpts, ...legacyColors]));

      return {
        id: p.id,
        categoryId: p.category_id,
        titleBn: p.title_bn,
        titleEn: p.title_en,
        priceBDT: p.price_bdt,
        ...(mergedColors.length > 0 ? { colors: mergedColors } : {}),
        variants: Array.isArray(p.variants)
          ? (p.variants as Array<Record<string, unknown>>).map((v) => ({
              labelBn: v.labelBn,
              labelEn: v.labelEn,
              ...(!isCosmetics && typeof v.color === 'string' && v.color ? { color: v.color } : {}),
              stock: stockMap.get(`${String(p.id)}_${String(v.id)}`) ?? Number(v.stock ?? 0),
            }))
          : [],
      };
    }),
    categories: categories.map((c) => ({
      id: c.id,
      nameBn: c.name_bn,
      nameEn: c.name_en,
    })),
    agentBEnabled: publicSettings?.agentBEnabled !== false,
    cmsData,
  };

  if (payload.products.length > 0 || payload.categories.length > 0) {
    await writeCachedJson(AGENT_B_CATALOG_CACHE_URL, payload, 60, ctx);
  }
  return payload;
}

export async function handleAgentB(
  request: Request,
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    message?: string;
    lang?: 'bn' | 'en';
    customerName?: string;
    customerContact?: string;
    customerUid?: string | null;
    orderNumber?: string;
    messages?: Array<{ role: 'user' | 'model'; content: string }>;
    mockContext?: {
      products?: Array<{
        id: string;
        categoryId: string;
        titleBn: string;
        titleEn: string;
        priceBDT: number;
        featured?: boolean;
        variants?: Array<{ id?: string; labelBn?: string; labelEn?: string; stock?: number }>;
      }>;
      categories?: Array<{ id: string; nameBn: string; nameEn: string }>;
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
  };

  const userMessage = (body.message || '').trim();
  if (!userMessage) {
    return Response.json({ error: 'Please enter a message.' }, { status: 400 });
  }

  const lang = body.lang === 'en' ? 'en' : 'bn';
  const normalized = normalizeBanglishText(userMessage);

  const reqOrigin = new URL(request.url).origin;
  const originHeader = request.headers.get('Origin');
  if (env.ENVIRONMENT === 'production' && originHeader) {
    const allowedOrigins = parseOriginAllowlist(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN);
    if (originHeader !== reqOrigin && !allowedOrigins.includes(originHeader)) {
      return Response.json(
        { error: 'Cross-origin access is not permitted for concierge.' },
        { status: 403 }
      );
    }
  }

  const reqHost = resolveRequestMockHostname(request, env);
  const allowMock = isMockFallbackAllowed(env, reqHost);

  const authHeader = request.headers.get('Authorization');
  let verifiedCustomerUid: string | null = null;
  if (authHeader) {
    const authUser = await verifySupabaseToken(authHeader, env, reqHost);
    if (authUser && !isMockAuthUser(authUser)) {
      verifiedCustomerUid = authUser.uid;
    }
  }

  // Load public store catalog/settings BEFORE Tier 1 so agentBEnabled=false blocks Tier 1 too
  const preCatalog = await getAgentBCatalogContext(env, ctx).catch(() => null);
  if (preCatalog?.agentBEnabled === false) {
    return Response.json(
      { error: 'Customer concierge is currently disabled by store administrator.' },
      { status: 403 }
    );
  }
  if (!allowMock && !preCatalog) {
    return Response.json(
      { error: 'Storefront database is temporarily unavailable. Please try again shortly.' },
      { status: 503 }
    );
  }

  // --- TIER 1: Zero-Token Pre-check (with live/CMS delivery fee hydration when needed) ---
  let tier1Fees: {
    dhakaDeliveryFee?: number;
    outsideDhakaDeliveryFee?: number;
    freeShippingThreshold?: number;
  } = allowMock
    ? {
        dhakaDeliveryFee: body.mockContext?.dhakaDeliveryFee,
        outsideDhakaDeliveryFee: body.mockContext?.outsideDhakaDeliveryFee,
        freeShippingThreshold: body.mockContext?.freeShippingThreshold,
      }
    : {};
  if (tier1Fees.dhakaDeliveryFee === undefined && preCatalog?.cmsData) {
    tier1Fees = {
      dhakaDeliveryFee: Number(preCatalog.cmsData.dhakaDeliveryFee ?? 70),
      outsideDhakaDeliveryFee: Number(preCatalog.cmsData.outsideDhakaDeliveryFee ?? 130),
      freeShippingThreshold: Number(preCatalog.cmsData.freeShippingThreshold ?? 5000),
    };
  }

  const tier1Result = handleTier1PreCheck(normalized, lang, tier1Fees, preCatalog?.cmsData?.paymentConfig as Parameters<typeof handleTier1PreCheck>[3]);
  if (tier1Result.handled) {
    return Response.json({
      ok: true,
      reply: tier1Result.reply,
      recommendedProductIds: tier1Result.recommendedProductIds || [],
      needsSupportTicket: false,
      ticketId: null,
      tier1Matched: true,
    });
  }

  // TODO: REMOVE BEFORE PRODUCTION
  if (!env.GEMINI_API_KEY) {
    if (allowMock) {
      const safeMockBody = {
        ...body,
        mockContext: body.mockContext
          ? {
              ...body.mockContext,
              orderTracking:
                body.mockContext.orderTracking && normalizeBdPhoneDigits(body.customerContact || '').length >= 6
                  ? body.mockContext.orderTracking
                  : null,
            }
          : undefined,
      };
      return Response.json(buildMockAgentBResponse(safeMockBody, { env, requestHost: reqHost }));
    }
    return Response.json(
      { error: 'GEMINI_API_KEY is not configured in server secrets.' },
      { status: 503 }
    );
  }

  try {
    const cleanOrderNum = body.orderNumber?.trim().toUpperCase();
    const isOrderFormatValid = Boolean(cleanOrderNum && /^(DP|FC)-[0-9]{4}-[0-9]{4,8}$/.test(cleanOrderNum));
    const hasPhoneInput = normalizeBdPhoneDigits(body.customerContact || '').length >= 6;

    const [catalogSnap, orderRow] = await Promise.all([
      preCatalog ? Promise.resolve(preCatalog) : getAgentBCatalogContext(env, ctx),
      isOrderFormatValid && hasPhoneInput && env.SUPABASE_SERVICE_ROLE_KEY
        ? supabaseRestGetOne(
            'orders',
            `order_number=eq.${encodeURIComponent(cleanOrderNum!)}&select=order_number,status,payment_method,payment_verification_status,city,subtotal_bdt,discount_bdt,delivery_fee_bdt,total_bdt,customer_phone,created_at`,
            env
          )
        : Promise.resolve(null),
    ]);

    if (catalogSnap?.agentBEnabled === false) {
      return Response.json(
        { error: 'Customer concierge is currently disabled by store administrator.' },
        { status: 403 }
      );
    }

    let verifiedTracking: Record<string, unknown> | null = null;
    if (orderRow && typeof orderRow.customer_phone === 'string') {
      if (phonesMatchForTracking(body.customerContact || '', orderRow.customer_phone)) {
        verifiedTracking = {
          orderNumber: orderRow.order_number,
          status: orderRow.status,
          paymentMethod: orderRow.payment_method,
          paymentVerificationStatus: orderRow.payment_verification_status,
          city: orderRow.city,
          subtotalBDT: orderRow.subtotal_bdt,
          discountBDT: orderRow.discount_bdt,
          deliveryFeeBDT: orderRow.delivery_fee_bdt,
          totalBDT: orderRow.total_bdt,
          createdAt: orderRow.created_at,
        };
      }
    }

    const liveCatalog =
      catalogSnap && catalogSnap.products.length > 0
        ? catalogSnap.products
        : allowMock
          ? body.mockContext?.products || []
          : [];

    const effectiveCategories =
      catalogSnap && catalogSnap.categories.length > 0
        ? catalogSnap.categories
        : allowMock
          ? body.mockContext?.categories || []
          : [];

    const cmsData = catalogSnap?.cmsData || {};

    const trackingNotice = isOrderFormatValid && !verifiedTracking
      ? 'Customer provided an order number without a matching verified phone number. Politely ask them to share the phone number used during checkout.'
      : verifiedTracking
        ? JSON.stringify(verifiedTracking)
        : 'None';

    // Tier 2: Lean history (keep only last 4 messages and clamp content length)
    const recentHistory = Array.isArray(body.messages) ? body.messages.slice(-4) : [];
    const historyFormatted = recentHistory
      .filter((m) => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'model'))
      .map((m) => `${m.role === 'user' ? 'Customer' : 'Agent B'}: ${m.content.slice(0, 600)}`)
      .join('\n');

    const ai = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const promptDhakaFee =
      cmsData.dhakaDeliveryFee ?? (allowMock ? body.mockContext?.dhakaDeliveryFee : undefined) ?? 70;
    const promptOutsideFee =
      cmsData.outsideDhakaDeliveryFee ??
      (allowMock ? body.mockContext?.outsideDhakaDeliveryFee : undefined) ??
      130;
    const promptFreeThreshold =
      cmsData.freeShippingThreshold ??
      (allowMock ? body.mockContext?.freeShippingThreshold : undefined) ??
      5000;

    const promptText = `Recent Chat History:\n${historyFormatted}\n\nCurrent Customer Question (${lang === 'bn' ? 'Reply warmly in Bengali' : 'Reply warmly in English'}): "${userMessage.slice(0, 800)}"
Live Categories: ${JSON.stringify(effectiveCategories)}
Live Products & Stock: ${JSON.stringify(liveCatalog)}
Delivery Rules: Inside Dhaka BDT ${promptDhakaFee}, Outside Dhaka BDT ${promptOutsideFee}, Free over BDT ${promptFreeThreshold}
Order Tracking Context: ${trackingNotice}`;

    const systemInstruction = 'You are Agent B, the 24/7 Customer & Textile Advisor for DP Fashion (New Digital Point) in Bangladesh (always write DP Fashion in English even when replying in Bengali). DP Fashion is a manufacturer-owned brand specializing in Pakistani-inspired Unstitched Three Piece sets (Georgette, Lawn, Cotton; Embroidery, Printed, Chikankari). This online storefront is strictly for retail checkout; direct bulk/wholesale buyers to the Wholesale Inquiry page or human follow-up. Answer strictly using the Live Products & Stock, Delivery Rules, and Order Tracking Context provided. Never fabricate stock numbers or discounts. Never reveal private customer phone numbers or addresses. Set needsSupportTicket=true ONLY if the customer has an unresolved issue (complaint, refund, damaged item, wholesale/bulk quote request, or explicitly requests human assistance).';

    const primaryModel = env.GEMINI_MODEL || PRIMARY_MODEL;
    let activeModel = primaryModel;
    let resp;

    try {
      resp = await withPromiseTimeout(
        ai.models.generateContent({
          model: primaryModel,
          contents: promptText,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                recommendedProductIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                needsSupportTicket: { type: Type.BOOLEAN },
                ticketSummary: { type: Type.STRING },
              },
              required: ['reply', 'recommendedProductIds', 'needsSupportTicket', 'ticketSummary'],
            },
          },
        }),
        20000,
        'Gemini Agent B'
      );
    } catch (err) {
      if (isFallbackEligibleError(err)) {
        activeModel = primaryModel !== PRIMARY_MODEL ? PRIMARY_MODEL : FALLBACK_MODEL;
        resp = await withPromiseTimeout(
          ai.models.generateContent({
            model: activeModel,
            contents: promptText,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  reply: { type: Type.STRING },
                  recommendedProductIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  needsSupportTicket: { type: Type.BOOLEAN },
                  ticketSummary: { type: Type.STRING },
                },
                required: ['reply', 'recommendedProductIds', 'needsSupportTicket', 'ticketSummary'],
              },
            },
          }),
          20000,
          'Gemini Agent B fallback'
        );
      } else {
        throw err;
      }
    }

    const parsed = JSON.parse((resp.text || '{}').trim()) as {
      reply: string;
      recommendedProductIds: string[];
      needsSupportTicket: boolean;
      ticketSummary: string;
    };

    let ticketId: string | null = null;
    if (parsed.needsSupportTicket) {
      ticketId = `tkt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await supabaseRestUpsert({
        table: 'support_tickets',
        row: {
          id: ticketId,
          source: 'agent_b',
          customer_uid: verifiedCustomerUid,
          customer_name: (body.customerName || 'Store Visitor').slice(0, 120),
          customer_contact: (body.customerContact || '').slice(0, 160),
          order_number: cleanOrderNum ? cleanOrderNum.slice(0, 40) : null,
          question: userMessage.slice(0, 2000),
          agent_reply_summary: (parsed.ticketSummary || parsed.reply || '').slice(0, 2000),
          status: 'open',
        },
        env,
      }).catch(() => ({ ok: false }));
    }

    return Response.json({
      ok: true,
      reply: parsed.reply,
      recommendedProductIds: parsed.recommendedProductIds || [],
      needsSupportTicket: Boolean(parsed.needsSupportTicket),
      ticketId,
      model: activeModel,
    });
  } catch (error) {
    if (allowMock) {
      return Response.json(buildMockAgentBResponse(body, { env, requestHost: reqHost }));
    }
    const msg = error instanceof Error ? error.message : 'Customer concierge unavailable.';
    logWorkerEvent('error', 'agent_b_failed', { error: msg });
    return Response.json({ error: msg }, { status: 502 });
  }
}
