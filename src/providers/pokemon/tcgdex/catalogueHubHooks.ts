/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import { existsSync } from "node:fs";

import { cataloguePokemonPriceLookupKey } from "@/providers/pokemon/pkmmarket";
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildPokemonCatalogueBrowseRows,
  clearPokemonCatalogueBrowseCache,
  hydratePokemonCatalogueBrowseRow,
  listPokemonCatalogueBrowsePage,
} from "./catalogueBrowse";
import { tcgdexDbPath } from "./indexStore";
import { pokemonMaskLayouts } from "./maskLayouts";

/** Identifiant de bundle Live (`me5_fr_001`), sans préfixe de jeu. */
const LIVE_BUNDLE_KEY = /^[a-z0-9.-]+_[a-z]{2,4}_\d/i;

export const hubHooks: CataloguePackServerHooks = {
  maskLayouts: pokemonMaskLayouts,
  // L'index des cartes porte des ids de bundle Live ; les sources de prix
  // attendent le printKey.
  priceLookupKey: (printKey) =>
    LIVE_BUNDLE_KEY.test(printKey)
      ? cataloguePokemonPriceLookupKey(printKey)
      : printKey,
  identityRows: () =>
    existsSync(tcgdexDbPath()) ? buildPokemonCatalogueBrowseRows() : null,
  clearBrowseCache: clearPokemonCatalogueBrowseCache,
  browsePage: (input) =>
    listPokemonCatalogueBrowsePage({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
      foilOnly: input.foilOnly,
      printed: input.printed ?? "all",
      identityOnly: input.identityOnly,
    }),
  // Après un parcours « identité seule » (audit des prix), l'art reste à
  // résoudre pour la fenêtre affichée.
  hydrateBrowseRow: hydratePokemonCatalogueBrowseRow,
};
