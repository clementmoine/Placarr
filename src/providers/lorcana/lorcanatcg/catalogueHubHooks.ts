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
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const hubHooks: CataloguePackServerHooks = {
  foilGapAudit: lorcanaFoilGapAudit,
  extractPlan: lorcanaExtractPlan,
  runExtract: async (argv, ctx) => {
    const { runLorcanaFoilExtract, selectLorcanaSteps } =
      await import("./extract");
    await runLorcanaFoilExtract(argv, {
      repo: ctx.repoRoot,
      signal: ctx.signal,
    });
    /*
      L'étape `products` réécrit l'index scellé depuis la boutique : sans ce
      passage, un Extract seul perdait les scellés CardNexus jusqu'à la Sync.
    */
    if (
      selectLorcanaSteps(argv).includes("products") &&
      !argv.includes("--offline")
    ) {
      const { runCardnexusPackSealedStep } =
        await import("@/providers/commerce/cardnexus/fillPackSealed");
      await runCardnexusPackSealedStep({
        packId: "lorcana",
        printGame: "lorcana",
        onLog: (line) => rawLog.info(line),
      });
    }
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
