/**
 * Booknode promote/reuse of durable SearchYield (typed search candidates)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

export type BooknodeSearchHit = {
  title: string;
  url: string;
};

export const booknodeSearchEvidence =
  defineSearchHitsEvidence<BooknodeSearchHit>({
    providerId: "booknode",
    searchUrl: { path: "/search", param: "q", fallbackText: "/search?" },
    hits: {
      required: { title: "string", url: "nonEmptyString" },
    },
  });
