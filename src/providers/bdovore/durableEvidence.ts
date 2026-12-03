/**
 * Bdovore promote/reuse of durable series SearchYield (typed getjson Serie hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "bdovore";

/** Typed series SearchYield hit. */
export type BdovoreSeriesEvidenceHit = {
  id: string;
  label: string;
};

function isBdovoreSeriesHits(
  value: unknown,
): value is BdovoreSeriesEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.id === "string" &&
      record.id.trim().length > 0 &&
      typeof record.label === "string" &&
      record.label.trim().length > 0
    );
  });
}

function isBdovoreSeriesSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/getjson") &&
      parsed.searchParams.get("data")?.toLowerCase() === "serie" &&
      Boolean(parsed.searchParams.get("term")?.trim())
    );
  } catch {
    return (
      url.includes("/getjson") &&
      /data=Serie/i.test(url) &&
      url.includes("term=")
    );
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isBdovoreSeriesSearchUrl,
  isYield: isBdovoreSeriesHits,
});

/** Fresh series SearchYield for a `/getjson?data=Serie&term=` URL, or null. */
export const readBdovoreSeriesEvidence = searchEvidence.read;

/** Persist typed series hits so worker can skip repeating the same getjson GET. */
export const promoteBdovoreSeriesEvidence = searchEvidence.promote;
