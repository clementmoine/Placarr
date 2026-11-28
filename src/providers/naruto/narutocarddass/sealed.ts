/**
 * Action module: sealed.ts
 * Merged from: volumeOfficialProducts.ts, tinBoxPromos.ts, sealedProducts.ts
 */

import fs from "node:fs";
import path from "node:path";
import { dataRoot } from "@/lib/runtimeData";
import { NARUTO_PACK_ID } from "./identity";
import { narutoCardAbsDir } from "./disk";
import { NARUTO_STAGING_SITE } from "./scrape/scrapeCards";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { resolveSealedContents } from "@/core/collect/sealedContents";
import { resolveContentLayers } from "@/providers/shared/sealedProducts/contentLayers";
import { assetsSealedProductRoleUrl } from "@/lib/packAssetUrls";
import {
  emptyProductsIndex,
  sealedProductKey,
  type SealedProductEntry,
} from "@/providers/shared/sealedProducts/indexFormat";
import { sealedBehaviorForKind } from "@/providers/shared/sealedProducts/kinds";
import { mergeWriteFaceDecision } from "@/providers/shared/cardFaces";
import {
  atomicempireIngestPackshots,
  bandaiFrUsDriveIngestPackshots,
  bandaiFrUsDriveNewEnDisplays,
  cardgameclubIngestPackshots,
  colekaEnCcgNewDisplays,
  ebayIngestPackshots,
  emporiodimiloIngestPackshots,
  goatIngestPackshots,
  goatMintDisplayPackshots,
  gradedcardcenterIngestPackshots,
  kinkaiIngestBacks,
  kinkaiIngestPackshots,
  micromaniaIngestPackshots,
  fnacIngestPackshots,
  leboncoinIngestBacks,
  leboncoinIngestPackshots,
  mangaNewsIngestPackshots,
  mangaSanctuaryIngestPackshots,
  martinaIngestPackshots,
  psYoyakuIngestPackshots,
  rakutenIngestPackshots,
  scifiUniverseIngestPackshots,
  sunnystoreIngestBacks,
  sunnystoreIngestPackshots,
  toywizIngestPackshots,
  trictracIngestPackshots,
  amazonFrIngestPackshots,
  amazonJaIngestPackshots,
  colekaFrStartersIngestPackshots,
  potomacIngestPackshots,
  ultrajeuxSealedIngestPackshots,
  vialudibundaIngestPackshots,
  vintedIngestBacks,
  vintedIngestPackshots,
} from "./sources/packshots";
import { germanSealedReleases } from "./sources/sealed";
import { japaneseSealedReleases } from "./sources/sealed";
import { narutoCuratedDir, narutoCuratedProductsDir } from "./install/curated";
import {
  installProviderProductsContents,
  mergeCuratedSealedContents,
} from "@/providers/shared/sealedProducts/curatedContents";
import { mergeSealedBarcodes } from "@/providers/shared/sealedProducts/barcodes";
import { persistSealedProductsIndex } from "@/providers/shared/sealedProducts/persistProductsIndex";
import { overlayMinedBarcodesOntoProducts } from "@/providers/shared/sealedProducts/projectLedgerBarcodes";
import { isCatalogueProductLang } from "@/providers/shared/cardCatalogue/catalogueLangs";
import {
  narutoProductFileOf,
  narutoProductFilename,
  narutoProductLangFolder,
  pickBestNarutoProductDump,
  productSourceFromCuratedFolder,
  productSourceFromStagingRel,
  recordNarutoProductDecision,
  type NarutoProductSource,
  type NarutoProductStoredFace,
} from "./productChoice";
import starterBoxAccessoriesJson from "./curated/sources/starter-box-accessories.json";
import { readNarutoCarddassSyncedSource } from "./syncedSources";

const official = readNarutoCarddassSyncedSource(
  "carddass-official-products.json",
);

// --- from volumeOfficialProducts.ts ---

/**
 * Les 巻ノ autres que la ブースターパック : distributeurs et starters nommés.
 *
 * Source de vérité : `curated/sources/carddass-official-products.json`.
 *
 * La ligne des dix-sept volumes n'était cataloguée que par ses boosters. Bandai
 * publie aussi, pour certains volumes, un **自販機ブースター** et un ou deux
 * **構築済みスターター** portant un nom de livre. Chacun a son JAN — donc son
 * SKU, comme pour le 疾風伝 : la décision suit le code-barres, pas le contenu.
 *
 * Les noms de livre corroborent le champ `books` de `cardcheckbox-jp.json` :
 * 豪雷の書 pour le volume 16, 木ノ葉の書 et 呪印の書 pour le douzième. Deux
 * relevés indépendants qui disent la même chose.
 */

export type VolumeProductFormat = "vending" | "starter";

export type VolumeOfficialSpec = {
  slug: string;
  kind: "booster" | "deck";
  category: string;
  setCode: string;
  name: string;
  lang: "JA";
  released: string | null;
  format: VolumeProductFormat;
  jan: string;
  stagingFile: string;
  attested: true;
};

const KANJI: Record<string, number> = {
  壱: 1,
  一: 1,
  弐: 2,
  二: 2,
  参: 3,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

/** `巻ノ十二` → 12, `巻ノ四` → 4. */
export function volumeNumber(title: string): number | null {
  const match = /巻ノ([一二三四五六七八九十壱弐参]+)/.exec(title);
  if (!match) return null;
  const kanji = match[1]!;
  if (kanji.length === 1) return KANJI[kanji] ?? null;
  if (kanji.startsWith("十")) return 10 + (KANJI[kanji[1]!] ?? 0);
  return KANJI[kanji] ?? null;
}

/**
 * Les livres des starters, translittérés pour tenir dans un slug.
 *
 * Liste explicite plutôt que translittération automatique : ces trois noms
 * sont tout ce que Bandai publie, et une romanisation devinée serait un pari
 * sur des lectures kanji ambiguës.
 */
const BOOK_SLUGS: Record<string, string> = {
  豪雷の書: "gorai",
  呪印の書: "jyuin",
  木ノ葉の書: "konoha",
};

export function starterBook(title: string): string | null {
  for (const book of Object.keys(BOOK_SLUGS)) {
    if (title.includes(book)) return book;
  }
  return null;
}

export function volumeProductFormat(title: string): VolumeProductFormat | null {
  // `自販機ブースター` porte le mot `ブースター` : le distributeur passe avant.
  if (/自販機/.test(title)) return "vending";
  if (/構築済み|スターター/.test(title)) return "starter";
  return null;
}

export function volumeOfficialProducts(): VolumeOfficialSpec[] {
  const out: VolumeOfficialSpec[] = [];
  const seen = new Set<string>();
  for (const row of official.products) {
    const volume = volumeNumber(row.title);
    if (volume == null) continue;
    const format = volumeProductFormat(row.title);
    if (!format) continue;
    const book = format === "starter" ? starterBook(row.title) : null;
    const slug =
      format === "vending"
        ? `vending-vol${volume}-jp`
        : `starter-${book ? BOOK_SLUGS[book] : `vol${volume}`}-vol${volume}-jp`;
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push({
      slug,
      kind: format === "vending" ? "booster" : "deck",
      category: format === "vending" ? "boosters" : "decks",
      setCode: `maki${volume}`,
      name: row.title,
      lang: "JA",
      released: row.released,
      format,
      jan: row.jan,
      stagingFile: `${slug}.jpg`,
      attested: true,
    });
  }
  return out.sort((a, b) => a.slug.localeCompare(b.slug));
}

// --- from tinBoxPromos.ts ---

/**
 * Map tin-box / site promo JPEGs (NI-PR##) into `cards/promo/fr/pr0NN/`.
 * Used paths are **moved** out of staging (cards = catalogue; staging = leftovers).
 */

export type TinPromoMap = {
  /** Collector id under cards/, e.g. pr011 */
  cardId: string;
  /** Display name FR */
  name: string;
  /** Prefer largest / cleanest face */
  artFrom: string;
  /** Optional smaller packshot / site face → thumb.jpg */
  thumbFrom?: string;
  /** Extra duplicates left in staging (not installed) */
  aliases?: string[];
};

/**
 * From carddass.fr `news.htm` (Wayback 2008-11):
 * tin box hobby → Naruto [NI-PR16] + Orochimaru [NI-PR11].
 * Packshots `carte-promo-tb-N1/N2` = site thumbs of those two (N2 = PR-11).
 */
export const TIN_BOX_PROMOS: readonly TinPromoMap[] = [
  {
    cardId: "pr011",
    name: "Orochimaru",
    artFrom: "images/cartes/promo/promo-tin-box-oro.jpg",
    thumbFrom: "images/cartes/promo/orochimaru_promo.jpg",
    aliases: ["images/packshots/carte-promo-tb-N2.jpg"],
  },
  {
    cardId: "pr016",
    name: "Naruto Uzumaki",
    artFrom: "images/cartes/promo/promo-tin-box-naruto.jpg",
    thumbFrom: "images/packshots/carte-promo-tb-N1.jpg",
  },
] as const;

function moveInto(src: string, dest: string): boolean {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) {
    try {
      const st = fs.lstatSync(dest);
      if (st.isSymbolicLink() || st.isFile()) fs.unlinkSync(dest);
    } catch {
      /* */
    }
  }
  try {
    const tmp = `${dest}.tmp`;
    fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, dest);
    fs.unlinkSync(src);
    return true;
  } catch {
    return false;
  }
}

