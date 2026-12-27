/**
 * Liens entre cartes Super Dragon Ball Heroes (ADR-060).
 *
 * Aucune source ne relie deux numéros. Le cardlist ne contient que des
 * combattants : le nom avant « ： » est un personnage, la forme (少年期, ＧＴ)
 * rend le lien **déduit**.
 */
import { createDragonBallCharacters } from "@/providers/dragonball/shared/characterNames";
import {
  loadDragonBallNames,
  type DragonBallNames,
} from "@/providers/dragonball/shared/characterReferences";
import {
  nameKey,
  readCataloguePrints,
  readSourceLedger,
  readSourcePage,
  relatePrints,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import type { CardRelations } from "@/types/cardRelations";

import { DBH_PACK_ID, DBH_PROVIDER_ID } from "./pack";

type LedgerCard = { set?: string; number?: string; categoryId?: string };

export function buildDbhRelations({
  prints,
  page,
  cards,
  names,
}: {
  prints: readonly CataloguePrint[];
  page: SourcePage;
  cards: readonly LedgerCard[];
  /** Personnages connus, pour ajouter le nom anglais ou français. */
  names: DragonBallNames;
}): CardRelations {
  const known = createDragonBallCharacters(names);
  const categories = new Map(
    cards.map((card) => [`${card.set}-${card.number}`, card.categoryId]),
  );
  return relatePrints({
    provider: DBH_PROVIDER_ID,
    prints,
    describe: (print) => {
      const key = `${print.setCode}-${print.number}`;
      const category = categories.get(key);
      const [name, form] = (print.titles.ja ?? "").split("：");
      return {
        page: category
          ? { ...page, url: `${page.url}?search=true&category=${category}` }
          : page,
        card: {
          key,
          label: name ? print.titles : { en: key.toUpperCase() },
        },
        characters: name
          ? [
              {
                key: nameKey(name),
                label: {
                  ...known.of({ ja: name })[0]?.label,
                  ja: name.trim(),
                },
                basis: form ? "deduced" : "source",
                confidence: 0.9,
              },
            ]
          : [],
      };
    },
  });
}

export function loadDbhRelations(): CardRelations | null {
  const file = "carddass-dbh.json";
  const prints = readCataloguePrints(DBH_PACK_ID);
  const page = readSourcePage(DBH_PACK_ID, file);
  const ledger = readSourceLedger<{ cards?: LedgerCard[] }>(DBH_PACK_ID, file);
  if (!prints.length || !page || !ledger?.cards) return null;
  return buildDbhRelations({
    prints,
    page,
    cards: ledger.cards,
    names: loadDragonBallNames(),
  });
}
