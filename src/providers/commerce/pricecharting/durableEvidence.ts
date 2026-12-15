/**
 * PriceCharting promote/reuse of durable DetailYield (prices) and SearchYield
 * (typed search rows) via ProviderEvidence.
 */
import {
  getFreshProviderEvidence,
  putProviderEvidence,
  PROVIDER_EVIDENCE_DETAIL_KIND,
} from "@/core/enrich/providerEvidenceStore";
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";
import type { PriceChartingPrices } from "@/core/identify/lookup/providerTypes";
import { createLog } from "@/lib/log";

const priceChartingLog = createLog("PriceCharting");

const PROVIDER_ID = "pricecharting";

export type PriceChartingSearchRow = {
  id: string;
  gamePath: string;
  title: string;
  platform: string;
};

function isPriceChartingPrices(value: unknown): value is PriceChartingPrices {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.priceUsed === "number" ||
    typeof record.priceUsedCIB === "number" ||
    typeof record.priceNew === "number"
  );
}

/** Fresh DetailYield prices for a pinned `/game/` URL, or null. */
export async function readPriceChartingPriceEvidence(
  url: string,
): Promise<PriceChartingPrices | null> {
  try {
    const row = await getFreshProviderEvidence(PROVIDER_ID, url);
    if (!row || row.kind !== PROVIDER_EVIDENCE_DETAIL_KIND) return null;
    if (!isPriceChartingPrices(row.yieldJson)) return null;
    return {
      ...row.yieldJson,
      sourceUrl: row.yieldJson.sourceUrl || url,
    };
  } catch (error) {
    priceChartingLog.warn("Failed to read durable price evidence:", error);
    return null;
  }
}

/** Persist typed prices so worker refresh can skip a Flare/HTTP GET. */
export async function promotePriceChartingPriceEvidence(
  prices: PriceChartingPrices,
): Promise<void> {
  const url = prices.sourceUrl?.trim();
  if (!url?.includes("/game/") || url.includes("search-products")) return;
  try {
    await putProviderEvidence({
      providerId: PROVIDER_ID,
      url,
      kind: PROVIDER_EVIDENCE_DETAIL_KIND,
      yieldJson: prices,
    });
  } catch (error) {
    priceChartingLog.warn("Failed to promote durable price evidence:", error);
  }
}

const searchEvidence = defineSearchHitsEvidence<PriceChartingSearchRow>({
  providerId: PROVIDER_ID,
  searchUrl: (url) => url.includes("search-products"),
  hits: {
    required: {
      id: "string",
      gamePath: "string",
      title: "string",
      platform: "string",
    },
  },
});

/** Fresh SearchYield rows for a `search-products` URL, or null. */
export const readPriceChartingSearchEvidence = searchEvidence.read;

/** Persist typed search rows so worker can skip repeating the same search GET. */
export const promotePriceChartingSearchEvidence = searchEvidence.promote;
