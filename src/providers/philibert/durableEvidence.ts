/**
 * Philibert promote/reuse of durable SearchYield (typed search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "philibert";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type PhilibertSearchEvidenceHit = {
  url: string;
  title?: string;
  barcode?: string;
};

function isPhilibertSearchHits(
  value: unknown,
): value is PhilibertSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      (record.title === undefined || typeof record.title === "string") &&
      (record.barcode === undefined || typeof record.barcode === "string")
    );
  });
}

function isPhilibertSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/recherche") &&
      Boolean(parsed.searchParams.get("search_query")?.trim())
    );
  } catch {
    return url.includes("/recherche") && url.includes("search_query=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isPhilibertSearchUrl,
  isYield: isPhilibertSearchHits,
});

/** Fresh SearchYield hits for a `/fr/recherche?search_query=` URL, or null. */
export const readPhilibertSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promotePhilibertSearchEvidence = searchEvidence.promote;
