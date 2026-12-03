/**
 * Smartoys promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "smartoys";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type SmartoysSearchEvidenceHit = {
  url: string;
  title: string;
};

function isSmartoysSearchHits(
  value: unknown,
): value is SmartoysSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      typeof record.title === "string"
    );
  });
}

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
