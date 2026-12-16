/**
 * Furet promote/reuse of durable SearchYield (typed rechercher hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FuretSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

export const furetSearchEvidence =
  defineSearchHitsEvidence<FuretSearchEvidenceHit>({
    providerId: "furet",
    searchUrl: {
      path: "/rechercher/result",
      param: "q",
    },
    hits: {
      required: { title: "string", productUrl: "nonEmptyString" },
      optional: { barcode: "string", coverUrl: "string", priceCents: "number" },
    },
  });