/**
 * Install PR-11 / PR-16 faces from staging → cards (move; staging loses used files).
 */
export function materializeTinBoxPromos(root?: string): {
  installed: string[];
  missing: string[];
} {
  const pack = root ?? path.join(dataRoot(), NARUTO_PACK_ID);
  const staging = path.join(pack, NARUTO_STAGING_SITE);
  const cardsDir = path.join(pack, "cards");
  const installed: string[] = [];
  const missing: string[] = [];

  for (const promo of TIN_BOX_PROMOS) {
    const cardDir =
      narutoCardAbsDir(cardsDir, promo.cardId, "fr", "promo") ??
      path.join(cardsDir, "promo", "fr", promo.cardId);
    fs.mkdirSync(cardDir, { recursive: true });

    const artSrc = path.join(staging, promo.artFrom);
    const ext = path.extname(promo.artFrom).toLowerCase() || ".jpg";
    const artDest = path.join(
      cardDir,
      `art.carddass${ext === ".jpeg" ? ".jpg" : ext}`,
    );
    if (!moveInto(artSrc, artDest)) {
      if (!fs.existsSync(artDest)) missing.push(promo.artFrom);
    }

    if (promo.thumbFrom) {
      const thumbSrc = path.join(staging, promo.thumbFrom);
      const thumbDest = path.join(cardDir, "thumb.jpg");
      if (!moveInto(thumbSrc, thumbDest)) {
        if (!fs.existsSync(thumbDest) && fs.existsSync(artDest)) {
          fs.copyFileSync(artDest, thumbDest);
        } else if (!fs.existsSync(thumbDest)) {
          missing.push(promo.thumbFrom);
        }
      }
    }

    if (fs.existsSync(artDest)) installed.push(promo.cardId);
  }

  return { installed, missing };
}

// --- from sealedProducts.ts ---

/**
 * CACG sealed SKUs: carddass.fr packshots (FR) + CardGameClub product pages (IT).
 *
 * Staging stays the scrape cache (`images/packshots/` is classified chrome by
 * the card pipeline). Catalogue reads `products-index.json` + copies under
 * `products/` — staging is never served.
 *
 * Manga-News "Deck Série N" lists are the **series** (116–184 numbers), not a
 * starter's 40 cards. We never attach those as known contents. S1–S2 boxes
 * also hold a livret de jeu, a shared-design plateau, 6 jetons and a
 * series-wide livret collection — accessories, not prints
 * (`starter-box-accessories.json`).
 *
 * Série 6 FR was cancelled — no packshot, not a SKU. Italian S6
 * (`starter-il-fascino-del-male`) is a real CACG starter ; `booster-s6-it`
 * (eBay bustina) fills the missing S6 IT pack. Serie 5 IT mazzi Tradimento /
 * Lealtà come from Emporio di Milo shop pastes. JP product shots stay JP.
 * Série 28 display is the Coleka rubric packshot (box + booster), not a
 * Carddass product and not a guessed booster SKU. Retail FR duopack
 * (`duopack-s28`) is 2 boosters + window PR-096 — curated wrappers packshot.
 * Tric Trac starter boxes
 * (cdn10 originals) beat Via Ludibunda / carddass.fr GIFs. Card thumbs on
 * those pages are the same 350×495 as carddass.fr — not a second scan.
 *
 * Italian CACG (same game, different series cuts) uses distinct slugs
 * (`booster-s1-it`, not `booster-s1`). Shop GTINs on CardGameClub are reused
 * ISSN-shaped junk — not barcodes. One S1 mazzo was pasted; do not invent a second.
 * JP 巻ノ五 (`booster-vol5-jp`, set `maki5`) is 6 cards — not FR/IT 8, not
 * Shippuden 第五幕, not `booster-s5`. Goat 3970 dumps every CDN display as
 * `art.goat` ; only Coleka-missing boxes mint a SKU (s16, s19, s21–s23, s27).
 * SciFi-Universe 200px edition thumbs are last-resort FR packshots.
 *
 * **Catalogue sealed** = JA+FR+EN only (même contrat que les faces). Les SKU
 * IT/DE/ES restent dans `NARUTO_SEALED_SKUS` pour moisson / recherche, mais
 * n'entrent pas dans `products-index.json`.
 */

// ─── starter box accessories ────────────────────────────────────

export function starterBoxAccessoriesLedger() {
  return starterBoxAccessoriesJson;
}

export function starterBoxAccessories(setCode: string) {
  const code = setCode.toLowerCase();
  if (
    !(starterBoxAccessoriesJson.sku.attestedSets as readonly string[]).includes(
      code,
    )
  ) {
    return null;
  }
  return {
    cardCount: starterBoxAccessoriesJson.sku.cardCount,
    livretDeJeu: starterBoxAccessoriesJson.sku.livretDeJeu,
    plateauDeJeu: starterBoxAccessoriesJson.sku.plateauDeJeu,
    jetons: starterBoxAccessoriesJson.sku.jetons,
    jetonNarutoAmongTokens:
      starterBoxAccessoriesJson.sku.jetonNarutoAmongTokens,
    livretCartesACollectionner:
      starterBoxAccessoriesJson.sku.livretCartesACollectionner,
  };
}

/** Printed booster (carddass.fr / presse 2006–07). */
export const NARUTO_BOOSTER_CARD_COUNT = 8;
/** Official starter composition (sets.json). */
export const NARUTO_STARTER_CARD_COUNT = 40;

export type NarutoSealedSpec = {
  slug: string;
  kind: SealedProductEntry["kind"];
  category: string;
  setCode: string | null;
  name: string;
  /** Filename under the staging root (`packshots/`, `coleka-s28/`, or EN covers). */
  stagingFile: string;
  /** Default: carddass.fr packshots. EN CCG displays are Coleka rubric covers. */
  stagingKind?:
    | "packshots"
    | "coleka-s28"
    | "coleka-rampage-tornado"
    | "coleka-en-covers"
    | "toywiz"
    | "atomicempire"
    /** Visuel officiel Bandai, sous `staging/carddass-official/`. */
    | "carddass-official"
    /**
     * Site de jeu carddas.com, miroir Wayback sous `staging/carddas-jp/`.
     * `stagingFile` y est le chemin sous `/naruto/`, et il doit l'être : le
     * site tenait **deux** arbres produit — `image/product/` pour les 巻ノ,
     * `cardgame/image/product/` pour les 幕 du 疾風伝. Un préfixe codé en dur
     * n'en servirait qu'un.
     */
    | "carddas-jp"
    /** Packshots allemands, sous `staging/comicplanet-de/`. */
    | "comicplanet-de"
    /** Photos de rachat Suruga-ya, sous `staging/suruga-kaitori/`. */
    | "suruga-kaitori"
    /** Emballages photographiés à la main, sous `curated/products/wrappers/`. */
    | "wrappers"
    /** Sachets japonais détourés, sous `curated/products/jp-boosters/`. */
    | "jp-boosters"
    /** Vignettes des pages TV Tokyo, sous `staging/tv-tokyo/`. */
    | "tv-tokyo";
  /** Printed language on the packshot. Default FR (Carddass). */
  lang?: string;
  /**
   * Le **dos** de l'emballage, sous la racine de staging.
   *
   * Presque toujours absent : les boutiques photographient la face avant. Là
   * où il existe, il porte ce que le recto ne dit pas — éditeur et adresse,
   * service client, mention de distribution, texte de contenu.
   */
  stagingBackFile?: string;
  declaredCardCount: number | null;
  /** Cartes différentes ouvertes par la sortie. */
  setKinds?: number | null;
  /** Date de sortie quand la source la donne (`2003-10-24`, ou `2003` seul). */
  released?: string | null;
  /**
   * Sortie attestée par un relevé curé : elle entre au catalogue même sans
   * packshot. Sans ce drapeau, un SKU sans visuel est sauté — ce qui est juste
   * pour les lignes FR (le dump carddass.fr les a toutes) et faux pour le
   * japonais, dont personne n'a photographié les emballages.
   */
  attested?: boolean;
  /** Sachets dans ce produit (display EN = 24) — overlay curated peut aussi le poser. */
  packsContained?: number | null;
  /** JAN / EAN Bandai ou boutique quand le relevé officiel le porte. */
  jan?: string | null;
  /**
   * Dumps parallèles (JP multi-hôtes, etc.). Toujours archivés à côté du
   * stagingKind primaire ; productChoice choisit l'affichage.
   */
  packshots?: readonly {
    stagingFile: string;
    stagingKind: NonNullable<NarutoSealedSpec["stagingKind"]>;
  }[];
};

