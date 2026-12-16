/**
 * Bedetheque promote/reuse of durable series SearchYield (typed ajax/tout hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed series SearchYield hit. */
export type BedethequeSeriesEvidenceHit = {
  id: number;
  label: string;
};

export const bedethequeSeriesEvidence =
  defineSearchHitsEvidence<BedethequeSeriesEvidenceHit>({
    providerId: "bedetheque",
    searchUrl: {
      path: "/ajax/tout",
      param: "term",
    },
    hits: { required: { id: "finiteNumber", label: "nonEmptyString" } },
  });
