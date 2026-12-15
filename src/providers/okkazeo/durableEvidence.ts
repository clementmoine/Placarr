/**
 * Okkazeo promote/reuse of durable SearchYield (typed resultats hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type OkkazeoSearchEvidenceHit = {
  url: string;
  gameId?: string;
};

const searchEvidence = defineSearchHitsEvidence<OkkazeoSearchEvidenceHit>({
  providerId: "okkazeo",
  searchUrl: {
    path: "/jeux/resultats",
    param: ["ean", "titre_jeu"],
  },
  hits: {
    required: { url: "nonEmptyString" },
    optional: { gameId: "string" },
  },
});

/** Fresh SearchYield hits for a `/jeux/resultats?ean|titre_jeu=` URL, or null. */
export const readOkkazeoSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteOkkazeoSearchEvidence = searchEvidence.promote;
