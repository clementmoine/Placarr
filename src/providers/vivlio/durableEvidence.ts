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

const searchEvidence = defineSearchHitsEvidence<VivlioSearchEvidenceHit>({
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

/** Fresh SearchYield hits for a `/search?search=` URL, or null. */
export const readVivlioSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteVivlioSearchEvidence = searchEvidence.promote;
