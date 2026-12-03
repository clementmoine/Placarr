/**
 * MyLudo promote/reuse of durable SearchYield (typed datas.php hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is POST-like (GET + body params); evidence uses a synthetic URL key.
 */
import { defineSearchEvidence } from "@/providers/shared/searchEvidence";

const PROVIDER_ID = "myludo";
const SEARCH_PATH = "/views/search/datas.php";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type MyLudoSearchEvidenceHit = {
  url: string;
  gameId: string;
  title?: string;
};

function isMyLudoSearchHits(
  value: unknown,
): value is MyLudoSearchEvidenceHit[] {
  if (!Array.isArray(value)) return false;
  return value.every((row) => {
    if (!row || typeof row !== "object") return false;
    const record = row as Record<string, unknown>;
    return (
      typeof record.url === "string" &&
      record.url.trim().length > 0 &&
      typeof record.gameId === "string" &&
      record.gameId.trim().length > 0 &&
      (record.title === undefined || typeof record.title === "string")
    );
  });
}

function isMyLudoSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!parsed.pathname.includes(SEARCH_PATH)) return false;
    const type = parsed.searchParams.get("type")?.trim();
    if (type === "search") {
      return Boolean(parsed.searchParams.get("words")?.trim());
    }
    if (type === "barcode") {
      return Boolean(parsed.searchParams.get("code")?.trim());
    }
    return false;
  } catch {
    return (
      url.includes(SEARCH_PATH) &&
      (url.includes("words=") || url.includes("code="))
    );
  }
}

/** Synthetic evidence key for a MyLudo search/barcode request. */
export function myLudoSearchEvidenceUrl(params: {
  type: "search" | "barcode";
  words?: string;
  code?: string;
}): string {
  const url = new URL(`https://www.myludo.fr${SEARCH_PATH}`);
  url.searchParams.set("type", params.type);
  if (params.type === "barcode" && params.code) {
    url.searchParams.set("code", params.code);
  } else if (params.words) {
    url.searchParams.set("words", params.words);
  }
  return url.toString();
}

const searchEvidence = defineSearchEvidence({
  providerId: PROVIDER_ID,
  isSearchUrl: isMyLudoSearchUrl,
  isYield: isMyLudoSearchHits,
});

/** Fresh SearchYield hits for a synthetic datas.php search URL, or null. */
export const readMyLudoSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same search GET. */
export const promoteMyLudoSearchEvidence = searchEvidence.promote;
