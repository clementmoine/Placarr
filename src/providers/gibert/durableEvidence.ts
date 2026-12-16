/**
 * Gibert promote/reuse of durable SearchYield (typed catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type GibertSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

export const gibertSearchEvidence =
  defineSearchHitsEvidence<GibertSearchEvidenceHit>({
    providerId: "gibert",
    searchUrl: {
      path: "/catalogsearch/result",
      param: "q",
    },
    hits: {
      required: { title: "string", productUrl: "nonEmptyString" },
      optional: { barcode: "string", coverUrl: "string", priceCents: "number" },
    },
  });
