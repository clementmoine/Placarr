/**
 * ChocoBonPlan promote/reuse of durable SearchYield (typed Algolia deal hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Algolia is POST; evidence uses a synthetic `/search?q=` URL key.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "chocobonplan";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type ChocoBonPlanSearchEvidenceHit = {
  title: string;
  url: string;
  image: string;
  objectID: string;
};

function isChocoBonPlanSearchHits(
  value: unknown,
): value is ChocoBonPlanSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.title === "string" &&
      record.title.trim().length > 0 &&
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      typeof record.image === "string" &&
      typeof record.objectID === "string"
    );
  });
}

function isChocoBonPlanSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname.includes("chocobonplan.com") &&
      parsed.pathname.includes("/search") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("chocobonplan.com") && url.includes("q=");
  }
}

/** Synthetic evidence key for an Algolia deal search. */
export function chocoBonPlanSearchEvidenceUrl(query: string): string {
  const url = new URL("https://www.chocobonplan.com/search");
  url.searchParams.set("q", query.trim());
  return url.toString();
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isChocoBonPlanSearchUrl,
  isYield: isChocoBonPlanSearchHits,
});

/** Fresh SearchYield hits for a synthetic `/search?q=` URL, or null. */
export const readChocoBonPlanSearchEvidence = searchEvidence.read;

/** Persist typed deal hits so worker can skip repeating the same Algolia POST. */
export const promoteChocoBonPlanSearchEvidence = searchEvidence.promote;
