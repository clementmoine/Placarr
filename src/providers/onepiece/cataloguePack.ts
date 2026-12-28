/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "onepiece",
  hubOrder: 1600,
  aliases: ["onepiece", "optcg"],
  franchiseId: "onepiece",
  franchiseLabelFr: "One Piece",
  franchiseLabelEn: "One Piece",
  lineLabelFr: "Card Game",
  lineLabelEn: "Card Game",
  labelFr: "One Piece Card Game",
  labelEn: "One Piece Card Game",
  hasFoilEffects: false,
  defaultScope: "all",
  extractTarget: "onepiece",
  /** ONE PIECE Teaching japonaise : faces nettes, sans SAMPLE. */
  androidPackageId: "com.bandai.onepiece.card.gameteaching",
  // Relevé sur le miroir : l'éditeur ne publie pas son certificat. Il garantit
  // que les versions suivantes viennent du même signataire.
  androidSignerSha256:
    "e4931f8ab572701693516557ffa65fd99dca6d025f192393c2bf1781c46af82b",
  catalogueOnly: true,
  /**
   * JA titles often land before JA faces; EN/FR Bandai art is already on disk.
   * Borrow like Mythos until JA rectos are harvested.
   */
  expandLocales: true,
  catalogueLocales: ["ja", "fr", "en"],
  localeArt: { bestFaceAcrossLocales: true },
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "One Piece Card Game: punk-records (JA/FR/EN) + faces Bandai + opecards.fr",
      "Titres et printKeys depuis buhbbl/punk-records ; images cardlist officiel",
      "Faces boutique opecards.fr (list tiles → art.opecards.webp) sur printKeys connus",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
  },
  blurbFr:
    "Catalogue OPTCG Bandai — punk-records + faces cardlist ; scellé + cotes opecards.fr.",
  blurbEn:
    "Bandai OPTCG catalogue — punk-records + official cardlist faces; sealed + prices via opecards.fr.",
};
