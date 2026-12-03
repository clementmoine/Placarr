/**
 * Canal BD promote/reuse of durable SearchYield (typed recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "canalbd";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type CanalbdSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
};

function isCanalbdSearchHits(
  value: unknown,
): value is CanalbdSearchEvidenceHit[] {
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
      (record.coverUrl === undefined || typeof record.coverUrl === "string")
    );
  });
}

function isCanalbdSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/recherche") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("/recherche") && url.includes("q=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isCanalbdSearchUrl,
  isYield: isCanalbdSearchHits,
});

/** Fresh SearchYield hits for a `/recherche/?q=` URL, or null. */
export const readCanalbdSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteCanalbdSearchEvidence = searchEvidence.promote;
