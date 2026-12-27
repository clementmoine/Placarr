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
import { scrapeLorcardsProducts } from "../sources/lorcards";
import { scrapeLorcanaCards } from "../scrape/cards";
import { runOfficialSiteProductsStep } from "../scrape/officialSiteStep";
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
        Jamais `force` ici : Sync = admin manuel ou auto, pas de CLI. Un
        retéléchargement massif ne faisait que bouger les mtime (même pixels).
        Les trous restent comblés (`skipExisting` dans scrapeLorcanaCards).
      */
      await scrapeLorcanaCards({});
      // Decks officiels : un échec garde le relevé précédent (ADR-060).
      try {
        const { syncLorcanaDecks } =
          await import("@/providers/lorcana/lorcanajson/decks");
        rawLog.info(`── decks LorcanaJSON : ${await syncLorcanaDecks()}`);
      } catch (error) {
        rawLog.warn("── decks LorcanaJSON : relevé précédent gardé", error);
      }
      await scrapeLorcardsProducts({});
      /*
        Découverte automatique des SKU officiels (Hyperia, Quêtes, …) : harvest
        TTL-gated → logos → upsert → purge. Sans ça, Sync ne voyait que lorcards.
      */
      await runOfficialSiteProductsStep({
        force: false,
        spoilers: false,
        log: (message) => rawLog.info(message),
      });
    },
  ),
});

export const lorcanatcgCatalog: ProviderCatalogHooks = {
  ...hooks,
  ensureClient: apkStoreClient(LORCANA_PACK_ID),
};
