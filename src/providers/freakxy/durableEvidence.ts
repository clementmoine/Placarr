/**
 * Freakxy promote/reuse of durable SearchYield (typed Magento catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "freakxy";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FreakxySearchEvidenceHit = {
  name: string;
  coverUrl?: string | null;
  priceCents?: number | null;
  sourceUrl?: string | null;
};

const isFreakxySearchHits = searchHitsGuard<FreakxySearchEvidenceHit>({
  required: { name: "nonEmptyString" },
  optional: { coverUrl: "string", priceCents: "number", sourceUrl: "string" },
  nullableOptional: true,
});

const isFreakxySearchUrl = searchUrlMatcher({
  path: "/catalogsearch/result",
  param: "q",
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isFreakxySearchUrl,
  isYield: isFreakxySearchHits,
});

/** Fresh SearchYield hits for a `/catalogsearch/result/?q=` URL, or null. */
export const readFreakxySearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteFreakxySearchEvidence = searchEvidence.promote;
