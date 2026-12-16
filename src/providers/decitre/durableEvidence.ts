/**
 * Decitre promote/reuse of durable SearchYield (typed /search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type DecitreSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
  author?: string;
};

export const decitreSearchEvidence =
  defineSearchHitsEvidence<DecitreSearchEvidenceHit>({
    providerId: "decitre",
    searchUrl: {
      path: "/search",
      param: "search",
      pathIsSuffix: true,
    },
    hits: {
      required: { title: "string", productUrl: "nonEmptyString" },
      optional: {
        barcode: "string",
        coverUrl: "string",
        priceCents: "number",
        author: "string",
      },
    },
  });
