/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import { listLorcanaCatalogueBrowsePageRows } from "./catalogueBrowse";

export const hubHooks: CataloguePackServerHooks = {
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
