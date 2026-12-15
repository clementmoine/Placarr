/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

/** Sélecteur admin Carddass — hors `catalogueLocales` (pas de coquilles inventées). */
const CARDDASS_BROWSE_LOCALES = ["en", "fr", "it", "ja"] as const;

export const hubPack: CataloguePackInfo = {
  id: "naruto/carddass",
  hubOrder: 200,
  aliases: [
    "carddass",
    "naruto",
    "cacg",
    "narutocacg",
    "ccg",
    "enccg",
    "narutoen",
    "narutoenccg",
    "bandaiusa",
    "bandaiccg",
    "storm3",
  ],
  // La ligne CCG anglaise vivait dans son propre pack avant la fusion.
  legacyIds: ["naruto/ccg", "naruto/en-ccg"],
  franchiseId: "naruto",
  franchiseLabelFr: "Naruto",
  franchiseLabelEn: "Naruto",
  lineLabelFr: "Carddass",
  lineLabelEn: "Carddass",
  lineFamily: {
    id: "bandai",
    labelFr: "Bandai",
    labelEn: "Bandai",
  },
  labelFr: "Naruto Carddass",
  labelEn: "Naruto Carddass",
  hasFoilEffects: true,
  foilAwareBrowse: true,
  /**
   * One tile per locale on the identity corpus (FR/EN/IT/JA). Without this,
   * pickLang collapses and hides sister-lang faces. Invent shells stay off
   * via omitted {@link catalogueLocales}.
   */
  expandLocales: true,
  unifiedCatalogueBacks: true,
  cardboardPrintedRules: "naruto-carddass",
  gatePromoLocaleTiles: true,
  defaultScope: "foils",
  sameNumberArtFallback: true,
  collectorCardFolder: true,
  /*
      S2–S5: soft-borrow peers (bidirectional) then S1 for browse only.
      Sync `materializePeerRetailFaces` copies peer→peer onto disk (never S1).
      S6 FR (cancelled) displays S5→S1 until `fr/s6/{id}/` exists — then owned.
      Promo / prerelease ← retail chain. Versos stay set-local (S6 has its own).
    */
  artBorrowFrom: {
    s2: ["s3", "s4", "s5", "s1"],
    s3: ["s2", "s4", "s5", "s1"],
    s4: ["s3", "s2", "s5", "s1"],
    s5: ["s4", "s3", "s2", "s1"],
    // Cancelled FR run: display S5→S1 until `fr/s6/{id}/` has its own face.
    s6: ["s5", "s4", "s3", "s2", "s1"],
    promo: ["s5", "s4", "s3", "s2", "s1"],
    prerelease: ["s5", "s4", "s3", "s2", "s1"],
    /*
        JA checklist = 巻ノ (`maki*`). Preferred-lang JA only shows those
        printKeys — but lang-first dumps often park scans under `ja/s1…s6/`.
        Borrow retail so 巻ノ tiles resolve; own `ja/makiN/{id}/` still wins.
      */
    maki1: ["s1"],
    maki2: ["s2", "s1"],
    maki3: ["s3", "s2", "s1"],
    maki4: ["s4", "s3", "s2", "s1"],
    maki5: ["s5", "s4", "s3", "s2", "s1"],
    maki6: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki7: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki8: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki9: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki10: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki11: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki12: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki13: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki14: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki15: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki16: ["s6", "s5", "s4", "s3", "s2", "s1"],
    maki17: ["s6", "s5", "s4", "s3", "s2", "s1"],
  },
  /**
   * No cross-lang recto borrow (FR≠JA≠EN). Same-locale set inheritance stays
   * on {@link artBorrowFrom}. Do **not** declare `catalogueLocales` or we
   * invent empty FR shells for EN-only CCG cards — use {@link browseLocales}
   * for the admin selector instead.
   */
  localeArt: { bestFaceAcrossLocales: false },
  browseLocales: CARDDASS_BROWSE_LOCALES,
  extractTarget: "naruto",
  catalogueOnly: true,
  extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
  emptyUnless: ["catalog.sqlite"],
  extract: {
    prelude: [
      "Naruto: Carddass JA+FR+EN+IT + CCG EN (Wayback / Coleka / Storm 3) → data/naruto/carddass",
      "scellés catalogue : JA+FR+EN seulement (IT/DE/ES hors products-index)",
    ],
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    pipelineSteps: [
      "scrape",
      "reconstruct",
      "index",
      "products",
      "thumbs",
      "checklist",
      "known",
      "sources",
    ],
  },
  blurbFr:
    "Un jeu, quatre langues. NI et N sont voisins, pas la même carte. S6 FR visible, pas addable.",
  blurbEn:
    "One game, four languages. NI and N sit side by side, they are not the same card. S6 FR visible, not addable.",
};
