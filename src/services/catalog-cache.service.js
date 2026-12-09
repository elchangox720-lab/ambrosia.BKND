const CACHE_TTL_MS = 60 * 1000;

let menuCache = null;

export function readMenuCache() {
  if (!menuCache) return null;

  if (Date.now() > menuCache.expiresAt) {
    menuCache = null;
    return null;
  }

  return menuCache.payload;
}

export function writeMenuCache(payload) {
  menuCache = {
    payload,
    expiresAt: Date.now() + CACHE_TTL_MS
  };
}

export function invalidateMenuCache() {
  menuCache = null;
}
