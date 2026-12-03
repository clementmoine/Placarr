/**
 * Babelio promote/reuse of durable SearchYield (merged AJAX+HTML hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is dual POST; evidence uses a synthetic `/recherche.php?term=` URL key.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "babelio";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type BabelioSearchEvidenceHit = {
  id: string;
  title: string;
  url: string;
  authors?: string[];
  coverUrl?: string;
  copies?: number;
  ratingValue?: number;
};

function isBabelioSearchHits(
  value: unknown,
): value is BabelioSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.id === "string" &&
      record.id.trim().length > 0 &&
      typeof record.title === "string" &&
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      (record.authors === undefined ||
        (Array.isArray(record.authors) &&
          record.authors.every((a) => typeof a === "string"))) &&
      (record.coverUrl === undefined || typeof record.coverUrl === "string") &&
      (record.copies === undefined || typeof record.copies === "number") &&
      (record.ratingValue === undefined ||
        typeof record.ratingValue === "number")
    );
  });
}

function isBabelioSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/recherche.php") &&
      Boolean(parsed.searchParams.get("term")?.trim())
    );
  } catch {
    return url.includes("/recherche.php") && url.includes("term=");
  }
}

/** Synthetic evidence key for a Babelio dual-search. */
export function babelioSearchEvidenceUrl(term: string): string {
  const url = new URL("https://www.babelio.com/recherche.php");
  url.searchParams.set("term", term.trim());
  return url.toString();
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isBabelioSearchUrl,
  isYield: isBabelioSearchHits,
});

/** Fresh SearchYield hits for a synthetic `/recherche.php?term=` URL, or null. */
export const readBabelioSearchEvidence = searchEvidence.read;

/** Persist merged search hits so worker can skip repeating AJAX+HTML POSTs. */
export const promoteBabelioSearchEvidence = searchEvidence.promote;
