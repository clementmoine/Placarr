/**
 * Gibert promote/reuse of durable SearchYield (typed catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "gibert";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type GibertSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

const isGibertSearchHits = searchHitsGuard<GibertSearchEvidenceHit>({
  required: { title: "string", productUrl: "nonEmptyString" },
  optional: { barcode: "string", coverUrl: "string", priceCents: "number" },
});

const isGibertSearchUrl = searchUrlMatcher({
  path: "/catalogsearch/result",
  param: "q",
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isGibertSearchUrl,
  isYield: isGibertSearchHits,
});

/** Fresh SearchYield hits for a `/catalogsearch/result/?q=` URL, or null. */
export const readGibertSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteGibertSearchEvidence = searchEvidence.promote;
