/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "yugioh",
  hubOrder: 1800,
  aliases: ["yugioh", "ygo"],
  franchiseId: "yugioh",
  franchiseLabelFr: "Yu-Gi-Oh!",
  franchiseLabelEn: "Yu-Gi-Oh!",
  lineLabelFr: "TCG",
  lineLabelEn: "TCG",
  labelFr: "Yu-Gi-Oh!",
  labelEn: "Yu-Gi-Oh!",
  hasFoilEffects: true,
  defaultScope: "all",
  extractTarget: "yugioh",
  /** Yu-Gi-Oh! Master Duel : finitions et textures de la galerie. */
  androidPackageId: "jp.konami.masterduel",
  // Relevé sur le miroir, version 94 : Konami ne publie pas son certificat. Il
  // garantit que les versions suivantes viennent du même signataire.
  androidSignerSha256:
    "f764822437950fba21adac85f119c20a6a156e4da57f5abfe8ceb1037ecc8dbf",
  catalogueOnly: true,
  expandLocales: true,
  catalogueLocales: ["fr", "en"],
  /**
   * YGO printings are language-specific (frame text + often regional codes).
   * Do **not** borrow EN rectos onto FR tiles — missing FR art stays empty.
   * Opt-in `bestFaceAcrossLocales` is for exceptional packs (OPTCG, Mythos…).
   */
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Yu-Gi-Oh!: YGOPRODeck (EN/FR) + ScanFlip FR → data/yugioh",
      "Faces locales only (no cross-locale borrow); ygocards.fr sleeve → cards/back.webp",
      "Scellé ygocards.fr (boosters + displays) ; liste prix + faces boutique",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Catalogue Yu-Gi-Oh! — YGOPRODeck + ScanFlip FR ; scellé + cotes ygocards.fr.",
  blurbEn:
    "Yu-Gi-Oh! catalogue — YGOPRODeck + ScanFlip FR; sealed + prices via ygocards.fr.",
};
