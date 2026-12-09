/**
 * Shopify promote/reuse of durable SearchYield (typed product handles)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Callers pass the shop registry id (`config.id`); core never hardcodes shops.
 */
import {
  createSearchEvidenceStore,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

/**
 * Handles d'une recherche, gabarit du site retiré. La forme objet remplace les
 * anciennes listes nues, qui mêlaient les liens du gabarit aux résultats : une
 * preuve à l'ancienne forme est ignorée et se réécrit à la prochaine recherche.
 */
export type ShopifySearchYield = { handles: string[] };

function isShopifySearchHandles(value: unknown): value is ShopifySearchYield {
  const handles = (value as { handles?: unknown } | null)?.handles;
  if (!Array.isArray(handles)) return false;
  return handles.every(
    (row) => typeof row === "string" && row.trim().length > 0,
  );
}

const isShopifySearchUrl = searchUrlMatcher({ path: "/search", param: "q" });

const searchEvidence = createSearchEvidenceStore({
  isSearchUrl: isShopifySearchUrl,
  isYield: isShopifySearchHandles,
  isEmpty: (value) => value.handles.length === 0,
});

/** Fresh SearchYield handles for a `/search?q=` URL, or null. */
export const readShopifySearchEvidence = searchEvidence.read;

/** Persist typed search handles so worker can skip repeating the same search GET. */
export const promoteShopifySearchEvidence = searchEvidence.promote;
