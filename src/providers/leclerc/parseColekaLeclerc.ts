/**
 * Listing Coleka — opérations collector Leclerc (supermarché).
 * Pages `?p=` : parfois OK via Flare (cache HIT). `?nbpp=240` = toujours
 * uncached → Turnstile — ne pas l’utiliser pour le harvest auto.
 * Gabarit k5 : 60 tuiles par page, la 2e page est `?p=1` (pagination partagée).
 * Complément CDN : `data/leclerc/sources/coleka-cdn-faces.json` (index Bing → thumbs.coleka.com).
 */
import {
  colekaListingItems,
  colekaListingPageUrls,
} from "@/providers/shared/coleka/listingItems";
import { decodeHtmlLine as decodeEntities } from "@/lib/text/html";
import { foldCompatMarks } from "@/lib/text/fold";

export const COLEKA_LECLERC_ORIGIN = "https://www.coleka.com";
export const COLEKA_LECLERC_LANG = "fr";
export const COLEKA_LECLERC_SOURCE_ID = "coleka";
/** Max listing pages to try (1 = no `?p=`, then `?p=1`, `?p=2`). */
export const COLEKA_LECLERC_MAX_LISTING_PAGES = 3;

export type ColekaLeclercListing = {
  setCode: string;
  listingPath: string;
};

/**
 * Rubriques Coleka harvestables.
 * Cosmic / Maîtriser = `cartes-star-wars` ; marvel20 = `stickers-de-supermarche` ;
 * marvel21+ / disney = `cartes-de-supermarche`. Hub Cosmic `_r440` = doc only.
 */
export const COLEKA_LECLERC_LISTINGS: readonly ColekaLeclercListing[] = [
  {
    setCode: "sw15",
    listingPath:
      "/fr/cartes-de-collection/cartes-star-wars/autres-cartes-star-wars/cosmic-shells-star-wars-leclerc/cartes-leclerc-star-wars-2015_r35",
  },
  {
    setCode: "sw16",
    listingPath:
      "/fr/cartes-de-collection/cartes-star-wars/autres-cartes-star-wars/cosmic-shells-star-wars-leclerc/leclerc-cosmic-shell-2016-rogue-one_r343",
  },
  {
    /** Figurines sans « Ref. » : faces via `coleka-cdn-faces.json` (n° explicites). */
    setCode: "sw17",
    listingPath:
      "/fr/figurines-de-collection/petites-figurines/stikeez-popz/micropopz-star-wars-leclerc_r2836",
  },
  {
    setCode: "sw18",
    listingPath:
      "/fr/cartes-de-collection/cartes-star-wars/autres-cartes-star-wars/leclerc-star-wars-solo_r4483",
  },
  {
    setCode: "sw19",
    listingPath:
      "/fr/cartes-de-collection/cartes-star-wars/autres-cartes-star-wars/star-wars-maitriser-la-force-leclerc-2019_r11922",
  },
  {
    setCode: "marvel20",
    listingPath:
      "/fr/stickers-autocollants/stickers-de-supermarche/marvel-2020-deviens-un-heros-leclerc_r15811",
  },
  {
    setCode: "marvel21",
    listingPath:
      "/fr/cartes-de-collection/cartes-de-supermarche/revele-ton-pouvoir_r22334",
  },
  {
    setCode: "marvel22",
    listingPath:
      "/fr/cartes-de-collection/cartes-de-supermarche/cartes-marvel-pars-en-mission-leclerc_r28635",
  },
  {
    setCode: "marvel23",
    listingPath:
      "/fr/cartes-de-collection/cartes-de-supermarche/cartes-marvel-defie-tes-heros_r35559",
  },
  {
    setCode: "marvel24",
    listingPath:
      "/fr/cartes-de-collection/cartes-de-supermarche/explore-l-univers-marvel-avec-groot-leclerc_r41370",
  },
  {
    setCode: "disney25",
    listingPath:
      "/fr/cartes-de-collection/cartes-de-supermarche/decouvre-la-magie-de-disney-leclerc_r46879",
  },
  {
    /** Album « En route pour l'aventure ! » : 108 cartes + 24 Fixeez + album. */
    setCode: "disney26",
    listingPath:
      "/fr/cartes-de-collection/cartes-de-supermarche/en-route-pour-l-aventure-disney-leclerc_r51712",
  },
] as const;

/** Hub Cosmic Shells (pas une feuille harvest — doc / navigation). */
export const COLEKA_LECLERC_COSMIC_SHELLS_HUB_PATH =
  "/fr/cartes-de-collection/cartes-star-wars/autres-cartes-star-wars/cosmic-shells-star-wars-leclerc_r440";

