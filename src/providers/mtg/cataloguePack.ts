/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "mtg",
  hubOrder: 1900,
  aliases: ["mtg", "magic", "scryfall"],
  franchiseId: "mtg",
  franchiseLabelFr: "Magic",
  franchiseLabelEn: "Magic",
  lineLabelFr: "The Gathering",
  lineLabelEn: "The Gathering",
  labelFr: "Magic: The Gathering",
  labelEn: "Magic: The Gathering",
  hasFoilEffects: false,
  defaultScope: "all",
  /** EN original + FR ; exclusives other-lang stay on disk, hidden in admin. */
  catalogueLocales: ["en", "fr"],
  extractTarget: "mtg",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Magic: The Gathering: Scryfall bulk all_cards → data/mtg",
      "Titres multi-lang + art-urls CDN + dos classique ; scellé mtgcards.fr",
      "Densify Scryfall → art.scryfall.* (scryfall-faces) ; boutique : --mtgcards-faces",
      "Masques de foil officiels de Magic Online (foil-masks)",
    ],
    pipelineSteps: [
      "seed",
      "scryfall-faces",
      "products",
      "documents",
      "foil-masks",
      "faces",
    ],
    timeoutMs: CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  },
  blurbFr:
    "Catalogue Magic via Scryfall ; faces densifiées au Sync ; scellé + cotes mtgcards.fr.",
  blurbEn:
    "Magic catalogue via Scryfall; faces densified on Sync; sealed + prices via mtgcards.fr.",
};