/**
 * One SKU per published FR product we hold a packshot for.
 * Filenames are the carddass.fr dump; names are the two official starters.
 */
export const NARUTO_SEALED_SKUS: readonly NarutoSealedSpec[] = [
  booster("s1", "booster_s1.gif"),
  booster("s2", "booster_s2.gif"),
  booster("s3", "booster_s3.gif"),
  booster("s4", "booster_s4.gif"),
  booster("s5", "BOOSTER_S5.gif"),
  starter(
    "s1",
    "maitre-hokage",
    "Starter Maître Hokage",
    "starter_hokage_s1.gif",
  ),
  starter("s1", "pays-du-vent", "Starter Pays du Vent", "starter_vent_s1.gif"),
  starter(
    "s2",
    "sceller-le-malefice",
    "Starter Sceller le maléfice",
    "starter_sceller_s2.gif",
  ),
  starter(
    "s2",
    "detruire-konoha",
    "Starter Détruire Konoha",
    "starter_detruire_s2.gif",
  ),
  starter(
    "s3",
    "apprentissage",
    "Starter Apprentissage",
    "starter_apprentissage_s3.gif",
  ),
  starter(
    "s3",
    "puissances-cachees",
    "Starter Puissances Cachées",
    "starter_puissances_s3.gif",
  ),
  starter(
    "s4",
    "esprit-du-sable",
    "Starter L'esprit du sable",
    "starter_esprit_s4.gif",
  ),
  starter(
    "s4",
    "invocation",
    "Starter Invocation",
    "starter_invocation_s4.gif",
  ),
  starter("s5", "la-quete", "Starter La quête", "PEM05124_LA_QUETE.gif"),
  starter(
    "s5",
    "un-nouveau-depart",
    "Starter Un nouveau départ",
    "PEM05124_NOUVEAU_DEPART.gif",
  ),
  {
    /*
      Pack Découverte S1 — presse Manga Sanctuary 7397 + inventaire
      Collection Naruto YT JYwlXQQlooI : 2 starters S1 + 2 boosters S1.
      Face catalogue = packshot clean (wrappers/pack-decouverte.jpg) ;
      photos LBC staging/leboncoin/pack-decouverte-* archival / verso.
    */
    slug: "pack-decouverte",
    kind: "deck_bundle",
    category: "collector-boxes",
    setCode: "s1",
    name: "Pack Découverte (Pays du Vent + Maître Hokage + 2 boosters S1)",
    stagingFile: "pack-decouverte.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 96,
    attested: true,
  },
  {
    /*
      L'emballage, lui, dit BOOSTER PACK / ブースターパック（追加拡張）. Et
      pourtant `kind` reste `coffret` : chez nous ce champ décrit un
      comportement, pas la typographie du sachet. `booster` forcerait
      `random_pack` et `contentsKnown: false`, quand le sachet annonce
      « 全4種 » pour 4 cartes — on les a toutes, il n'y a rien d'aléatoire.
      Le mot imprimé est consigné au ledger, le comportement décide ici.
    */
    slug: "ps-yoyaku-tokuten",
    kind: "coffret",
    category: "collector-boxes",
    setCode: null,
    name: "「NARUTO -ナルト-」カードゲーム 忍の里の陣取り合戦！編（4枚セット）",
    stagingFile: "ps-yoyaku-tokuten.gif",
    // Le seul emballage photographié : deux annonces Mercari, recto et verso.
    stagingBackFile: "ps-yoyaku-tokuten-wrapper-back.jpg",
    lang: "JA",
    declaredCardCount: 4,
  },
  {
    /*
      Coffret Métal FR canal grande distribution (Réf. 05129 / EAN
      3296580051298) — verso Leboncoin : deck Invocation s4 + boosters s1/s2
      + 1 promo holo. Distinct de tin-box-hobby (canal magasins spécialisés).
      Face catalogue = packshot clean détouré
      (curated/products/wrappers/tin-box.png). Tric Trac / Tin-boxN.jpg /
      Leboncoin face restent archival (shops dump) ; le verso Leboncoin
      reste le dos catalogue.
    */
    slug: "tin-box",
    kind: "tin",
    category: "collector-boxes",
    setCode: null,
    name: "Coffret Métal",
    stagingFile: "tin-box.png",
    stagingKind: "wrappers",
    lang: "FR",
    // Total 57 (= 40+8+8+1) dans products-contents — voir duopack-s28.
    declaredCardCount: null,
  },
  {
    /*
      Tin Box Hobby — canal magasins spécialisés. carddass.fr news.htm
      (15 nov) : 5 boosters S1–S5 + NI-PR16 + NI-PR11. Face catalogue =
      packshot clean détouré (curated/products/wrappers/tin-box-hobby.png).
      Tin-box-hobby.jpg (contenu-tin-box : étui + tin + boosters) reste
      archival sous packshots/ ; ne pas le remonter en stagingFile sinon
      le plan paysage 400×232 bat le sleeve portrait au scorer.
      Distinct de tin-box Invocation 05129 (ne pas fusionner malgré l’art tin).
    */
    slug: "tin-box-hobby",
    kind: "tin",
    category: "collector-boxes",
    setCode: null,
    name: "Tin Box Hobby",
    stagingFile: "tin-box-hobby.png",
    stagingKind: "wrappers",
    lang: "FR",
    // Total 42 (= 8×5 + 2) dans products-contents.
    declaredCardCount: null,
  },
  {
    /*
      Kana Home Video — DVD Edited vol. 3 (ép. 13–18). ASIN Amazon
      B000VOHXFK. Insert : **1 carte S5 aléatoire** (TA-214 = exemplaire /
      packshot, pas une garantie). Packshot Amazon → wrappers/….
    */
    slug: "kana-dvd-naruto-vol3",
    kind: "special",
    category: "dvd",
    setCode: "s5",
    name: "Naruto DVD Edited — Vol. 3 (Kana)",
    stagingFile: "kana-dvd-naruto-vol3.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 1,
    attested: true,
  },
  {
    /*
      Kana — coffret digipack 3 DVD vol. 4. ASIN B000FQJMEO. Insert :
      **1 carte S1 aléatoire** (NI-019 packshot/YT = exemplaire, ≠ garantie ;
      ≠ prerelease manga). Dig FB + YT Collection Naruto.
    */
    slug: "kana-dvd-naruto-vol4",
    kind: "special",
    category: "dvd",
    setCode: "s1",
    name: "Naruto DVD — Vol. 4 digipack (Kana)",
    stagingFile: "kana-dvd-naruto-vol4.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 1,
    attested: true,
  },
  {
    /*
      Kana — coffret 3 DVD vol. 8. ASIN B000MZGRXC. Libellé « 2 cartes » →
      **2 cartes S3 aléatoires** (NI-118/119 = exemplaires packshot, pas
      pool listé).
    */
    slug: "kana-dvd-naruto-vol8",
    kind: "special",
    category: "dvd",
    setCode: "s3",
    name: "Naruto DVD — Vol. 8 (Kana)",
    stagingFile: "kana-dvd-naruto-vol8.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 2,
    attested: true,
  },
  {
    /*
      Kana — coffret 3 DVD vol. 15. EAN 3309450033000 (Cdiscount) /
      ASIN B0034N7KR6. Canal promo S6 MIJ : **1 carte parmi les 6 S6 FR
      confirmées** (s6-fr-printed.json) — libellé « une carte série 6 »,
      pas NI-236 seule. Packshot = Cdiscount ; collage marketing (NI-232…)
      ≠ inventaire ouvert.
    */
    slug: "kana-dvd-naruto-vol15",
    kind: "special",
    category: "dvd",
    setCode: "s6",
    name: "Naruto DVD — Vol. 15 (Kana)",
    stagingFile: "kana-dvd-naruto-vol15.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 1,
    attested: true,
  },
  {
    /*
      Kana — Shippuden vol. 21 « La Guerre fait rage ! ». ASIN B00CUPEA0Y.
      Promo exclusive PR-100 (packshot + dig FB).
    */
    slug: "kana-dvd-shippuden-vol21",
    kind: "special",
    category: "dvd",
    setCode: "promo",
    name: "Naruto Shippuden DVD — Vol. 21 (Kana)",
    stagingFile: "kana-dvd-shippuden-vol21.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 1,
    attested: true,
  },
  {
    /*
      Canal avant-première Carddass S1 via mangas Kana (~2005–2006) :
      10 variantes S1 `*-prerelease` (s1-fr-prerelease.json). Packshot catalogue =
      « Pack tome 1+2+3 » Amazon B085PJZSN6 (réédition 2020, 9 €) — **art
      seulement** ; aucune carte Carddass attestée sur cet ASIN moderne.
      Contenu = pool listé (1 insert / achat époque), pas 10 garanties.
    */
    slug: "kana-manga-pack-1-2-3",
    kind: "special",
    category: "manga",
    setCode: "s1",
    name: "Naruto manga Pack 1-2-3 (Kana) — avant-première Carddass",
    stagingFile: "kana-manga-pack-1-2-3.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 1,
    attested: true,
  },
  {
    /*
      Xbox 360 UNS3 Day One EU — bannière « GOKU COSTUME DLC & TRADING
      CARD INSIDE! ». ASIN Amazon B008J19KEO (listing DE/USK ; EAN
      3391891967365). Insert PR-095 (dig FB + user 2026-09-02).
    */
    slug: "xbox360-uns3",
    kind: "special",
    category: "videogames",
    setCode: "promo",
    name: "Naruto Shippuden Ultimate Ninja Storm 3 (Xbox 360)",
    stagingFile: "xbox360-uns3.jpg",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: 1,
    attested: true,
  },
  {
    /*
      EN CCG Unbound Power tin — ToyWiz. UPC 045557239770 (2009-09).
      1 Alternate Designed Super Rare + promo ; boosters non listés.
    */
    slug: "tin-unbound-power-naruto",
    kind: "tin",
    category: "tins",
    setCode: null,
    name: "Collector Tin — Unbound Power (Naruto Uzumaki)",
    stagingFile: "tin-unbound-power-naruto.jpg",
    stagingKind: "toywiz",
    lang: "EN",
    declaredCardCount: null,
    released: "2009-09",
    attested: true,
  },
  {
    /*
      EN CCG Guardian of the Village — Kakashi. UPC 843852024387 (2009-02).
      4 boosters : 1× s8 + 2× s11 + 1× s12 + 2 Rare Alternate Image.
    */
    slug: "tin-guardian-kakashi",
    kind: "tin",
    category: "tins",
    setCode: null,
    name: "Collector Tin — Guardian of the Village (Kakashi Hatake)",
    stagingFile: "tin-guardian-kakashi.jpg",
    stagingKind: "toywiz",
    lang: "EN",
    declaredCardCount: null,
    released: "2009-02",
    attested: true,
  },
  {
    /*
      EN CCG Ultimate Ninja Way — Gaara. UPC 843852011134.
      5 boosters : 2× s4 Revenge and Rebirth + 2× s5 Dream Legacy + 1× s6
      Eternal Rivalry + 3 preview Series 7 Quest for Power.
    */
    slug: "tin-ultimate-ninja-way-gaara",
    kind: "tin",
    category: "tins",
    setCode: null,
    name: "Collector Tin — Ultimate Ninja Way (Gaara of the Desert)",
    stagingFile: "tin-ultimate-ninja-way-gaara.jpg",
    stagingKind: "toywiz",
    lang: "EN",
    declaredCardCount: null,
    attested: true,
  },
  {
    /*
      EN CCG Ultimate Battle chibi — Sasori. UPC 643690287353.
      Line tin2 (sets.json). 2× s19 Path of Pain + 2× s20 Gallant Sage + promo.
    */
    slug: "tin-ultimate-battle-sasori",
    kind: "tin",
    category: "tins",
    setCode: "tin2",
    name: "Collector Tin — Ultimate Battle (Sasori, chibi)",
    stagingFile: "tin-ultimate-battle-sasori.jpg",
    stagingKind: "toywiz",
    lang: "EN",
    declaredCardCount: null,
    attested: true,
  },
  {
    slug: "display-s1-it",
    kind: "display",
    category: "displays",
    setCode: "s1",
    name: "Display Serie 1 — La Forza della Foglia",
    stagingFile: "display-s1-it.png",
    lang: "IT",
    declaredCardCount: null,
  },
  {
    slug: "starter-forza-della-foglia",
    kind: "deck",
    category: "decks",
    setCode: "s1",
    name: "Mazzo La Forza della Foglia",
    stagingFile: "starter-forza-della-foglia.png",
    lang: "IT",
    declaredCardCount: NARUTO_STARTER_CARD_COUNT,
  },
  {
    slug: "booster-s1-it",
    kind: "booster",
    category: "boosters",
    setCode: "s1",
    name: "Booster Serie 1 — La Forza della Foglia",
    stagingFile: "booster-s1-it.png",
    lang: "IT",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
  },
  {
    slug: "display-s2-it",
    kind: "display",
    category: "displays",
    setCode: "s2",
    name: "Display Serie 2 — Le Spire del Serpente",
    stagingFile: "display-s2-it.png",
    lang: "IT",
    declaredCardCount: null,
  },
  {
    slug: "booster-s2-it",
    kind: "booster",
    category: "boosters",
    setCode: "s2",
    name: "Booster Serie 2 — Le Spire del Serpente",
    stagingFile: "booster-s2-it.png",
    lang: "IT",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
  },
  {
    slug: "booster-s3-it",
    kind: "booster",
    category: "boosters",
    setCode: "s3",
    name: "Booster Serie 3 — La Maledizione della Sabbia",
    stagingFile: "booster-s3-it.png",
    lang: "IT",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
  },
  {
    /*
      Carddass Serie 3 castellano — Sunny Store paste (≠ Storm 3 CCG s28).
      Face: « SOBRE DE 8 CARTAS » + « INCLUYE UNA CARTA HOLOGRÁFICA ».
      Verso: Ref. 93114, EAN 3296580931149, BANDAI 2007 FABRICADO EN BELGICA,
      BANDAI ESPAÑA. Famille Amigo EU (même math 8 que FR/IT/DE).
    */
    slug: "booster-s3-es",
    kind: "booster",
    category: "boosters",
    setCode: "s3",
    name: "Booster Série 3",
    stagingFile: "",
    lang: "ES",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
    attested: true,
  },
  {
    /*
      S5 IT starters — Emporio di Milo shop photos (Ref. 93176).
      Tradimento (Sasuke) + Lealtà (Naruto) = the two Serie 5 mazzi.
    */
    slug: "starter-tradimento",
    kind: "deck",
    category: "decks",
    setCode: "s5",
    name: "Mazzo Tradimento — L'Eredità del Sogno",
    stagingFile: "",
    lang: "IT",
    declaredCardCount: NARUTO_STARTER_CARD_COUNT,
    attested: true,
  },
  {
    slug: "starter-lealta",
    kind: "deck",
    category: "decks",
    setCode: "s5",
    name: "Mazzo Lealtà — L'Eredità del Sogno",
    stagingFile: "",
    lang: "IT",
    declaredCardCount: NARUTO_STARTER_CARD_COUNT,
    attested: true,
  },
  {
    slug: "starter-il-fascino-del-male",
    kind: "deck",
    category: "decks",
    setCode: "s6",
    name: "Mazzo Il Fascino del Male",
    stagingFile: "starter-il-fascino-del-male.jpg",
    lang: "IT",
    declaredCardCount: NARUTO_STARTER_CARD_COUNT,
  },
  {
    /*
      Bustina IT Rivalità Eterna — cardgameclub S6 404 ; packshot eBay
      Empoli (itm/265148225277). Vinted 9720460480 confirme le scellé IT.
      8 cartes = byKind Carddass FR/IT (pas US CCG 10).
    */
    slug: "booster-s6-it",
    kind: "booster",
    category: "boosters",
    setCode: "s6",
    name: "Booster Serie 6 — Rivalità Eterna",
    stagingFile: "",
    lang: "IT",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
    attested: true,
  },
  {
    slug: "booster-s7-it",
    kind: "booster",
    category: "boosters",
    setCode: "s7",
    name: "Booster Serie 7 — Sete di Potere",
    stagingFile: "",
    lang: "IT",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
    attested: true,
  },
  {
    slug: "booster-s8-it",
    kind: "booster",
    category: "boosters",
    setCode: "s8",
    name: "Booster Serie 8 — Il Vento del Cambiamento",
    stagingFile: "",
    lang: "IT",
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
    attested: true,
  },
  {
    slug: "booster-vol5-jp",
    kind: "booster",
    category: "boosters",
    setCode: "maki5",
    name: "Booster 巻ノ五 — 実力伯仲！予選死闘編",
    stagingFile: "booster-vol5-jp.jpg",
    lang: "JA",
    declaredCardCount: 6,
  },
  ...colekaEnCcgNewDisplays().map((row) => enCcgDisplay(row.set, row.title)),
  ...goatMintDisplayPackshots().map((row) =>
    enCcgDisplay(row.setCode, row.title),
  ),
  ...bandaiFrUsDriveNewEnDisplays().map((row) => ({
    ...enCcgDisplay(row.set, row.title),
    // Drive album is the attestation; Coleka cover path is empty for s7–s12.
    stagingFile: "",
    attested: true as const,
  })),
  {
    /*
      EN CCG Sage's Legacy single pack — ToyWiz paste. Slug `-en` : le short
      `booster-s24` = FR EU (8 cartes), packshot EN en fallback tant qu'on n'a
      pas de photo FR (Collection Naruto ~13:10 atteste le sachet FR).
      Display EN = `display-s24` ; FR = `display-s24-fr`.
    */
    slug: "booster-s24-en",
    kind: "booster",
    category: "boosters",
    setCode: "s24",
    name: "Booster Série 24",
    stagingFile: "booster-s24.jpg",
    stagingKind: "toywiz",
    lang: "EN",
    declaredCardCount: 10,
    attested: true,
  },
  {
    /*
      FR CCG Sage's Legacy — attesté Collection Naruto (boosters filmés) +
      Coleka `_r15466` (120 faces FR). Math EU 8 cartes (Namco / Cardport DE).
      Packshot : ToyWiz EN en fallback (même fichier que booster-s24-en).
    */
    slug: "booster-s24",
    kind: "booster",
    category: "boosters",
    setCode: "s24",
    name: "Booster Série 24",
    stagingFile: "booster-s24.jpg",
    stagingKind: "toywiz",
    lang: "FR",
    declaredCardCount: 8,
    attested: true,
  },
  {
    /*
      Display FR Sage's Legacy — scellé FR attesté ligne tardive (forum + YT
      boosters/duopacks) ; boîte FR non packshotée. Visuel = cover Coleka EN
      (`display-s24`) en fallback. Math : 8 cartes EU × 24 sachets (compte
      boîte US sur la photo) ; DE Cardport = 30×8 quand on aura une boîte EU.
    */
    slug: "display-s24-fr",
    kind: "display",
    category: "displays",
    setCode: "s24",
    name: "Display Série 24",
    stagingFile: "s24.webp",
    stagingKind: "coleka-en-covers",
    lang: "FR",
    declaredCardCount: null,
    attested: true,
  },
  {
    /*
      EN CCG Emerging Alliance (s14) — ToyWiz paste. Highlight
      « Contains 10 cards per pack » ; UPC 045557235826. Display already
      `display-s14` (Coleka). Deux arts face sur la fiche : Sakura/Sai
      préféré ; Naruto/Yamato archivé (ingest false).
    */
    slug: "booster-s14",
    kind: "booster",
    category: "boosters",
    setCode: "s14",
    name: "Booster Série 14",
    stagingFile: "booster-s14.jpg",
    stagingKind: "toywiz",
    lang: "EN",
    declaredCardCount: 10,
    attested: true,
  },
  {
    /*
      EN CCG Ultimate Ninja Storm 3 single pack — Sunny Store USA paste
      (face+verso). Verso: 10 cards (6C/2U/1R/1 special insert) ; UPC
      045557236489 ; MADE IN SINGAPORE ; Bandai America © 2013.
      ToyWiz thumb kept archival (ingest false). Slug `-en` : `booster-s28`
      = FR EU 8. Display catalogue `display-s28` (EN 24×10).
    */
    slug: "booster-s28-en",
    kind: "booster",
    category: "boosters",
    setCode: "s28",
    name: "Booster Série 28",
    stagingFile: "",
    lang: "EN",
    declaredCardCount: 10,
    attested: true,
  },
  {
    /*
      EN CCG Dream Legacy (s5) — Sunny Store paste. Slug `-en` : `booster-s5`
      est déjà le Carddass FR. Verso : « 9 randomly selected cards
      (6 common, 2 uncommon, 1 rare) » + Parallel 1:1 / Gold Foil 1:6.
      Boutique « 10 cartas » rejetée — l'imprimé du sachet gagne.
      UPC 045557145996 ; Bandai America 2007 MADE IN CHINA. Art Tsunade.
    */
    slug: "booster-s5-en",
    kind: "booster",
    category: "boosters",
    setCode: "s5",
    name: "Booster Série 5",
    stagingFile: "",
    lang: "EN",
    declaredCardCount: 9,
    attested: true,
  },
  {
    /*
      EN CCG Tournament Pack 3 (chibi) — Sunny Store paste.
      Verso: « EACH … PACK INCLUDES: 10 randomly selected cards
      (6 common, 2 uncommon, 1 rare, and 1 special insert …) ».
      UPC 045557236182 ; Bandai America 2011 MADE IN CHINA.
      Photo display Item #23818 archivée (ingest false) — pas de SKU display.
    */
    slug: "booster-tp3",
    kind: "booster",
    category: "boosters",
    setCode: "tp3",
    name: "Booster Tournament Pack 3 (Chibi)",
    stagingFile: "",
    lang: "EN",
    declaredCardCount: 10,
    attested: true,
  },
  {
    /*
      FR CCG Ultimate Ninja Storm 3 single booster — Sunny Store paste.
      Face imprime « 8 CARTES » ; verso EAN 3391891969925 (≠ duopack
      3391891970488). Display catalogue reste EN (`display-s28`).
    */
    slug: "booster-s28",
    kind: "booster",
    category: "boosters",
    setCode: "s28",
    name: "Booster Série 28",
    stagingFile: "",
    lang: "FR",
    declaredCardCount: 8,
    attested: true,
  },
  {
    /*
      Display EN Ultimate Ninja Storm 3 (Bandai USA Item #23648, 24×10).
      Face catalogue = packshot clean détouré (wrappers/display-s28.png).
      Coleka set-cover / Bandai Drive restent dumps secondaires.
    */
    slug: "display-s28",
    kind: "display",
    category: "displays",
    setCode: "s28",
    name: "Display Série 28",
    stagingFile: "display-s28.png",
    stagingKind: "wrappers",
    packshots: [{ stagingFile: "set-cover.webp", stagingKind: "coleka-s28" }],
    lang: "EN",
    declaredCardCount: null,
  },
  {
    /*
      Display FR Storm 3 — « COLLECTIONNE LES 120 CARTES… », Item #25648,
      EAN 3391891969949. ≠ display-s28 EN (24×10 US / #23648).
      Face catalogue = packshot clean détouré (wrappers/display-s28-fr.png).
      eBay itm/285342890666 reste archival.
    */
    slug: "display-s28-fr",
    kind: "display",
    category: "displays",
    setCode: "s28",
    name: "Display Série 28",
    stagingFile: "display-s28-fr.png",
    stagingKind: "wrappers",
    lang: "FR",
    declaredCardCount: null,
    attested: true,
  },
  {
    /*
      Deck spécial Bandai USA CCG FR (Rampage Tornado / La tempête approche).
      33 reprints listés sur Coleka `_r16963` — checklist FR du set `s11`
      (même id que l'EN Approaching Wind). Contenu exact en staging
      (`coleka-rampage-tornado/cards.json`) + `products-contents.json`
      (`guaranteedPrintKeys` `s11-*`).
    */
    slug: "deck-la-tempete-approche",
    kind: "deck",
    category: "decks",
    setCode: "s11",
    name: "Deck Spécial — La tempête approche (Rampage Tornado)",
    stagingFile: "set-cover.webp",
    stagingKind: "coleka-rampage-tornado",
    lang: "FR",
    declaredCardCount: 33,
    attested: true,
  },
  {
    /*
      Blister retail FR Sage's Legacy — fenêtre J-895 Scellage des Démons à
      Queues. EAN 3391891963138 (Micromania 48379 / Fnac a4099814 ZoomPE).
      Face catalogue = Fnac (pas encore de reconstruit clean) ; dos = wrappers
      partagé `duopack-s24-back.png` (identique pour toutes les variantes s24).
    */
    slug: "duopack-s24",
    kind: "multipack",
    category: "boosters-blister",
    setCode: "s24",
    name: "Duopack Série 24 — Sage's Legacy (Scellage des Démons à Queues)",
    stagingFile: "",
    stagingKind: "wrappers",
    stagingBackFile: "duopack-s24-back.png",
    lang: "FR",
    declaredCardCount: null,
    attested: true,
  },
  {
    /*
      Variante fenêtre M-873 Organisation Pacifique (FB + packshot clean).
      Même format blister ; dos partagé s24. ≠ retail Micromania/Fnac (J-895).
    */
    slug: "duopack-s24-organisation-pacifique",
    kind: "multipack",
    category: "boosters-blister",
    setCode: "s24",
    name: "Duopack Série 24 — Sage's Legacy (Organisation Pacifique)",
    stagingFile: "duopack-s24-organisation-pacifique.png",
    stagingKind: "wrappers",
    stagingBackFile: "duopack-s24-back.png",
    lang: "FR",
    declaredCardCount: null,
    attested: true,
  },
  {
    /*
      Variante fenêtre N-1379 Loup Bicéphale (FB + packshot clean). Dos s24
      partagé.
    */
    slug: "duopack-s24-loup-bicephale",
    kind: "multipack",
    category: "boosters-blister",
    setCode: "s24",
    name: "Duopack Série 24 — Sage's Legacy (Loup Bicéphale)",
    stagingFile: "duopack-s24-loup-bicephale.png",
    stagingKind: "wrappers",
    stagingBackFile: "duopack-s24-back.png",
    lang: "FR",
    declaredCardCount: null,
    attested: true,
  },
  {
    /*
      Blister retail FR : 2 sachets EU (8 cartes = 7+1 spéciale) + promo
      fenêtre PR-096 (4e Hokage). EAN 3391891970488 (Kinkai verso). Packshot
      clean curated/wrappers ; eBay/Kinkai restent archival (ingest false).
      Math EU (≠ US 10×24). `multipack` + mixed_bundle.
    */
    slug: "duopack-s28",
    kind: "multipack",
    category: "boosters-blister",
    setCode: "s28",
    name: "Duopack Série 28 — Ultimate Ninja Storm 3 (2 boosters + PR-096)",
    stagingFile: "duopack-s28.png",
    stagingKind: "wrappers",
    stagingBackFile: "duopack-s28-back.png",
    lang: "FR",
    declaredCardCount: null,
    attested: true,
  },
];

