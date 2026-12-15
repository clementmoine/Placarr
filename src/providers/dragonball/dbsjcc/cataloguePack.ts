/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "dragonball/jcc",
  hubOrder: 1300,
  aliases: [
    "jcc",
    "cjc",
    "dbjcc",
    "dbzjcc",
    "dragonballcarddass",
    "dbcarddass",
  ],
  franchiseId: "dragonball",
  franchiseLabelFr: "Dragon Ball",
  franchiseLabelEn: "Dragon Ball",
  lineLabelFr: "Carddass / JCC",
  lineLabelEn: "Carddass / CCG",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Dragon Ball Carddass / JCC",
  labelEn: "Dragon Ball Carddass / CCG",
  hasFoilEffects: false,
  defaultScope: "all",
  extractTarget: "dbs-jcc",
  catalogueOnly: true,
  expandLocales: true,
  catalogueLocales: ["ja", "fr", "en"],
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Dragon Ball Carddass / JCC (Bandai) : dbzcollection FR + carddass.fr/dbz Wayback → data/dragonball/jcc",
      "Facettes ja/fr/en — titres/faces attestés seulement",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    pipelineSteps: ["dbzcollection", "carddass-fr", "faces"],
  },
  blurbFr:
    "Carddass / JCC Bandai (2005–2009). D-1 à D-938, SP et promos. Multilingue ja/fr/en (FR seedé).",
  blurbEn:
    "Bandai Carddass / CCG (2005–2009). D-1–D-938, SP and promos. Multilingual ja/fr/en (FR seeded).",
};
