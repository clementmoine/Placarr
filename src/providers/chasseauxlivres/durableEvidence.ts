/**
 * Chasse aux Livres promote/reuse of durable SearchYield (typed listing hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type ChasseSearchEvidenceHit = {
  name: string;
  productUrl: string;
  coverUrl?: string;
};

const searchEvidence = defineSearchHitsEvidence<ChasseSearchEvidenceHit>({
  providerId: "chasseauxlivres",
  searchUrl: { path: "/search", param: "query", fallbackText: "/search?" },
  hits: {
    required: { name: "string", productUrl: "nonEmptyString" },
  },
});

/** Fresh SearchYield hits for a `/search?query=&catalog=` URL, or null. */
export const readChasseSearchEvidence = searchEvidence.read;

/**
 * Persist typed search hits so worker can skip repeating search + REST pages.
 * Une liste vide certifiée (`answeredEmpty`) est retenue aussi : le site a
 * répondu qu'il n'avait rien, et les passes suivantes d'une fiche n'ont pas à
 * le lui redemander.
 */
export const promoteChasseSearchEvidence = searchEvidence.promote;