export type ColekaLeclercCard = {
  setCode: string;
  number: string;
  name: string;
  kind: "card" | "fixeez";
  thumbUrl: string;
  faceUrl: string;
  pageUrl: string;
  /**
   * `checklist` : le site ne donne pas le numéro de l'album, il vient du nom
   * retrouvé dans la checklist — la ligne n'apprend donc rien à la checklist.
   * Absent : numéro lu sur la source (« Ref. », chemin).
   */
  numberFrom?: "checklist";
};

export type ColekaLeclercParse = {
  cards: ColekaLeclercCard[];
  rejected: { name: string; reason: string }[];
};

/** Thumb `_250x250.webp` → full CDN face. */
export function colekaLeclercFaceUrl(thumbUrl: string): string {
  return thumbUrl.replace(/_\d+x\d+(?=\.(?:webp|jpe?g|png|gif)(?:\?|$))/i, "");
}

/** Listing URL for page index (1-based). Page 1 has no `?p=`, page 2 is `?p=1`. */
export function colekaLeclercListingUrl(
  listing: ColekaLeclercListing,
  page = 1,
): string {
  const base = `${COLEKA_LECLERC_ORIGIN}${listing.listingPath}`;
  const count = Math.max(1, page);
  return colekaListingPageUrls(base, count)[count - 1]!;
}

const CDN_SKIP =
  /album|pochette|bo[iî]te|bandeau|starter|display|carnet|\blot\b/i;

/**
 * Infer print number from a `thumbs.coleka.com/.../file.webp` basename.
 * Used for CDN ledgers (Bing index) when listing HTML is walled.
 */
export function colekaLeclercNumberFromCdnPath(
  faceUrlOrPath: string,
): string | null {
  const path = faceUrlOrPath.split("?")[0]?.split("/").pop() ?? "";
  if (!path || CDN_SKIP.test(path)) return null;
  if (/fixeez/i.test(path)) {
    const fm = path.match(/[-_]f(\d{1,2})(?:[-_.]|$)/i);
    return fm ? `f${String(Number(fm[1])).padStart(2, "0")}` : null;
  }
  const carteN = path.match(/carte-n[-_]?(\d{1,3})[-_](\d{3})/i);
  if (carteN) return String(Number(carteN[2])).padStart(3, "0");
  const carteNShort = path.match(/carte-n[-_]?(\d{1,3})(?:[-_.]|$)/i);
  if (carteNShort) return String(Number(carteNShort[1])).padStart(3, "0");
  const before001 = path.match(/[-_](\d{3})[-_]001\.(?:webp|jpe?g|png)$/i);
  if (before001) {
    const n = Number(before001[1]);
    if (n >= 1 && n <= 200) return String(n).padStart(3, "0");
  }
  const trailing3 = path.match(/[-_](\d{3})\.(?:webp|jpe?g|png)$/i);
  if (trailing3) {
    const n = Number(trailing3[1]);
    if (n >= 1 && n <= 200) return String(n).padStart(3, "0");
  }
  const trailing2 = path.match(/[-_](\d{1,2})\.(?:webp|jpe?g|png)$/i);
  if (trailing2) {
    const n = Number(trailing2[1]);
    if (n >= 1 && n <= 200) return String(n).padStart(3, "0");
  }
  return null;
}

const SKIP_TITLE =
  /^(album|pochette|bo[iî]te|display|starter|lot\b|classeur|cosmic\s*box|poster|plateau)/i;

/** sw19 letter stickers Ref. A–H → checklist `089`–`096`. */
const SW19_LETTER_TO_NUMBER: Record<string, string> = {
  A: "089",
  B: "090",
  C: "091",
  D: "092",
  E: "093",
  F: "094",
  G: "095",
  H: "096",
};

/**
 * Coleka listing `Ref.` / slug → checklist number (`001`, `c12`, `j03`, `089` for A–H).
 */
