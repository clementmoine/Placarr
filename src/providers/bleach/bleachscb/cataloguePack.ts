/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "bleach/scb",
  hubOrder: 1500,
  aliases: ["bleach", "scb", "soulcardbattle"],
  franchiseId: "bleach",
  franchiseLabelFr: "Bleach",
  franchiseLabelEn: "Bleach",
  lineLabelFr: "Soul Card Battle",
  lineLabelEn: "Soul Card Battle",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Bleach Soul Card Battle",
  labelEn: "Bleach Soul Card Battle",
  hasFoilEffects: false,
  defaultScope: "all",
  extractTarget: "bleach-scb",
  catalogueOnly: true,
  expandLocales: true,
  // JA (nikita) + FR (carddass.fr). Pas d'EN officiel SCB — le Bleach TCG
  // Score US est un autre jeu (hors pack).
  catalogueLocales: ["ja", "fr"],
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Bleach Soul Card Battle (Carddass) : carddass.fr Wayback FR + JP ledger → data/bleach/scb",
      "Facettes ja/fr — pas Union Arena, pas Score US TCG",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    pipelineSteps: ["ledgers", "faces"],
  },
  blurbFr:
    "Soul Card Battle Bandai (Carddass). JA + FR. Pas Union Arena ni Score US.",
  blurbEn:
    "Bandai Soul Card Battle (Carddass). JA + FR. Not Union Arena or Score US TCG.",
};
