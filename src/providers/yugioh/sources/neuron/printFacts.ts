/**
 * Faits affichés sur la fiche à partir des textes Neuron (`cardFacts.ts`),
 * branchés via `LocalTcgLineSpec.printFacts`. Un fichier de faits par langue est
 * relu par `factsStore`, et le texte d'effet officiel ressort dans la langue du
 * tirage. Provenance : Konami Neuron.
 */
import { canonicalDataPack } from "@/lib/packPaths";
import {
  createFactsStore,
  type FactsStore,
} from "@/providers/shared/cardCatalogue/factsStore";
import type { LocalPrintSearchRow } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import type { MetadataFact } from "@/types/metadataProvider";

import { YUGIOH_PACK_ID } from "../../pack";
import { neuronFactsFileName, type NeuronCardFact } from "./cardFacts";

const stores = new Map<string, FactsStore<NeuronCardFact>>();

function storeFor(lang: string): FactsStore<NeuronCardFact> {
  const cached = stores.get(lang);
  if (cached) return cached;
  const store = createFactsStore<NeuronCardFact>({
    packSegments: [canonicalDataPack(YUGIOH_PACK_ID), "sources"],
    fileName: neuronFactsFileName(lang),
    keyFor: (setCode, number) => `${setCode}-${number}`.toLowerCase(),
  });
  stores.set(lang, store);
  return store;
}

/** Transforme un fait de carte en faits affichables (texte d'effet officiel). */
export function neuronFactsToMetadata(
  fact: NeuronCardFact | null,
): MetadataFact[] {
  if (!fact?.text) return [];
  return [
    {
      kind: "card-text",
      label: "Texte",
      value: fact.text,
      source: "neuron",
      confidence: 1,
    },
  ];
}

/** `printFacts` du pack : texte d'effet officiel, dans la langue du tirage. */
export function yugiohNeuronPrintFacts(
  row: LocalPrintSearchRow,
): MetadataFact[] {
  return neuronFactsToMetadata(
    storeFor(row.lang).factsFor(row.setCode, row.number),
  );
}
