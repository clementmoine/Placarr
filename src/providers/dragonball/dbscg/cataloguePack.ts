/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "dragonball/cg",
  hubOrder: 1000,
  aliases: ["dragonball", "masters"],
  franchiseId: "dragonball",
  franchiseLabelFr: "Dragon Ball",
  franchiseLabelEn: "Dragon Ball",
  lineLabelFr: "Masters",
  lineLabelEn: "Masters",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Dragon Ball Masters",
  labelEn: "Dragon Ball Masters",
  hasFoilEffects: false,
  defaultScope: "all",
  catalogueLocales: ["fr", "en"],
  /*
      print_assets keeps Bandai SAMPLE HTTPS until densify stamps a basename;
      « sans image » must hydrate after disk resolve (same as Fusion World).
    */
  localeArt: {
    bestFaceAcrossLocales: false,
    auditAfterLocalResolve: true,
  },
  extractTarget: "dbs-cg",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Dragon Ball Masters: cardlists Bandai FR+EN + clone TCG Arena → data/dragonball/cg",
      "noms FR et EN dans l’index ; faces HTTP (FR dbscards / Bandai) séquentielles ; dump EN déjà rangé ignoré — --force pour écraser",
      "graphe produit→cartes (decks / coffrets) — HTML déjà là = reprise",
    ],
    timeoutMs: CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
    pipelineSteps: ["scrape", "dbscards", "products", "arena", "faces"],
  },
  blurbFr:
    "Catalogue Bandai Masters — faces Deckplanet (sync), SAMPLE en fallback",
  blurbEn:
    "Bandai Masters catalogue — Deckplanet faces on sync, SAMPLE fallback",
};
