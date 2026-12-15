/**
 * Izneo promote/reuse of durable SearchYield (typed series hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is REST GET; evidence uses a synthetic `/search?q=` URL key.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type IzneoSearchEvidenceHit = {
  id: string;
  title: string;
  slug?: string;
  shelf?: string;
  ratingValue?: number;
  ratingCount?: number;
  genreName?: string;
};

/** Synthetic evidence key for an Izneo series search. */
export function izneoSearchEvidenceUrl(query: string): string {
  const url = new URL("https://www.izneo.com/search");
  url.searchParams.set("q", query.trim());
  return url.toString();
}

const searchEvidence = defineSearchHitsEvidence<IzneoSearchEvidenceHit>({
  providerId: "izneo",
  searchUrl: { host: "izneo.com", path: "/search", param: "q" },
  hits: {
    required: { id: "nonEmptyString", title: "nonEmptyString" },
    optional: {
      slug: "string",
      shelf: "string",
      ratingValue: "number",
      ratingCount: "number",
      genreName: "string",
    },
  },
});

/** Fresh SearchYield hits for a synthetic `/search?q=` URL, or null. */
export const readIzneoSearchEvidence = searchEvidence.read;

/** Persist typed series hits so worker can skip repeating the same search GET. */
export const promoteIzneoSearchEvidence = searchEvidence.promote;
