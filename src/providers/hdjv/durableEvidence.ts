/**
 * HDJV promote/reuse of durable SearchYield (typed ajax_recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "hdjv";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type HdjvSearchEvidenceHit = {
  label: string;
  title: string;
  support: string;
  ficheUrl: string;
  gameCode: string;
};

function isHdjvSearchHits(value: unknown): value is HdjvSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.label === "string" &&
      typeof record.title === "string" &&
      typeof record.support === "string" &&
      typeof record.ficheUrl === "string" &&
      record.ficheUrl.trim().length > 0 &&
      typeof record.gameCode === "string" &&
      record.gameCode.trim().length > 0
    );
  });
}

function isHdjvSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("ajax_recherche_jeu.php") &&
      Boolean(parsed.searchParams.get("q")?.trim()) &&
      Boolean(parsed.searchParams.get("support")?.trim())
    );
  } catch {
    return (
      url.includes("ajax_recherche_jeu.php") &&
      url.includes("q=") &&
      url.includes("support=")
    );
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isHdjvSearchUrl,
  isYield: isHdjvSearchHits,
});

/** Fresh SearchYield hits for an `ajax_recherche_jeu.php?q=&support=` URL, or null. */
export const readHdjvSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteHdjvSearchEvidence = searchEvidence.promote;
