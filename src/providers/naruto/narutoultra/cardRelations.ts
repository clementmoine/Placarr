/**
 * Liens entre cartes Naruto Ultra Challenge (ADR-060).
 *
 * Cent cartes, quatre par personnage, nommées d'un prénom (« Sasuke ») : le nom
 * est rapproché d'un personnage connu du Carddass, en lien **déduit**. Rien ne
 * relie deux numéros.
 */
import {
  nameCards,
  readCataloguePrints,
  relatePrints,
  sourcePageOf,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { loadNarutoCarddassCharacterTitles } from "@/providers/naruto/narutocarddass/cardRelations";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import type { CardRelations } from "@/types/cardRelations";

import { NARUTO_ULTRA_PACK_ID, NARUTO_ULTRA_PROVIDER_ID } from "./pack";
import { readUltraChecklist } from "./pipeline/ledgers";

export function buildUltraRelations({
  prints,
  known,
  page,
}: {
  prints: readonly CataloguePrint[];
  known: readonly CataloguePrint["titles"][];
  page: SourcePage;
}): CardRelations {
  const characters = createNarutoCharacters(known);
  const cardOf = nameCards(
    prints,
    (print) => `ultra-${print.printKey.split(":")[1]!}`,
  );
  return relatePrints({
    provider: NARUTO_ULTRA_PROVIDER_ID,
    prints,
    describe: (print) => ({
      page: print.sourceUrl ? { ...page, url: print.sourceUrl } : page,
      card: cardOf(print),
      characters: characters.loosely(print.titles),
    }),
  });
}

export function loadUltraRelations(): CardRelations | null {
  const prints = readCataloguePrints(NARUTO_ULTRA_PACK_ID);
  const page = sourcePageOf(readUltraChecklist());
  if (!prints.length || !page) return null;
  return buildUltraRelations({
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    page,
  });
}
