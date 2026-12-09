import type { EbayPrices, EbayProduct } from "./ebayConfig";
import { createTtlCache } from "@/lib/cache";

const GTIN_CACHE_TTL_MS = 30 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const PRICE_CACHE_TTL_MS = 30 * 60 * 1000;
const BROWSE_SUMMARY_TTL_MS = 30 * 60 * 1000;

/** Raw Browse `itemSummaries` — shared SearchYield for listings + prices. */
export type EbayBrowseSummary = {
  title?: string | null;
  image?: { imageUrl?: string | null } | null;
  thumbnailImages?: Array<{ imageUrl?: string | null }> | null;
  price?: { value?: string | null; currency?: string | null } | null;
  condition?: string | null;
  itemWebUrl?: string | null;
};

const gtinCache = createTtlCache<EbayProduct[]>({
  ttlMs: GTIN_CACHE_TTL_MS,
  max: 500,
});
const searchCache = createTtlCache<EbayProduct[]>({
  ttlMs: SEARCH_CACHE_TTL_MS,
  max: 500,
});
const priceCache = createTtlCache<EbayPrices | null>({
  ttlMs: PRICE_CACHE_TTL_MS,
  max: 500,
});
const browseSummaryCache = createTtlCache<EbayBrowseSummary[]>({
  ttlMs: BROWSE_SUMMARY_TTL_MS,
  max: 500,
});

function normalizeGtinKey(gtin: string): string {
  return gtin.replace(/[^\d]/g, "").trim();
}

function normalizeSearchKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

export function ebayBrowseGtinCacheKey(gtin: string): string {
  const digits = normalizeGtinKey(gtin);
  return digits ? `gtin:${digits}` : "";
}

export function ebayBrowseQueryCacheKey(query: string): string {
  const key = normalizeSearchKey(query);
  return key ? `q:${key}` : "";
}

export function resetEbayResponseCacheForTests(): void {
  gtinCache.clear();
  searchCache.clear();
  priceCache.clear();
  browseSummaryCache.clear();
}

export function getCachedEbayBrowseSummaries(
  cacheKey: string,
): EbayBrowseSummary[] | undefined {
  if (!cacheKey) return undefined;
  return browseSummaryCache.get(cacheKey);
}

export function cacheEbayBrowseSummaries(
  cacheKey: string,
  items: EbayBrowseSummary[],
): void {
  if (!cacheKey) return;
  browseSummaryCache.set(cacheKey, items);
}

export function getCachedEbayGtinProducts(
  gtin: string,
): EbayProduct[] | undefined {
  const key = normalizeGtinKey(gtin);
  if (!key) return undefined;
  return gtinCache.get(key);
}

export function cacheEbayGtinProducts(
  gtin: string,
  products: EbayProduct[],
): void {
  const key = normalizeGtinKey(gtin);
  if (!key) return;
  gtinCache.set(key, products);
}

export function getCachedEbaySearchProducts(
  query: string,
): EbayProduct[] | undefined {
  const key = normalizeSearchKey(query);
  if (!key) return undefined;
  return searchCache.get(key);
}

export function cacheEbaySearchProducts(
  query: string,
  products: EbayProduct[],
): void {
  const key = normalizeSearchKey(query);
  if (!key) return;
  searchCache.set(key, products);
}

export function getCachedEbayPrices(
  query: string,
): EbayPrices | null | undefined {
  const key = normalizeSearchKey(query);
  if (!key) return undefined;
  return priceCache.get(key);
}

export function cacheEbayPrices(
  query: string,
  prices: EbayPrices | null,
): void {
  const key = normalizeSearchKey(query);
  if (!key) return;
  priceCache.set(key, prices);
}
