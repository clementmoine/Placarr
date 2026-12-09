import { createTtlCache } from "@/lib/cache";
const HTML_TTL_MS = 30 * 60 * 1000;

const htmlCache = createTtlCache<string>({
  ttlMs: HTML_TTL_MS,
  max: 200,
});

function normalizeCacheKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    // Search: keep q= ; product: strip query (canonical).
    if (parsed.pathname.includes("/search")) {
      const q = parsed.searchParams
        .get("q")
        ?.trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
      return q ? `search:${q}` : parsed.toString();
    }
    parsed.search = "";
    return `p:${parsed.toString()}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export function resetBackMarketResponseCacheForTests(): void {
  htmlCache.clear();
}

export function getCachedBackMarketHtml(url: string): string | undefined {
  const key = normalizeCacheKey(url);
  if (!key) return undefined;
  return htmlCache.get(key);
}

export function cacheBackMarketHtml(url: string, html: string): void {
  const key = normalizeCacheKey(url);
  if (!key || !html) return;
  htmlCache.set(key, html);
}
