import type { WorkerEnv } from './supabaseAuth';

export const CF_RATE_LIMITER_BASE_THRESHOLD = 120;

export interface RateLimitDecision {
  allowed: boolean;
  source: 'cf_binding' | 'memory' | 'unavailable';
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  unavailable?: boolean;
}

const memoryBuckets = new Map<string, { count: number; resetAtMs: number }>();

export function resetInMemoryRateLimitsForTest(): void {
  memoryBuckets.clear();
}

export async function checkDistributedRateLimit(params: {
  ip: string;
  bucket: string;
  max: number;
  windowSeconds: number;
  env: WorkerEnv;
  ctx?: { waitUntil?: (p: Promise<unknown>) => void };
}): Promise<RateLimitDecision> {
  const { ip, bucket, max, windowSeconds, env } = params;
  const safeMax = Math.max(1, Math.floor(max));
  const safeWindow = Math.max(1, Math.floor(windowSeconds));
  const isProd = (env.ENVIRONMENT || '').trim().toLowerCase() === 'production';
  const key = `${bucket}:${ip || 'unknown'}`;

  if (env.RATE_LIMITER && typeof env.RATE_LIMITER.limit === 'function') {
    const delta = Math.max(1, Math.ceil(CF_RATE_LIMITER_BASE_THRESHOLD / safeMax));
    try {
      const outcome = await env.RATE_LIMITER.limit({ key, delta });
      if (outcome.success) {
        return {
          allowed: true,
          source: 'cf_binding',
          limit: safeMax,
          remaining: Math.max(0, safeMax - 1),
          retryAfterSeconds: safeWindow,
        };
      }
      return {
        allowed: false,
        source: 'cf_binding',
        limit: safeMax,
        remaining: 0,
        retryAfterSeconds: safeWindow,
      };
    } catch {
      if (isProd) {
        return {
          allowed: false,
          source: 'unavailable',
          limit: safeMax,
          remaining: 0,
          retryAfterSeconds: safeWindow,
          unavailable: true,
        };
      }
    }
  } else if (isProd) {
    return {
      allowed: false,
      source: 'unavailable',
      limit: safeMax,
      remaining: 0,
      retryAfterSeconds: safeWindow,
      unavailable: true,
    };
  }

  // Non-production bounded in-memory sliding window fallback
  const now = Date.now();
  if (memoryBuckets.size > 10000) {
    memoryBuckets.clear();
  }
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAtMs <= now) {
    memoryBuckets.set(key, { count: 1, resetAtMs: now + safeWindow * 1000 });
    return {
      allowed: true,
      source: 'memory',
      limit: safeMax,
      remaining: Math.max(0, safeMax - 1),
      retryAfterSeconds: safeWindow,
    };
  }

  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
  if (existing.count >= safeMax) {
    return {
      allowed: false,
      source: 'memory',
      limit: safeMax,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    source: 'memory',
    limit: safeMax,
    remaining: Math.max(0, safeMax - existing.count),
    retryAfterSeconds,
  };
}

export function rateLimitExceededResponse(
  decision: RateLimitDecision,
  message: string,
  extraHeaders?: Record<string, string>
): Response {
  const headers: Record<string, string> = {
    'Retry-After': String(Math.max(1, decision.retryAfterSeconds)),
    ...(extraHeaders || {}),
  };

  if (decision.unavailable) {
    return Response.json(
      {
        error: `${message} Security rate limiter is temporarily unavailable.`,
        retryAfterSeconds: decision.retryAfterSeconds,
      },
      { status: 503, headers }
    );
  }

  headers['X-RateLimit-Limit'] = String(decision.limit);
  headers['X-RateLimit-Remaining'] = String(decision.remaining);

  return Response.json(
    {
      error: message,
      retryAfterSeconds: decision.retryAfterSeconds,
    },
    { status: 429, headers }
  );
}
