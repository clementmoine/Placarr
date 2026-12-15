/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  /*
      Le 疾風伝, Ninja Ranks et Ultra Challenge sont des **lignes** de la
      franchise Naruto, pas des franchises à part : même onglet, plusieurs
      lignes — exactement comme Masters et Fusion World chez Dragon Ball. Ce
      qui les sépare est réel (autre jeu, autre maquette, autre dos), ce qui
      les rapproche aussi : c'est le même univers, et on les cherche au même
      endroit.
    */
  id: "naruto/shippuden",
  hubOrder: 300,
  aliases: ["shippuden"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "疾風伝",
  lineLabelEn: "疾風伝",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Naruto 疾風伝",
  labelEn: "Naruto 疾風伝",
  hasFoilEffects: false,
  /** Japanese-only game — never invent FR/EN catalogue tiles. */
  catalogueLocales: ["ja"],
  defaultScope: "all",
  extractTarget: "naruto-shippuden",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto 疾風伝 : registres officiels + verso curé → data/naruto/shippuden",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Jeu 疾風伝 (2007-2009), japonais seul. Familles 忍伝 / 術伝 / 作伝, actes 第一幕 à 第四幕. Ni le Carddass, ni le CCG anglais.",
  blurbEn:
    "The 疾風伝 game (2007-2009), Japanese only. 忍伝 / 術伝 / 作伝 families, acts 第一幕 to 第四幕. Neither the Carddass nor the English CCG.",
};
