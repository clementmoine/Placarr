/**
 * The card tile dbscards.fr repeats everywhere it shows a card.
 *
 * The same component renders a list page, a set page and the "other versions"
 * carousel on a card page, so one parser serves all three. Reading it beats
 * reading the page's `ItemList` for two reasons, both measured:
 *
 * 1. **The JSON-LD is half-blind.** A list page renders 30 tiles and publishes
 *    only 15 of them in its `ItemList`. The index built from the markup search
 *    engines read was therefore missing every other card — 3884 French entries
 *    where the tiles hold roughly 7770.
 * 2. **The tile carries more.** Price and its thirty-day move, the
 *    rarity-qualified code, and *both* face URLs — with `item-image-recto` and
 *    `-verso` naming the sides outright, instead of the `-back.webp` suffix
 *    guess made elsewhere.
 *
 * The images live in `data-src`, not `src`: `src` is a shared placeholder card
 * back for lazy loading. Reading `src` collects the same generic file a few
 * thousand times.
 */
import { load, type CheerioAPI } from "cheerio";

import { elementLine } from "@/providers/shared/jsonLdHtml";

/**
 * `bt31-001-uc-gogeta-…` → `bt31-001`.
 *
 * The rarity letters sit between the number and the name, so the collector part
 * is the first two segments — after an optional locale prefix. Their English
 * slugs carry one (`en-bt25-009-sr-…`) and the French ones do not, which
 * silently yielded zero references for the whole English list.
 *
 * Lives here rather than with the index because every reader of their markup
 * needs it, and the index reads tiles rather than the other way round.
 */
/*
  The lookahead has to accept a set code with no digit in it. Written as
  `[a-z]+\d` it fitted `en-bt25-009` and missed `en-p-082`, so the prefix stayed
  on, the reference regex then read `en` as the set — and **555 English tiles,
  every promo, carried no reference at all**.

  `jp` is Fusion World's, whose Japanese slugs read `jp-fb09-001-l-gogeta-br`.
*/
const LOCALE_PREFIX = /^(?:en|fr|jp|ja)-(?=[a-z]+\d|[a-z]+-\d)/i;

export function dbscardsSlugToPrintRef(slug: string): string | null {
  const trimmed = decodeURIComponent(slug.trim());
  /*
    Lorcana: `223-204-fr-12-jessie-…` → set 12, number 223 → `12-223`.
    Une Quête s'écrit `1-35-fr-q2-…` : lue comme `set-numéro`, elle devenait la
    carte n° 35 du chapitre 1.
  */
  const lorcana = /^(\d+)-\d+-(?:fr|en|de|it|es|pt)-(q?\d+)-/i.exec(trimmed);
  if (lorcana) {
    return `${lorcana[2]!.toLowerCase()}-${lorcana[1]!.toLowerCase()}`;
  }
  /*
    Pokémon *cards.fr puts the locale **between** set and number
    (`asc-fr-276-pikachu`). Bandai puts it at the front (`en-bt25-009-…`).
    Trying the mid-locale shape first keeps both families honest.
  */
  const pokeMidLocale =
    /^([a-z0-9]+)-(?:fr|en|de|it|es|pt|ja|jp|ptbr|pt-br)-(\d+[a-z]*)-/i.exec(
      trimmed,
    );
  if (pokeMidLocale) {
    return `${pokeMidLocale[1]!.toLowerCase()}-${pokeMidLocale[2]!.toLowerCase()}`;
  }
  /*
    Yu-Gi-Oh: `cyac-fr042-str-…` → `cyac-fr042` (set + locale+number).
  */
  const ygo = /^([a-z0-9]+)-((?:fr|en|de|it)\d{3,})(?:-|$)/i.exec(trimmed);
  if (ygo) {
    return `${ygo[1]!.toLowerCase()}-${ygo[2]!.toLowerCase()}`;
  }
  /*
    Named Lorcana slugs without the numeric set (`les-terres-d'encres-218-…`)
    fall through — the title line (`218/204 • FR • 3`) carries the set.
    Bare `set-number` only when the set looks like a code (digit, or ≤3 letters
    like Bandai `p-082`), not a title word (`disney-100-18-p1-…`).
  */
  const bare = trimmed.replace(LOCALE_PREFIX, "");
  const match = /^([a-z0-9]+)-(\d+[a-z]*)-/i.exec(bare);
  if (!match) return null;
  const set = match[1]!.toLowerCase();
  if (!/\d/.test(set) && set.length > 3) return null;
  return `${set}-${match[2]!.toLowerCase()}`;
}

