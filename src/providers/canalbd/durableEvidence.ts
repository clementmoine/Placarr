/**
 * Canal BD promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type CanalbdSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
};

export const canalbdSearchEvidence =
  defineSearchHitsEvidence<CanalbdSearchEvidenceHit>({
    providerId: "canalbd",
    searchUrl: { path: "/recherche", param: "q" },
    hits: {
      required: {
        id: "nonEmptyString",
        title: "string",
        url: "nonEmptyString",
      },
      optional: { coverUrl: "string" },
    },
  });
