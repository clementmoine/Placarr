/**
 * Liens entre cartes du JCC Dragon Ball, Bandai France 2005-2010 (ADR-060).
 *
 * - **Même carte** : série et numéro ; les tirages « kaio », « enfer »… ne
 *   changent que le pouvoir caché.
 * - **Personnage** : aucune source ne sépare personnages, techniques et
 *   scènes. Un lien n'existe que si le nom est celui d'un personnage de Masters
 *   ou de Fusion World : toujours **déduit**.
 * - **Decks** : la liste des starters, sans quantité (la source n'en donne pas).
 */
import { createDragonBallCharacters } from "@/providers/dragonball/shared/characterNames";
import {
  loadDragonBallNames,
  type DragonBallNames,
} from "@/providers/dragonball/shared/characterReferences";
import {
  nameCards,
  readCataloguePrints,
  readSealedDecks,
  readSourceLedger,
  readSourcePage,
  relatePrints,
  withSealedDecks,
  type CataloguePrint,
  type SealedDeck,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import type { CardRelations } from "@/types/cardRelations";

import { DBS_JCC_PACK_ID, DBS_JCC_PROVIDER_ID } from "./pack";

type Listing = {
  origin?: string;
  sets?: { setCode?: string; listingPath?: string }[];
};

export function buildDbsJccRelations({
  observed,
  prints,
  names,
  listings,
  japanese,
  decks,
}: {
  observed: string;
  prints: readonly CataloguePrint[];
  names: DragonBallNames;
  /** Page de chaque série chez dbzcollection.fr. */
  listings: ReadonlyMap<string, string>;
  /** Checklist japonaise, pour une série que le relevé français ignore. */
  japanese: SourcePage | null;
  decks: readonly SealedDeck[];
}): CardRelations {
  const characters = createDragonBallCharacters(names);
  const cardOf = nameCards(
    prints,
    (print) => `${print.setCode}-${print.number}`,
  );
  const relations = relatePrints({
    provider: DBS_JCC_PROVIDER_ID,
    prints,
    describe: (print) => {
      const url = listings.get(print.setCode) ?? print.sourceUrl;
      const page = url ? { url, observed } : japanese;
      return page
        ? {
            page,
            card: cardOf(print),
            characters: characters.of(print.titles),
          }
        : null;
    },
  });
  return withSealedDecks(relations, {
    provider: DBS_JCC_PROVIDER_ID,
    observed,
    decks,
    pageOf: (deck) => listings.get(deck.setCode ?? ""),
  });
}

export function loadDbsJccRelations(): CardRelations | null {
  const prints = readCataloguePrints(DBS_JCC_PACK_ID);
  const japanese = readSourcePage(DBS_JCC_PACK_ID, "nikita-dbc-ja.json");
  const names = readSourcePage(DBS_JCC_PACK_ID, "dbzcollection-names.json");
  const known = loadDragonBallNames();
  if (!prints.length || !names || !known.references.length) return null;
  const listings = new Map(
    ["dbzcollection.json", "dbzcollection-super.json"].flatMap((file) => {
      const ledger = readSourceLedger<Listing>(DBS_JCC_PACK_ID, file);
      return (ledger?.sets ?? []).flatMap(({ setCode, listingPath }) =>
        setCode && listingPath && ledger?.origin
          ? [[setCode, `${ledger.origin}/${listingPath}`] as const]
          : [],
      );
    }),
  );
  return buildDbsJccRelations({
    observed: names.observed,
    prints,
    names: known,
    listings,
    japanese,
    decks: readSealedDecks(DBS_JCC_PACK_ID),
  });
}
