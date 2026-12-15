/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "naruto/mythos",
  hubOrder: 600,
  aliases: ["mythos"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Mythos",
  lineLabelEn: "Mythos",
  lineFamily: {
    id: "cicaboom",
    labelFr: "CICABOOM",
    labelEn: "CICABOOM",
  },
  labelFr: "Naruto Mythos",
  labelEn: "Naruto Mythos",
  hasFoilEffects: false,
  /** KS1 titles FR; SS2 SAMPLE EN until FR gallery — show both under any UI lang. */
  catalogueLocales: ["fr", "en"],
  localeArt: { bestFaceAcrossLocales: true },
  defaultScope: "all",
  extractTarget: "naruto-mythos",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto Mythos (CICABOOM) : Konoha Shidō + Shinobi Shiren / Akatsuki sealed → data/naruto/mythos",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "CICABOOM Naruto Mythos TCG — Konoha Shidō (KS1) + Shinobi Shiren (SS2). Set 3 Akatsuki : scellés seulement pour l’instant.",
  blurbEn:
    "CICABOOM Naruto Mythos TCG — Konoha Shidō (KS1) + Shinobi Shiren (SS2). Set 3 Akatsuki: sealed only for now.",
};
