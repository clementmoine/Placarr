/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import { existsSync } from "node:fs";

import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildDbsCgCatalogueBrowseRows,
  clearDbsCgCatalogueBrowseCache,
  listDbsCgCatalogueBrowsePageRows,
} from "./catalogueBrowse";
import { dbsCgDbPath } from "./indexStore";

export const hubHooks: CataloguePackServerHooks = {
  runExtract: async (argv) => {
    const { runDbsCgPackPipeline } = await import("./extract");
    await runDbsCgPackPipeline(argv);
  },
  identityRows: () =>
    existsSync(dbsCgDbPath()) ? buildDbsCgCatalogueBrowseRows() : null,
  clearBrowseCache: clearDbsCgCatalogueBrowseCache,
  browsePage: (input) =>
    listDbsCgCatalogueBrowsePageRows({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
    }),
};
