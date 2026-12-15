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

const searchEvidence = defineSearchHitsEvidence<GeedieSearchEvidenceHit>({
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

/** Fresh SearchYield hits for a `/marketplace/…?search=` URL, or null. */
export const readGeedieSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteGeedieSearchEvidence = searchEvidence.promote;
