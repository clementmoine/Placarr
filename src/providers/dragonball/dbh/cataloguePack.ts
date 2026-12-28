/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "dragonball/heroes",
  hubOrder: 1400,
  aliases: ["heroes", "sdbh", "dragonballheroes"],
  franchiseId: "dragonball",
  franchiseLabelFr: "Dragon Ball",
  franchiseLabelEn: "Dragon Ball",
  lineLabelFr: "Heroes",
  lineLabelEn: "Heroes",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Dragon Ball Heroes",
  labelEn: "Dragon Ball Heroes",
  hasFoilEffects: false,
  defaultScope: "all",
  extractTarget: "dbs-heroes",
  catalogueOnly: true,
  catalogueLocales: ["ja"],
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Dragon Ball Heroes / Super DBH : carddass.com/dbh cardlist → data/dragonball/heroes",
      "Catalogue officiel JA : DBH (H/GM/JM/GDM), Super DBH (SH/UM/BM/UGM/MM), promos",
    ],
    timeoutMs: CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
    pipelineSteps: ["scrape", "faces"],
  },
  blurbFr:
    "Dragon Ball Heroes (arcade Bandai). Cardlist officiel carddass.com — titres JA.",
  blurbEn:
    "Dragon Ball Heroes (Bandai arcade). Official carddass.com cardlist — JA titles.",
};
