/**
 * Babelio promote/reuse of durable SearchYield (merged AJAX+HTML hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is dual POST; evidence uses a synthetic `/recherche.php?term=` URL key.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type BabelioSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  authors?: string[];
  coverUrl?: string;
  copies?: number;
  ratingValue?: number;
};

/** Synthetic evidence key for a Babelio dual-search. */
export function babelioSearchEvidenceUrl(term: string): string {
  const url = new URL("https://www.babelio.com/recherche.php");
  url.searchParams.set("term", term.trim());
  return url.toString();
}

const searchEvidence = defineSearchHitsEvidence<BabelioSearchEvidenceHit>({
  providerId: "babelio",
  searchUrl: {
    path: "/recherche.php",
    param: "term",
  },
  hits: {
    required: { id: "nonEmptyString", title: "string", url: "nonEmptyString" },
    optional: {
      authors: "stringArray",
      coverUrl: "string",
      copies: "number",
      ratingValue: "number",
    },
  },
});

/** Fresh SearchYield hits for a synthetic `/recherche.php?term=` URL, or null. */
export const readBabelioSearchEvidence = searchEvidence.read;

/** Persist merged search hits so worker can skip repeating AJAX+HTML POSTs. */
export const promoteBabelioSearchEvidence = searchEvidence.promote;
