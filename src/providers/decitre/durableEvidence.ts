/**
 * Decitre promote/reuse of durable SearchYield (typed /search hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "decitre";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type DecitreSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
  author?: string;
};

function isDecitreSearchHits(
  value: unknown,
): value is DecitreSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.title === "string" &&
      typeof record.productUrl === "string" &&
      record.productUrl.trim().length > 0 &&
      (record.barcode === undefined || typeof record.barcode === "string") &&
      (record.coverUrl === undefined || typeof record.coverUrl === "string") &&
      (record.priceCents === undefined ||
        typeof record.priceCents === "number") &&
      (record.author === undefined || typeof record.author === "string")
    );
  });
}

function isDecitreSearchUrl(url: string): boolean {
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
  isSearchUrl: isDecitreSearchUrl,
  isYield: isDecitreSearchHits,
});

/** Fresh SearchYield hits for a `/search?search=` URL, or null. */
export const readDecitreSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteDecitreSearchEvidence = searchEvidence.promote;
