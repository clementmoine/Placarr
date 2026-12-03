/**
 * Geedie promote/reuse of durable SearchYield (typed marketplace hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "geedie";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type GeedieSearchEvidenceHit = {
  title: string;
  productUrl: string;
  thumbnailUrl: string;
};

const isGeedieSearchHits = searchHitsGuard<GeedieSearchEvidenceHit>({
  required: {
    title: "string",
    productUrl: "nonEmptyString",
    thumbnailUrl: "string",
  },
});

const isGeedieSearchUrl = searchUrlMatcher({
  path: "/marketplace/",
  param: "search",
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isGeedieSearchUrl,
  isYield: isGeedieSearchHits,
});

/** Fresh SearchYield hits for a `/marketplace/…?search=` URL, or null. */
export const readGeedieSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteGeedieSearchEvidence = searchEvidence.promote;
