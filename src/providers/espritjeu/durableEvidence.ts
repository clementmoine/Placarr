/**
 * Esprit Jeu promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type EspritJeuSearchEvidenceHit = {
  url: string;
  title?: string;
};

function isEspritJeuSearchUrl(url: string): boolean {
  return url.includes("resultat_recherche.php") && url.includes("keywords=");
}

export const espritJeuSearchEvidence =
  defineSearchHitsEvidence<EspritJeuSearchEvidenceHit>({
    providerId: "espritjeu",
    searchUrl: isEspritJeuSearchUrl,
    hits: {
      required: { url: "nonEmptyString" },
      optional: { title: "string" },
    },
  });
