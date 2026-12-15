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

const searchEvidence = defineSearchHitsEvidence<BedethequeSeriesEvidenceHit>({
  providerId: "bedetheque",
  searchUrl: {
    path: "/ajax/tout",
    param: "term",
  },
  hits: { required: { id: "finiteNumber", label: "nonEmptyString" } },
});

/** Fresh series SearchYield for an `/ajax/tout?term=` URL, or null. */
export const readBedethequeSeriesEvidence = searchEvidence.read;

/** Persist typed series hits so worker can skip repeating the same ajax GET. */
export const promoteBedethequeSeriesEvidence = searchEvidence.promote;
