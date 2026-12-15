/**
 * Booknode promote/reuse of durable SearchYield (typed search candidates)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

export type BooknodeSearchHit = {
  title: string;
  url: string;
};

const searchEvidence = defineSearchHitsEvidence<BooknodeSearchHit>({
  providerId: "booknode",
  searchUrl: { path: "/search", param: "q", fallbackText: "/search?" },
  hits: {
    required: { title: "string", url: "nonEmptyString" },
  },
});

/** Fresh SearchYield candidates for a `/search?q=` URL, or null. */
export const readBooknodeSearchEvidence = searchEvidence.read;

/** Persist typed search candidates so worker can skip repeating the same search GET. */
export const promoteBooknodeSearchEvidence = searchEvidence.promote;