/** Series logos (not SKUs). S5 sommaire is the readable one (217×83). */
export const NARUTO_SET_LOGOS: Readonly<Record<string, string>> = {
  s1: "logos_series/logo_s1.gif",
  s2: "logos_series/logo_s2.gif",
  s3: "logos_series/logo_s3.gif",
  s4: "logos_series/logo_s4.gif",
  s5: "logos_series/LOGO-S5-sommaire.gif",
};

function enCcgDisplay(set: string, _title: string): NarutoSealedSpec {
  const n = set.replace(/^s/, "");
  return {
    slug: `display-${set}`,
    kind: "display",
    category: "displays",
    setCode: set,
    // Titre US (Emerging Alliance…) reste sur l'extension ; le scellé aligne
    // le libellé FR/IT/DE pour les conseils multilingues + drapeau.
    name: `Display Série ${n}`,
    stagingFile: `${set}.webp`,
    stagingKind: "coleka-en-covers",
    lang: "EN",
    declaredCardCount: null,
    // US Bandai CCG booster box = 24 packs (eu-ccg-pack-math / ToyWiz).
    packsContained: 24,
  };
}

function booster(set: string, file: string): NarutoSealedSpec {
  const n = set.replace(/^s/, "");
  return {
    slug: `booster-${set}`,
    kind: "booster",
    category: "boosters",
    setCode: set,
    name: `Booster Série ${n}`,
    stagingFile: file,
    declaredCardCount: NARUTO_BOOSTER_CARD_COUNT,
  };
}

