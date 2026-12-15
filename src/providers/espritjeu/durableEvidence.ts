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

const searchEvidence = defineSearchHitsEvidence<EspritJeuSearchEvidenceHit>({
  providerId: "espritjeu",
  searchUrl: isEspritJeuSearchUrl,
  hits: {
    required: { url: "nonEmptyString" },
    optional: { title: "string" },
  },
});

/** Fresh SearchYield hits for a `resultat_recherche.php?keywords=` URL, or null. */
export const readEspritJeuSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteEspritJeuSearchEvidence = searchEvidence.promote;
