/**
 * Canal BD promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  searchUrlMatcher,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "canalbd";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type CanalbdSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
};

const isCanalbdSearchHits = searchHitsGuard<CanalbdSearchEvidenceHit>({
  required: { id: "nonEmptyString", title: "string", url: "nonEmptyString" },
  optional: { coverUrl: "string" },
});

const isCanalbdSearchUrl = searchUrlMatcher({ path: "/recherche", param: "q" });

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isCanalbdSearchUrl,
  isYield: isCanalbdSearchHits,
});

/** Fresh SearchYield hits for a `/recherche/?q=` URL, or null. */
export const readCanalbdSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteCanalbdSearchEvidence = searchEvidence.promote;