/**
 * The collector reference of a tile, from its code rather than its slug.
 *
 * Their two spellings of a card disagree: the slug says `ex2-01` where the
 * title says `EX02-01-EX`, and the padded form is the printed one — the one
 * our catalogue uses. Reading the slug lost the whole EX02 set to a spelling
 * difference. The slug stays as the fallback for a tile whose title carries no
 * code.
 */
export function dbscardsPrintRef(tile: {
  sku?: string | null;
  slug: string;
}): string | null {
  /*
    Bandai: `BT31-001-UC` (rarity suffix). Pokémon / Lorcana title: `ASC-276`
    / `3-218` (no rarity segment). YGO: `CYAC-FR042` (lang glued to number).
  */
  const sku = tile.sku ?? "";
  const fromSku = /^([a-z0-9]+)-(\d+[a-z]*)(?:-|$)/i.exec(sku);
  if (fromSku) {
    return `${fromSku[1]!.toLowerCase()}-${fromSku[2]!.toLowerCase()}`;
  }
  const fromYgoSku =
    /^([a-z0-9]+)-((?:fr|en|de|it|es|pt)\d+[a-z]*)(?:-|$)/i.exec(sku);
  if (fromYgoSku) {
    return `${fromYgoSku[1]!.toLowerCase()}-${fromYgoSku[2]!.toLowerCase()}`;
  }
  return dbscardsSlugToPrintRef(tile.slug);
}

/** The slug without its locale prefix, for matching rarity segments. */
export function dbscardsBareSlug(slug: string): string {
  return slug.trim().replace(LOCALE_PREFIX, "");
}

export type DbscardsTile = {
  /** The site's own numeric id for this printing. */
  itemId: string | null;
  /** `bt31-001-uc-gogeta-ss-fusion-de-renversement-de-situation` */
  slug: string;
  /** `bt31-001` */
  ref: string | null;
  /** `BT31-001-UC` — the code with its rarity. */
  sku: string | null;
  name: string;
  /** The card's own language, which the tile states; a French page lists English cards. */
  lang: string | null;
  /** As printed, e.g. `108.00€`. */
  priceText: string | null;
  price: number | null;
  currency: string | null;
  /** Thirty-day move as printed, e.g. `-1.99€`. */
  priceDeltaText: string | null;
  priceDelta: number | null;
  /** Real image URLs — the reason this parser exists. */
  imageFront: string | null;
  imageBack: string | null;
};

