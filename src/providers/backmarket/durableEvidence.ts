/**
 * Back Market promote/reuse of durable SearchYield (typed listing cards)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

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

function isBackMarketSearchUrl(url: string): boolean {
  try {
    return new URL(url).pathname.includes("/search");
  } catch {
    return url.includes("/search");
  }
}

const searchEvidence = defineSearchHitsEvidence<BackMarketSearchHit>({
  providerId: "backmarket",
  searchUrl: isBackMarketSearchUrl,
  hits: {
    required: {
      title: "string",
      priceCents: "finiteNumber",
      currency: "string",
      sourceUrl: "nonEmptyString",
    },
  },
});

/** Fresh SearchYield cards for a `/search?q=` URL, or null. */
export const readBackMarketSearchEvidence = searchEvidence.read;

/** Persist typed search cards so worker can skip repeating the same search GET. */
export const promoteBackMarketSearchEvidence = searchEvidence.promote;
