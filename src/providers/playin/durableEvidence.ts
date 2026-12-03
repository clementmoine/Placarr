/**
 * Play-In promote/reuse of durable SearchYield (typed catalogue hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "playin";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PlayInSearchEvidenceHit = {
  url: string;
  productId?: string;
};

const isPlayInSearchHits = searchHitsGuard<PlayInSearchEvidenceHit>({
  required: { url: "nonEmptyString" },
  optional: { productId: "string" },
});

function isPlayInSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const hasCatalogueSearch =
      parsed.pathname.includes("/catalogue") &&
      Boolean(parsed.searchParams.get("search")?.trim());
    const hasCardSearch =
      parsed.pathname.includes("/recherche") &&
      parsed.searchParams.get("searchType") === "CARDS" &&
      Boolean(parsed.searchParams.get("q")?.trim());
    return hasCatalogueSearch || hasCardSearch;
  } catch {
    return (
      (url.includes("/catalogue") && url.includes("search=")) ||
      (url.includes("/recherche") && url.includes("searchType=CARDS"))
    );
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isPlayInSearchUrl,
  isYield: isPlayInSearchHits,
});

/** Fresh SearchYield hits for a catalogue `?search=` URL, or null. */
export const readPlayInSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePlayInSearchEvidence = searchEvidence.promote;
