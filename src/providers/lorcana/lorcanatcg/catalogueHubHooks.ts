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
import { lorcanaExtractPlan } from "./extractPlan";
import { lorcanaFoilGapAudit } from "./foilGapAudit";

export const hubHooks: CataloguePackServerHooks = {
  foilGapAudit: lorcanaFoilGapAudit,
  extractPlan: lorcanaExtractPlan,
  runExtract: async (argv, ctx) => {
    const { runLorcanaFoilExtract } = await import("./extract");
    await runLorcanaFoilExtract(argv, {
      repo: ctx.repoRoot,
      signal: ctx.signal,
    });
  },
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
