/**
 * Chasse aux Livres promote/reuse of durable SearchYield (typed listing hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "chasseauxlivres";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type ChasseSearchEvidenceHit = {
  name: string;
  productUrl: string;
  coverUrl?: string;
};

function isChasseSearchHits(
  value: unknown,
): value is ChasseSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.name === "string" &&
      typeof record.productUrl === "string" &&
      record.productUrl.trim().length > 0
    );
  });
}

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

/** Persist typed search hits so worker can skip repeating search + REST pages. */
export async function promoteChasseSearchEvidence(
  searchUrl: string,
  hits: ChasseSearchEvidenceHit[],
): Promise<void> {
  if (hits.length === 0) return;
  await searchEvidence.promote(searchUrl, hits);
}
