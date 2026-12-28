/**
 * Crochets de catalogue du pack `dragonball/cg`.
 *
 * Le corps est commun à tous les packs de cartes — voir
 * `shared/cardCatalogue/pipeline`. Ne reste ici que ce qui est propre au pack :
 * sa base et son pipeline.
 */
import { DBS_CG_EFFECT_PACK_ID } from "@/effects/dbscg";
import type { ProviderCatalogHooks } from "@/types/providerModule";
import { withCardnexusPackFacesStep } from "@/providers/commerce/cardnexus/fillPackFaces";
import { apkStoreClient } from "@/providers/shared/apkStoreClient";
import { cardCatalogueHooks } from "@/providers/shared/cardCatalogue/pipeline";

import { dbsCgDbPath, DBS_CG_PACK_ID } from "../indexStore";
import { DBS_CG_GAME } from "../identity";
import { hubPack } from "../cataloguePack";
import { hubHooks } from "../catalogueHubHooks";

const hooks = cardCatalogueHooks({
  hub: hubPack,
  hubHooks,
  packId: DBS_CG_PACK_ID,
  effectPackId: DBS_CG_EFFECT_PACK_ID,
  dbPath: dbsCgDbPath,
  runPipeline: withCardnexusPackFacesStep(
    { packId: DBS_CG_PACK_ID, printGame: DBS_CG_GAME },
    async (argv) => {
      const { runDbsCgPackPipeline } = await import(
        /* webpackIgnore: true */
        "../extract"
      );
      return runDbsCgPackPipeline(argv);
    },
  ),
});

export const dbscgCatalog: ProviderCatalogHooks = {
  ...hooks,
  ensureClient: apkStoreClient(DBS_CG_PACK_ID),
};
