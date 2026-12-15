/**
 * Play-In promote/reuse of durable SearchYield (typed catalogue hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PlayInSearchEvidenceHit = {
  url: string;
  productId?: string;
};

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

const searchEvidence = defineSearchHitsEvidence<PlayInSearchEvidenceHit>({
  providerId: "playin",
  searchUrl: isPlayInSearchUrl,
  hits: {
    required: { url: "nonEmptyString" },
    optional: { productId: "string" },
  },
});

/** Fresh SearchYield hits for a catalogue `?search=` URL, or null. */
export const readPlayInSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePlayInSearchEvidence = searchEvidence.promote;
