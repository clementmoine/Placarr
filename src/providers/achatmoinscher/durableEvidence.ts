/**
 * AchatMoinsCher promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
} from "@/providers/shared/searchEvidence";

import type { AchatMoinsCherSearchHit } from "./cache";

const PROVIDER_ID = "achatmoinscher";

const isAchatMoinsCherSearchHits = searchHitsGuard<AchatMoinsCherSearchHit>({
  required: { productId: "nonEmptyString", title: "string" },
});

function isAchatMoinsCherSearchUrl(url: string): boolean {
  return url.includes("recherche.php");
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isAchatMoinsCherSearchUrl,
  isYield: isAchatMoinsCherSearchHits,
});

/** Fresh SearchYield hits for a `recherche.php?q=` URL, or null. */
export const readAchatMoinsCherSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteAchatMoinsCherSearchEvidence = searchEvidence.promote;