export function colekaLeclercListingRefToNumber(
  refRaw: string | null | undefined,
  href = "",
  title = "",
): string | null {
  const ref = (refRaw ?? "").trim();
  if (ref) {
    const letter = /^([A-H])$/i.exec(ref);
    if (letter) return SW19_LETTER_TO_NUMBER[letter[1]!.toUpperCase()] ?? null;
    const prefixed = /^([CJc])\s*(\d{1,3})$/i.exec(ref);
    if (prefixed) {
      const p = prefixed[1]!.toLowerCase();
      const n = Number(prefixed[2]);
      if (!Number.isFinite(n) || n < 1 || n > 200) return null;
      return p === "c" || p === "j"
        ? `${p}${String(n).padStart(2, "0")}`
        : null;
    }
    const digits = /^(\d{1,3})$/.exec(ref);
    if (digits) {
      const n = Number(digits[1]);
      if (!Number.isFinite(n) || n < 1 || n > 200) return null;
      return String(n).padStart(3, "0");
    }
  }
  const fromHref =
    href.match(/[-_/]j[-_]?(\d{1,2})(?:[-_/]|$)/i) ||
    title.match(/\bJ\s*(\d{1,2})\s*\/\s*\d{1,2}\b/i) ||
    title.match(/\bJ\s*0*(\d{1,2})\b/i);
  if (fromHref) {
    const n = Number(fromHref[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 40) {
      return `j${String(n).padStart(2, "0")}`;
    }
  }
  return null;
}

function parseFixeezNumber(
  title: string,
  href: string,
  thumbUrl: string,
): string | null {
  const fromHref =
    href.match(/[-_]f(\d{1,2})(?:[-_./?]|$)/i) ||
    thumbUrl.match(/[-_]f(\d{1,2})(?:[-_./?]|$)/i) ||
    title.match(/\bF(\d{1,2})\b/i);
  if (!fromHref) return null;
  return `f${String(Number(fromHref[1])).padStart(2, "0")}`;
}

/** Fold Fixeez / checklist labels for name → `fNN` matching (Coleka sans n° F). */
export function foldLeclercFixeezKey(raw: string): string {
  const stripped = foldCompatMarks(raw)
    .replace(/^fixeez\s*[—\-:]?\s*/i, "")
    .toLowerCase();
  return stripped.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export type LeclercFixeezLookupRow = {
  number: string;
  name: string;
  aka?: string[];
};

/**
 * Map folded Fixeez label → `fNN`. Ambiguous folds keep the lowest number
 * (album order); distinct `aka` disambiguate (e.g. Spidey → f13).
 */
export function buildLeclercFixeezLookup(
  rows: readonly LeclercFixeezLookupRow[],
): Map<string, string> {
  const buckets = new Map<string, string[]>();
  for (const row of rows) {
    const number = row.number.trim().toLowerCase();
    if (!/^f\d{1,2}$/.test(number)) continue;
    const padded = `f${String(Number(number.slice(1))).padStart(2, "0")}`;
    const keys = [foldLeclercFixeezKey(row.name)];
    for (const aka of row.aka ?? []) {
      keys.push(foldLeclercFixeezKey(aka));
    }
    for (const key of keys) {
      if (!key) continue;
      const list = buckets.get(key) ?? [];
      if (!list.includes(padded)) list.push(padded);
      buckets.set(key, list);
    }
  }
  const out = new Map<string, string>();
  for (const [key, nums] of buckets) {
    nums.sort();
    out.set(key, nums[0]!);
  }
  return out;
}

/** Lignes Fixeez d'une checklist → table nom → `fNN`. */
export function leclercFixeezLookupFromChecklist(
  cards: readonly (LeclercFixeezLookupRow & { kind?: string })[],
): Map<string, string> {
  return buildLeclercFixeezLookup(
    cards.filter((card) => card.kind === "fixeez" || /^f\d/i.test(card.number)),
  );
}

function fixeezNumberFromChecklist(
  name: string,
  lookup?: ReadonlyMap<string, string>,
): string | null {
  if (!lookup?.size) return null;
  const key = foldLeclercFixeezKey(name);
  if (!key) return null;
  const exact = lookup.get(key);
  if (exact) return exact;

  const containment = [...lookup.entries()].filter(
    ([k]) => k.includes(key) || key.includes(k),
  );
  const nums = [...new Set(containment.map(([, n]) => n))];
  return nums.length === 1 ? nums[0]! : null;
}

/**
 * Numéro d'un Fixeez : d'abord son nom dans la checklist (numérotation de
 * l'album), sinon le numéro que porte le site (titre / chemin CDN). Coleka
 * range parfois les Fixeez dans son propre ordre (disney26 : « Ref. F13 » =
 * Flash McQueen, f06 sur l'album) — même piège que les variations eBay.
 */
export function resolveLeclercFixeez(
  name: string,
  href: string,
  thumbUrl: string,
  lookup?: ReadonlyMap<string, string>,
): { number: string; from: "checklist" | "source" } | null {
  const fromChecklist = fixeezNumberFromChecklist(name, lookup);
  if (fromChecklist) return { number: fromChecklist, from: "checklist" };
  const fromPath = parseFixeezNumber(name, href, thumbUrl);
  return fromPath ? { number: fromPath, from: "source" } : null;
}

export function resolveLeclercFixeezNumber(
  name: string,
  href: string,
  thumbUrl: string,
  lookup?: ReadonlyMap<string, string>,
): string | null {
  return resolveLeclercFixeez(name, href, thumbUrl, lookup)?.number ?? null;
}

export type ParseColekaLeclercOptions = {
  /** Checklist-backed Fixeez name → `fNN` when Coleka omits F numbers. */
  fixeezLookup?: ReadonlyMap<string, string>;
};

type ListingTile = {
  name: string;
  thumbUrl: string;
  href: string;
  refRaw: string | null;
};

/** Dumps navigateur / gabarit historique : `<li class="col-md-4">`. */
function legacyListingTiles(html: string): ListingTile[] {
  const tiles: ListingTile[] = [];
  for (const m of html.matchAll(
    /<li class="[^"]*\bcol-md-4\b[^"]*"[\s\S]*?<\/li>/gi,
  )) {
    const block = m[0] ?? "";
    // Allow browser-injected attrs (`data-cursor-ref`) on title nodes.
    const titleMatch = block.match(
      /<h3 class="product-title"[^>]*>([^<]+)<\/h3>/i,
    );
    const imgMatch = block.match(
      /src="(https:\/\/thumbs\.coleka\.com\/media\/item\/[^"]+)"/i,
    );
    const hrefMatch = block.match(/href="([^"]+_i\d+)"/i);
    if (!titleMatch || !imgMatch) continue;
    const refMatch = block.match(/class="ref">\s*Ref\.\s*([^<]+?)\s*</i);
    tiles.push({
      name: decodeEntities(titleMatch[1] ?? ""),
      thumbUrl: imgMatch[1] ?? "",
      href: hrefMatch?.[1] ?? "",
      refRaw: refMatch?.[1]?.trim() ?? null,
    });
  }
  return tiles;
}