/** The card link: `/cards/{slug}`, the one carrying a `title`. */
const CARD_HREF = /^\/cards\/([^"#?]+)$/i;
/** Bandai rarity-qualified: `BT31-001-UC`. */
const SKU_FROM_TITLE = /\b([A-Z0-9]+-\d+[A-Z]*-[A-Z]+)\b/;
/**
 * Pokémon printed collector line in the same title attr:
 * `ASC - 276/217 Pikachu` → sku `ASC-276`.
 */
const POKE_SKU_FROM_TITLE = /\b([A-Z0-9]+)\s*-\s*(\d+[A-Za-z]*)\/\d+\b/;
/**
 * Lorcana: `218/204 • FR • 3 Balthazar…` → sku `3-218` ; Quête :
 * `21/35 • FR • Q2 Puissance…` → sku `Q2-21`.
 */
const LORCANA_SKU_FROM_TITLE =
  /(\d+)\/\d+\s*[•·]\s*[A-Za-z]{2}\s*[•·]\s*(Q?\d+)\b/;
/**
 * Yu-Gi-Oh: `CYAC-FR042 Luluwalilith…` → sku `CYAC-FR042`.
 */
const YGO_SKU_FROM_TITLE = /\b([A-Z0-9]{2,}-[A-Z]{2}\d{3,}[A-Z]*)\b/;
const LANG = /^[a-z]{2}$/i;

/** `108.00€` → `{ value: 108, currency: "EUR" }`; a sign is kept. */
export function parseTilePrice(
  raw: string | null | undefined,
): { value: number; currency: string | null } | null {
  if (!raw) return null;
  const match = /(-?\d+(?:[.,]\d+)?)\s*(€|EUR|\$|USD|£|GBP)?/i.exec(raw);
  if (!match) return null;
  const value = Number.parseFloat(match[1]!.replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const symbol = match[2]?.toUpperCase() ?? null;
  const currency =
    symbol === "€"
      ? "EUR"
      : symbol === "$"
        ? "USD"
        : symbol === "£"
          ? "GBP"
          : symbol;
  return { value, currency };
}

type Tile = ReturnType<CheerioAPI>;

/**
 * Both faces, from `data-src`: `src` is the lazy-loading placeholder, and the
 * classes `item-image-recto` / `-verso` name the sides.
 */
function sideImages(
  $: CheerioAPI,
  tile: Tile,
): {
  front: string | null;
  back: string | null;
} {
  let front: string | null = null;
  let back: string | null = null;
  for (const img of tile.find("img[data-src]").toArray()) {
    const src = $(img).attr("data-src");
    if (!src) continue;
    if ($(img).hasClass("item-image-recto")) front ??= src;
    else if ($(img).hasClass("item-image-verso")) back ??= src;
  }
  return { front, back };
}

/** First `title` attribute of the tile, in page order, that a code pattern fits. */
function firstTitleMatch(
  titles: string[],
  pattern: RegExp,
): RegExpExecArray | null {
  for (const title of titles) {
    const match = pattern.exec(title);
    if (match) return match;
  }
  return null;
}

function parseTile(
  $: CheerioAPI,
  itemId: string,
  tile: Tile,
): DbscardsTile | null {
  const rawSlug = tile
    .find("a[href][title]")
    .toArray()
    .map((link) => $(link).attr("href")?.match(CARD_HREF)?.[1])
    .find(Boolean);
  if (!rawSlug) return null;
  let slug = rawSlug;
  try {
    slug = decodeURIComponent(rawSlug);
  } catch {
    /* keep raw */
  }
  const titles = tile
    .find("[title]")
    .toArray()
    .map((node) => $(node).attr("title") ?? "");
  const bandaiSku =
    firstTitleMatch(titles, SKU_FROM_TITLE)?.[1]?.toUpperCase() ?? null;
  const pokeTitle = firstTitleMatch(titles, POKE_SKU_FROM_TITLE);
  const pokeSku = pokeTitle
    ? `${pokeTitle[1]!.toUpperCase()}-${pokeTitle[2]!.toUpperCase()}`
    : null;
  /*
    pkmcards.fr list titles often omit `ASC - 276/217` — only the slug carries
    the collector code (`pbl-fr-001-…`). Without a slug fallback every Pokémon
    tile landed with sku/ref null even though the face URL was fine.
  */
  const pokeSlug =
    /^([a-z0-9]+)-(?:fr|en|de|it|es|pt|ja|jp|ptbr|pt-br)-(\d+[a-z]*)-/i.exec(
      slug,
    );
  const pokeSkuFromSlug = pokeSlug
    ? `${pokeSlug[1]!.toUpperCase()}-${pokeSlug[2]!.toUpperCase()}`
    : null;
  const lorcanaTitle = firstTitleMatch(titles, LORCANA_SKU_FROM_TITLE);
  const lorcanaSku = lorcanaTitle
    ? `${lorcanaTitle[2]!}-${lorcanaTitle[1]!}`
    : null;
  const ygoSku =
    firstTitleMatch(titles, YGO_SKU_FROM_TITLE)?.[1]?.toUpperCase() ?? null;
  const sku = bandaiSku ?? pokeSku ?? pokeSkuFromSlug ?? lorcanaSku ?? ygoSku;
  // `span.item-price` is the class token itself, never `item-price-difference`.
  const priceText = elementLine(tile.find("span.item-price").first()) || null;
  const deltaText =
    elementLine(tile.find("span.item-price-difference").first()) || null;
  const price = parseTilePrice(priceText);
  const delta = parseTilePrice(deltaText);
  const sides = sideImages($, tile);
  const lang = tile
    .find("[lang]")
    .toArray()
    .map((node) => $(node).attr("lang") ?? "")
    .find((value) => LANG.test(value));
  return {
    itemId,
    slug,
    ref: dbscardsPrintRef({ sku, slug }),
    sku,
    name: elementLine(tile.find("h3.item-name").first()) ?? "",
    lang: lang?.toLowerCase() ?? null,
    priceText,
    price: price?.value ?? null,
    currency: price?.currency ?? null,
    priceDeltaText: deltaText,
    priceDelta: delta?.value ?? null,
    imageFront: sides.front,
    imageBack: sides.back,
  };
}

/**
 * Every card tile in a chunk of markup, in page order.
 *
 * Each tile is its own `div[data-item]` subtree, so it ends where its markup
 * ends — nothing from the section after the grid leaks into the last one.
 * Tolerant by design: a tile without a card link is skipped rather than
 * throwing, because one oddity must not cost the other twenty-nine.
 */
export function parseDbscardsTiles(html: string | CheerioAPI): DbscardsTile[] {
  const $ = typeof html === "string" ? load(html) : html;
  const out: DbscardsTile[] = [];
  for (const element of $("div[data-item]").toArray()) {
    const itemId = $(element).attr("data-item")?.trim();
    if (!itemId || !/^\d+$/.test(itemId)) continue;
    const tile = parseTile($, itemId, $(element));
    if (tile) out.push(tile);
  }
  return out;
}
