/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  clearMasterDuelIllustrationCache,
  masterDuelSupplementalFaces,
} from "./catalogueIllustrations";
import { scanflipFaceDonor } from "./install/scanflip";

export const hubHooks: CataloguePackServerHooks = {
  faceDonor: ({ printKey, sourceUrl }) =>
    scanflipFaceDonor(printKey, sourceUrl),
  supplementalFaces: masterDuelSupplementalFaces,
  clearBrowseCache: clearMasterDuelIllustrationCache,
  runExtract: async (argv) => {
    const { runYugiohPackPipeline } = await import("./extract");
    await runYugiohPackPipeline(argv);
  },
};
