/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import { existsSync } from "node:fs";

import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildPokemonCatalogueBrowseRows,
  clearPokemonCatalogueBrowseCache,
  hydratePokemonCatalogueBrowseRow,
  listPokemonCatalogueBrowsePage,
} from "./catalogueBrowse";
import { tcgdexDbPath } from "./indexStore";

export const hubHooks: CataloguePackServerHooks = {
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
