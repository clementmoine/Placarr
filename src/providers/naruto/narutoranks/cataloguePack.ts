/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "naruto/ninja-ranks",
  hubOrder: 400,
  aliases: ["ninjaranks"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Ninja Ranks",
  lineLabelEn: "Ninja Ranks",
  lineFamily: {
    id: "panini",
    labelFr: "Panini / Inkworks",
    labelEn: "Panini / Inkworks",
  },
  labelFr: "Naruto Ninja Ranks",
  labelEn: "Naruto Ninja Ranks",
  hasFoilEffects: false,
  defaultScope: "all",
  expandLocales: true,
  catalogueLocales: ["en", "fr", "it"],
  /** FR Coleka gaps stay visible as empty shells. */
  catalogueExpandMissingLocales: true,
  localeArt: { bestFaceAcrossLocales: true },
  extractTarget: "naruto-ranks",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto Ninja Ranks : checklist Inkworks + packshots officiels + dumps fan → data/naruto/ninja-ranks",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Panini / Inkworks, 2006 — grille FR 102 cartes. Une tuile par locale (FR Coleka, EN arcade, IT Imadoki). Les trous FR restent visibles tant qu'on n'a pas de scan attesté.",
  blurbEn:
    "Panini / Inkworks, 2006 — 102-card FR grid. One tile per locale (FR Coleka, EN arcade, IT Imadoki). FR gaps stay visible until an attested scan exists.",
};
