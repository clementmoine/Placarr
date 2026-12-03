/**
 * Furet promote/reuse of durable SearchYield (typed rechercher hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "furet";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type FuretSearchEvidenceHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

function isFuretSearchHits(value: unknown): value is FuretSearchEvidenceHit[] {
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
      (record.priceCents === undefined || typeof record.priceCents === "number")
    );
  });
}

function isFuretSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/rechercher/result") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("/rechercher/result") && url.includes("q=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isFuretSearchUrl,
  isYield: isFuretSearchHits,
});

/** Fresh SearchYield hits for a `/rechercher/result?q=` URL, or null. */
export const readFuretSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteFuretSearchEvidence = searchEvidence.promote;