/**
 * Gabarit « k5 » servi en direct depuis 2026-11 (`Ref. 001 · 2020`) — lu par
 * le parseur de tuiles partagé ; l'année après « · » n'est pas la référence.
 */
function k5ListingTiles(html: string): ListingTile[] {
  return colekaListingItems(html)
    .filter((item) => item.thumbUrl?.includes("/media/item/"))
    .map((item) => ({
      name: item.title,
      thumbUrl: item.thumbUrl!,
      href: item.href,
      refRaw: item.ref?.replace(/\s*·.*$/, "").trim() || null,
    }));
}

/**
 * Parse a Coleka rubrique listing HTML for one Leclerc set.
 * Cards: `Ref. NNN` + product title. Fixeez: Fnn in path/title, else checklist name.
 */
export function parseColekaLeclercListing(
  html: string,
  setCode: string,
  opts: ParseColekaLeclercOptions = {},
): ColekaLeclercParse {
  const cards: ColekaLeclercCard[] = [];
  const rejected: ColekaLeclercParse["rejected"] = [];
  const seen = new Set<string>();
  const lookup = opts.fixeezLookup;

  const legacy = legacyListingTiles(html);
  const tiles = legacy.length ? legacy : k5ListingTiles(html);
  for (const { name, thumbUrl, href, refRaw } of tiles) {
    if (!name || !thumbUrl) continue;
    if (SKIP_TITLE.test(name)) {
      rejected.push({ name, reason: "non-card" });
      continue;
    }

    const isFixeez = /^fixeez\b/i.test(name);
    let number: string | null = null;
    let fromChecklist = false;
    if (isFixeez) {
      const resolved = resolveLeclercFixeez(name, href, thumbUrl, lookup);
      if (!resolved) {
        rejected.push({ name, reason: "fixeez-no-number" });
        continue;
      }
      number = resolved.number;
      fromChecklist = resolved.from === "checklist";
    } else {
      number = colekaLeclercListingRefToNumber(refRaw, href, name);
      if (!number) {
        rejected.push({ name, reason: refRaw ? "bad-ref" : "no-ref" });
        continue;
      }
    }

    if (seen.has(number)) continue;
    seen.add(number);

    const pageUrl = href.startsWith("http")
      ? href
      : `${COLEKA_LECLERC_ORIGIN}${href}`;
    cards.push({
      setCode,
      number,
      name: isFixeez ? name.replace(/^Fixeez\s+/i, "").trim() || name : name,
      kind: isFixeez ? "fixeez" : "card",
      thumbUrl,
      faceUrl: colekaLeclercFaceUrl(thumbUrl),
      pageUrl,
      ...(fromChecklist ? { numberFrom: "checklist" as const } : {}),
    });
  }

  cards.sort((a, b) => a.number.localeCompare(b.number));
  return { cards, rejected };
}

export function colekaLeclercListingForSet(
  setCode: string,
): ColekaLeclercListing | null {
  const code = setCode.trim().toLowerCase();
  return COLEKA_LECLERC_LISTINGS.find((row) => row.setCode === code) ?? null;
}
