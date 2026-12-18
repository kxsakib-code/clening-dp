import {
  isApprovedPreviewHostname,
  isProductionHostname,
  normalizeHostname,
} from '../src/lib/mockAccess';

export interface WorkerRateLimiterBinding {
  limit: (opts: { key: string; delta?: number }) => Promise<{ success: boolean }>;
}

export interface WorkerEnv {
  ENVIRONMENT?: string;
  ENABLE_MOCK_FALLBACK?: string;
  APPROVED_PREVIEW_HOSTS?: string;
  STAGING_HOSTNAMES?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ALLOWED_ORIGINS?: string;
  ALLOWED_ORIGIN?: string;
  APP_URL?: string;
  TURNSTILE_SECRET_KEY?: string;
  SSLCZ_STORE_ID?: string;
  SSLCZ_STORE_PASSWD?: string;
  SSLCZ_SANDBOX?: string;
  META_PIXEL_ID?: string;
  META_CAPI_ACCESS_TOKEN?: string;
  META_TEST_EVENT_CODE?: string;
  RESEND_API_KEY?: string;
  POSTMARK_SERVER_TOKEN?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_FROM?: string;
  EMAIL_SENDER_NAME?: string;
  INITIAL_SUPER_ADMIN_EMAIL?: string;
  RATE_LIMITER?: WorkerRateLimiterBinding;
  ASSETS?: { fetch: (request: Request | string) => Promise<Response> };
}

export interface VerifiedSupabaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  accessToken: string;
}

export function hasSupabaseServiceRole(env: WorkerEnv): boolean {
  const url = (env.SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return Boolean(url && key && url.startsWith('http'));
}

export const MOCK_AUTH_TOKENS = new Set(['mock-admin-token', 'mock-customer-token']);
export const MOCK_USER_IDS = new Set(['mock-admin-1', 'demo-admin-1', 'demo-cust-1']);

export function isMockAuthUser(user: VerifiedSupabaseUser | null | undefined): boolean {
  if (!user) return false;
  return MOCK_AUTH_TOKENS.has(user.accessToken) || MOCK_USER_IDS.has(user.uid);
}

export function resolveRequestMockHostname(request: Request, env?: WorkerEnv): string {
  let urlHost = '';
  try {
    urlHost = normalizeHostname(new URL(request.url).hostname);
  } catch {
    urlHost = '';
  }
  if (!urlHost) return '';

  // Never allow X-Forwarded-Host or Host spoofing to unlock mock mode,
  // and fail closed if a forwarded header indicates a non-approved/production host.
  const approvedCsv = env?.APPROVED_PREVIEW_HOSTS;
  if (isProductionHostname(urlHost, approvedCsv)) {
    return urlHost;
  }

  const fwdRaw = request.headers.get('X-Forwarded-Host') || '';
  const hostRaw = request.headers.get('Host') || '';
  for (const rawHeader of [fwdRaw, hostRaw]) {
    if (!rawHeader.trim()) continue;
    const headerHost = normalizeHostname(rawHeader.split(',')[0]);
    if (headerHost && isProductionHostname(headerHost, approvedCsv)) {
      return headerHost;
    }
  }

  return urlHost;
}

export function isMockFallbackAllowed(env: WorkerEnv, requestHost?: string): boolean {
  const host = normalizeHostname(requestHost);
  if (isProductionHostname(host, env.APPROVED_PREVIEW_HOSTS)) {
    return false;
  }

  const environment = (env.ENVIRONMENT || '').trim().toLowerCase();
  if (environment !== 'development' && environment !== 'test' && environment !== 'preview') {
    return false;
  }

  const flag = (env.ENABLE_MOCK_FALLBACK || '').trim().toLowerCase();
  if (flag === 'false') {
    return false;
  }
  if (flag && flag !== 'true') {
    return false;
  }

  if (environment === 'preview') {
    return (
      flag === 'true' &&
      isApprovedPreviewHostname(host, env.APPROVED_PREVIEW_HOSTS)
    );
  }

  return isApprovedPreviewHostname(host, env.APPROVED_PREVIEW_HOSTS);
}

export function logWorkerEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  data?: Record<string, unknown>
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(data ? { data } : {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function withPromiseTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'operation'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getSupabaseHeaders(env: WorkerEnv, preferService = true): Record<string, string> {
  const key = preferService
    ? (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '').trim()
    : (env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
}

export async function verifySupabaseToken(
  authHeader: string | null,
  env: WorkerEnv,
  requestHost?: string
): Promise<VerifiedSupabaseUser | null> {
  const raw = (authHeader || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return null;
  const token = raw.slice(7).trim();
  if (!token) return null;

  if (MOCK_AUTH_TOKENS.has(token)) {
    if (token === 'mock-admin-token' && isMockFallbackAllowed(env, requestHost)) {
      return {
        uid: 'mock-admin-1',
        email: 'admin@dpstudio.local',
        emailVerified: true,
        accessToken: token,
      };
    }
    return null;
  }

  const baseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!baseUrl || !apiKey) return null;

  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/auth/v1/user`,
      {
        method: 'GET',
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${token}`,
        },
      },
      6000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      id?: string;
      email?: string;
      email_confirmed_at?: string | null;
    };
    if (!data?.id || MOCK_USER_IDS.has(data.id)) return null;
    return {
      uid: data.id,
      email: data.email,
      emailVerified: Boolean(data.email_confirmed_at),
      accessToken: token,
    };
  } catch {
    return null;
  }
}

