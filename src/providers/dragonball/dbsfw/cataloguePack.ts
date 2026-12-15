/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "dragonball/fw",
  hubOrder: 1100,
  aliases: ["fusionworld"],
  franchiseId: "dragonball",
  franchiseLabelFr: "Dragon Ball",
  franchiseLabelEn: "Dragon Ball",
  lineLabelFr: "Fusion World",
  lineLabelEn: "Fusion World",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Dragon Ball Fusion World",
  labelEn: "Dragon Ball Fusion World",
  hasFoilEffects: true,
  /** EN printing + asia-en (filed as `ja`); no FR cardlist. */
  catalogueLocales: ["en", "ja"],
  /*
      EN ≠ JA printings — no cross-locale borrow. print_assets keeps Bandai
      SAMPLE URLs until faces land on disk; sans-image must hydrate.
    */
  localeArt: {
    bestFaceAcrossLocales: false,
    auditAfterLocalResolve: true,
  },
  defaultScope: "all",
  extractTarget: "dbs-fw",
  catalogueOnly: true,
  extractMarkers: [
    "catalog.sqlite",
    "cards",
    "cards/back.webp",
    "foil/shaders",
    "foil/textures",
  ],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Dragon Ball Fusion World: Bandai fw/en cardlist → data/dragonball/fw",
      "graphe produit→cartes (decks / coffrets) — HTML déjà là = reprise",
      "foil CDN : GUS Xsolla → staging/xsolla → shaders Frost COUNT + plaques + masks + art.client",
    ],
    // CDN full_game multi-volume (~4,5 Gio) + extract — same order as Pokémon catalogue.
    timeoutMs: CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
    // `foil` mirrors Lorcana `mobile` / Pokémon `extract` (Unity dump via CDN).
    pipelineSteps: [
      "scrape",
      "dbscards",
      "products",
      "faces",
      "details",
      "foil",
    ],
  },
  blurbFr:
    "Catalogue Bandai Fusion World. Rendu : types du client (holo, tabac, parallèle, super parallèle) et masques.",
  blurbEn:
    "Bandai Fusion World catalogue. Render: client types (holo, tabac, parallel, super parallel) and masks.",
};
