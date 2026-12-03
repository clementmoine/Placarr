/**
 * AchatMoinsCher promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

import type { AchatMoinsCherSearchHit } from "./cache";

const PROVIDER_ID = "achatmoinscher";

function isAchatMoinsCherSearchHits(
  value: unknown,
): value is AchatMoinsCherSearchHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.productId === "string" &&
      record.productId.trim().length > 0 &&
      typeof record.title === "string"
    );
  });
}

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
