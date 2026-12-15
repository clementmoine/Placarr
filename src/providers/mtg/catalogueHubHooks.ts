/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildMtgCatalogueBrowseRows,
  clearMtgCatalogueBrowseCache,
  listMtgCatalogueBrowsePage,
} from "./catalogueBrowse";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { MTG_PACK_ID } from "./pack";

export const hubHooks: CataloguePackServerHooks = {
  runExtract: async (argv) => {
    const { runMtgPackPipeline } = await import("./extract");
    await runMtgPackPipeline(argv);
  },
  identityRows: () =>
    createLocalPrintsIndex(MTG_PACK_ID).hasIdentityCorpus()
      ? buildMtgCatalogueBrowseRows()
      : null,
  clearBrowseCache: clearMtgCatalogueBrowseCache,
  browsePage: (input) =>
    listMtgCatalogueBrowsePage({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
    }),
};
