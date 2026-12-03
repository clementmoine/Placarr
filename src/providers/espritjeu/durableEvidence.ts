/**
 * Esprit Jeu promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "espritjeu";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type EspritJeuSearchEvidenceHit = {
  url: string;
  title?: string;
};

const isEspritJeuSearchHits = searchHitsGuard<EspritJeuSearchEvidenceHit>({
  required: { url: "nonEmptyString" },
  optional: { title: "string" },
});

function isEspritJeuSearchUrl(url: string): boolean {
  return url.includes("resultat_recherche.php") && url.includes("keywords=");
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isEspritJeuSearchUrl,
  isYield: isEspritJeuSearchHits,
});

/** Fresh SearchYield hits for a `resultat_recherche.php?keywords=` URL, or null. */
export const readEspritJeuSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteEspritJeuSearchEvidence = searchEvidence.promote;
