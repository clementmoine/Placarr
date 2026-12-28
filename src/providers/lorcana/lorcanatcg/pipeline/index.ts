/**
 * Crochets de catalogue du pack `lorcana`.
 *
 * Corps commun : `shared/cardCatalogue/pipeline`. Sync = foil extract
 * (web / Unity / APK) + moisson cartes + produits lorcards.fr.
 * Pas de chemin produit hors `catalog.refresh`.
 */
import { LORCANA_EFFECT_PACK_ID } from "@/effects/lorcana";
import type { ProviderCatalogHooks } from "@/types/providerModule";
import { withCardnexusPackFacesStep } from "@/providers/commerce/cardnexus/fillPackFaces";
import { cardCatalogueHooks } from "@/providers/shared/cardCatalogue/pipeline";
import { apkStoreClient } from "@/providers/shared/apkStoreClient";

import { lorcanaTcgDbPath } from "../indexStore";
import { createLog } from "@/lib/log";
import { hubPack } from "../cataloguePack";
import { hubHooks } from "../catalogueHubHooks";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const LORCANA_PACK_ID = "lorcana";

const hooks = cardCatalogueHooks({
  hub: hubPack,
  hubHooks,
  packId: LORCANA_PACK_ID,
  effectPackId: LORCANA_EFFECT_PACK_ID,
  dbPath: lorcanaTcgDbPath,
  runPipeline: withCardnexusPackFacesStep(
    { packId: LORCANA_PACK_ID, printGame: "lorcana" },
    async (argv) => {
      const { runLorcanaFoilExtract } = await import(
        /* webpackIgnore: true */
        "@/providers/lorcana/lorcanatcg/extract"
      );
      await runLorcanaFoilExtract(argv);
      /*
        `runLorcanaFoilExtract` fait déjà cartes, produits et site officiel :
        les relancer ici doublait les requêtes de chaque Sync. Pas de `force`
        non plus, un retéléchargement massif ne bougeait que les mtime.
      */
      // Decks officiels : un échec garde le relevé précédent (ADR-060).
      try {
        const { syncLorcanaDecks } =
          await import("@/providers/lorcana/lorcanajson/decks");
        rawLog.info(`── decks LorcanaJSON : ${await syncLorcanaDecks()}`);
      } catch (error) {
        rawLog.warn("── decks LorcanaJSON : relevé précédent gardé", error);
      }
    },
  ),
});

export const lorcanatcgCatalog: ProviderCatalogHooks = {
  ...hooks,
  ensureClient: apkStoreClient(LORCANA_PACK_ID),
};
