/**
 * Furet promote/reuse of durable SearchYield (typed rechercher hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "furet";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FuretSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

const isFuretSearchHits = searchHitsGuard<FuretSearchEvidenceHit>({
  required: { title: "string", productUrl: "nonEmptyString" },
  optional: { barcode: "string", coverUrl: "string", priceCents: "number" },
});

const isFuretSearchUrl = searchUrlMatcher({
  path: "/rechercher/result",
  param: "q",
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isFuretSearchUrl,
  isYield: isFuretSearchHits,
});

/** Fresh SearchYield hits for a `/rechercher/result?q=` URL, or null. */
export const readFuretSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteFuretSearchEvidence = searchEvidence.promote;
