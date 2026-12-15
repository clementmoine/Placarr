/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "naruto/data-carddass",
  hubOrder: 900,
  aliases: ["datacarddass", "narultimate"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Data Carddass",
  lineLabelEn: "Data Carddass",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Naruto Data Carddass",
  labelEn: "Naruto Data Carddass",
  hasFoilEffects: false,
  /** Arcade / borne — pas de retail scellé attesté. */
  hasSealedProducts: false,
  defaultScope: "all",
  /** Arcade JP only. */
  catalogueLocales: ["ja"],
  extractTarget: "naruto-data-carddass",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto Data Carddass (arcade DN/NM/NX) → data/naruto/data-carddass",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Bandai Data Carddass arcade (ナルティメット…), JP. Préfixes DN / DT / NM / NF / NX (+ clear NC/NFC). Catalogue local depuis cardlists officiels.",
  blurbEn:
    "Bandai Data Carddass arcade (Narultimate…), JP only. Prefixes DN / DT / NM / NF / NX (+ clear NC/NFC). Local catalogue from official cardlists.",
};
