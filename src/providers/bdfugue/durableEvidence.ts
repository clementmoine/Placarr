/**
 * BD Fugue promote/reuse of durable SearchYield (typed catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type BdFugueSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
};

const searchEvidence = defineSearchHitsEvidence<BdFugueSearchEvidenceHit>({
  providerId: "bdfugue",
  searchUrl: {
    path: "/catalogsearch/result",
    param: "q",
  },
  hits: {
    required: { title: "string", productUrl: "nonEmptyString" },
    optional: { barcode: "string", coverUrl: "string" },
  },
});

/** Fresh SearchYield hits for a `/catalogsearch/result/?q=` URL, or null. */
export const readBdFugueSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteBdFugueSearchEvidence = searchEvidence.promote;
