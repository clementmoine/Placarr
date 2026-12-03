/**
 * Smartoys promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "smartoys";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type SmartoysSearchEvidenceHit = {
  url: string;
  title: string;
};

const isSmartoysSearchHits = searchHitsGuard<SmartoysSearchEvidenceHit>({
  required: { url: "nonEmptyString", title: "string" },
});

function isSmartoysSearchUrl(url: string): boolean {
  return (
    url.includes("advanced_search_result.php") && url.includes("keywords=")
  );
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isSmartoysSearchUrl,
  isYield: isSmartoysSearchHits,
});

/** Fresh SearchYield hits for an `advanced_search_result.php?keywords=` URL, or null. */
export const readSmartoysSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteSmartoysSearchEvidence = searchEvidence.promote;
