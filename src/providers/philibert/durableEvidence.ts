/**
 * Philibert promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PhilibertSearchEvidenceHit = {
  url: string;
  title?: string;
  barcode?: string;
};

const searchEvidence = defineSearchHitsEvidence<PhilibertSearchEvidenceHit>({
  providerId: "philibert",
  searchUrl: {
    path: "/recherche",
    param: "search_query",
  },
  hits: {
    required: { url: "nonEmptyString" },
    optional: { title: "string", barcode: "string" },
  },
});

/** Fresh SearchYield hits for a `/fr/recherche?search_query=` URL, or null. */
export const readPhilibertSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePhilibertSearchEvidence = searchEvidence.promote;
