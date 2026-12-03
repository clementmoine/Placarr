/**
 * Vivlio promote/reuse of durable SearchYield (typed /search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "vivlio";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type VivlioSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
};

const isVivlioSearchHits = searchHitsGuard<VivlioSearchEvidenceHit>({
  required: { title: "string", productUrl: "nonEmptyString" },
  optional: { barcode: "string" },
});

const isVivlioSearchUrl = searchUrlMatcher({
  path: "/search",
  param: "search",
  pathIsSuffix: true,
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isVivlioSearchUrl,
  isYield: isVivlioSearchHits,
});

/** Fresh SearchYield hits for a `/search?search=` URL, or null. */
export const readVivlioSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteVivlioSearchEvidence = searchEvidence.promote;
