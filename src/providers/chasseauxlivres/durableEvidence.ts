/**
 * Chasse aux Livres promote/reuse of durable SearchYield (typed listing hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
  type SearchEvidencePromoteOptions,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "chasseauxlivres";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type ChasseSearchEvidenceHit = {
  name: string;
  productUrl: string;
  coverUrl?: string;
};

const isChasseSearchHits = searchHitsGuard<ChasseSearchEvidenceHit>({
  required: { name: "string", productUrl: "nonEmptyString" },
});

function isChasseSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/search") &&
      Boolean(parsed.searchParams.get("query")?.trim())
    );
  } catch {
    return url.includes("/search?") && url.includes("query=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isChasseSearchUrl,
  isYield: isChasseSearchHits,
});

/** Fresh SearchYield hits for a `/search?query=&catalog=` URL, or null. */
export const readChasseSearchEvidence = searchEvidence.read;

/**
 * Persist typed search hits so worker can skip repeating search + REST pages.
 * Une liste vide est retenue aussi : le site a répondu qu'il n'avait rien, et
 * les passes suivantes d'une fiche n'ont pas à le lui redemander.
 */
export async function promoteChasseSearchEvidence(
  searchUrl: string,
  hits: ChasseSearchEvidenceHit[],
  options?: SearchEvidencePromoteOptions,
): Promise<void> {
  await searchEvidence.promote(searchUrl, hits, options);
}
