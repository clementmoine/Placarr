/**
 * Full Set promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Rate-limited scrape: reuse pays most across refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FullSetSearchEvidenceHit = {
  url: string;
  title: string;
  category?: string;
  platformLabel?: string;
  year?: string;
  consoleSlug?: string;
};

/** Evidence key for a Full Set `/recherche.php?q=` search. */
export function fullSetSearchEvidenceUrl(query: string): string {
  const url = new URL("https://full-set.net/recherche.php");
  url.searchParams.set("q", query.trim());
  return url.toString();
}

const searchEvidence = defineSearchHitsEvidence<FullSetSearchEvidenceHit>({
  providerId: "fullset",
  searchUrl: { host: "full-set.net", path: "/recherche.php", param: "q" },
  hits: {
    required: { url: "nonEmptyString", title: "nonEmptyString" },
    optional: {
      category: "string",
      platformLabel: "string",
      year: "string",
      consoleSlug: "string",
    },
  },
});

/** Fresh SearchYield hits for a `/recherche.php?q=` URL, or null. */
export const readFullSetSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the rate-limited search GET. */
export const promoteFullSetSearchEvidence = searchEvidence.promote;
