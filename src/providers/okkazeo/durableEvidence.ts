/**
 * Okkazeo promote/reuse of durable SearchYield (typed resultats hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "okkazeo";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type OkkazeoSearchEvidenceHit = {
  url: string;
  gameId?: string;
};

const isOkkazeoSearchHits = searchHitsGuard<OkkazeoSearchEvidenceHit>({
  required: { url: "nonEmptyString" },
  optional: { gameId: "string" },
});

const isOkkazeoSearchUrl = searchUrlMatcher({
  path: "/jeux/resultats",
  param: ["ean", "titre_jeu"],
});

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isOkkazeoSearchUrl,
  isYield: isOkkazeoSearchHits,
});

/** Fresh SearchYield hits for a `/jeux/resultats?ean|titre_jeu=` URL, or null. */
export const readOkkazeoSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteOkkazeoSearchEvidence = searchEvidence.promote;
