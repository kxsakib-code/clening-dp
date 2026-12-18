import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  isValidPublicHttpUrl,
  maskSecretValue,
  type AIProviderConfig,
  type Language,
  type Order,
} from '../src/lib/commerce';
import { loadStore, saveStore } from './store';

export function resolveServerSecret(varName: string): string | undefined {
  if (!/^[A-Z0-9_]{3,64}$/.test(varName)) return undefined;
  return process.env[varName];
}

export function getMaskedSecretPreview(varName: string): {
  configured: boolean;
  maskedPreview: string;
} {
  const val = resolveServerSecret(varName);
  return {
    configured: Boolean(val && val.trim().length > 0),
    maskedPreview: val ? maskSecretValue(val) : '',
  };
}

function buildCatalogContext(lang: Language, verifiedOrder?: Order | null): string {
  const db = loadStore();
  const catMap = new Map(db.categories.map((c) => [c.id, lang === 'bn' ? c.nameBn : c.nameEn]));
  const lines = db.products
    .filter((p) => p.isActive)
    .map((p) => {
      const cat = catMap.get(p.categoryId) || 'Collection';
      const variants = p.variants
        .map(
          (v) =>
            `${lang === 'bn' ? v.labelBn : v.labelEn} (Price: BDT ${p.priceBDT + (v.priceDeltaBDT || 0)}, Stock: ${v.stock})`
        )
        .join(', ');
      return `- [${p.sku}] ${p.titleBn} / ${p.titleEn} | Category: ${cat} | Base Price: BDT ${p.priceBDT} | Variants: ${variants}`;
    });

  const enabledPayments = Object.entries(db.cms.paymentConfig.methods)
    .filter(([, m]) => m.enabled)
    .map(([key, m]) => `${key.toUpperCase()}: ${lang === 'bn' ? m.displayNameBn : m.displayNameEn}`)
    .join(', ');

  const faqText = db.agentConfig.agentB.allowPolicyFaqLookup
    ? db.cms.pages.faqItems
        .map((f) => `Q: ${lang === 'bn' ? f.questionBn : f.questionEn} A: ${lang === 'bn' ? f.answerBn : f.answerEn}`)
        .join('\n')
    : '';

  const sections = [
    `Tenant: ${db.agentConfig.tenantId} | Brand: ${db.cms.brandNameEn} (${db.cms.brandNameBn})`,
    `Delivery Fees: Inside Dhaka BDT ${db.cms.dhakaDeliveryFee}, Outside Dhaka BDT ${db.cms.outsideDhakaDeliveryFee}, Free over BDT ${db.cms.freeShippingThreshold}`,
    `Enabled Payment Methods: ${enabledPayments || 'COD'}`,
  ];

  if (db.agentConfig.agentB.allowProductCatalogLookup) {
    sections.push(`Live Product Catalog & Stock:\n${lines.join('\n')}`);
  }
  if (faqText) {
    sections.push(`Policies & FAQ:\n${faqText}`);
  }
  if (verifiedOrder) {
    sections.push(
      `Verified Customer Order Status (STRICTLY ONLY FOR THIS VERIFIED USER):\n` +
        `Order ${verifiedOrder.orderNumber} | Status: ${verifiedOrder.status} | Total: BDT ${verifiedOrder.totalBDT} | ` +
        `Payment: ${verifiedOrder.paymentMethod.toUpperCase()} (${verifiedOrder.paymentVerificationStatus || 'manual_unverified'}) | ` +
        `Items: ${verifiedOrder.items.map((i) => `${i.titleEn} (${i.variantLabel}) x${i.quantity}`).join(', ')}`
    );
  }
  return sections.join('\n\n');
}

function checkAndIncrementUsage(cfg: AIProviderConfig): void {
  const today = new Date().toISOString().slice(0, 10);
  if (cfg.lastUsageDate !== today) {
    cfg.lastUsageDate = today;
    cfg.requestsToday = 0;
    cfg.tokensUsedToday = 0;
  }
  if (cfg.dailyRequestLimit > 0 && cfg.requestsToday >= cfg.dailyRequestLimit) {
    throw new Error(`Daily AI request limit (${cfg.dailyRequestLimit}) reached for tenant ${cfg.tenantId}.`);
  }
  cfg.requestsToday += 1;
}

async function fetchWithTimeoutAndRetries(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxRetries: number
): Promise<globalThis.Response> {
  let lastError: unknown;
  const attempts = Math.max(1, Math.min(3, (maxRetries || 0) + 1));
  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(3000, Math.min(60000, timeoutMs || 20000)));
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (response.status >= 500 && i < attempts - 1) {
        continue;
      }
      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upstream AI request failed after retries.');
}

