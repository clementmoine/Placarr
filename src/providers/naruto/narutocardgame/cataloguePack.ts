/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "naruto/cardgame",
  hubOrder: 700,
  aliases: ["cardgame", "ncg"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Card Game",
  lineLabelEn: "Card Game",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Naruto Card Game",
  labelEn: "Naruto Card Game",
  hasFoilEffects: false,
  hasSealedProducts: true,
  /**
   * JA original (Bandai JP) + EN + FR. Expand so « Toutes locales » montre
   * les trois ; borrow face tant que certains JA n'ont pas leur recto.
   */
  expandLocales: true,
  catalogueLocales: ["ja", "fr", "en"],
  localeArt: { bestFaceAcrossLocales: true },
  defaultScope: "sealed",
  extractTarget: "naruto-cardgame",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: ["Naruto Card Game (Bandai) : JA+EN+FR → data/naruto/cardgame"],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Bandai — TCG mondial (été 2027). Scope JA (original) + EN + FR. Galerie SAMPLE + display Pixel Heart.",
  blurbEn:
    "Bandai — worldwide TCG (summer 2027). Scope JA (original) + EN + FR. SAMPLE gallery + Pixel Heart display.",
};
