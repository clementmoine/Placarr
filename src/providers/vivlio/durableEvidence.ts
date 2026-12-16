/**
 * Vivlio promote/reuse of durable SearchYield (typed /search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type VivlioSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
};

export const vivlioSearchEvidence =
  defineSearchHitsEvidence<VivlioSearchEvidenceHit>({
    providerId: "vivlio",
    searchUrl: {
      path: "/search",
      param: "search",
      pathIsSuffix: true,
    },
    hits: {
      required: { title: "string", productUrl: "nonEmptyString" },
      optional: { barcode: "string" },
    },
  });
