/**
 * Freakxy promote/reuse of durable SearchYield (typed Magento catalogsearch hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "freakxy";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FreakxySearchEvidenceHit = {
  name: string;
  coverUrl?: string | null;
  priceCents?: number | null;
  sourceUrl?: string | null;
};

function isFreakxySearchHits(
  value: unknown,
): value is FreakxySearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.name === "string" &&
      record.name.trim().length > 0 &&
      (record.coverUrl === undefined ||
        record.coverUrl === null ||
        typeof record.coverUrl === "string") &&
      (record.priceCents === undefined ||
        record.priceCents === null ||
        typeof record.priceCents === "number") &&
      (record.sourceUrl === undefined ||
        record.sourceUrl === null ||
        typeof record.sourceUrl === "string")
    );
  });
}

function isFreakxySearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/catalogsearch/result") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("/catalogsearch/result") && url.includes("q=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isFreakxySearchUrl,
  isYield: isFreakxySearchHits,
});

/** Fresh SearchYield hits for a `/catalogsearch/result/?q=` URL, or null. */
export const readFreakxySearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteFreakxySearchEvidence = searchEvidence.promote;
