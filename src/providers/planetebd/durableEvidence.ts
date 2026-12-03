/**
 * Planète BD promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import {
  defineSearchEvidence,
  searchHitsGuard,
} from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "planetebd";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PlanetebdSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
  ratingStars?: number;
};

const isPlanetebdSearchHits = searchHitsGuard<PlanetebdSearchEvidenceHit>({
  required: { id: "nonEmptyString", title: "string", url: "nonEmptyString" },
  optional: { coverUrl: "string", ratingStars: "number" },
});

function isPlanetebdSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/recherche") &&
      Boolean(parsed.searchParams.get("mot-clef")?.trim())
    );
  } catch {
    return url.includes("/recherche") && url.includes("mot-clef=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isPlanetebdSearchUrl,
  isYield: isPlanetebdSearchHits,
});

/** Fresh SearchYield hits for a `/recherche?mot-clef=` URL, or null. */
export const readPlanetebdSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePlanetebdSearchEvidence = searchEvidence.promote;
