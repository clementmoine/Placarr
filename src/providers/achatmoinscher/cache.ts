import { createTtlCache } from "@/lib/cache";
export type AchatMoinsCherSearchHit = {
  productId: string;
  title: string;
};

const SEARCH_TTL_MS = 15 * 60 * 1000;
const PRODUCT_HTML_TTL_MS = 30 * 60 * 1000;

const searchHitsCache = createTtlCache<AchatMoinsCherSearchHit[]>({
  ttlMs: SEARCH_TTL_MS,
  max: 500,
});
const productHtmlCache = createTtlCache<string>({
  ttlMs: PRODUCT_HTML_TTL_MS,
  max: 200,
});

function normalizeSearchKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

export function resetAchatMoinsCherResponseCacheForTests(): void {
  searchHitsCache.clear();
  productHtmlCache.clear();
}

export function getCachedAchatMoinsCherSearchHits(
  query: string,
): AchatMoinsCherSearchHit[] | undefined {
  const key = normalizeSearchKey(query);
  if (!key) return undefined;
  return searchHitsCache.get(key);
}

export function cacheAchatMoinsCherSearchHits(
  query: string,
  hits: AchatMoinsCherSearchHit[],
): void {
  const key = normalizeSearchKey(query);
  if (!key) return;
  searchHitsCache.set(key, hits);
}

export function getCachedAchatMoinsCherProductHtml(
  productId: string,
): string | undefined {
  const key = productId.trim();
  if (!key) return undefined;
  return productHtmlCache.get(key);
}

export function cacheAchatMoinsCherProductHtml(
  productId: string,
  html: string,
): void {
  const key = productId.trim();
  if (!key) return;
  productHtmlCache.set(key, html);
}
