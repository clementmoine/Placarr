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

const searchEvidence = defineSearchHitsEvidence<FuretSearchEvidenceHit>({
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

/** Fresh SearchYield hits for a `/rechercher/result?q=` URL, or null. */
export const readFuretSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteFuretSearchEvidence = searchEvidence.promote;
