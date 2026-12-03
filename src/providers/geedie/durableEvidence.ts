/**
 * Geedie promote/reuse of durable SearchYield (typed marketplace hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "geedie";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type GeedieSearchEvidenceHit = {
  title: string;
  productUrl: string;
  thumbnailUrl: string;
};

function isGeedieSearchHits(
  value: unknown,
): value is GeedieSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.title === "string" &&
      typeof record.productUrl === "string" &&
      record.productUrl.trim().length > 0 &&
      typeof record.thumbnailUrl === "string"
    );
  });
}

function isGeedieSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/marketplace/") &&
      Boolean(parsed.searchParams.get("search")?.trim())
    );
  } catch {
    return url.includes("/marketplace/") && url.includes("search=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isGeedieSearchUrl,
  isYield: isGeedieSearchHits,
});

/** Fresh SearchYield hits for a `/marketplace/…?search=` URL, or null. */
export const readGeedieSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteGeedieSearchEvidence = searchEvidence.promote;
