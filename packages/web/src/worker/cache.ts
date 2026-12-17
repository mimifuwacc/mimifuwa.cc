export function getEdgeCache() {
  return typeof caches === "undefined"
    ? undefined
    : (caches as CacheStorage & { default?: Cache }).default;
}

export async function matchCacheBestEffort(cache: Cache | undefined, key: Request) {
  if (!cache) return undefined;
  try {
    return await cache.match(key);
  } catch {
    return undefined;
  }
}

export async function putCacheBestEffort(
  cache: Cache | undefined,
  key: Request,
  response: Response,
) {
  if (!cache) return;
  try {
    await cache.put(key, response.clone());
  } catch {
    // Caching is an optimization; return the successful upstream response anyway.
  }
}