function starter(
  set: string,
  slug: string,
  name: string,
  file: string,
): NarutoSealedSpec {
  return {
    slug: `starter-${slug}`,
    kind: "deck",
    category: "decks",
    setCode: set,
    name,
    stagingFile: file,
    declaredCardCount: NARUTO_STARTER_CARD_COUNT,
  };
}

type ProductDump = {
  source: NarutoProductSource;
  src: string;
  stagingRel: string;
};

const COLEKA_COVER_EXTS = [".webp", ".jpg", ".png"] as const;

function shopPackshotRows(): readonly { slug: string; staging: string }[] {
  const rows = [
    ...cardgameclubIngestPackshots(),
    ...martinaIngestPackshots(),
    ...emporiodimiloIngestPackshots(),
    ...vintedIngestPackshots(),
    ...leboncoinIngestPackshots(),
    ...kinkaiIngestPackshots(),
    ...fnacIngestPackshots(),
    ...micromaniaIngestPackshots(),
    ...sunnystoreIngestPackshots(),
    ...gradedcardcenterIngestPackshots(),
    ...psYoyakuIngestPackshots(),
    ...trictracIngestPackshots(),
    ...vialudibundaIngestPackshots(),
    ...amazonFrIngestPackshots(),
    ...amazonJaIngestPackshots(),
    ...ultrajeuxSealedIngestPackshots(),
    ...colekaFrStartersIngestPackshots(),
    ...potomacIngestPackshots(),
    ...ebayIngestPackshots(),
    ...rakutenIngestPackshots(),
    ...mangaNewsIngestPackshots(),
    ...mangaSanctuaryIngestPackshots(),
    ...goatIngestPackshots(),
    ...bandaiFrUsDriveIngestPackshots(),
    ...scifiUniverseIngestPackshots(),
    ...toywizIngestPackshots(),
    ...atomicempireIngestPackshots(),
  ];
  const out: { slug: string; staging: string }[] = [];
  for (const row of rows) {
    const slug = "slug" in row ? row.slug : null;
    const staging = "staging" in row ? row.staging : null;
    if (
      typeof slug === "string" &&
      slug.trim() &&
      typeof staging === "string"
    ) {
      out.push({ slug, staging });
    }
  }
  return out;
}