export async function verifyAdminRole(
  user: VerifiedSupabaseUser | null,
  env: WorkerEnv,
  requestHost?: string
): Promise<'super_admin' | 'admin' | null> {
  if (!user) return null;
  if (MOCK_USER_IDS.has(user.uid) || MOCK_AUTH_TOKENS.has(user.accessToken)) {
    if (
      user.uid === 'mock-admin-1' &&
      user.accessToken === 'mock-admin-token' &&
      isMockFallbackAllowed(env, requestHost)
    ) {
      return 'super_admin';
    }
    return null;
  }
  if (!hasSupabaseServiceRole(env)) return null;

  const uidRows = await supabaseRestSelect(
    'admins',
    `select=uid,role&uid=eq.${encodeURIComponent(user.uid)}&limit=2`,
    env
  ).catch(() => []);

  if (uidRows.length === 1) {
    const rawRole = String(uidRows[0]?.role || '');
    if (rawRole === 'super_admin') return 'super_admin';
    if (rawRole === 'admin') return 'admin';
    return null;
  }
  if (uidRows.length > 1) {
    return null;
  }

  if (user.email && user.emailVerified) {
    const emailRows = await supabaseRestSelect(
      'admins',
      `select=uid,role&email=eq.${encodeURIComponent(user.email.toLowerCase())}&limit=2`,
      env
    ).catch(() => []);

    if (emailRows.length === 1) {
      const rawRole = String(emailRows[0]?.role || '');
      if (rawRole === 'super_admin') return 'super_admin';
      if (rawRole === 'admin') return 'admin';
      return null;
    }
    if (emailRows.length > 1) {
      return null;
    }
  }

  return null;
}

export async function verifyAdminAccess(
  user: VerifiedSupabaseUser | null,
  env: WorkerEnv,
  requestHost?: string
): Promise<boolean> {
  const role = await verifyAdminRole(user, env, requestHost);
  return role === 'super_admin' || role === 'admin';
}

export async function verifyTurnstileToken(
  token: string | undefined,
  ip: string,
  env: WorkerEnv,
  requestHost?: string
): Promise<{ ok: boolean; status?: number; reason?: string }> {
  const secret = (env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    if (isMockFallbackAllowed(env, requestHost)) {
      return { ok: true };
    }
    return {
      ok: false,
      status: 503,
      reason: 'Bot protection (TURNSTILE_SECRET_KEY) is not configured on the server.',
    };
  }

  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    if (isMockFallbackAllowed(env, requestHost)) {
      return { ok: true };
    }
    return {
      ok: false,
      status: 400,
      reason: 'Human verification token is required.',
    };
  }

  try {
    const form = new URLSearchParams({
      secret,
      response: cleanToken,
      ...(ip && ip !== 'local' ? { remoteip: ip } : {}),
    });
    const res = await fetchWithTimeout(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      6000
    );
    const data = (await res.json().catch(() => ({}))) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success) {
      return { ok: true };
    }
    return {
      ok: false,
      status: 400,
      reason: 'Human verification failed. Please retry the security check.',
    };
  } catch {
    return {
      ok: false,
      status: 503,
      reason: 'Could not reach verification service. Please try again.',
    };
  }
}

