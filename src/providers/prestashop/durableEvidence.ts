/**
 * PrestaShop promote/reuse of durable SearchYield (typed AJAX search products)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Callers pass the shop registry id (`config.id`); core never hardcodes shops.
 */
import { createSearchEvidenceStore } from "@/providers/shared/searchEvidence";

import type { PrestashopSearchProduct } from "./types";

function isPrestashopSearchProducts(
  value: unknown,
): value is PrestashopSearchProduct[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.name === "string" ||
      typeof record.link === "string" ||
      typeof record.id_product === "number"
    );
  });
}

function isPrestashopSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return Boolean(
      parsed.searchParams.get("search_query")?.trim() ||
      parsed.searchParams.get("s")?.trim(),
    );
  } catch {
    return url.includes("search_query=") || /(?:\?|&)s=/.test(url);
  }
}

const searchEvidence = createSearchEvidenceStore({
  isSearchUrl: isPrestashopSearchUrl,
  isYield: isPrestashopSearchProducts,
});

/** Fresh SearchYield products for a Presta AJAX search URL, or null. */
export const readPrestashopSearchEvidence = searchEvidence.read;

/** Persist typed search products so worker can skip repeating the same search GET. */
export const promotePrestashopSearchEvidence = searchEvidence.promote;
