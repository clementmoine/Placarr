/**
 * Liens entre cartes Naruto Kayou (ADR-060).
 *
 * Aucune source ne relie deux codes Kayou : chaque code est sa propre carte.
 * Reste le personnage, **déduit** du nom quand il est connu du Carddass, d'un
 * seul mot sans ambiguïté (« SASUKE ») ou d'une famille connue (« Boruto
 * Uzumaki »). Les cartes de scène portent une phrase : elles ne sont pas reliées.
 */
import {
  readCataloguePrints,
  readSourcePage,
  relatePrints,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { loadNarutoCarddassCharacterTitles } from "@/providers/naruto/narutocarddass/cardRelations";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import type { CardRelations } from "@/types/cardRelations";

import { NARUTO_KAYOU_PACK_ID, NARUTO_KAYOU_PROVIDER_ID } from "./pack";

export function buildKayouRelations({
  prints,
  known,
  page,
}: {
  prints: readonly CataloguePrint[];
  known: readonly CataloguePrint["titles"][];
  page: SourcePage;
}): CardRelations {
  const characters = createNarutoCharacters(known);
  return relatePrints({
    provider: NARUTO_KAYOU_PROVIDER_ID,
    prints,
    describe: (print) => ({
      page: print.sourceUrl ? { ...page, url: print.sourceUrl } : page,
      card: {
        key: `${print.setCode}-${print.number}`,
        label: Object.keys(print.titles).length
          ? print.titles
          : { en: print.number.toUpperCase() },
      },
      characters: characters.loosely(print.titles),
    }),
  });
}

export function loadKayouRelations(): CardRelations | null {
  const prints = readCataloguePrints(NARUTO_KAYOU_PACK_ID);
  const page = readSourcePage(
    NARUTO_KAYOU_PACK_ID,
    "capsulecorpgear-kayou-checklist.json",
  );
  if (!prints.length || !page) return null;
  return buildKayouRelations({
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    page,
  });
}
