/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "naruto/ultra-challenge",
  hubOrder: 500,
  aliases: ["ultrachallenge", "lamincards"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Ultra Challenge",
  lineLabelEn: "Ultra Challenge",
  lineFamily: {
    id: "panini",
    labelFr: "Panini / Inkworks",
    labelEn: "Panini / Inkworks",
  },
  labelFr: "Naruto Ultra Challenge",
  labelEn: "Naruto Ultra Challenge",
  hasFoilEffects: false,
  defaultScope: "all",
  /** Panini FR original. */
  catalogueLocales: ["fr"],
  extractTarget: "naruto-ultra",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto Ultra Challenge : album + pochette (upscales) ; cartes encore vides → data/naruto/ultra-challenge",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Panini Ultra Challenge (lamincards, 2007). Ni le Carddass, ni le 疾風伝, ni Ninja Ranks. Album et pochette (upscales) ; cartes encore vides.",
  blurbEn:
    "Panini Ultra Challenge (lamincards, 2007). Neither the Carddass, the 疾風伝, nor Ninja Ranks. Album and booster (upscales); no cards ingested yet.",
};
