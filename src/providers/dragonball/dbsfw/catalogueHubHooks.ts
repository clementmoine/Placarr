/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import { existsSync } from "node:fs";

import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildDbsFwCatalogueBrowseRows,
  clearDbsFwCatalogueBrowseCache,
  listDbsFwCatalogueBrowsePageRows,
} from "./catalogueBrowse";
import { dbsFwDbPath } from "./indexStore";

export const hubHooks: CataloguePackServerHooks = {
  runExtract: async (argv) => {
    const { runDbsFwPackPipeline } = await import("./extract");
    await runDbsFwPackPipeline(argv);
  },
  identityRows: () =>
    existsSync(dbsFwDbPath()) ? buildDbsFwCatalogueBrowseRows() : null,
  clearBrowseCache: clearDbsFwCatalogueBrowseCache,
  browsePage: (input) =>
    listDbsFwCatalogueBrowsePageRows({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
    }),
};
