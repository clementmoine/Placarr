/**
 * AchatMoinsCher promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

import type { AchatMoinsCherSearchHit } from "./cache";

function isAchatMoinsCherSearchUrl(url: string): boolean {
  return url.includes("recherche.php");
}

const searchEvidence = defineSearchHitsEvidence<AchatMoinsCherSearchHit>({
  providerId: "achatmoinscher",
  searchUrl: isAchatMoinsCherSearchUrl,
  hits: {
    required: { productId: "nonEmptyString", title: "string" },
  },
});

/** Fresh SearchYield hits for a `recherche.php?q=` URL, or null. */
export const readAchatMoinsCherSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteAchatMoinsCherSearchEvidence = searchEvidence.promote;
