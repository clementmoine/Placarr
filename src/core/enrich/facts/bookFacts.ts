import { bookIdentifierLabel } from "@/core/identify/shelfLabels";
import type { MetadataFact } from "@/types/metadataProvider";

const BOOK_FACT_FIELDS = {
  publisher: { kind: "publisher", label: "Éditeur" },
  barcode: { kind: "identifier" },
  releaseDate: { kind: "release-date", label: "Parution" },
  series: { kind: "series", label: "Série" },
  volume: { kind: "tag", label: "Tome" },
} as const;

type BookFactInput = readonly [
  field: keyof typeof BOOK_FACT_FIELDS,
  value: string | null | undefined,
  evidence: { confidence: number; priority: number; url?: string },
];

/** Build standard book facts in source order using the provider's evidence. */
export function bookFacts(
  source: string,
  inputs: readonly BookFactInput[],
): MetadataFact[] {
  return inputs.flatMap(([field, value, evidence]) => {
    if (!value) return [];
    const definition = BOOK_FACT_FIELDS[field];
    return [
      {
        kind: definition.kind,
        label:
          "label" in definition ? definition.label : bookIdentifierLabel(value),
        value,
        source,
        ...evidence,
      },
    ];
  });
}
