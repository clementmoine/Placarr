/**
 * Bedetheque promote/reuse of durable series SearchYield (typed ajax/tout hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "bedetheque";

/** Typed series SearchYield hit. */
export type BedethequeSeriesEvidenceHit = {
  id: number;
  label: string;
};

function isBedethequeSeriesHits(
  value: unknown,
): value is BedethequeSeriesEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.id === "number" &&
      Number.isFinite(record.id) &&
      typeof record.label === "string" &&
      record.label.trim().length > 0
    );
  });
}

function isBedethequeSeriesSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/ajax/tout") &&
      Boolean(parsed.searchParams.get("term")?.trim())
    );
  } catch {
    return url.includes("/ajax/tout") && url.includes("term=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isBedethequeSeriesSearchUrl,
  isYield: isBedethequeSeriesHits,
});

/** Fresh series SearchYield for an `/ajax/tout?term=` URL, or null. */
export const readBedethequeSeriesEvidence = searchEvidence.read;

/** Persist typed series hits so worker can skip repeating the same ajax GET. */
export const promoteBedethequeSeriesEvidence = searchEvidence.promote;
