/**
 * Okkazeo promote/reuse of durable SearchYield (typed resultats hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "okkazeo";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type OkkazeoSearchEvidenceHit = {
  url: string;
  gameId?: string;
};

function isOkkazeoSearchHits(
  value: unknown,
): value is OkkazeoSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      (record.gameId === undefined || typeof record.gameId === "string")
    );
  });
}

function isOkkazeoSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/jeux/resultats") &&
      Boolean(
        parsed.searchParams.get("ean")?.trim() ||
        parsed.searchParams.get("titre_jeu")?.trim(),
      )
    );
  } catch {
    return (
      url.includes("/jeux/resultats") &&
      (url.includes("ean=") || url.includes("titre_jeu="))
    );
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isOkkazeoSearchUrl,
  isYield: isOkkazeoSearchHits,
});

/** Fresh SearchYield hits for a `/jeux/resultats?ean|titre_jeu=` URL, or null. */
export const readOkkazeoSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteOkkazeoSearchEvidence = searchEvidence.promote;
