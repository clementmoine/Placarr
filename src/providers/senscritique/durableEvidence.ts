/**
 * SensCritique promote/reuse of durable SearchYield (typed GraphQL hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is GraphQL GET; evidence uses a synthetic `/search?keywords=` URL key.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type SensCritiqueSearchEvidenceHit = {
  id: number;
  title: string;
  universe?: string;
  year?: number;
  rating?: number;
  url: string;
  coverUrl?: string;
};

/** Synthetic evidence key for a SensCritique GraphQL search. */
export function sensCritiqueSearchEvidenceUrl(input: {
  keywords: string;
  universe?: string;
}): string {
  const url = new URL("https://www.senscritique.com/search");
  url.searchParams.set("keywords", input.keywords.trim());
  if (input.universe?.trim()) {
    url.searchParams.set("universe", input.universe.trim());
  }
  return url.toString();
}

const searchEvidence = defineSearchHitsEvidence<SensCritiqueSearchEvidenceHit>({
  providerId: "senscritique",
  searchUrl: { host: "senscritique.com", path: "/search", param: "keywords" },
  hits: {
    required: { id: "finiteNumber", title: "string", url: "nonEmptyString" },
    optional: {
      universe: "string",
      year: "number",
      rating: "number",
      coverUrl: "string",
    },
  },
});

/** Fresh SearchYield hits for a synthetic `/search?keywords=` URL, or null. */
export const readSensCritiqueSearchEvidence = searchEvidence.read;

/** Persist typed search hits so worker can skip repeating the same GraphQL GET. */
export const promoteSensCritiqueSearchEvidence = searchEvidence.promote;
