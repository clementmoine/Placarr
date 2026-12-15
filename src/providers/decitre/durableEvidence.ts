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

const searchEvidence = defineSearchHitsEvidence<DecitreSearchEvidenceHit>({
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

/** Fresh SearchYield hits for a `/search?search=` URL, or null. */
export const readDecitreSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteDecitreSearchEvidence = searchEvidence.promote;
