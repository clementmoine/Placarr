/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

export const hubHooks: CataloguePackServerHooks = {
  runExtract: async (argv) => {
    const { runNarutoDataCarddassPackPipeline } = await import("./extract");
    await runNarutoDataCarddassPackPipeline(argv);
  },
};