/** Un visuel fait main, sous `curated/products/`. */
function curatedDumpIfPresent(...parts: string[]): ProductDump | null {
  const src = path.join(narutoCuratedProductsDir(), ...parts);
  if (!existsSync(src) || !statSync(src).isFile()) return null;
  const source = productSourceFromCuratedFolder(parts[0] ?? "");
  if (!source) return null;
  return {
    source,
    src,
    stagingRel: path.join("curated", "products", ...parts),
  };
}

function dumpIfPresent(
  packRoot: string,
  stagingRel: string,
): ProductDump | null {
  // Un spec attesté n'a pas de fichier : `path.join(root, "")` rendrait la
  // racine du pack, qui existe — et on copierait un dossier.
  if (!stagingRel) return null;
  const src = path.join(packRoot, stagingRel);
  if (!existsSync(src) || !statSync(src).isFile()) return null;
  const source = productSourceFromStagingRel(stagingRel);
  if (!source) return null;
  return { source, src, stagingRel };
}

/**
 * Les specs écrits à la main, plus les sorties japonaises tirées du relevé curé.
 *
 * Le catalogue portait **2 SKU japonais** pour une ligne de dix-sept volumes.
 * `cardcheckbox-jp.json` en recense trente ; elles n'entraient pas parce que
 * l'ingest saute tout SKU sans packshot, pas parce qu'on les ignorait.
 *
 * Un spec écrit à la main gagne toujours sur son homonyme dérivé : `booster-vol5-jp`
 * a un packshot, un nom composé et une taille de sachet vérifiée — la ligne
 * dérivée ne saurait dire que le numéro du volume.
 */
export function narutoSealedSpecs(): NarutoSealedSpec[] {
  const out = [...NARUTO_SEALED_SKUS];
  const held = new Set(out.map((spec) => spec.slug));
  for (const release of volumeOfficialProducts()) {
    if (held.has(release.slug)) continue;
    held.add(release.slug);
    out.push({
      slug: release.slug,
      kind: release.kind,
      category: release.category,
      setCode: release.setCode,
      name: release.name,
      stagingFile: release.stagingFile,
      stagingKind: "carddass-official",
      lang: release.lang,
      declaredCardCount: null,
      released: release.released,
      attested: true,
    });
  }
  for (const release of germanSealedReleases()) {
    if (held.has(release.slug)) continue;
    held.add(release.slug);
    out.push({
      slug: release.slug,
      kind: release.kind,
      category: release.category,
      setCode: release.setCode,
      name: release.name,
      stagingFile: release.stagingFile,
      stagingKind: "comicplanet-de",
      lang: release.lang,
      declaredCardCount: null,
      attested: true,
    });
  }
  /*
    Les dix-neuf SKU du 疾風伝 s'écrivaient ici, dans l'index scellé du
    Carddass — un autre jeu. Ils sont partis avec lui le 2026-08-21 ; c'est le
    pack `naruto/shippuden` qui les porte, et son propre relevé les produit.
  */
  for (const release of japaneseSealedReleases()) {
    if (held.has(release.slug)) continue;
    held.add(release.slug);
    out.push({
      slug: release.slug,
      kind: release.kind,
      category: release.category,
      setCode: release.setCode,
      name: release.name,
      // Vide sauf quand Bandai publie encore le visuel : c'est l'objet de
      // `attested` de laisser entrer une sortie sans image.
      stagingFile: release.stagingFile ?? "",
      ...(release.stagingFile && release.stagingKind
        ? { stagingKind: release.stagingKind }
        : {}),
      ...(release.packshots?.length
        ? {
            packshots: release.packshots.map((shot) => ({
              stagingFile: shot.stagingFile,
              stagingKind: shot.kind,
            })),
          }
        : {}),
      lang: release.lang,
      declaredCardCount: release.declaredCardCount,
      setKinds: release.setKinds,
      released: release.released,
      attested: true,
    });
  }
  return out;
}

/**
 * Langues scellées du **catalogue** Carddass — aligné faces JA+FR+EN.
 * IT / DE / ES restent listés dans `NARUTO_SEALED_SKUS` pour la moisson.
 */
export const NARUTO_CATALOGUE_SEALED_LANGS = new Set(["JA", "FR", "EN"]);

export function isNarutoCatalogueSealedLang(
  lang: string | null | undefined,
): boolean {
  // Legacy harvest rows omit lang → treat as FR (carddass.fr default).
  return isCatalogueProductLang(lang ?? "fr", ["ja", "fr", "en"]);
}

/** Specs qui entrent dans `products-index.json` / Catalogue → Scellés. */
export function narutoCatalogueSealedSpecs(): NarutoSealedSpec[] {
  return narutoSealedSpecs().filter((spec) =>
    isNarutoCatalogueSealedLang(spec.lang),
  );
}

