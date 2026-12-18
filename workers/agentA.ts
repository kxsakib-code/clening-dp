import { GoogleGenAI, Type } from '@google/genai';
import {
  hasSupabaseServiceRole,
  isMockFallbackAllowed,
  logWorkerEvent,
  resolveRequestMockHostname,
  supabaseRestDelete,
  supabaseRestSelect,
  supabaseRestUpdate,
  supabaseRestUpsert,
  verifyAdminAccess,
  verifySupabaseToken,
  withPromiseTimeout,
  type WorkerEnv,
} from './supabaseAuth';
import { purgeStorefrontCaches } from './cacheHelper';
// TODO: REMOVE BEFORE PRODUCTION
import { buildMockAgentAResponse } from './mockFallback';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_AGENT_COMMANDS = new Set([
  'answer_only',
  'update_price',
  'update_stock',
  'toggle_featured',
  'delete_product',
]);
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_BASE64_IMAGE_CHARS = 6_900_000;

function parseAgentJson<T>(rawText: string | undefined): T | null {
  let cleaned = (rawText || '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

function createAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithFallback(
  ai: GoogleGenAI,
  primaryModel: string,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  try {
    return await withPromiseTimeout(ai.models.generateContent(params), 14000, 'agentA_primary');
  } catch (err) {
    if (primaryModel !== FALLBACK_MODEL) {
      logWorkerEvent('warn', 'agent_a_primary_fallback', {
        error: err instanceof Error ? err.message : 'unknown',
      });
      return await withPromiseTimeout(
        ai.models.generateContent({ ...params, model: FALLBACK_MODEL }),
        12000,
        'agentA_fallback'
      );
    }
    throw err;
  }
}

export async function handleAgentA(
  request: Request,
  env: WorkerEnv,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<Response> {
  const reqHost = resolveRequestMockHostname(request, env);
  const authUser = await verifySupabaseToken(request.headers.get('Authorization'), env, reqHost);
  if (!authUser) {
    return Response.json({ error: 'Authentication required for Agent A.' }, { status: 401 });
  }
  const isAdmin = await verifyAdminAccess(authUser, env, reqHost);
  if (!isAdmin) {
    return Response.json({ error: 'Admin role required for Agent A.' }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'generate_seo' | 'cms_command' | 'test_connection' | 'analyze_product_image';
    topic?: string;
    categoryName?: string;
    instruction?: string;
    confirmHighRisk?: boolean;
    imageUrl?: string;
    imageBase64?: string;
    priceHint?: number;
    categoryHint?: string;
    lang?: 'bn' | 'en';
    mockContext?: Parameters<typeof buildMockAgentAResponse>[0]['mockContext'];
  };

  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    if (isMockFallbackAllowed(env, reqHost)) {
      return Response.json(
        buildMockAgentAResponse(body, { env, requestHost: reqHost }),
        { status: 200 }
      );
    }
    return Response.json(
      { error: 'GEMINI_API_KEY is not configured on the Cloudflare Worker.' },
      { status: 503 }
    );
  }

  const activeModel = (env.GEMINI_MODEL || PRIMARY_MODEL).trim() || PRIMARY_MODEL;
  const ai = createAiClient(apiKey);

  if (body.action === 'test_connection') {
    const res = await generateWithFallback(ai, activeModel, {
      model: activeModel,
      contents: 'Respond with one concise sentence confirming DP Fashion Admin Agent A connectivity.',
    });
    return Response.json(
      {
        ok: true,
        model: activeModel,
        text: (res.text || 'Agent A Gemini Worker connected.').trim(),
      },
      { status: 200 }
    );
  }

  if (body.action === 'generate_seo') {
    const topic = (body.topic || '').trim().slice(0, 160);
    const categoryName = (body.categoryName || 'Unstitched Three-Piece').trim().slice(0, 100);
    if (!topic) {
      return Response.json({ error: 'SEO topic is required.' }, { status: 400 });
    }

    const res = await generateWithFallback(ai, activeModel, {
      model: activeModel,
      contents: `Generate bilingual Bangla and English luxury fashion e-commerce SEO metadata and product copy for DP Fashion (New Digital Point, factory-direct Pakistani-inspired unstitched three-piece retailer in Bangladesh). Topic: "${topic}". Category: "${categoryName}".`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titleBn: { type: Type.STRING },
            titleEn: { type: Type.STRING },
            subtitleBn: { type: Type.STRING },
            subtitleEn: { type: Type.STRING },
            descriptionBn: { type: Type.STRING },
            descriptionEn: { type: Type.STRING },
            seoTitle: { type: Type.STRING },
            seoDescription: { type: Type.STRING },
            tags: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'titleBn',
            'titleEn',
            'subtitleBn',
            'subtitleEn',
            'descriptionBn',
            'descriptionEn',
            'seoTitle',
            'seoDescription',
            'tags',
          ],
        },
      },
    });

    const seoPack = parseAgentJson<Record<string, unknown>>(res.text);
    if (!seoPack) {
      return Response.json(
        { error: 'Agent A returned an invalid SEO response format.' },
        { status: 502 }
      );
    }
    return Response.json({ ok: true, model: activeModel, seoPack }, { status: 200 });
  }

  if (body.action === 'analyze_product_image') {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (body.imageBase64 && body.imageBase64.startsWith('data:image/')) {
      const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(body.imageBase64);
      if (!match || !ALLOWED_IMAGE_MIME_TYPES.has(match[1].toLowerCase())) {
        return Response.json(
          { error: 'Only PNG, JPEG, WEBP, or GIF product images are supported.' },
          { status: 400 }
        );
      }
      if (match[2].length > MAX_BASE64_IMAGE_CHARS) {
        return Response.json(
          { error: 'Product image exceeds maximum 5MB size limit.' },
          { status: 400 }
        );
      }
      parts.push({ inlineData: { mimeType: match[1].toLowerCase(), data: match[2] } });
    }
    parts.push({
      text: `Analyze this Pakistani-inspired three-piece fashion product for DP Fashion Bangladesh. Category hint: ${body.categoryHint || 'Three Piece'}. Price hint BDT: ${body.priceHint || 3600}. Image URL: ${body.imageUrl || 'uploaded image'}. Return structured bilingual draft fields.`,
    });

    const res = await generateWithFallback(ai, activeModel, {
      model: activeModel,
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titleEn: { type: Type.STRING },
            titleBn: { type: Type.STRING },
            shortDescriptionEn: { type: Type.STRING },
            shortDescriptionBn: { type: Type.STRING },
            longDescriptionEn: { type: Type.STRING },
            longDescriptionBn: { type: Type.STRING },
            category: { type: Type.STRING },
            color: { type: Type.STRING },
            pattern: { type: Type.STRING },
            material: { type: Type.STRING },
            style: { type: Type.STRING },
            seoTags: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestedPriceBDT: { type: Type.NUMBER },
          },
          required: ['titleEn', 'titleBn', 'shortDescriptionEn', 'shortDescriptionBn', 'category', 'suggestedPriceBDT'],
        },
      },
    });

    const analyzedProduct = parseAgentJson<Record<string, unknown>>(res.text);
    if (!analyzedProduct) {
      return Response.json(
        { error: 'Agent A returned an invalid product analysis format.' },
        { status: 502 }
      );
    }
    return Response.json({ ok: true, model: activeModel, analyzedProduct }, { status: 200 });
  }

  // CMS / Catalog Command
  const instruction = (body.instruction || '').trim().slice(0, 600);
  if (!instruction) {
    return Response.json({ error: 'Instruction is required.' }, { status: 400 });
  }

  if (!hasSupabaseServiceRole(env) && !isMockFallbackAllowed(env, reqHost)) {
    return Response.json(
      { error: 'Agent A catalog commands require server database credentials.' },
      { status: 503 }
    );
  }

  let productRows: Array<Record<string, unknown>> = [];
  try {
    productRows = await supabaseRestSelect(
      'products',
      'select=id,title_en,title_bn,price_bdt,featured,variants&limit=50',
      env
    );
  } catch (err) {
    if (!isMockFallbackAllowed(env, reqHost)) {
      return Response.json(
        { error: err instanceof Error ? err.message : 'Storefront database is temporarily unavailable.' },
        { status: 503 }
      );
    }
  }

  const catalogList = productRows
    .map((p) => `${String(p.id)}: ${String(p.title_en)} (${String(p.price_bdt)} BDT)`)
    .join('\n');

  const res = await generateWithFallback(ai, activeModel, {
    model: activeModel,
    contents: `You are DP Fashion's Admin Operations Agent A. Map the admin instruction to a single structured operation.
Catalog:
${catalogList}

Instruction: "${instruction}"
Command types allowed: "answer_only", "update_price", "update_stock", "toggle_featured", "delete_product".
Never execute destructive changes silently.`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          commandType: { type: Type.STRING },
          targetProductId: { type: Type.STRING },
          priceBDT: { type: Type.NUMBER },
          stock: { type: Type.INTEGER },
          featured: { type: Type.BOOLEAN },
          message: { type: Type.STRING },
        },
        required: ['commandType', 'message'],
      },
    },
  });

  const plan = parseAgentJson<{
    commandType: string;
    targetProductId?: string;
    priceBDT?: number;
    stock?: number;
    featured?: boolean;
    message: string;
  }>(res.text);

  if (!plan || !ALLOWED_AGENT_COMMANDS.has(plan.commandType)) {
    return Response.json(
      { error: 'Agent A returned an unsupported or invalid command payload.' },
      { status: 502 }
    );
  }

  const targetRow = plan.targetProductId
    ? productRows.find((r) => String(r.id) === plan.targetProductId)
    : undefined;

  if (plan.commandType !== 'answer_only' && (!plan.targetProductId || !targetRow)) {
    return Response.json(
      {
        ok: true,
        model: activeModel,
        executed: false,
        commandType: plan.commandType,
        message: 'Target product ID could not be verified in the live catalog.',
      },
      { status: 200 }
    );
  }

  if (plan.commandType === 'delete_product' && !body.confirmHighRisk) {
    return Response.json(
      {
        ok: true,
        requiresApproval: true,
        executed: false,
        commandType: plan.commandType,
        message: plan.message || 'Deleting a product requires explicit high-risk admin confirmation.',
      },
      { status: 200 }
    );
  }

  let executed = false;
  if (
    targetRow &&
    plan.targetProductId &&
    plan.commandType === 'update_price' &&
    typeof plan.priceBDT === 'number' &&
    Number.isFinite(plan.priceBDT) &&
    plan.priceBDT >= 1 &&
    plan.priceBDT <= 500000
  ) {
    const up = await supabaseRestUpdate({
      table: 'products',
      filterQuery: `id=eq.${encodeURIComponent(plan.targetProductId)}`,
      patch: { price_bdt: Math.round(plan.priceBDT), updated_at: new Date().toISOString() },
      env,
    });
    executed = up.ok;
  } else if (
    targetRow &&
    plan.targetProductId &&
    plan.commandType === 'toggle_featured' &&
    typeof plan.featured === 'boolean'
  ) {
    const up = await supabaseRestUpdate({
      table: 'products',
      filterQuery: `id=eq.${encodeURIComponent(plan.targetProductId)}`,
      patch: { featured: plan.featured, updated_at: new Date().toISOString() },
      env,
    });
    executed = up.ok;
  } else if (
    targetRow &&
    plan.targetProductId &&
    plan.commandType === 'update_stock' &&
    typeof plan.stock === 'number' &&
    Number.isFinite(plan.stock) &&
    plan.stock >= 0 &&
    plan.stock <= 100000
  ) {
    const rawVariants = Array.isArray(targetRow.variants)
      ? (targetRow.variants as Array<Record<string, unknown>>)
      : [];
    const firstVar = rawVariants[0] as { id?: string } | undefined;
    if (firstVar?.id) {
      const nextStock = Math.max(0, Math.min(100000, Math.floor(plan.stock)));
      const nowIso = new Date().toISOString();
      const updatedVariants = rawVariants.map((v, idx) =>
        idx === 0 ? { ...v, stock: nextStock } : v
      );
      const [stockUp, prodUp] = await Promise.all([
        supabaseRestUpsert({
          table: 'product_stock',
          row: {
            product_id: plan.targetProductId,
            variant_id: firstVar.id,
            stock: nextStock,
            updated_at: nowIso,
          },
          onConflict: 'product_id,variant_id',
          env,
        }),
        supabaseRestUpdate({
          table: 'products',
          filterQuery: `id=eq.${encodeURIComponent(plan.targetProductId)}`,
          patch: { variants: updatedVariants, updated_at: nowIso },
          env,
        }),
      ]);
      executed = stockUp.ok && prodUp.ok;
    }
  } else if (targetRow && plan.targetProductId && plan.commandType === 'delete_product' && body.confirmHighRisk) {
    await supabaseRestDelete({
      table: 'product_stock',
      filterQuery: `product_id=eq.${encodeURIComponent(plan.targetProductId)}`,
      env,
    }).catch(() => undefined);
    const del = await supabaseRestDelete({
      table: 'products',
      filterQuery: `id=eq.${encodeURIComponent(plan.targetProductId)}`,
      env,
    });
    executed = del.ok;
  }

  if (executed) {
    await purgeStorefrontCaches(ctx);
    logWorkerEvent('info', 'admin_mutation_audit', {
      uid: authUser.uid,
      action: `agent_a_${plan.commandType}`,
      productId: plan.targetProductId,
    });
  }

  return Response.json(
    {
      ok: true,
      model: activeModel,
      executed,
      commandType: plan.commandType,
      message: plan.message,
    },
    { status: 200 }
  );
}
