/**
 * Booknode promote/reuse of durable SearchYield (typed search candidates)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "booknode";

export type BooknodeSearchHit = {
  title: string;
  url: string;
};

function isBooknodeSearchHits(value: unknown): value is BooknodeSearchHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.title === "string" &&
      typeof record.url === "string" &&
      record.url.trim().length > 0
    );
  });
}

function isBooknodeSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/search") &&
      Boolean(parsed.searchParams.get("q")?.trim())
    );
  } catch {
    return url.includes("/search?") && url.includes("q=");
  }
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isBooknodeSearchUrl,
  isYield: isBooknodeSearchHits,
});

/** Fresh SearchYield candidates for a `/search?q=` URL, or null. */
export const readBooknodeSearchEvidence = searchEvidence.read;

/** Persist typed search candidates so worker can skip repeating the same search GET. */
export const promoteBooknodeSearchEvidence = searchEvidence.promote;
