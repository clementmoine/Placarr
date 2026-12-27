/**
 * Liens entre cartes Naruto 疾風伝 Card Game (ADR-060).
 *
 * - **Même carte** : la référence imprimée (忍伝-12, 術伝-13). Le préfixe
 *   `shippuden-` la sépare des autres lignes du jeu `naruto`.
 * - **Personnage** : nom d'une carte 忍伝 (ninja), promos et école comprises.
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

import { NARUTO_SHIPPUDEN_PACK_ID } from "./indexStore";

const FACETS = [
  { kind: "type", label: { fr: "Type de carte", en: "Card type" } },
] as const;
const NINJA = { key: "ninja", label: { fr: "Ninja", en: "Ninja", ja: "忍" } };
const TYPES: Record<
  string,
  { key: string; label: { fr: string; en: string; ja: string } }
> = {
  shi: NINJA,
  gaku: NINJA,
  mju: { key: "jutsu", label: { fr: "Technique", en: "Jutsu", ja: "術" } },
  msa: { key: "mission", label: { fr: "Tactique", en: "Mission", ja: "作戦" } },
};
const typeOf = (print: CataloguePrint) =>
  TYPES[(print.cardType ?? "").replace(/^pr/, "")];

export function buildShippudenRelations({
  prints,
  known,
  page,
}: {
  prints: readonly CataloguePrint[];
  known: readonly CataloguePrint["titles"][];
  page: SourcePage;
}): CardRelations {
  const isNinja = (print: CataloguePrint) => typeOf(print)?.key === "ninja";
  const characters = createNarutoCharacters([
    ...known,
    ...prints.filter(isNinja).map((print) => print.titles),
  ]);
  const cardOf = nameCards(
    prints,
    (print) => `shippuden-${print.printKey.split(":")[1]!}`,
  );
  return relatePrints({
    provider: "narutoshippuden",
    prints,
    facets: FACETS,
    describe: (print) => {
      const type = typeOf(print);
      return {
        page: print.sourceUrl ? { ...page, url: print.sourceUrl } : page,
        card: cardOf(print),
        characters: isNinja(print) ? characters.of(print.titles) : [],
        facets: type ? [{ kind: "type", ...type }] : [],
      };
    },
  });
}

export function loadShippudenRelations(): CardRelations | null {
  const prints = readCataloguePrints(NARUTO_SHIPPUDEN_PACK_ID);
  const page = readSourcePage(
    NARUTO_SHIPPUDEN_PACK_ID,
    "cardcheckbox-shippuden.json",
  );
  if (!prints.length || !page) return null;
  return buildShippudenRelations({
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    page,
  });
}
