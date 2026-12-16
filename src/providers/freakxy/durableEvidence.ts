/**
 * Freakxy promote/reuse of durable SearchYield (typed Magento catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FreakxySearchEvidenceHit = {
  name: string;
  coverUrl?: string | null;
  priceCents?: number | null;
  sourceUrl?: string | null;
};

export const freakxySearchEvidence =
  defineSearchHitsEvidence<FreakxySearchEvidenceHit>({
    providerId: "freakxy",
    searchUrl: {
      path: "/catalogsearch/result",
      param: "q",
    },
    hits: {
      required: { name: "nonEmptyString" },
      optional: {
        coverUrl: "string",
        priceCents: "number",
        sourceUrl: "string",
      },
      nullableOptional: true,
    },
  });
