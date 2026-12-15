/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "lorcana",
  hubOrder: 100,
  // Anciennes cibles d'extraction, une par source, réunies dans ce pack.
  aliases: ["lorcanaweb", "lorcanamobile", "lorcanacards"],
  franchiseId: "lorcana",
  franchiseLabelFr: "Lorcana",
  franchiseLabelEn: "Lorcana",
  lineLabelFr: "Lorcana",
  lineLabelEn: "Lorcana",
  labelFr: "Lorcana",
  labelEn: "Lorcana",
  hasFoilEffects: true,
  hasFoilMeta: true,
  foilAwareBrowse: true,
  /**
   * Cards scrape is EN+FR. Without expand, pickLang collapses to the UI
   * preferLang — « All locales » never shows FR+EN together.
   */
  expandLocales: true,
  catalogueLocales: ["en", "fr"],
  androidPackageId: "com.ravensburger.disney.lorcana",
  defaultScope: "foils",
  extractTarget: "lorcana",
  extractMarkers: [
    "foil/shaders",
    "foil/textures",
    "foil/web",
    "foil/manifest.json",
    "catalog.sqlite",
  ],
  emptyUnless: ["catalog.sqlite", "foil/web"],
  extract: {
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    // Mirrors selectLorcanaSteps defaults — SKUs/scellés/packshots included.
    pipelineSteps: ["web", "cards", "products", "mobile"],
  },
};