export async function supabaseRestSelect(
  table: string,
  query: string,
  env: WorkerEnv
): Promise<Array<Record<string, unknown>>> {
  const baseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return [];
  const q = query ? `?${query}` : '';
  const res = await fetchWithTimeout(
    `${baseUrl}/rest/v1/${table}${q}`,
    {
      method: 'GET',
      headers: getSupabaseHeaders(env, true),
    },
    8000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Supabase select(${table}) failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const rows = (await res.json().catch(() => [])) as unknown;
  return Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [];
}

export async function supabaseRestSelectPaged(
  table: string,
  query: string,
  env: WorkerEnv,
  _userToken?: string
): Promise<{ rows: Array<Record<string, unknown>>; total: number }> {
  const baseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return { rows: [], total: 0 };
  const q = query ? `?${query}` : '';
  const res = await fetchWithTimeout(
    `${baseUrl}/rest/v1/${table}${q}`,
    {
      method: 'GET',
      headers: {
        ...getSupabaseHeaders(env, true),
        Prefer: 'count=exact',
      },
    },
    8000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Supabase paged select(${table}) failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const rows = (await res.json().catch(() => [])) as unknown;
  const arr = Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [];
  const range = res.headers.get('Content-Range') || '';
  const totalMatch = /\/(\d+)$/.exec(range);
  const total = totalMatch ? Number(totalMatch[1]) : arr.length;
  return { rows: arr, total };
}

export async function supabaseRestGetOne(
  table: string,
  filterQuery: string,
  env: WorkerEnv
): Promise<Record<string, unknown> | null> {
  const q = filterQuery.includes('limit=') ? filterQuery : `${filterQuery}&limit=1`;
  const rows = await supabaseRestSelect(table, q, env);
  return rows[0] || null;
}

export async function supabaseRestUpsert(params: {
  table: string;
  row: Record<string, unknown>;
  env: WorkerEnv;
  onConflict?: string;
}): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const baseUrl = (params.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || !hasSupabaseServiceRole(params.env)) {
    return { ok: false, error: 'Supabase service role credentials are not configured.' };
  }
  const qs = params.onConflict ? `?on_conflict=${encodeURIComponent(params.onConflict)}` : '';
  const res = await fetchWithTimeout(
    `${baseUrl}/rest/v1/${params.table}${qs}`,
    {
      method: 'POST',
      headers: {
        ...getSupabaseHeaders(params.env, true),
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(params.row),
    },
    8000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, error: errText.slice(0, 300) || `HTTP ${res.status}` };
  }
  const data = await res.json().catch(() => null);
  return { ok: true, data };
}

export async function supabaseRestUpdate(params: {
  table: string;
  filterQuery: string;
  patch: Record<string, unknown>;
  env: WorkerEnv;
}): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const baseUrl = (params.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || !hasSupabaseServiceRole(params.env)) {
    return { ok: false, error: 'Supabase service role credentials are not configured.' };
  }
  const res = await fetchWithTimeout(
    `${baseUrl}/rest/v1/${params.table}?${params.filterQuery}`,
    {
      method: 'PATCH',
      headers: {
        ...getSupabaseHeaders(params.env, true),
        Prefer: 'return=representation',
      },
      body: JSON.stringify(params.patch),
    },
    8000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, error: errText.slice(0, 300) || `HTTP ${res.status}` };
  }
  const data = await res.json().catch(() => null);
  return { ok: true, data };
}

export async function supabaseRestDelete(params: {
  table: string;
  filterQuery: string;
  env: WorkerEnv;
}): Promise<{ ok: boolean; error?: string }> {
  const baseUrl = (params.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || !hasSupabaseServiceRole(params.env)) {
    return { ok: false, error: 'Supabase service role credentials are not configured.' };
  }
  const res = await fetchWithTimeout(
    `${baseUrl}/rest/v1/${params.table}?${params.filterQuery}`,
    {
      method: 'DELETE',
      headers: getSupabaseHeaders(params.env, true),
    },
    8000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, error: errText.slice(0, 300) || `HTTP ${res.status}` };
  }
  return { ok: true };
}

export async function supabaseServiceRpc<T = Record<string, unknown>>(
  fnName: string,
  args: Record<string, unknown>,
  env: WorkerEnv,
  timeoutMs = 10000
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const baseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || !hasSupabaseServiceRole(env)) {
    return { ok: false, status: 503, error: 'Supabase service role credentials are missing.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/rest/v1/rpc/${encodeURIComponent(fnName)}`,
      {
        method: 'POST',
        headers: getSupabaseHeaders(env, true),
        body: JSON.stringify(args),
      },
      timeoutMs
    );
    const payload = (await res.json().catch(() => null)) as
      | { message?: string; details?: string; hint?: string; error?: string }
      | T
      | null;
    if (!res.ok) {
      const errObj = payload as { message?: string; details?: string; error?: string } | null;
      return {
        ok: false,
        status: res.status,
        error: errObj?.message || errObj?.error || errObj?.details || `RPC ${fnName} failed (${res.status})`,
      };
    }
    return { ok: true, data: payload as T };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : `RPC ${fnName} network error`,
    };
  }
}
