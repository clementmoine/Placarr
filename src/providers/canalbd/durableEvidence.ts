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

const searchEvidence = defineSearchHitsEvidence<CanalbdSearchEvidenceHit>({
  providerId: "canalbd",
  searchUrl: { path: "/recherche", param: "q" },
  hits: {
    required: { id: "nonEmptyString", title: "string", url: "nonEmptyString" },
    optional: { coverUrl: "string" },
  },
});

/** Fresh SearchYield hits for a `/recherche/?q=` URL, or null. */
export const readCanalbdSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteCanalbdSearchEvidence = searchEvidence.promote;
