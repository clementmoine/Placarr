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

const searchEvidence = defineSearchHitsEvidence<PlanetebdSearchEvidenceHit>({
  providerId: "planetebd",
  searchUrl: { path: "/recherche", param: "mot-clef" },
  hits: {
    required: { id: "nonEmptyString", title: "string", url: "nonEmptyString" },
    optional: { coverUrl: "string", ratingStars: "number" },
  },
});

/** Fresh SearchYield hits for a `/recherche?mot-clef=` URL, or null. */
export const readPlanetebdSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePlanetebdSearchEvidence = searchEvidence.promote;
