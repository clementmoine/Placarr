/**
 * Paginated browse of local catalogue corpora for the admin Catalogue.
 * Server / scripts only (fs). Identity = sqlite via
 * {@link tryBuildIdentityCatalogueRows} — no `cards-index.json` fallback.
 */
import type {
  CardsIndexEntry,
  CardsIndexLangFiles,
} from "@/effects/cardsIndex";
import {
  includesFolded,
  normalizeForTokens,
} from "@/core/enrich/titles/normalize";
import { assetsCardUrl, cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import {
  assetsPackBackUrl,
  assetsPackTierBackUrl,
  assetsSetBackUrl,
  listPackTierBackSlugs,
  resolvePackBackPath,
  resolveSetBackPath,
} from "@/lib/packPaths";
import {
  tryBuildIdentityCatalogueRows,
  clearIdentityCatalogueBrowseCache,
} from "@/lib/admin/catalogueIdentityBrowse";
import {
  catalogueCorpusPack,
  cataloguePackInfo,
  type CataloguePackId,
} from "@/lib/admin/cataloguePackQueries";
import {
  isLocaleSpecificFace,
  loadLocaleSpecificFaces,
} from "@/lib/admin/localeSpecificFaces";
import { catalogueCardPriceQuoteByPrintKey } from "@/lib/admin/catalogueCardPrices";
import {
  overscanFilterPage,
  overscanFilterPageAsync,
} from "@/lib/admin/catalogueOverscan";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import {
  createLocalPrintsIndex,
  type LocalPrintSearchRow,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { resolveCatalogueLocalArtUrl } from "@/providers/shared/cardCatalogue/localCatalogueFace";
import { printCardFolder } from "@/core/identify/printKey";

/** Client-safe catalogue browse row (API + UI). */
export type CatalogueCardRow = {
  printKey: string;
  set: string;
  card: string;
  lang: string;
  /** Empty when the print is catalogued without a face yet. */
  artUrl: string;
  /** When mapped (e.g. Naruto site med), prefer for grid previews. */
  thumbUrl?: string;
  hasFoil: boolean;
  label: string;
  name?: string;
  /** Other locale names, so search finds the card from either catalogue. */
  aka?: string[];
  rarity?: string;
  /** True when index has the print/name but no art/thumb file yet. */
  missingArt?: boolean;
  /** Grid preview uses `back` because no recto is catalogued for this locale. */
  versoOnly?: boolean;
  /**
   * When `artUrl` comes from another print of the same collector number
   * (e.g. promo stub → retail S1 face) until official art exists.
   */
  artFallbackFrom?: string;
  /**
   * When `artUrl` comes from another locale of the same print (neutral recto
   * borrowed across `catalogueLocales`). Verso stays on `lang`.
   */
  artLocaleFrom?: string;
  /**
   * Recto carries locale-printed text (or the pack has no cross-locale borrow).
   * Preferred lang filter keeps these only for matching `lang`; neutral faces
   * stay visible under every language.
   */
  languageSpecific?: boolean;
  /** When `name` was copied from another locale (approximate title). */
  nameLocaleFrom?: string;
  /** Non-attested title pipeline, e.g. slug parse. */
  nameSource?: string;
  /** Synthetic pack/set back tiles in the catalogue grid. */
  kind?: "face" | "pack-back" | "set-back";
  /**
   * False = not collectible cardboard (digital-only, never printed, cancelled).
   * Admin keeps the tile; checklist / search hide it unless includeUnprinted.
   */
  printed?: boolean;
  /** Native landscape scan — wider tile, no pixel rotation. */
  landscapeFace?: boolean;
  /** Portrait scan of a landscape print — rotate 90° in the frame. */
  faceQuarterTurns?: 0 | 1 | 2 | 3;
  /** Any locale art for this print is wider than tall. */
  landscapePrint?: boolean;
  /** Kayou HR/BP sprite sheet — cols×rows. */
  lenticularGrid?: { cols: number; rows: number };
  /** Cardmarket / *cards.fr EUR cents when a reference pricer knows this print. */
  priceCents?: number | null;
  /**
   * Thirty-day Cardmarket move (EUR cents, signed) when the *cards.fr dump
   * quotes one — null = unknown, not « flat ».
   */
  priceDeltaCents?: number | null;
  /** Symfony item id on the *cards.fr shop tile, when the dump carries it. */
  shopItemId?: string | null;
  /**
   * Checklist appearances collapsed into this browse tile (set-scoped
   * printKeys). Sealed still uses the full membership list in sqlite.
   */
  appearanceSets?: string[];
  /**
   * Every face file on disk for this print (all locales): recto hosts,
   * illustration B, card-specific versos. Pack / set backs are not listed.
   * Filled by the admin route only ({@link attachCatalogueFaceFiles}).
   */
  faceFiles?: CatalogueFaceFile[];
  /** Rectos (incl. illustration B) for the tile locale. */
  faceCount?: number;
  /** Rectos (incl. illustration B) across every locale of the print. */
  faceCountAllLangs?: number;
  /** Card-specific versos for the tile locale (not the pack / set sleeve). */
  specificBackCount?: number;
};

/**
 * `back` = verso propre à la carte ; `common-back` = candidat de dos commun
 * d'un set (tuile « Dos · set »).
 */
export type CatalogueFaceFileRole = "face" | "face-b" | "back" | "common-back";

/** One image of a print on disk (or the remote face when nothing is local). */
export type CatalogueFaceFile = {
  lang: string;
  role: CatalogueFaceFileRole;
  /** Basename on disk (`art.coleka.webp`) or the remote URL's last segment. */
  file: string;
  /** Host stem from `art.<source>.<ext>` — `legacy` for a bare `art.jpg`. */
  source: string;
  url: string;
  /** True for the file the catalogue tile currently displays. */
  shown: boolean;
  /**
   * The tile borrows this face from another print (`artFallbackFrom`): shown
   * for context, never counted as one of this card's faces.
   */
  borrowedFrom?: string;
};

/** Disk folder under `cards/{lang}/{set}/` — includes printKey grouping (`20-p1`). */
export function catalogueDiskCard(
  pack: CataloguePackId,
  printKey: string,
  entry: Pick<CardsIndexEntry, "card">,
): string {
  // Collector folders already embed the prefix (`ni0001-ps`); don't double up.
  if (cataloguePackInfo(pack)?.collectorCardFolder) return entry.card;
  /*
    Prefer the index folder when it already embeds more than parsePrintKey's
    bare number. 疾風伝 stores `gaku0038` on disk / in `entry.card`, but the
    printKey is `naruto:gaku-0038` → parse → `0038`, which 404s
    (`…/ja/0038/` vs `…/ja/gaku0038/`). Lorcana `1-c1` matches parse and stays.
  */
  const fromEntry = entry.card?.trim();
  const fromKey = cardDiskIdFromPrintKey(printKey, "en")?.card;
  if (
    fromEntry &&
    fromKey &&
    fromEntry !== fromKey &&
    fromEntry.toLowerCase().endsWith(fromKey.toLowerCase())
  ) {
    return fromEntry;
  }
  if (fromKey) return fromKey;
  return fromEntry ?? "";
}

export function resetCatalogueCardsCache(): void {
  clearIdentityCatalogueBrowseCache();
}

/** Card-local face file under `cards/{lang}/{set}/{card}/`. */
export function packFaceAssetUrl(
  pack: CataloguePackId,
  id: { set: string; lang: string; card: string },
  file: string,
): string {
  return assetsCardUrl(catalogueCorpusPack(pack), id, file);
}

export function langFilesHaveFoil(files: CardsIndexLangFiles): boolean {
  if (
    files.mask ||
    files.etch ||
    files.varnishMask ||
    files.secondVarnishMask
  ) {
    return true;
  }
  if (!files.variants) return false;
  for (const variant of Object.values(files.variants)) {
    if (variant.mask || variant.etch || variant.foil) return true;
  }
  return false;
}

export function entryHasFoil(entry: CardsIndexEntry): boolean {
  for (const files of Object.values(entry.langs)) {
    if (langFilesHaveFoil(files)) return true;
  }
  return false;
}

export function artFile(files: CardsIndexLangFiles): string | null {
  // Prefer errata / corrected face when both filenames are somehow listed.
  if (files.art && /\.corrected\./i.test(files.art)) return files.art;
  if (files.art) return files.art;
  return files.thumb ?? null;
}

export function thumbFile(files: CardsIndexLangFiles): string | null {
  return files.thumb ?? null;
}

/**
 * Insert pack-common and per-set verso tiles so backs are browsable like faces.
 * Pack back leads the grid; each set back leads its set group.
 */
/**
 * One verso tile. `lang` is `"—"` for a back shared by every locale of the
 * pack; it carries a code only when that print run has its own verso.
 */
export type CatalogueBackTile = { url: string; lang: string; key?: string };

/** Accept a bare URL (one shared back) or an explicit per-language list. */
type BackInput = string | null | undefined | readonly CatalogueBackTile[];

function backTiles(input: BackInput): CatalogueBackTile[] {
  if (!input) return [];
  if (typeof input === "string") return [{ url: input, lang: "—" }];
  return [...input];
}

export function mergeCatalogueBackRows(input: {
  pack: CataloguePackId;
  faceRows: CatalogueCardRow[];
  packBackUrl?: BackInput;
  /** Kayou-style tier sleeves — `back.<slug>.webp` at pack root. */
  tierBackUrls?: readonly { slug: string; url: string }[];
  setBackUrls?:
    | ReadonlyMap<string, BackInput>
    | Record<string, Exclude<BackInput, undefined>>;
}): CatalogueCardRow[] {
  const setBackMap =
    input.setBackUrls instanceof Map
      ? input.setBackUrls
      : new Map<string, BackInput>(Object.entries(input.setBackUrls ?? {}));

  /** Suffix keeps print keys unique when a pack has several versos. */
  const suffix = (tile: CatalogueBackTile) =>
    tile.key ?? (tile.lang === "—" ? "" : `-${tile.lang}`);
  const suffixLabel = (tile: CatalogueBackTile) =>
    tile.lang === "—" ? "" : ` · ${tile.lang.toUpperCase()}`;

  const tierUrlSet = new Set((input.tierBackUrls ?? []).map((row) => row.url));

  const out: CatalogueCardRow[] = [];
  for (const tier of input.tierBackUrls ?? []) {
    /*
      `back.ja.webp` is a locale sleeve — tag it so preferred-lang filters apply.
      Rarity tiers (`back.hr.webp`, Kayou) stay shared (`—`).
    */
    const tierLang = catalogueBackLangFromTierSlug(tier.slug);
    out.push({
      printKey: `${input.pack}:__pack-back-tier-${tier.slug}__`,
      set: "",
      card: "back",
      lang: tierLang,
      artUrl: tier.url,
      hasFoil: false,
      label: `Dos · pack · ${tier.slug.toUpperCase()}`,
      kind: "pack-back",
    });
  }
  for (const tile of backTiles(input.packBackUrl)) {
    if (tierUrlSet.has(tile.url)) continue;
    out.push({
      printKey: `${input.pack}:__pack-back${suffix(tile)}__`,
      set: "",
      card: "back",
      lang: tile.lang,
      artUrl: tile.url,
      hasFoil: false,
      label: `Dos · pack${suffixLabel(tile)}`,
      kind: "pack-back",
    });
  }

  let currentSet: string | null = null;
  for (const row of input.faceRows) {
    if (row.set !== currentSet) {
      currentSet = row.set;
      for (const tile of backTiles(setBackMap.get(row.set))) {
        out.push({
          printKey: `${input.pack}:__set-back-${row.set}${suffix(tile)}__`,
          set: row.set,
          card: "back",
          lang: tile.lang,
          artUrl: tile.url,
          hasFoil: false,
          label: `Dos · ${row.set}${suffixLabel(tile)}`,
          kind: "set-back",
        });
      }
    }
    out.push(row);
  }
  return out;
}

/**
 * Collapse pack/set backs that share one disk file.
 *
 * Role URLs differ by lang (`/backs/fr` vs `/backs/ja`) even when both resolve
 * to the same `back.webp` — keying on URL duplicated « Dos · pack » +
 * « Dos · pack · JA ». Distinct by realpath; locale-only sleeves keep their lang.
 */
function distinctBackTilesByDisk(input: {
  langs: readonly string[];
  resolveDisk: (lang: string | undefined) => string | null;
  toUrl: (lang: string | undefined) => string | null;
}): CatalogueBackTile[] {
  const byDisk = new Map<string, string>();
  const sharedDisk = input.resolveDisk(undefined);
  if (sharedDisk) byDisk.set(sharedDisk, "—");
  for (const lang of input.langs) {
    const disk = input.resolveDisk(lang);
    if (!disk || byDisk.has(disk)) continue;
    byDisk.set(disk, lang);
  }
  const tiles: CatalogueBackTile[] = [];
  for (const [disk, lang] of byDisk) {
    const url =
      lang === "—"
        ? (input.toUrl(undefined) ?? input.toUrl("fr"))
        : input.toUrl(lang);
    if (!url) continue;
    // Guarantees we only emit tiles whose disk we already accepted.
    void disk;
    tiles.push({ url, lang });
  }
  return tiles;
}

/** Resolve on-disk backs and prepend them to face rows. */
export function withCatalogueBackRows(
  pack: CataloguePackId,
  faceRows: CatalogueCardRow[],
): CatalogueCardRow[] {
  // Resolve the verso once per locale on show, then keep only the distinct
  // files: locales that share the common `back.webp` collapse to a single
  // tile, and a run with its own `back.<lang>.webp` gets its own.
  const langs = [...new Set(faceRows.map((r) => r.lang).filter(Boolean))];
  const corpus = catalogueCorpusPack(pack);
  const packBackUrl = distinctBackTilesByDisk({
    langs,
    resolveDisk: (lang) => resolvePackBackPath(corpus, lang),
    toUrl: (lang) => assetsPackBackUrl(corpus, lang),
  });
  /*
    Locale sleeves (`back.ja.webp`) are resolved via `packBackUrl` above.
    Listing them again as tiers (`/backs/…/tiers/ja`) duplicates the same
    file under a second role URL → two « Dos · pack · JA » tiles.
    Tier rows stay for rarity sleeves (Kayou HR/SR/…).
  */
  const tierBackUrls = listPackTierBackSlugs(corpus).flatMap((slug) => {
    if (catalogueBackLangFromTierSlug(slug) !== "—") return [];
    const url = assetsPackTierBackUrl(corpus, slug);
    return url ? [{ slug, url }] : [];
  });
  const setBackUrls = new Map<string, CatalogueBackTile[]>();
  for (const set of new Set(faceRows.map((r) => r.set))) {
    const tiles = distinctBackTilesByDisk({
      langs,
      resolveDisk: (lang) => resolveSetBackPath(corpus, set, lang),
      toUrl: (lang) => assetsSetBackUrl(corpus, set, lang),
    });
    if (tiles.length) setBackUrls.set(set, tiles);
  }
  return mergeCatalogueBackRows({
    pack,
    faceRows,
    packBackUrl,
    tierBackUrls,
    setBackUrls,
  });
}

function cachedFaces(
  pack: CataloguePackId,
  _preferLang?: string,
): CatalogueCardRow[] {
  /*
    Null identity = missing/empty catalog.sqlite for this pack — honest empty,
    never a silent cards-index.json projection.
  */
  return tryBuildIdentityCatalogueRows(pack) ?? [];
}

function withUnifiedMultiLineBacks(
  pack: CataloguePackId,
  faces: CatalogueCardRow[],
): CatalogueCardRow[] {
  const langs = [
    ...new Set(["fr", "en", "it", "ja", ...faces.map((row) => row.lang)]),
  ].filter(Boolean);
  const corpus = catalogueCorpusPack(pack);
  // Same disk-dedupe as withCatalogueBackRows — shared back.webp ≠ one tile per lang URL.
  const tiles = distinctBackTilesByDisk({
    langs,
    resolveDisk: (lang) => resolvePackBackPath(corpus, lang),
    toUrl: (lang) => assetsPackBackUrl(corpus, lang),
  }).map((tile) => ({
    ...tile,
    key: tile.lang === "—" ? undefined : `-${tile.lang}`,
  }));
  return mergeCatalogueBackRows({
    pack,
    faceRows: faces,
    packBackUrl: tiles,
    setBackUrls: {},
  });
}

function rowsForPack(
  pack: CataloguePackId,
  preferLang?: string,
): CatalogueCardRow[] {
  if (cataloguePackInfo(pack)?.unifiedCatalogueBacks) {
    return withUnifiedMultiLineBacks(pack, cachedFaces(pack, preferLang));
  }
  const faces = cachedFaces(pack, preferLang);
  // Backs are cheap existsSync lookups; keep them outside the index mtime cache
  // so installing `cards/back.webp` shows up without a re-sync.
  return withCatalogueBackRows(pack, faces);
}

function isFaceRow(row: CatalogueCardRow): boolean {
  return row.kind !== "pack-back" && row.kind !== "set-back";
}

/**
 * Locale-coded sleeve file (`back.ja.webp`) vs shared rarity tier (`back.hr.webp`).
 * Keep BCP-47-ish pack langs here so they never double as Kayou-style tiers.
 */
const BACK_TIER_LOCALE =
  /^(fr|en|it|de|es|pt|ptbr|pt-br|ja|jp|zh|zhcn|zhtw|ko|nl|pl|ru|sv|da|fi|no|cs|hu|ro|tr|ar|he|th|vi|id|ms)$/i;

export function catalogueBackLangFromTierSlug(slug: string): string {
  const raw = slug.trim().toLowerCase().replace(/_/g, "");
  if (!BACK_TIER_LOCALE.test(raw)) return "—";
  if (raw === "jp") return "ja";
  if (raw === "ptbr" || raw === "pt-br") return "ptbr";
  if (raw === "zhcn") return "zh";
  if (raw === "zhtw") return "zh";
  return raw;
}

/**
 * Preferred-lang browse: neutral rectos stay visible under every language;
 * language-specific rectos only under their own `lang`.
 * Backs follow the same rule: `lang === "—"` is shared; otherwise match preferLang.
 * Pack-specific axis via {@link opts.localeAxis}.
 */
export function matchesCataloguePreferredLang(
  row: CatalogueCardRow,
  preferLang: string,
  opts: {
    expandLocales?: boolean;
    /**
     * Axe de langue propre au pack, tel qu'il le déclare
     * ({@link cataloguePackServerHooks}.matchesPreferredLocaleAxis).
     */
    localeAxis?: (row: CatalogueCardRow, preferLang: string) => boolean;
    /**
     * Packs with cross-locale face borrow (Ninja Ranks): a language-specific
     * tile that only has a title (no scan) is an invent shell — hide it in
     * preferred browse. Carddass keeps titled FR checklist cards awaiting art.
     */
    hideLanguageSpecificMissingArt?: boolean;
  } = {},
): boolean {
  const want = preferLang.trim().toLowerCase();
  if (!want) return true;
  if (!isFaceRow(row)) {
    const backLang = row.lang.trim();
    if (!backLang || backLang === "—") return true;
    return backLang.toLowerCase() === want;
  }
  const localeAxis = opts.localeAxis;
  if (row.languageSpecific) {
    if (row.lang.toLowerCase() !== want) return false;
    /*
      Expand packs invent empty FR shells for IT-only / JA-only text cards —
      hide nameless missing-art invents. Official EU titles without a scan yet
      (TA-90 « Le don de la copie ») must stay visible as missingArt — unless
      the pack borrows faces across locales (then the titled shell is noise).
    */
    if (opts.expandLocales && (row.missingArt || row.versoOnly)) {
      if (!row.name?.trim()) return false;
      if (opts.hideLanguageSpecificMissingArt) return false;
    }
    if (localeAxis && !localeAxis(row, want)) return false;
    return true;
  }
  // Neutral + expandLocales: one tile for the preferred lang (borrowed art OK).
  if (opts.expandLocales) {
    if (row.lang.toLowerCase() !== want) return false;
    // Nameless empty invent shells (retail stub when promo holds the face).
    if ((row.missingArt || row.versoOnly) && !row.name?.trim()) return false;
    if (localeAxis && !localeAxis(row, want)) return false;
    return true;
  }
  // Neutral + pickLang: single tile already — keep even if lang ≠ UI language.
  return true;
}

/** `all` = no printed filter; `printed` / `unprinted` = cardboard vs not. */
export type CataloguePrintedFilter = "all" | "printed" | "unprinted";

/** Audit filters for catalogue browse (unit-tested). */
export function matchesCatalogueAuditFilter(
  row: CatalogueCardRow,
  filter: {
    incompleteOnly?: boolean;
    missingArtOnly?: boolean;
    missingNameOnly?: boolean;
    missingPriceOnly?: boolean;
    borrowedArtOnly?: boolean;
  },
): boolean {
  if (!isFaceRow(row)) return false;
  const checks: boolean[] = [];
  if (filter.incompleteOnly) {
    checks.push(Boolean(row.missingArt || row.versoOnly || !row.name?.trim()));
  }
  /*
    UI « incomplete » checks both Sans image + Sans nom — that pair means
    art OR name gap (same as incompleteOnly), not the AND of the two flags.
  */
  if (
    filter.missingArtOnly &&
    filter.missingNameOnly &&
    !filter.incompleteOnly
  ) {
    checks.push(Boolean(row.missingArt || row.versoOnly || !row.name?.trim()));
  } else {
    if (filter.missingArtOnly) checks.push(Boolean(row.missingArt));
    if (filter.missingNameOnly) checks.push(!row.name?.trim());
  }
  if (filter.missingPriceOnly) {
    checks.push(!(typeof row.priceCents === "number" && row.priceCents > 0));
  }
  if (filter.borrowedArtOnly) {
    checks.push(Boolean(row.artFallbackFrom || row.artLocaleFrom));
  }
  // Multiple distinct audit axes (art ∩ price ∩ borrowed…) must all match.
  return checks.length === 0 ? false : checks.every(Boolean);
}
/**
 * Printed cardboard filter — faces only.
 * Pack/set backs are excluded from both « Imprimées » and « Non imprimées ».
 */
export function matchesCataloguePrintedFilter(
  row: CatalogueCardRow,
  printed: CataloguePrintedFilter | undefined,
): boolean {
  if (!printed || printed === "all") return true;
  if (!isFaceRow(row)) return false;
  const isPrinted = row.printed !== false;
  return printed === "printed" ? isPrinted : !isPrinted;
}

export type ListCatalogueCardsInput = {
  pack: CataloguePackId;
  /** When true, only rows with foil-related assets. */
  foilOnly?: boolean;
  /** When true, only rows missing a face or a name (audit / debug). */
  incompleteOnly?: boolean;
  /** When true, only rows without a recto/thumb file. */
  missingArtOnly?: boolean;
  /** When true, only rows without a locale name. */
  missingNameOnly?: boolean;
  /** When true, only face rows with no positive reference price. */
  missingPriceOnly?: boolean;
  /** When true, only rows showing inherited (borrowed) art. */
  borrowedArtOnly?: boolean;
  /** Cardboard filter — default `all` (admin shows unprinted too). */
  printed?: CataloguePrintedFilter;
  offset?: number;
  limit?: number;
  /** Substring match on printKey / set / card / label. */
  q?: string;
  preferLang?: string;
  /**
   * `preferred` — one tile per print in `preferLang` (clean grid).
   * `all` — every locale in `catalogueLocales` (Ninja Ranks audit).
   */
  locales?: "all" | "preferred";
};

export type ListCatalogueCardsResult = {
  pack: CataloguePackId;
  total: number;
  offset: number;
  limit: number;
  cards: CatalogueCardRow[];
  /** Locales du pack, pour le sélecteur de langue côté client. */
  availableLocales: string[];
};

/** Déclarées sur le pack, sinon mesurées sur les tuiles faces du catalogue. */
export function catalogueAvailableLocales(
  pack: CataloguePackId,
  rows: readonly CatalogueCardRow[],
): string[] {
  const declared = cataloguePackInfo(pack)?.catalogueLocales;
  if (declared?.length) return [...declared];
  const measured = [
    ...new Set(
      rows
        .filter((row) => row.kind !== "pack-back" && row.kind !== "set-back")
        .map((row) => row.lang.trim().toLowerCase())
        .filter((lang) => lang && lang !== "—"),
    ),
  ];
  measured.sort((a, b) => a.localeCompare(b));
  return measured;
}

/**
 * « Toutes locales » = declared admin surface, not every lang on disk.
 * Pokémon Live still indexes de/it/es/ptbr as separate printKeys.
 */
export function restrictRowsToCatalogueLocales(
  rows: readonly CatalogueCardRow[],
  catalogueLocales: readonly string[] | undefined,
): CatalogueCardRow[] {
  if (!catalogueLocales?.length) return [...rows];
  const allow = new Set(catalogueLocales.map((lang) => lang.toLowerCase()));
  return rows.filter((row) => {
    const lang = row.lang.trim().toLowerCase();
    return lang === "—" || allow.has(lang);
  });
}

/**
 * Only borrowed-art audit still needs the full corpus (borrow markers come from
 * presentation merge, not identity SQL). `missingPriceOnly` / `incompleteOnly`
 * stay on the SQL / chunked paths.
 */
function needsFullCatalogueMaterialize(
  input: ListCatalogueCardsInput,
): boolean {
  return Boolean(input.borrowedArtOnly);
}

function localPrintRowToCatalogueCard(
  pack: CataloguePackId,
  row: LocalPrintSearchRow,
  opts?: {
    index?: ReturnType<typeof createLocalPrintsIndex>;
    bestFaceAcrossLocales?: boolean;
    localeSpecificFaces?: ReturnType<typeof loadLocaleSpecificFaces>;
  },
): CatalogueCardRow {
  const set = (row.setCode || row.cardType || "").trim() || "—";
  const diskCard = printCardFolder(row.number, row.grouping);
  const bestFaceAcrossLocales = opts?.bestFaceAcrossLocales === true;
  const languageSpecific = bestFaceAcrossLocales
    ? isLocaleSpecificFace(opts?.localeSpecificFaces ?? null, set, diskCard)
    : true;

  let artLang = row.lang;
  let sqliteArt = row.art?.trim() || row.thumb?.trim() || "";
  let { artUrl, artFile, missingArt } = resolveCatalogueLocalArtUrl({
    packId: pack,
    set,
    lang: artLang,
    card: diskCard,
    sqliteArt,
  });

  /*
    Neutral OPTCG prints: SQL browse used to hardcode languageSpecific and
    skip borrow — FR titles looked « sans image » while EN/JA bytes existed.
    Same contract as buildLocalPrintsBrowseRows.
  */
  if (missingArt && bestFaceAcrossLocales && !languageSpecific && opts?.index) {
    const borrowed = opts.index.lookupAssets(row.printKey, {
      preferLang: row.lang,
    });
    if (borrowed?.art || borrowed?.thumb) {
      const borrowLang = borrowed.lang;
      const borrowArt = borrowed.art?.trim() || borrowed.thumb?.trim() || "";
      const resolved = resolveCatalogueLocalArtUrl({
        packId: pack,
        set,
        lang: borrowLang,
        card: diskCard,
        sqliteArt: borrowArt,
      });
      if (!resolved.missingArt) {
        artLang = borrowLang;
        sqliteArt = borrowArt;
        artUrl = resolved.artUrl;
        artFile = resolved.artFile;
        missingArt = false;
      }
    }
  }

  const thumbRaw = row.thumb?.trim() || "";
  const thumbFile =
    thumbRaw && thumbRaw !== artFile && !thumbRaw.includes("/") ? thumbRaw : "";
  const name = row.fullName?.trim() || undefined;
  const label = name
    ? `${set} · ${diskCard} — ${name}`
    : `${set} · ${diskCard}`;
  return {
    printKey: row.printKey,
    set,
    card: diskCard,
    lang: row.lang,
    artUrl,
    ...(thumbFile
      ? {
          thumbUrl: assetsCardUrl(
            pack,
            { set, lang: artLang, card: diskCard },
            thumbFile,
          ),
        }
      : {}),
    hasFoil: false,
    label,
    ...(name ? { name } : {}),
    ...(row.rarity?.trim() ? { rarity: row.rarity.trim() } : {}),
    ...(row.printed === 0 || row.printed === false ? { printed: false } : {}),
    missingArt,
    ...(artLang !== row.lang && artUrl ? { artLocaleFrom: artLang } : {}),
    languageSpecific,
    kind: "face",
  };
}

function declaredCatalogueLocales(pack: CataloguePackId): string[] | null {
  const packInfo = cataloguePackInfo(pack);
  if (packInfo?.catalogueLocales?.length) {
    return [...packInfo.catalogueLocales];
  }
  // Selector without invent shells (Carddass omits catalogueLocales).
  if (packInfo?.browseLocales?.length) {
    return [...packInfo.browseLocales];
  }
  return null;
}

function listSqlBrowseFacePage(
  input: ListCatalogueCardsInput,
  langs: readonly string[],
  offset: number,
  limit: number,
  opts?: { identityOnly?: boolean; preferLang?: string | null },
): { rows: CatalogueCardRow[]; total: number } | null {
  const packInfo = cataloguePackInfo(input.pack);
  /*
    Foil-aware SQL browse is opt-in via pack trait. Everyone else hardcodes
    hasFoil:false — honour foilOnly with an empty page, never an unfiltered
    corpus.
  */
  if (input.foilOnly && !packInfo?.foilAwareBrowse) {
    return { rows: [], total: 0 };
  }
  const pageOpts = {
    langs,
    q: input.q,
    offset,
    limit,
    missingArtOnly: input.missingArtOnly,
    missingNameOnly: input.missingNameOnly,
    incompleteOnly: input.incompleteOnly,
    foilOnly: input.foilOnly,
    printed: input.printed ?? "all",
    preferLang: opts?.preferLang ?? input.preferLang,
    localeMode: input.locales ?? "preferred",
    identityOnly: opts?.identityOnly,
  };
  // Le pack sert sa page depuis son propre index quand il l'a déclaré.
  const registered = cataloguePackServerHooks(input.pack).browsePage?.(
    pageOpts,
  );
  if (registered) return registered;

  const index = createLocalPrintsIndex(input.pack);
  if (!index.hasIdentityCorpus()) return null;
  const bestFaceAcrossLocales =
    packInfo?.localeArt?.bestFaceAcrossLocales === true;
  const localeSpecificFaces = bestFaceAcrossLocales
    ? loadLocaleSpecificFaces(input.pack)
    : null;
  const page = index.listBrowsePage({
    langs,
    q: input.q,
    offset,
    limit,
    missingArtOnly: input.missingArtOnly,
    missingNameOnly: input.missingNameOnly,
    incompleteOnly: input.incompleteOnly,
    printed: input.printed ?? "all",
  });
  return {
    total: page.total,
    rows: page.rows.map((row) =>
      localPrintRowToCatalogueCard(input.pack, row, {
        index,
        bestFaceAcrossLocales,
        localeSpecificFaces,
      }),
    ),
  };
}

/**
 * « Sans prix » without quoting the whole corpus: walk SQL pages, quote each
 * chunk, keep missing-price faces until offset+limit is filled.
 */
async function listMissingPriceCataloguePage(
  input: ListCatalogueCardsInput,
  langs: readonly string[],
  availableLocales: string[],
  offset: number,
  limit: number,
  preferLang?: string | null,
): Promise<ListCatalogueCardsResult | null> {
  const corpus = catalogueCorpusPack(input.pack);
  /*
    Probe SQL path once — packs without a page helper fall through to
    materialize. Keep counting matches past the first filled window so the
    admin total is not capped at ~pageSize (same class of bug as « 77 sans
    image »).
  */
  /*
    Price-only audits don't need disk art / Live foil on every corpus row —
    identity + quote is enough for keep/count (Pokémon FR was ~55s with full
    resolve, ~2s identity). Combined art∩price still needs full resolve.
  */
  const identityOnly =
    !input.missingArtOnly &&
    !input.missingNameOnly &&
    !input.incompleteOnly &&
    !input.borrowedArtOnly;
  const probe = listSqlBrowseFacePage(input, langs, 0, 1, {
    identityOnly,
    preferLang,
  });
  if (!probe) return null;

  const overscan = await overscanFilterPageAsync({
    offset,
    limit,
    maxScan: 50_000,
    chunk: Math.max(limit, 512),
    fetchPage: async (scanned, chunk) => {
      const page = listSqlBrowseFacePage(input, langs, scanned, chunk, {
        identityOnly,
        preferLang,
      });
      if (!page) return { rows: [], total: 0 };
      const keys = [
        ...new Set(page.rows.filter(isFaceRow).map((row) => row.printKey)),
      ];
      const priceByKey = await catalogueCardPriceQuoteByPrintKey(corpus, keys);
      return {
        rows: page.rows.map((row) => attachPriceQuote(row, priceByKey)),
        total: page.total,
      };
    },
    keep: (row) =>
      matchesCatalogueAuditFilter(row, {
        missingPriceOnly: true,
        missingArtOnly: input.missingArtOnly,
        missingNameOnly: input.missingNameOnly,
        incompleteOnly: input.incompleteOnly,
        borrowedArtOnly: input.borrowedArtOnly,
      }),
  });

  const hydrateBrowseRow = cataloguePackServerHooks(
    input.pack,
  ).hydrateBrowseRow;
  let cards = hydrateBrowseRow
    ? overscan.rows.map((row) => hydrateBrowseRow(row))
    : overscan.rows;
  if (offset === 0) {
    cards = withCatalogueBackRows(input.pack, cards);
  }
  return {
    pack: input.pack,
    total: overscan.total,
    offset,
    limit,
    cards,
    availableLocales,
  };
}

async function listSqlPagedCatalogueCards(
  input: ListCatalogueCardsInput,
  offset: number,
  limit: number,
): Promise<ListCatalogueCardsResult | null> {
  if (needsFullCatalogueMaterialize(input)) return null;
  const declared = declaredCatalogueLocales(input.pack);
  if (!declared?.length) {
    // Still try LocalPrints when pack declares no locales but has sqlite.
    if (!createLocalPrintsIndex(input.pack).hasIdentityCorpus()) return null;
  }
  const availableLocales = declared?.length
    ? [...declared]
    : [...(cataloguePackInfo(input.pack)?.catalogueLocales ?? ["fr", "en"])];

  const localeMode = input.locales ?? "preferred";
  let preferLang = input.preferLang?.trim().toLowerCase();
  if (
    localeMode === "preferred" &&
    preferLang &&
    availableLocales.length > 0 &&
    !availableLocales.includes(preferLang)
  ) {
    preferLang = availableLocales.includes("en") ? "en" : availableLocales[0]!;
  }
  const langs =
    localeMode === "all"
      ? availableLocales
      : preferLang
        ? [preferLang]
        : availableLocales;

  if (input.missingPriceOnly) {
    return listMissingPriceCataloguePage(
      input,
      langs,
      availableLocales,
      offset,
      limit,
      preferLang,
    );
  }

  /*
    « Sans image » / incomplete / borrowed must use post-hydrate truth when:
    - faces borrow across locales (OPTCG…) — SQL only sees tile-lang assets
    - sqlite still holds CDN URLs (FW Bandai SAMPLE…) — SQL thinks art exists
      while resolveCatalogueLocalArtUrl is disk-only
    Other packs keep the fast SQL missingArt path.
  */
  const packInfo = cataloguePackInfo(input.pack);
  const needsHydratedArtAudit =
    (packInfo?.localeArt?.bestFaceAcrossLocales === true ||
      packInfo?.localeArt?.auditAfterLocalResolve === true) &&
    (input.missingArtOnly || input.incompleteOnly || input.borrowedArtOnly);

  if (needsHydratedArtAudit) {
    const probe = listSqlBrowseFacePage(
      {
        ...input,
        missingArtOnly: false,
        incompleteOnly: false,
        borrowedArtOnly: false,
        missingNameOnly: false,
      },
      langs,
      0,
      1,
      { preferLang },
    );
    if (!probe) return null;

    const overscan = overscanFilterPage({
      offset,
      limit,
      maxScan: 50_000,
      chunk: Math.max(limit, 256),
      fetchPage: (scanned, chunk) => {
        const page = listSqlBrowseFacePage(
          {
            ...input,
            missingArtOnly: false,
            incompleteOnly: false,
            borrowedArtOnly: false,
            // Name-only can stay in SQL; combined incomplete needs hydrate.
            missingNameOnly:
              Boolean(input.missingNameOnly) &&
              !input.missingArtOnly &&
              !input.incompleteOnly,
          },
          langs,
          scanned,
          chunk,
          { preferLang },
        );
        if (!page) return { rows: [], total: 0 };
        return { rows: page.rows, total: page.total };
      },
      keep: (row) =>
        matchesCatalogueAuditFilter(row, {
          missingArtOnly: input.missingArtOnly,
          missingNameOnly: input.missingNameOnly,
          incompleteOnly: input.incompleteOnly,
          borrowedArtOnly: input.borrowedArtOnly,
        }),
    });

    let cards = overscan.rows;
    if (offset === 0) {
      cards = withCatalogueBackRows(input.pack, cards);
    }
    const corpus = catalogueCorpusPack(input.pack);
    const pageKeys = [
      ...new Set(cards.filter(isFaceRow).map((row) => row.printKey)),
    ];
    const priceByKey = await catalogueCardPriceQuoteByPrintKey(
      corpus,
      pageKeys,
    );
    return {
      pack: input.pack,
      total: overscan.total,
      offset,
      limit,
      cards: cards.map((row) => attachPriceQuote(row, priceByKey)),
      availableLocales,
    };
  }

  const page = listSqlBrowseFacePage(input, langs, offset, limit, {
    preferLang,
  });
  if (!page) return null;

  // Back tiles are cheap existsSync — prepend on the first page only.
  // `total` stays face COUNT so offset/limit stay SQL-aligned.
  let cards = page.rows;
  if (offset === 0) {
    cards = withCatalogueBackRows(input.pack, cards);
  }

  const corpus = catalogueCorpusPack(input.pack);
  const pageKeys = [
    ...new Set(cards.filter(isFaceRow).map((row) => row.printKey)),
  ];
  const priceByKey = await catalogueCardPriceQuoteByPrintKey(corpus, pageKeys);
  return {
    pack: input.pack,
    total: page.total,
    offset,
    limit,
    cards: cards.map((row) => attachPriceQuote(row, priceByKey)),
    availableLocales,
  };
}

export async function listCatalogueCards(
  input: ListCatalogueCardsInput,
): Promise<ListCatalogueCardsResult> {
  const offset = Math.max(0, Math.floor(input.offset ?? 0));
  const limit = Math.min(1000, Math.max(1, Math.floor(input.limit ?? 48)));
  const sqlPage = await listSqlPagedCatalogueCards(input, offset, limit);
  if (sqlPage) return sqlPage;

  let rows = rowsForPack(input.pack, input.preferLang);
  const availableLocales = catalogueAvailableLocales(input.pack, rows);
  const localeMode = input.locales ?? "preferred";
  let preferLang = input.preferLang?.trim().toLowerCase();
  /*
    UI defaults to the page locale (often `fr`). Japanese-only packs declare
    `catalogueLocales: ["ja"]` — coerce before filtering so we don't hide every
    language-specific tile behind an empty FR shell.
  */
  if (
    localeMode === "preferred" &&
    preferLang &&
    availableLocales.length > 0 &&
    !availableLocales.includes(preferLang)
  ) {
    preferLang = availableLocales.includes("en") ? "en" : availableLocales[0]!;
  }
  const packInfo = cataloguePackInfo(input.pack);
  const expandsLocales = packInfo?.expandLocales === true;
  const hooks = cataloguePackServerHooks(input.pack);
  if (localeMode === "all") {
    /*
      Declared catalogueLocales are the admin surface (Pokémon = ja/fr/en).
      Live still indexes de/it/es/ptbr as separate printKeys — without this
      filter, « Toutes locales » counted every CDN lang and inflated
      « sans prix » while the dropdown only offered catalogue locales.
    */
    rows = restrictRowsToCatalogueLocales(
      rows,
      packInfo?.catalogueLocales ?? packInfo?.browseLocales,
    );
  } else if (localeMode === "preferred" && preferLang) {
    rows = rows.filter((row) =>
      matchesCataloguePreferredLang(row, preferLang!, {
        expandLocales: expandsLocales,
        localeAxis: hooks.matchesPreferredLocaleAxis,
        hideLanguageSpecificMissingArt:
          packInfo?.localeArt?.bestFaceAcrossLocales === true,
      }),
    );
  }
  if (input.foilOnly) {
    rows = rows.filter((row) => row.hasFoil);
  }
  if (input.printed && input.printed !== "all") {
    rows = rows.filter((row) =>
      matchesCataloguePrintedFilter(row, input.printed),
    );
  }
  if (
    input.incompleteOnly ||
    input.missingArtOnly ||
    input.missingNameOnly ||
    input.borrowedArtOnly
  ) {
    rows = rows.filter((row) =>
      matchesCatalogueAuditFilter(row, {
        incompleteOnly: input.incompleteOnly,
        missingArtOnly: input.missingArtOnly,
        missingNameOnly: input.missingNameOnly,
        borrowedArtOnly: input.borrowedArtOnly,
      }),
    );
  }
  const qRaw = input.q?.trim() ?? "";
  const q = qRaw ? normalizeForTokens(qRaw) : "";
  if (q) {
    // Référence de collection telle que le pack la normalise (« NI-019 » et
    // « ni019 » désignent la même carte) ; sans crochet, pas de rapprochement.
    const collectorKey = cataloguePackServerHooks(input.pack).collectorKey;
    const qKey = collectorKey?.(qRaw) ?? null;
    rows = rows.filter((row) => {
      if (
        includesFolded(row.printKey, q) ||
        includesFolded(row.set, q) ||
        includesFolded(row.card, q) ||
        includesFolded(row.label, q) ||
        row.aka?.some((alias) => includesFolded(alias, q))
      ) {
        return true;
      }
      return (
        qKey != null &&
        qKey === (collectorKey?.(row.card) ?? row.card.trim().toLowerCase())
      );
    });
  }

  const corpus = catalogueCorpusPack(input.pack);
  if (input.missingPriceOnly) {
    /*
      Rows are already in memory on the materialize path — quote in chunks and
      count every missing-price match so total is not capped by page fill.
    */
    const overscan = await overscanFilterPageAsync({
      offset,
      limit,
      maxScan: rows.length,
      chunk: 200,
      fetchPage: async (scanned, chunk) => {
        const slice = rows.slice(scanned, scanned + chunk);
        const keys = [
          ...new Set(slice.filter(isFaceRow).map((row) => row.printKey)),
        ];
        const priceByKey = await catalogueCardPriceQuoteByPrintKey(
          corpus,
          keys,
        );
        return {
          rows: slice.map((row) => attachPriceQuote(row, priceByKey)),
          total: rows.length,
        };
      },
      keep: (row) =>
        matchesCatalogueAuditFilter(row, {
          missingPriceOnly: true,
          missingArtOnly: input.missingArtOnly,
          missingNameOnly: input.missingNameOnly,
          incompleteOnly: input.incompleteOnly,
          borrowedArtOnly: input.borrowedArtOnly,
        }),
    });
    return {
      pack: input.pack,
      total: overscan.total,
      offset,
      limit,
      cards: overscan.rows,
      availableLocales,
    };
  }

  const page = rows.slice(offset, offset + limit);
  const pageKeys = [
    ...new Set(page.filter(isFaceRow).map((row) => row.printKey)),
  ];
  const priceByKey = await catalogueCardPriceQuoteByPrintKey(corpus, pageKeys);
  return {
    pack: input.pack,
    total: rows.length,
    offset,
    limit,
    cards: page.map((row) => attachPriceQuote(row, priceByKey)),
    availableLocales,
  };
}

function attachPriceQuote(
  row: CatalogueCardRow,
  priceByKey: ReadonlyMap<
    string,
    {
      priceCents: number;
      priceDeltaCents?: number | null;
      shopItemId?: string | null;
    }
  >,
): CatalogueCardRow {
  if (!isFaceRow(row)) {
    return {
      ...row,
      priceCents: null,
      priceDeltaCents: null,
      shopItemId: null,
    };
  }
  const quote = priceByKey.get(row.printKey);
  const cents = quote?.priceCents;
  return {
    ...row,
    priceCents: cents != null && cents > 0 ? cents : null,
    priceDeltaCents:
      quote?.priceDeltaCents != null && Number.isFinite(quote.priceDeltaCents)
        ? quote.priceDeltaCents
        : null,
    shopItemId: quote?.shopItemId?.trim() || null,
  };
}
