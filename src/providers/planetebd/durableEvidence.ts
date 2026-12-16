/**
 * Planète BD promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PlanetebdSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
  ratingStars?: number;
};

export const planetebdSearchEvidence =
  defineSearchHitsEvidence<PlanetebdSearchEvidenceHit>({
    providerId: "planetebd",
    searchUrl: { path: "/recherche", param: "mot-clef" },
    hits: {
      required: {
        id: "nonEmptyString",
        title: "string",
        url: "nonEmptyString",
      },
      optional: { coverUrl: "string", ratingStars: "number" },
    },
  });
