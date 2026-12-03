/**
 * Philibert promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "philibert";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PhilibertSearchEvidenceHit = {
  url: string;
  title?: string;
  barcode?: string;
};

const isPhilibertSearchHits = searchHitsGuard<PhilibertSearchEvidenceHit>({
  required: { url: "nonEmptyString" },
  optional: { title: "string", barcode: "string" },
});

const isPhilibertSearchUrl = searchUrlMatcher({
  path: "/recherche",
  param: "search_query",
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isPhilibertSearchUrl,
  isYield: isPhilibertSearchHits,
});

/** Fresh SearchYield hits for a `/fr/recherche?search_query=` URL, or null. */
export const readPhilibertSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePhilibertSearchEvidence = searchEvidence.promote;
