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

export const philibertSearchEvidence =
  defineSearchHitsEvidence<PhilibertSearchEvidenceHit>({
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
