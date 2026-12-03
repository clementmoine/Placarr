/**
 * Shopify promote/reuse of durable SearchYield (typed product handles)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Callers pass the shop registry id (`config.id`); core never hardcodes shops.
 */
import { createSearchEvidenceStore } from "@/providers/shared/searchEvidence";

function isShopifySearchHandles(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => typeof row === "string" && row.trim().length > 0);
}

function isShopifySearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/search") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("/search") && url.includes("q=");
  }
}

const searchEvidence = createSearchEvidenceStore({
  isSearchUrl: isShopifySearchUrl,
  isYield: isShopifySearchHandles,
});

/** Fresh SearchYield handles for a `/search?q=` URL, or null. */
export const readShopifySearchEvidence = searchEvidence.read;

/** Persist typed search handles so worker can skip repeating the same search GET. */
export const promoteShopifySearchEvidence = searchEvidence.promote;