export async function runConfiguredAIText(params: {
  prompt: string;
  lang: Language;
  systemOverride?: string;
  configOverride?: AIProviderConfig;
  verifiedOrder?: Order | null;
  skipCatalogContext?: boolean;
}): Promise<{ text: string; provider: string; model: string }> {
  const db = loadStore();
  const cfg = params.configOverride || db.aiConfig;

  checkAndIncrementUsage(cfg);
  saveStore(db);

  const systemPrompt =
    params.systemOverride ||
    (params.lang === 'bn' ? cfg.systemInstructionBn : cfg.systemInstructionEn);
  const catalogContext = params.skipCatalogContext
    ? ''
    : buildCatalogContext(params.lang, params.verifiedOrder);
  const fullSystem = catalogContext ? `${systemPrompt}\n\n${catalogContext}` : systemPrompt;

  if (cfg.activeProvider === 'gemini') {
    const apiKey =
      resolveServerSecret(cfg.envSecretVarName || 'GEMINI_API_KEY') || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        `Missing server environment variable ${cfg.envSecretVarName || 'GEMINI_API_KEY'}. Please configure it in Settings > Secrets.`
      );
    }
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const modelName = cfg.modelName || 'gemini-4-hydrogen';
    const response = await ai.models.generateContent({
      model: modelName,
      contents: params.prompt,
      config: {
        systemInstruction: fullSystem,
        ...(modelName.startsWith('gemini-4-')
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    });
    const text = response.text?.trim();
    if (!text) throw new Error('Empty response received from Gemini model.');
    cfg.tokensUsedToday += Math.ceil((params.prompt.length + text.length) / 4);
    saveStore(db);
    return { text, provider: 'gemini', model: modelName };
  }

  // Provider-agnostic OpenAI-Compatible / Self-Hosted LLM / Anthropic-Compatible / Custom Webhook
  if (!cfg.baseUrl || !isValidPublicHttpUrl(cfg.baseUrl)) {
    throw new Error(
      'Invalid or private AI Provider Base URL. Provide a valid public https:// endpoint in Admin > AI Config.'
    );
  }
  const secretKey = resolveServerSecret(cfg.envSecretVarName);
  if (!secretKey) {
    throw new Error(
      `Server secret "${cfg.envSecretVarName}" is not set in environment variables.`
    );
  }

  if (cfg.activeProvider === 'openai-compatible' || cfg.activeProvider === 'self-hosted-llm') {
    const base = cfg.baseUrl.replace(/\/$/, '');
    const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    const res = await fetchWithTimeoutAndRetries(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secretKey}`,
          'X-Tenant-Id': cfg.tenantId,
        },
        body: JSON.stringify({
          model: cfg.modelName || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: fullSystem },
            { role: 'user', content: params.prompt },
          ],
        }),
      },
      cfg.timeoutMs,
      cfg.maxRetries
    );
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`${cfg.activeProvider} error (${res.status}): ${errBody.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('Provider returned an empty message.');
    cfg.tokensUsedToday += Math.ceil((params.prompt.length + text.length) / 4);
    saveStore(db);
    return { text, provider: cfg.activeProvider, model: cfg.modelName };
  }

  if (cfg.activeProvider === 'anthropic-compatible') {
    const endpoint = cfg.baseUrl.replace(/\/$/, '') + '/messages';
    const res = await fetchWithTimeoutAndRetries(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': secretKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: cfg.modelName || 'claude-3-5-sonnet-latest',
          max_tokens: 1024,
          system: fullSystem,
          messages: [{ role: 'user', content: params.prompt }],
        }),
      },
      cfg.timeoutMs,
      cfg.maxRetries
    );
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic-compatible provider error (${res.status}): ${errBody.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      content?: Array<{ text?: string }>;
    };
    const text = data.content?.[0]?.text?.trim();
    if (!text) throw new Error('Provider returned an empty message.');
    cfg.tokensUsedToday += Math.ceil((params.prompt.length + text.length) / 4);
    saveStore(db);
    return { text, provider: cfg.activeProvider, model: cfg.modelName };
  }

  // custom-webhook / agent orchestration
  const res = await fetchWithTimeoutAndRetries(
    cfg.baseUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
        'X-Tenant-Id': cfg.tenantId,
      },
      body: JSON.stringify({
        tenantId: cfg.tenantId,
        model: cfg.modelName,
        system: fullSystem,
        prompt: params.prompt,
        lang: params.lang,
      }),
    },
    cfg.timeoutMs,
    cfg.maxRetries
  );
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Custom AI webhook error (${res.status}): ${errBody.slice(0, 200)}`);
  }
  const data = (await res.json()) as { text?: string; reply?: string; output?: string };
  const text = (data.text || data.reply || data.output || '').trim();
  if (!text) throw new Error('Custom AI webhook did not return text/reply/output.');
  cfg.tokensUsedToday += Math.ceil((params.prompt.length + text.length) / 4);
  saveStore(db);
  return { text, provider: cfg.activeProvider, model: cfg.modelName };
}
