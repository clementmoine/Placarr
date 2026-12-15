/**
 * ChocoBonPlan promote/reuse of durable SearchYield (typed Algolia deal hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Algolia is POST; evidence uses a synthetic `/search?q=` URL key.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type ChocoBonPlanSearchEvidenceHit = {
  title: string;
  url: string;
  image: string;
  objectID: string;
};

/** Synthetic evidence key for an Algolia deal search. */
export function chocoBonPlanSearchEvidenceUrl(query: string): string {
  const url = new URL("https://www.chocobonplan.com/search");
  url.searchParams.set("q", query.trim());
  return url.toString();
}

const searchEvidence = defineSearchHitsEvidence<ChocoBonPlanSearchEvidenceHit>({
  providerId: "chocobonplan",
  searchUrl: { host: "chocobonplan.com", path: "/search", param: "q" },
  hits: {
    required: {
      title: "nonEmptyString",
      url: "nonEmptyString",
      image: "string",
      objectID: "string",
    },
  },
});

/** Fresh SearchYield hits for a synthetic `/search?q=` URL, or null. */
export const readChocoBonPlanSearchEvidence = searchEvidence.read;

/** Persist typed deal hits so worker can skip repeating the same Algolia POST. */
export const promoteChocoBonPlanSearchEvidence = searchEvidence.promote;