function collectSpecArtDumps(
  packRoot: string,
  spec: NarutoSealedSpec,
): ProductDump[] {
  if (spec.stagingKind === "coleka-en-covers") {
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "coleka-en-covers", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "toywiz") {
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "toywiz", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "atomicempire") {
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "atomicempire", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "tv-tokyo") {
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "tv-tokyo", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "jp-boosters") {
    const hit = curatedDumpIfPresent("jp-boosters", spec.stagingFile);
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "wrappers") {
    const hit = curatedDumpIfPresent("wrappers", spec.stagingFile);
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "suruga-kaitori") {
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "suruga-kaitori", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "comicplanet-de") {
    /*
      La retouche curée passe avant la moisson. La série 7 est servie mal
      cadrée — 1600×1200 avec le sachet perdu dans un grand vide — et son
      recadrage est fait main : il vit donc dans `curated/`, sans quoi la
      prochaine moisson le remplacerait par l'original sans un bruit.
    */
    const curated = curatedDumpIfPresent("comicplanet-de", spec.stagingFile);
    if (curated) return [curated];
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "comicplanet-de", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "carddass-official") {
    const hit = dumpIfPresent(
      packRoot,
      path.join("staging", "carddass-official", spec.stagingFile),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "carddas-jp") {
    /*
      Le miroir garde l'arborescence du site sous son hôte, si bien que le
      chemin est long : c'est la copie conforme de carddas.com, pas un dossier
      à plat comme les autres moissons.
    */
    const hit = dumpIfPresent(
      packRoot,
      path.join(
        "staging",
        "carddas-jp",
        "www.carddas.com",
        "naruto",
        spec.stagingFile,
      ),
    );
    return hit ? [hit] : [];
  }
  if (spec.stagingKind === "coleka-s28") {
    for (const ext of COLEKA_COVER_EXTS) {
      const hit = dumpIfPresent(
        packRoot,
        path.join("staging", "coleka-s28", `set-cover${ext}`),
      );
      if (hit) return [hit];
    }
    return [];
  }
  if (spec.stagingKind === "coleka-rampage-tornado") {
    for (const ext of COLEKA_COVER_EXTS) {
      const hit = dumpIfPresent(
        packRoot,
        path.join("staging", "coleka-rampage-tornado", `set-cover${ext}`),
      );
      if (hit) return [hit];
    }
    return [];
  }
  const hit = dumpIfPresent(
    packRoot,
    path.join(NARUTO_STAGING_SITE, "images", "packshots", spec.stagingFile),
  );
  return hit ? [hit] : [];
}

function collectArtDumps(
  packRoot: string,
  spec: NarutoSealedSpec,
): ProductDump[] {
  const bySource = new Map<NarutoProductSource, ProductDump>();
  for (const dump of collectSpecArtDumps(packRoot, spec)) {
    bySource.set(dump.source, dump);
  }
  // Dumps parallèles déclarés sur le spec (JP multi-hôtes) — même contrat
  // que TV Tokyo : on archive tout, le moteur choisit.
  for (const shot of spec.packshots ?? []) {
    for (const dump of collectSpecArtDumps(packRoot, {
      ...spec,
      stagingFile: shot.stagingFile,
      stagingKind: shot.stagingKind,
    })) {
      bySource.set(dump.source, dump);
    }
  }
  for (const row of shopPackshotRows()) {
    if (row.slug !== spec.slug) continue;
    const hit = dumpIfPresent(packRoot, row.staging);
    if (hit) bySource.set(hit.source, hit);
  }
  /*
    TV Tokyo : toujours proposer le dump s'il est en staging, même quand le
    stagingKind primaire est Bandai/Suruga/carddas. Source rare — on archive
    tout ; productChoice décide de l'affichage.
  */
  const tvTokyo = dumpIfPresent(
    packRoot,
    path.join("staging", "tv-tokyo", `${spec.slug}.jpg`),
  );
  if (tvTokyo) bySource.set(tvTokyo.source, tvTokyo);
  return [...bySource.values()];
}

function collectBackDumps(
  packRoot: string,
  spec: NarutoSealedSpec,
): ProductDump[] {
  const bySource = new Map<NarutoProductSource, ProductDump>();
  if (spec.stagingBackFile) {
    // Un dos d'emballage est toujours une photo choisie à la main.
    const hit = curatedDumpIfPresent("wrappers", spec.stagingBackFile);
    if (hit) bySource.set(hit.source, hit);
  }
  for (const row of vintedIngestBacks()) {
    if (row.slug !== spec.slug) continue;
    const hit = dumpIfPresent(packRoot, row.staging);
    if (hit) bySource.set(hit.source, hit);
  }
  for (const row of leboncoinIngestBacks()) {
    if (row.slug !== spec.slug) continue;
    const hit = dumpIfPresent(packRoot, row.staging);
    if (hit) bySource.set(hit.source, hit);
  }
  for (const row of kinkaiIngestBacks()) {
    if (row.slug !== spec.slug) continue;
    const hit = dumpIfPresent(packRoot, row.staging);
    if (hit) bySource.set(hit.source, hit);
  }
  for (const row of sunnystoreIngestBacks()) {
    if (row.slug !== spec.slug) continue;
    const hit = dumpIfPresent(packRoot, row.staging);
    if (hit) bySource.set(hit.source, hit);
  }
  return [...bySource.values()];
}

/** Les seize séries anglaises, qui partagent le wordmark Shippuden CCG. */
const EN_CCG_LOGO_SETS = new Set(
  Array.from({ length: 16 }, (_, i) => `s${i + 13}`),
);

/**
 * Le badge d'une série, dans sa langue si elle en a un, sinon dans une autre.
 *
 * L'ordre de repli n'est pas un classement de qualité : c'est celui des
 * langues qui ont effectivement des badges découpés — le français couvre les
 * séries 1 à 5, l'allemand les 6 à 9. Ensemble ils couvrent toute la ligne.
 */
function curatedSeriesBadge(lang: string, set: string): ProductDump | null {
  for (const folder of [lang, "fr", "de"]) {
    const hit = curatedDumpIfPresent("series-badges", folder, `${set}.png`);
    if (hit) return hit;
  }
  return null;
}

function collectLogoDumps(
  packRoot: string,
  spec: NarutoSealedSpec,
): ProductDump[] {
  const bySource = new Map<NarutoProductSource, ProductDump>();
  const set = spec.setCode;
  const lang = narutoProductLangFolder(spec.lang ?? "FR");

  /*
    Les badges de série, découpés sur les sachets. Ils existent par langue —
    le français écrit « SÉRIE 4 » avec l'accent, l'allemand « SERIE 4 » sans —
    mais un badge est d'abord **le numéro de la série**, et ce numéro se lit
    pareil partout. Un accent qui diffère ne vaut pas de laisser un SKU sans
    logo : le badge de sa langue d'abord, celui d'une autre langue ensuite.

    Sans ce repli, treize SKU restaient nus — les séries 1 à 5 en allemand et
    en italien, la 6 en italien — alors que le badge existait à côté.
  */
  if (set) {
    const badge = curatedSeriesBadge(lang, set);
    if (badge) bySource.set(badge.source, badge);
  }

  /*
    Les `logos_series` de carddass.fr. Français d'origine, servis quelle que
    soit la langue pour la même raison : 100×39 contre 224×88, ils ne passent
    devant un badge nulle part, mais ils valent mieux que rien là où aucun
    badge n'a été découpé.
  */
  if (set && NARUTO_SET_LOGOS[set]) {
    const hit = dumpIfPresent(
      packRoot,
      path.join(
        NARUTO_STAGING_SITE,
        "images",
        "packshots",
        NARUTO_SET_LOGOS[set],
      ),
    );
    if (hit) bySource.set(hit.source, hit);
  }
  /*
    Les couvertures Coleka et Goat servaient aussi de logo, et le résultat
    était un faux : sur les seize displays anglais, le « logo » était la
    **photo du display elle-même**, octet pour octet. Un doublon renseigne
    moins que rien, puisqu'il se fait passer pour une information.

    Ce qui suit est un vrai logo : le wordmark
    « SHONEN JUMP NARUTO SHIPPUDEN COLLECTIBLE CARD GAME », 877×447 sur fond
    blanc. Il est **commun aux seize séries anglaises** — et c'est légitime,
    puisque c'est le logo du jeu, pas celui d'une série. Rien à voir avec un
    produit qui se prend pour son propre logo.
  */
  if (set && EN_CCG_LOGO_SETS.has(set)) {
    const hit = curatedDumpIfPresent("ccg-logo", "naruto-shippuden-ccg.jpg");
    if (hit) bySource.set(hit.source, hit);
  }
  return [...bySource.values()];
}

function installDump(
  destDir: string,
  role: "art" | "back" | "logo",
  dump: ProductDump,
): string {
  const ext = path.extname(dump.src).replace(/^\./, "").toLowerCase() || "bin";
  const destName = narutoProductFilename(dump.source, role, ext);
  mkdirSync(destDir, { recursive: true });
  for (const name of readdirSync(destDir)) {
    const parsed = narutoProductFileOf(name);
    if (
      parsed?.role === role &&
      parsed.source === dump.source &&
      name !== destName
    ) {
      unlinkSync(path.join(destDir, name));
    }
  }
  copyFileSync(dump.src, path.join(destDir, destName));
  return destName;
}

async function promoteProductRole(
  destDir: string,
  lang: string,
  role: "art" | "back" | "logo",
  sharp: typeof import("sharp").default,
): Promise<string | null> {
  if (!existsSync(destDir)) return null;
  const stored: NarutoProductStoredFace[] = [];
  for (const name of readdirSync(destDir)) {
    const parsed = narutoProductFileOf(name);
    if (parsed?.role !== role) continue;
    try {
      const meta = await sharp(path.join(destDir, name)).metadata();
      stored.push({
        source: parsed.source,
        file: name,
        width: meta.width ?? 0,
        height: meta.height ?? 0,
      });
    } catch {
      stored.push({
        source: parsed.source,
        file: name,
        width: 0,
        height: 0,
      });
    }
  }
  const best = pickBestNarutoProductDump(stored, lang);
  if (!best) return null;
  const winner = stored.find((face) => face.source === best);
  const filename = winner?.file ?? narutoProductFilename(best, role);
  recordNarutoProductDecision(destDir, role, filename);
  return filename;
}

/**
 * Retire les faces qu'aucune source ne réclame plus.
 *
 * `installDump` n'élaguait que la même source sous une autre extension. Une
 * source **retirée** laissait donc son fichier sur le disque, et il pouvait
 * continuer à gagner : le 巻ノ四 servait encore la planche de six cartes de la
 * base produit, en 560×560, longtemps après qu'on lui eut préféré le sachet.
 * Le choix se fait aux pixels, alors un fichier périmé et grand bat toujours
 * un fichier juste et petit.
 *
 * L'élagage n'a lieu **que si le rôle a au moins une prise fraîche**. Sans ce
 * garde-fou, un staging absent — checkout partiel, moisson non rejouée — se
 * lirait comme « plus aucune source » et effacerait des visuels valides.
 */
function pruneUnclaimedRole(
  destDir: string,
  role: "art" | "back" | "logo",
  dumps: readonly ProductDump[],
): void {
  if (!dumps.length || !existsSync(destDir)) return;
  const claimed = new Set(dumps.map((dump) => dump.source));
  for (const name of readdirSync(destDir)) {
    const parsed = narutoProductFileOf(name);
    if (!parsed || parsed.role !== role) continue;
    if (claimed.has(parsed.source)) continue;
    unlinkSync(path.join(destDir, name));
  }
}

function removeLegacyFlatProductFiles(destDir: string): void {
  if (!existsSync(destDir)) return;
  for (const name of readdirSync(destDir)) {
    const abs = path.join(destDir, name);
    if (!statSync(abs).isFile()) continue;
    unlinkSync(abs);
  }
}

/**
 * Ingère une ligne scellée : specs → `products/` + `products-index.json`.
 *
 * Exporté depuis le 2026-08-21 pour le pack `naruto/shippuden`. Les deux jeux
 * Naruto partagent la **disposition du staging** — les mêmes dossiers, les
 * mêmes rôles art/back/logo, les mêmes règles de promotion — parce qu'ils
 * viennent de la même moisson. Cette fonction ne connaît que ça ; le jeu, il
 * est tout entier dans les specs qu'on lui passe.
 *
 * Elle n'est pas montée dans `providers/shared/` parce qu'elle n'est pas
 * commune à tous les jeux : son vocabulaire de staging (`carddas-jp`,
 * `coleka-s28`, `comicplanet-de`) est celui de la famille Naruto.
 */
export async function ingestSealedLine(opts: {
  packId: string;
  packRoot: string;
  specs: readonly NarutoSealedSpec[];
}): Promise<{
  pack: string;
  written: number;
  skipped: number;
  file: string;
}> {
  const destRoot = path.join(opts.packRoot, "products");
  mkdirSync(destRoot, { recursive: true });
  const { default: sharp } = await import("sharp");

  const index = emptyProductsIndex(opts.packId);
  let skipped = 0;
  for (const spec of opts.specs) {
    const lang = narutoProductLangFolder(spec.lang ?? "FR");
    const destDir = path.join(destRoot, spec.slug, lang);
    const artDumps = collectArtDumps(opts.packRoot, spec);
    if (!artDumps.length && !spec.attested) {
      skipped += 1;
      continue;
    }
    for (const dump of artDumps) installDump(destDir, "art", dump);
    pruneUnclaimedRole(destDir, "art", artDumps);
    const logoDumps = collectLogoDumps(opts.packRoot, spec);
    for (const dump of logoDumps) installDump(destDir, "logo", dump);
    pruneUnclaimedRole(destDir, "logo", logoDumps);
    const artFile = await promoteProductRole(destDir, lang, "art", sharp);
    if (!artFile && !spec.attested) {
      skipped += 1;
      continue;
    }
    const backDumps = collectBackDumps(opts.packRoot, spec);
    for (const dump of backDumps) installDump(destDir, "back", dump);
    pruneUnclaimedRole(destDir, "back", backDumps);
    const backFile = await promoteProductRole(destDir, lang, "back", sharp);
    const logoFile = await promoteProductRole(destDir, lang, "logo", sharp);
    if (artFile || backFile || logoFile) {
      mergeWriteFaceDecision(destDir, {
        ...(artFile ? { art: artFile } : {}),
        ...(backFile ? { back: backFile } : {}),
        ...(logoFile ? { logo: logoFile } : {}),
      });
    }
    const artDump = artFile
      ? artDumps.find(
          (dump) => narutoProductFileOf(artFile)?.source === dump.source,
        )
      : undefined;
    const contents = resolveSealedContents({
      kind: spec.kind,
      name: spec.name,
      slug: spec.slug,
      declaredCardCount: spec.declaredCardCount,
    });
    const behavior = sealedBehaviorForKind(spec.kind);
    const layers = resolveContentLayers({
      kind: spec.kind,
      behavior,
      prints: [],
      contentsKnown: false,
      containsPrintsIsPreview: false,
    });
    const barcodes = mergeSealedBarcodes([], [spec.jan]);
    const entry: SealedProductEntry = {
      slug: spec.slug,
      path: artDump?.stagingRel ?? artFile ?? "",
      kind: spec.kind,
      behavior,
      category: spec.category,
      name: spec.name,
      image: artFile
        ? assetsSealedProductRoleUrl(opts.packId, spec.slug, lang, "face")
        : null,
      imageBack: backFile
        ? assetsSealedProductRoleUrl(opts.packId, spec.slug, lang, "back")
        : null,
      setLogo: logoFile
        ? assetsSealedProductRoleUrl(opts.packId, spec.slug, lang, "logo")
        : null,
      setCardCount: spec.setKinds ?? null,
      setCode: spec.setCode,
      lang: spec.lang ?? "FR",
      releaseDate: spec.released ?? null,
      priceCents: null,
      cardsPerPack: contents.cardsPerPack,
      packsContained: spec.packsContained ?? contents.packsContained,
      guaranteedPrints: layers.guaranteedPrints,
      randomPoolScope: layers.randomPoolScope,
      randomPoolPrints: layers.randomPoolPrints,
      declaredCardCount: spec.declaredCardCount,
      contentsKnown: false,
      containsPrintsIsPreview: false,
      prints: [],
      ...(barcodes.length
        ? {
            barcodes,
            barcodeSources: Object.fromEntries(
              barcodes.map((code) => [code, "carddass-official"]),
            ),
          }
        : {}),
    };
    index.products[sealedProductKey(opts.packId, spec.slug)] = entry;
  }

  removeLegacyFlatProductFiles(destRoot);
  // Densify GTINs from packshot ledgers (fnac / toywiz / kinkai / …) by slug.
  overlayMinedBarcodesOntoProducts(index.products, opts.packId);
  index.products = mergeCuratedSealedContents(opts.packId, index.products);
  const { file } = persistSealedProductsIndex(opts.packId, index.products, {
    alreadyMerged: true,
    file: path.join(opts.packRoot, "products-index.json"),
  });
  return {
    pack: opts.packId,
    written: Object.keys(index.products).length,
    skipped,
    file,
  };
}

export async function ingestNarutoSealedProducts(opts?: {
  packRoot?: string;
  /** @deprecated Same root as `packRoot` — EN SKUs live on Carddass. */
  enPackRoot?: string;
}): Promise<{
  pack: string;
  written: number;
  skipped: number;
  file: string;
}> {
  const packRoot =
    opts?.packRoot ?? opts?.enPackRoot ?? path.join(dataRoot(), NARUTO_PACK_ID);
  installProviderProductsContents(
    NARUTO_PACK_ID,
    path.join(narutoCuratedDir(), "products-contents.json"),
  );
  return ingestSealedLine({
    packId: NARUTO_PACK_ID,
    packRoot,
    specs: narutoCatalogueSealedSpecs(),
  });
}
