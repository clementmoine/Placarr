/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "naruto/kayou",
  hubOrder: 800,
  aliases: ["kayou"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Kayou",
  lineLabelEn: "Kayou",
  lineFamily: {
    id: "kayou",
    labelFr: "Kayou",
    labelEn: "Kayou",
  },
  labelFr: "Naruto Kayou",
  labelEn: "Naruto Kayou",
  hasFoilEffects: true,
  foilAwareBrowse: true,
  defaultScope: "foils",
  /** EN gallery on disk today (CN originals when attested). */
  catalogueLocales: ["en"],
  extractTarget: "naruto-kayou",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto Kayou : narutocards + CapsuleCorp + kayouofficial Smriti → data/naruto/kayou",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Kayou Naruto — cartes à collectionner (pas un TCG jouable). Autre éditeur que Bandai et CICABOOM Mythos. Catalogue local vide.",
  blurbEn:
    "Kayou Naruto — collectible cards (not a playable TCG). Different publisher from Bandai and CICABOOM Mythos. Empty local catalogue.",
};
