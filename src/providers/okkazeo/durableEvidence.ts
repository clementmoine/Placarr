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

export const okkazeoSearchEvidence =
  defineSearchHitsEvidence<OkkazeoSearchEvidenceHit>({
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
