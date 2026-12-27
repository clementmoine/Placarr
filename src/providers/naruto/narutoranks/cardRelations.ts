/**
 * Liens entre cartes Naruto Ninja Ranks (ADR-060).
 *
 * Panini n'imprime qu'un prénom (« Kakashi ») et joint les groupes d'un trait
 * d'union (« Naruto-Sakura-Sasuke ») : chaque nom est rapproché d'un
 * personnage connu du Carddass, en lien **déduit**. Rien ne relie deux numéros.
 */
import {
  nameCards,
  readCataloguePrints,
  readSourcePage,
  relatePrints,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { loadNarutoCarddassCharacterTitles } from "@/providers/naruto/narutocarddass/cardRelations";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import type { CardRelations } from "@/types/cardRelations";

import { NARUTO_RANKS_PACK_ID, NARUTO_RANKS_PROVIDER_ID } from "./pack";

/** Le trait d'union sépare des personnages, jamais un prénom d'un nom. */
const severalOf = (titles: CataloguePrint["titles"]) =>
  Object.fromEntries(
    Object.entries(titles).map(([lang, title]) => [
      lang,
      title.replace(/\s*-\s*/g, " & "),
    ]),
  );

export function buildRanksRelations({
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
    (print) => `ranks-${print.printKey.split(":")[1]!}`,
  );
  return relatePrints({
    provider: NARUTO_RANKS_PROVIDER_ID,
    prints,
    describe: (print) => ({
      page: print.sourceUrl ? { ...page, url: print.sourceUrl } : page,
      card: cardOf(print),
      characters: characters.loosely(severalOf(print.titles)),
    }),
  });
}

export function loadRanksRelations(): CardRelations | null {
  const prints = readCataloguePrints(NARUTO_RANKS_PACK_ID);
  const page = readSourcePage(NARUTO_RANKS_PACK_ID, "inkworks-checklist.json");
  if (!prints.length || !page) return null;
  return buildRanksRelations({
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    page,
  });
}
