/**
 * Vivlio promote/reuse of durable SearchYield (typed /search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "vivlio";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type VivlioSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
};

function isVivlioSearchHits(
  value: unknown,
): value is VivlioSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.title === "string" &&
      typeof record.productUrl === "string" &&
      record.productUrl.trim().length > 0 &&
      (record.barcode === undefined || typeof record.barcode === "string")
    );
  });
}

function isVivlioSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      (parsed.pathname === "/search" || parsed.pathname.endsWith("/search")) &&
      Boolean(parsed.searchParams.get("search")?.trim())
    );
  } catch {
    return url.includes("/search?") && url.includes("search=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isVivlioSearchUrl,
  isYield: isVivlioSearchHits,
});

/** Fresh SearchYield hits for a `/search?search=` URL, or null. */
export const readVivlioSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteVivlioSearchEvidence = searchEvidence.promote;
