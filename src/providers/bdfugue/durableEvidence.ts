/**
 * BD Fugue promote/reuse of durable SearchYield (typed catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "bdfugue";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type BdFugueSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
};

const isBdFugueSearchHits = searchHitsGuard<BdFugueSearchEvidenceHit>({
  required: { title: "string", productUrl: "nonEmptyString" },
  optional: { barcode: "string", coverUrl: "string" },
});

const isBdFugueSearchUrl = searchUrlMatcher({
  path: "/catalogsearch/result",
  param: "q",
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isBdFugueSearchUrl,
  isYield: isBdFugueSearchHits,
});

/** Fresh SearchYield hits for a `/catalogsearch/result/?q=` URL, or null. */
export const readBdFugueSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteBdFugueSearchEvidence = searchEvidence.promote;
