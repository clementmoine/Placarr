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

const searchEvidence = defineSearchHitsEvidence<FreakxySearchEvidenceHit>({
  providerId: "freakxy",
  searchUrl: {
    path: "/catalogsearch/result",
    param: "q",
  },
  hits: {
    required: { name: "nonEmptyString" },
    optional: { coverUrl: "string", priceCents: "number", sourceUrl: "string" },
    nullableOptional: true,
  },
});

/** Fresh SearchYield hits for a `/catalogsearch/result/?q=` URL, or null. */
export const readFreakxySearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteFreakxySearchEvidence = searchEvidence.promote;
