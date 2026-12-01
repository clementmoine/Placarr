/**
 * Code-barres candidat : un code qu'une source associe à ce jeu d'après son
 * titre, sans savoir quelle édition l'utilisateur possède. Porté comme un
 * fait (provenance : source + lien), jamais écrit tel quel sur l'objet — voir
 * `barcodeFill.ts` pour la confirmation.
 */
import type { MetadataFact } from "@/types/metadataProvider";

export const BARCODE_CANDIDATE_FACT_KIND = "barcode-candidate";

export function barcodeCandidateFact(input: {
  barcode: string;
  url?: string;
  source: string;
  title?: string;
}): MetadataFact {
  return {
    kind: BARCODE_CANDIDATE_FACT_KIND,
    label: input.title
      ? `Code-barres candidat (${input.title})`
      : "Code-barres candidat",
    value: input.barcode,
    url: input.url,
    source: input.source,
    confidence: 0.35,
    priority: 5,
  };
}
