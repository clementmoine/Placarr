/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "dragonball/lamincards",
  hubOrder: 1200,
  aliases: ["edibas", "dbzlamincards"],
  franchiseId: "dragonball",
  franchiseLabelFr: "Dragon Ball",
  franchiseLabelEn: "Dragon Ball",
  lineLabelFr: "Lamincards",
  lineLabelEn: "Lamincards",
  lineFamily: {
    id: "edibas",
    labelFr: "Edibas",
    labelEn: "Edibas",
  },
  labelFr: "Dragon Ball Lamincards",
  labelEn: "Dragon Ball Lamincards",
  hasFoilEffects: false,
  defaultScope: "all",
  /** Edibas IT original + FR when attested — drop ES catalogue tiles. */
  catalogueLocales: ["it", "fr"],
  extractTarget: "dbs-lamincards",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Dragon Ball Lamincards (Edibas, PVC) : DBC → data/dragonball/lamincards",
      "Séries Nero / Argento / Oro / Platino / Smeraldo / z2008 — Coleka en secours plus tard",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    pipelineSteps: ["dbc", "faces"],
  },
  blurbFr:
    "Edibas Lamincards (PVC transparent). Faces Dragon Ball Center. Autre produit que Masters / Fusion World.",
  blurbEn:
    "Edibas Lamincards (clear PVC). Faces from Dragon Ball Center. Not Masters / Fusion World.",
};
