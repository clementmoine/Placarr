/**
 * Izneo promote/reuse of durable SearchYield (typed series hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is REST GET; evidence uses a synthetic `/search?q=` URL key.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "izneo";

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

const isIzneoSearchHits = searchHitsGuard<IzneoSearchEvidenceHit>({
  required: { id: "nonEmptyString", title: "nonEmptyString" },
  optional: {
    slug: "string",
    shelf: "string",
    ratingValue: "number",
    ratingCount: "number",
    genreName: "string",
  },
});

function isIzneoSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname.includes("izneo.com") &&
      parsed.pathname.includes("/search") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("izneo.com") && url.includes("q=");
  }
}

/** Synthetic evidence key for an Izneo series search. */
export function izneoSearchEvidenceUrl(query: string): string {
  const url = new URL("https://www.izneo.com/search");
  url.searchParams.set("q", query.trim());
  return url.toString();
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isIzneoSearchUrl,
  isYield: isIzneoSearchHits,
});

/** Fresh SearchYield hits for a synthetic `/search?q=` URL, or null. */
export const readIzneoSearchEvidence = searchEvidence.read;

/** Persist typed series hits so worker can skip repeating the same search GET. */
export const promoteIzneoSearchEvidence = searchEvidence.promote;
