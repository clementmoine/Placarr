/**
 * Decitre promote/reuse of durable SearchYield (typed /search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "decitre";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type DecitreSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
  author?: string;
};

const isDecitreSearchHits = searchHitsGuard<DecitreSearchEvidenceHit>({
  required: { title: "string", productUrl: "nonEmptyString" },
  optional: {
    barcode: "string",
    coverUrl: "string",
    priceCents: "number",
    author: "string",
  },
});

const isDecitreSearchUrl = searchUrlMatcher({
  path: "/search",
  param: "search",
  pathIsSuffix: true,
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isDecitreSearchUrl,
  isYield: isDecitreSearchHits,
});

/** Fresh SearchYield hits for a `/search?search=` URL, or null. */
export const readDecitreSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteDecitreSearchEvidence = searchEvidence.promote;
