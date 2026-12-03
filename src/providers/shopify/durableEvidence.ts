/**
 * Shopify promote/reuse of durable SearchYield (typed product handles)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Callers pass the shop registry id (`config.id`); core never hardcodes shops.
 */
import {
  createSearchEvidenceStore,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

function isShopifySearchHandles(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => typeof row === "string" && row.trim().length > 0);
}

const isShopifySearchUrl = searchUrlMatcher({ path: "/search", param: "q" });

const searchEvidence = createSearchEvidenceStore({
  isSearchUrl: isShopifySearchUrl,
  isYield: isShopifySearchHandles,
});

/** Fresh SearchYield handles for a `/search?q=` URL, or null. */
export const readShopifySearchEvidence = searchEvidence.read;

/** Persist typed search handles so worker can skip repeating the same search GET. */
export const promoteShopifySearchEvidence = searchEvidence.promote;
