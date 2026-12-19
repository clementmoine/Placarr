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
    // Recherche rapide JSON : `/search?q=` ne porte plus de résultats.
    searchUrl: {
      path: "/qsearch/ajax_quicksearch.php",
      param: "search",
      fallbackText: "/qsearch/ajax_quicksearch.php?",
    },
    hits: {
      required: { title: "string", url: "nonEmptyString" },
    },
  });
