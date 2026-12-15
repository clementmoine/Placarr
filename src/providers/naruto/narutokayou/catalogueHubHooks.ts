/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import { listKayouCatalogueBrowsePage } from "./catalogueBrowse";

export const hubHooks: CataloguePackServerHooks = {
  runExtract: async (argv) => {
    const { runNarutoKayouPackPipeline } = await import("./extract");
    await runNarutoKayouPackPipeline(argv);
  },
  browsePage: (input) =>
    listKayouCatalogueBrowsePage({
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
