import { normalizeHostname } from './mockAccess';

const PLACEHOLDER_TOKENS = [
  '<DPFASHION_STAGING_DOMAIN>',
  '<DPFASHION_PRODUCTION_DOMAIN>',
  '<YOUR-DOMAIN>',
  '<YOUR_DOMAIN>',
  'YOURDOMAIN',
];

export function isPlaceholderConfigValue(raw?: string | null): boolean {
  const value = (raw || '').trim();
  if (!value) return true;
  if (/<[^>\s]{2,}>/.test(value)) return true;
  const upper = value.toUpperCase();
  if (PLACEHOLDER_TOKENS.some((tok) => upper.includes(tok))) return true;
  const lower = value.toLowerCase();
  if (
    lower.includes('.example') ||
    lower.endsWith('example.com') ||
    lower.includes('@example.com') ||
    lower.includes('yourdomain.')
  ) {
    return true;
  }
  return false;
}

export function resolveCanonicalAppOrigin(
  requestUrlOrOrigin: string,
  configuredAppUrl?: string
): string {
  const candidate = (configuredAppUrl || '').trim().replace(/\/+$/, '');
  if (candidate && !isPlaceholderConfigValue(candidate)) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed APP_URL and fall back to active request origin
    }
  }

  const reqRaw = (requestUrlOrOrigin || '').trim().replace(/\/+$/, '');
  if (reqRaw && !isPlaceholderConfigValue(reqRaw)) {
    try {
      const parsedReq = new URL(reqRaw);
      if (parsedReq.protocol === 'https:' || parsedReq.protocol === 'http:') {
        return parsedReq.origin;
      }
    } catch {
      // Ignore malformed request origin
    }
  }

  return '';
}

export function resolveConfiguredSenderEmail(configuredEmailFrom?: string): string | null {
  const raw = (configuredEmailFrom || '').trim();
  if (!raw || isPlaceholderConfigValue(raw)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return null;
  return raw;
}

export function resolveGuestCheckoutFallbackEmail(
  requestUrlOrOrigin: string,
  configuredAppUrl?: string
): string {
  const origin = resolveCanonicalAppOrigin(requestUrlOrOrigin, configuredAppUrl);
  if (origin) {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      if (
        host &&
        host !== 'localhost' &&
        host !== '127.0.0.1' &&
        host.includes('.') &&
        !isPlaceholderConfigValue(host)
      ) {
        return `guest@${host}`;
      }
    } catch {
      // Fall through to RFC 2606 non-routable fallback
    }
  }
  return 'guest@dpfashion.example';
}

export function parseOriginAllowlist(csv?: string): string[] {
  if (!csv) return [];
  const origins: string[] = [];
  for (const raw of csv.split(',')) {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (!trimmed || isPlaceholderConfigValue(trimmed)) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        origins.push(parsed.origin);
      }
    } catch {
      // Skip invalid origin entries
    }
  }
  return origins;
}

export function parseHostnameList(csv?: string): Set<string> {
  const hosts = new Set<string>();
  if (!csv) return hosts;
  for (const raw of csv.split(',')) {
    const trimmed = raw.trim();
    if (!trimmed || isPlaceholderConfigValue(trimmed)) continue;
    let candidate = trimmed;
    if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
      try {
        candidate = new URL(candidate).hostname;
      } catch {
        continue;
      }
    } else if (candidate.includes('/')) {
      candidate = candidate.split('/')[0];
    }
    const host = normalizeHostname(candidate);
    if (!host || host.includes('*') || (!host.includes('.') && host !== 'localhost')) {
      continue;
    }
    hosts.add(host);
  }
  return hosts;
}

const EMAIL_ONLY_DOMAINS = ['trisutro.bond'];

export function isEmailOnlyDomainHostname(hostname?: string | null): boolean {
  const host = normalizeHostname(hostname || '');
  if (!host) return false;
  return EMAIL_ONLY_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
}

export function validateAuthRedirectTarget(
  targetUrl: string,
  allowedOrigins: string[]
): { valid: true; url: string } | { valid: false; reason: string } {
  const trimmed = (targetUrl || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'Redirect URL is empty.' };
  }
  if (/[\r\n\0\\]/.test(trimmed) || trimmed.startsWith('//')) {
    return { valid: false, reason: 'Relative protocol or control characters are not allowed in redirect URLs.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Redirect URL must be a valid absolute URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Redirect URL must use http or https.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Embedded credentials are not allowed in redirect URLs.' };
  }
  if (isEmailOnlyDomainHostname(parsed.hostname)) {
    return {
      valid: false,
      reason: 'Email sending domain cannot be used as an application redirect destination.',
    };
  }
  const normalizedAllowed = new Set(
    allowedOrigins
      .map((o) => {
        try {
          return new URL(o).origin;
        } catch {
          return '';
        }
      })
      .filter(Boolean)
  );
  if (!normalizedAllowed.has(parsed.origin)) {
    return { valid: false, reason: `Redirect origin ${parsed.origin} is not in the storefront allowlist.` };
  }
  return { valid: true, url: parsed.toString() };
}

export function buildSafeAuthRedirectUrl(params: {
  redirectPath?: string;
  currentOrigin?: string;
  configuredAppUrl?: string;
  allowedOriginsCsv?: string;
}): string | undefined {
  const rawPath = (params.redirectPath || '/account').trim();
  if (/[\r\n\0\\]/.test(rawPath) || rawPath.startsWith('//')) {
    return undefined;
  }

  const baseOrigin = resolveCanonicalAppOrigin(
    params.currentOrigin || '',
    params.configuredAppUrl
  );
  if (!baseOrigin || isEmailOnlyDomainHostname(new URL(baseOrigin).hostname)) {
    return undefined;
  }

  const allowedOrigins = Array.from(
    new Set([baseOrigin, ...parseOriginAllowlist(params.allowedOriginsCsv)])
  );

  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    const check = validateAuthRedirectTarget(rawPath, allowedOrigins);
    return check.valid ? check.url : `${baseOrigin}/account`;
  }

  const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const candidate = `${baseOrigin}${cleanPath}`;
  const check = validateAuthRedirectTarget(candidate, allowedOrigins);
  return check.valid ? check.url : undefined;
}

