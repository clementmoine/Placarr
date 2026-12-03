/**
 * Planète BD promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "planetebd";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PlanetebdSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
  ratingStars?: number;
};

function isPlanetebdSearchHits(
  value: unknown,
): value is PlanetebdSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.id === "string" &&
      record.id.trim().length > 0 &&
      typeof record.title === "string" &&
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      (record.coverUrl === undefined || typeof record.coverUrl === "string") &&
      (record.ratingStars === undefined ||
        typeof record.ratingStars === "number")
    );
  });
}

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
