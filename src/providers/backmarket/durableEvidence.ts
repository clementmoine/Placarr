/**
 * Back Market promote/reuse of durable SearchYield (typed listing cards)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "backmarket";

/** Typed SearchYield card (subset required for promote/reuse). */
export type BackMarketSearchHit = {
  title: string;
  priceCents: number;
  currency: string;
  sourceUrl: string;
  grade?: string | null;
  coverUrl?: string | null;
  imageUrls?: string[];
  brand?: string | null;
  model?: string | null;
  category?: string | null;
  productId?: string | null;
  reviewAverage?: number | null;
  warrantyMonths?: number | null;
};

function isBackMarketSearchHits(
  value: unknown,
): value is BackMarketSearchHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.title === "string" &&
      typeof record.priceCents === "number" &&
      Number.isFinite(record.priceCents) &&
      typeof record.currency === "string" &&
      typeof record.sourceUrl === "string" &&
      record.sourceUrl.trim().length > 0
    );
  });
}

function isBackMarketSearchUrl(url: string): boolean {
  try {
    return new URL(url).pathname.includes("/search");
  } catch {
    return url.includes("/search");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isBackMarketSearchUrl,
  isYield: isBackMarketSearchHits,
});

/** Fresh SearchYield cards for a `/search?q=` URL, or null. */
export const readBackMarketSearchEvidence = searchEvidence.read;

/** Persist typed search cards so worker can skip repeating the same search GET. */
export const promoteBackMarketSearchEvidence = searchEvidence.promote;
