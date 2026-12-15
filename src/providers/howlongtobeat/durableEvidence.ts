/**
 * HowLongToBeat promote/reuse of durable SearchYield (typed bleed search games)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 * Search is init+POST; evidence uses a synthetic `/search?q=&platform=` URL key.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse + pickBest). */
export type HowLongToBeatSearchEvidenceHit = {
  game_id: number;
  game_name: string;
  game_alias?: string;
  game_type?: string;
  game_image?: string;
  comp_main?: number;
  comp_plus?: number;
  comp_100?: number;
  comp_all?: number;
  review_score?: number;
  profile_platform?: string;
  release_world?: number;
};

/** Synthetic evidence key for a HowLongToBeat bleed search. */
export function howLongToBeatSearchEvidenceUrl(input: {
  query: string;
  platform?: string;
}): string {
  const url = new URL("https://howlongtobeat.com/search");
  url.searchParams.set("q", input.query.trim());
  if (input.platform?.trim()) {
    url.searchParams.set("platform", input.platform.trim());
  }
  return url.toString();
}

const searchEvidence = defineSearchHitsEvidence<HowLongToBeatSearchEvidenceHit>(
  {
    providerId: "howlongtobeat",
    searchUrl: { host: "howlongtobeat.com", path: "/search", param: "q" },
    hits: {
      required: { game_id: "finiteNumber", game_name: "nonEmptyString" },
      optional: {
        game_alias: "string",
        game_type: "string",
        game_image: "string",
        comp_main: "number",
        comp_plus: "number",
        comp_100: "number",
        comp_all: "number",
        review_score: "number",
        profile_platform: "string",
        release_world: "number",
      },
    },
  },
);

/** Fresh SearchYield hits for a synthetic `/search?q=` URL, or null. */
export const readHowLongToBeatSearchEvidence = searchEvidence.read;

/** Persist typed search games so worker can skip init+POST for the same query. */
export const promoteHowLongToBeatSearchEvidence = searchEvidence.promote;
