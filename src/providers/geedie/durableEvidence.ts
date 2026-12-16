/**
 * Geedie promote/reuse of durable SearchYield (typed marketplace hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type GeedieSearchEvidenceHit = {
  title: string;
  productUrl: string;
  thumbnailUrl: string;
};

export const geedieSearchEvidence =
  defineSearchHitsEvidence<GeedieSearchEvidenceHit>({
    providerId: "geedie",
    searchUrl: {
      path: "/marketplace/",
      param: "search",
    },
    hits: {
      required: {
        title: "string",
        productUrl: "nonEmptyString",
        thumbnailUrl: "string",
      },
    },
  });
