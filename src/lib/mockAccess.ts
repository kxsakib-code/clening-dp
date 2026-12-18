const LOCAL_AND_PREVIEW_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
]);

const KNOWN_PRODUCTION_HOSTS = new Set([
  'fuglucollection.com',
  'www.fuglucollection.com',
  'dpstudio.com',
  'www.dpstudio.com',
  'digitalpointfashion.com',
  'www.digitalpointfashion.com',
]);

const AI_STUDIO_PREVIEW_HOST_RE =
  /^ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/;

const APPROVED_PREVIEW_SUFFIXES = [
  '.pages.dev',
  '.aistudio.google.com',
  '.googleusercontent.com',
  '.local',
];

export function normalizeHostname(hostname?: string): string {
  const trimmed = (hostname || '').trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx !== -1) {
      return trimmed.slice(0, closeIdx + 1);
    }
  }
  const firstColon = trimmed.indexOf(':');
  if (firstColon !== -1 && trimmed.indexOf(':', firstColon + 1) === -1) {
    return trimmed.replace(/:\d+$/, '');
  }
  return trimmed;
}

function parseApprovedPreviewHosts(csv?: string): Set<string> {
  const result = new Set<string>();
  if (!csv) return result;
  for (const raw of csv.split(',')) {
    const host = normalizeHostname(raw);
    if (!host) continue;
    // Reject wildcards, bare TLDs, and known production hosts
    if (host.includes('*') || (!host.includes('.') && host !== 'localhost')) continue;
    if (KNOWN_PRODUCTION_HOSTS.has(host)) continue;
    result.add(host);
  }
  return result;
}

export function isApprovedPreviewHostname(
  hostname?: string,
  approvedPreviewHostsCsv?: string
): boolean {
  const host = normalizeHostname(hostname);
  if (!host || KNOWN_PRODUCTION_HOSTS.has(host)) return false;
  if (LOCAL_AND_PREVIEW_HOSTS.has(host)) return true;
  if (AI_STUDIO_PREVIEW_HOST_RE.test(host)) return true;
  if (APPROVED_PREVIEW_SUFFIXES.some((suffix) => host.length > suffix.length && host.endsWith(suffix))) {
    return true;
  }
  const customHosts = parseApprovedPreviewHosts(approvedPreviewHostsCsv);
  return customHosts.has(host);
}

export function isProductionHostname(
  hostname?: string,
  approvedPreviewHostsCsv?: string
): boolean {
  const host = normalizeHostname(hostname);
  if (!host) return true;
  if (KNOWN_PRODUCTION_HOSTS.has(host)) return true;
  if (isApprovedPreviewHostname(host, approvedPreviewHostsCsv)) return false;
  return true;
}

export function evaluateFrontendMockAccess(params: {
  isDev?: boolean;
  isProdBuild?: boolean;
  environment?: string;
  enableMockFallback?: string;
  hostname?: string;
  approvedPreviewHosts?: string;
}): boolean {
  const host = normalizeHostname(params.hostname);
  if (isProductionHostname(host, params.approvedPreviewHosts)) {
    return false;
  }

  const envName = (params.environment || '').trim().toLowerCase();
  if (envName === 'production' || envName === 'prod' || envName === 'staging') {
    return false;
  }

  const mockFlag = (params.enableMockFallback || '').trim().toLowerCase();
  if (mockFlag === 'false') {
    return false;
  }
  if (mockFlag && mockFlag !== 'true') {
    return false;
  }

  // Production bundles (vite build / vite preview / Pages deploy) fail closed
  // unless explicitly configured as an approved preview/test environment AND on an approved preview host.
  if (params.isProdBuild) {
    return (
      (envName === 'preview' || envName === 'test') &&
      mockFlag === 'true' &&
      isApprovedPreviewHostname(host, params.approvedPreviewHosts)
    );
  }

  if (params.isDev) {
    return isApprovedPreviewHostname(host, params.approvedPreviewHosts);
  }

  if (envName === 'development' || envName === 'test' || envName === 'preview') {
    return (
      mockFlag === 'true' &&
      isApprovedPreviewHostname(host, params.approvedPreviewHosts)
    );
  }

  return false;
}
