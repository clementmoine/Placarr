/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import { existsSync } from "node:fs";

import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildShippudenCatalogueBrowseRows,
  clearShippudenCatalogueBrowseCache,
  listShippudenCatalogueBrowsePage,
} from "./catalogueBrowse";
import { narutoShippudenDbPath } from "./indexStore";

export const hubHooks: CataloguePackServerHooks = {
  runExtract: async (_argv) => {
    const { runNarutoShippudenPackPipeline } = await import("./extract");
    await runNarutoShippudenPackPipeline();
  },
  identityRows: () =>
    existsSync(narutoShippudenDbPath())
      ? buildShippudenCatalogueBrowseRows()
      : null,
  clearBrowseCache: clearShippudenCatalogueBrowseCache,
  browsePage: (input) =>
    listShippudenCatalogueBrowsePage({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
    }),
};
