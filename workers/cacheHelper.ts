export const STOREFRONT_CACHE_URL = 'https://cache.dpstudio.internal/v1/storefront';
export const AGENT_B_CATALOG_CACHE_URL = 'https://cache.dpstudio.internal/v1/agent-b-catalog';

interface WorkerCacheStorageLike {
  default?: {
    match: (req: string | Request) => Promise<Response | undefined>;
    put: (req: string | Request, res: Response) => Promise<void>;
    delete: (req: string | Request) => Promise<boolean>;
  };
}

function getEdgeCache(): WorkerCacheStorageLike['default'] | null {
  try {
    const cacheStorage = (globalThis as { caches?: WorkerCacheStorageLike }).caches;
    return cacheStorage?.default ?? null;
  } catch {
    return null;
  }
}

export async function readCachedJson<T>(cacheUrl: string): Promise<T | null> {
  const cache = getEdgeCache();
  if (!cache) return null;
  try {
    const hit = await cache.match(cacheUrl);
    if (!hit) return null;
    return (await hit.json()) as T;
  } catch {
    return null;
  }
}

export async function writeCachedJson(
  cacheUrl: string,
  data: unknown,
  ttlSeconds: number,
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<void> {
  const cache = getEdgeCache();
  if (!cache) return;
  const response = Response.json(data, {
    headers: {
      'Cache-Control': `public, max-age=${Math.max(10, Math.floor(ttlSeconds))}`,
    },
  });
  const writePromise = cache.put(cacheUrl, response).catch(() => undefined);
  if (ctx?.waitUntil) {
    ctx.waitUntil(writePromise);
  } else {
    await writePromise;
  }
}

export async function purgeStorefrontCaches(
  ctx?: { waitUntil?: (p: Promise<unknown>) => void }
): Promise<void> {
  const cache = getEdgeCache();
  if (!cache) return;
  const purgePromise = Promise.all([
    cache.delete(STOREFRONT_CACHE_URL).catch(() => false),
    cache.delete(AGENT_B_CATALOG_CACHE_URL).catch(() => false),
  ]);
  if (ctx?.waitUntil) {
    ctx.waitUntil(purgePromise);
  } else {
    await purgePromise;
  }
}
