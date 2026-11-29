import { describe, expect, it } from "vitest";

import { mergeMetadata } from "@/core/enrich/merge";
import { pickBestMetadataObservationTitle } from "@/core/enrich/mergeObservationRanking";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import type { MetadataResult } from "@/types/metadataProvider";

/** Observations comme le bootstrap les pose sur une source de référence. */
function asReferenceRecord(
  providerId: string,
  metadata: MetadataResult,
): MetadataResult {
  return {
    ...metadata,
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
    observations: observationsFromMetadataResult(metadata, {
      providerId,
      providerLabel: providerId,
      sourceDocumentRole: "reference_record",
      titleRole: "object_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      externalIdRole: "provider_record_id",
      evidenceSignals: ["structured_data"],
      language: "unknown",
    }),
  };
}

// Catalogue local : un titre canonique anglais et ses titres régionaux, avec
// la région déclarée par la source (données réelles LaunchBox, 2026-11-29).
const catalogue: MetadataResult = {
  title: "Professor Layton and the Diabolical Box",
  regionalTitles: [
    ["El Profesor Layton y la Caja de Pandora", "Spain"],
    ["Il Professor Layton e lo Scrigno di Pandora", "Italy"],
    ["Layton Kyouju to Akuma no Hako", "Japan"],
    ["Professeur Layton et la Boite de Pandore", "France"],
    ["Professor Layton and Pandora's Box", "Europe"],
    ["Professor Layton e lo Scrigno di Pandora, Il", "Italy"],
    ["Professor Layton en de Doos van Pandora", "The Netherlands"],
    ["Professor Layton und die Schatulle der Pandora", "Germany"],
  ].map(([text, region]) => ({ text, region })),
};

describe("observation title ranking follows the locale preference", () => {
  it("prefers the regional title of the preferred region, not the most average one", () => {
    // Avant : tous les titres régionaux au même rang, départagés par leur
    // ressemblance mutuelle — l'italien, « moyen » entre les langues, gagnait.
    expect(
      pickBestMetadataObservationTitle([
        {
          providerId: "catalogue",
          metadata: asReferenceRecord("catalogue", catalogue),
        },
      ]),
    ).toBe("Professeur Layton et la Boite de Pandore");
  });

  it("carries the preferred regional title through the merge", () => {
    const merged = mergeMetadata(
      "games",
      [
        {
          providerId: "catalogue",
          metadata: asReferenceRecord("catalogue", catalogue),
        },
        {
          providerId: "other",
          metadata: asReferenceRecord("other", {
            title: "Professor Layton and the Diabolical Box",
          }),
        },
      ],
      { requestedTitle: "Professeur Layton et la boîte de Pandore" },
    );
    expect(merged.title).toBe("Professeur Layton et la Boite de Pandore");
  });
});
