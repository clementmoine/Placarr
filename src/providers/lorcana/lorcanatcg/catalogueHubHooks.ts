/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import { existsSync } from "node:fs";

import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildLorcanaCatalogueBrowseRows,
  clearLorcanaCatalogueBrowseCache,
  listLorcanaCatalogueBrowsePageRows,
} from "./catalogueBrowse";
import { lorcanaTcgDbPath } from "./indexStore";

export const hubHooks: CataloguePackServerHooks = {
  identityRows: () =>
    existsSync(lorcanaTcgDbPath()) ? buildLorcanaCatalogueBrowseRows() : null,
  clearBrowseCache: clearLorcanaCatalogueBrowseCache,
  browsePage: (input) =>
    listLorcanaCatalogueBrowsePageRows({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
      foilOnly: input.foilOnly,
    }),
};
