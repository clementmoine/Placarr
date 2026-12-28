/**
 * The real dbscards.fr card list, read from their own pages.
 *
 * Every French face URL used to be *constructed*: a slug built from the printed
 * name, tried against two CDN layouts and two apostrophe spellings, four
 * requests per card of which at least one was always wrong. It mostly worked —
 * measured 14/14 on a sample — but "mostly" is the problem: a miss is
 * indistinguishable from a card they simply do not carry, and a slow host turns
 * both into a timeout.
 *
 * The first version of this read their schema.org `ItemList`, which was a
 * mistake worth recording: **a list page renders 30 cards and publishes only 15
 * of them in its `ItemList`**. The index was silently half the catalogue —
 * 3884 French entries where the markup holds 7765 — and cards that were simply
 * in the unpublished half looked like cards the site did not carry, which is
 * how three real cards got reported as missing.
 *
 * The tiles are the whole source now. The `ItemList` was kept for a while as a
 * supplement, on the theory that it named a card's *representative* image; then
 * it was measured, and on a full page all fifteen of its images are byte-equal
 * to a face the tile already carries, with no slug of its own. It added
 * nothing, so it is gone. Reading tiles costs no extra request and yields, per
 * card, the real page URL, the rarity-qualified code, the price with its
 * thirty-day move, and both face URLs — see `dbscardsTile`.
 */
import {
  dbscardsBareSlug,
  dbscardsPrintRef,
  parseDbscardsTiles,
  type DbscardsTile,
} from "./tile";

export { dbscardsPrintRef, dbscardsSlugToPrintRef } from "./tile";

/**
 * One card as their list renders it.
 *
 * A tile, and nothing else. `image` is only there to read the files crawled
 * before the tiles were parsed, where it was the sole URL an entry carried; new
 * crawls do not write it, because it merely repeated `imageFront`.
 */
export type DbscardsIndexEntry = DbscardsTile & {
  /**
   * @deprecated Legacy entries only. A Leader's is its `-back`, so it has to be
   * told apart by its filename suffix — where `imageFront` / `imageBack` name
   * the sides outright.
   */
  image?: string;
};

/**
 * Entries from one list page.
 *
 * Tolerant on purpose: a page that carries no tiles yields nothing rather than
 * throwing — the crawl walks hundreds of pages and one oddity must not lose
 * the rest.
 */
export function parseDbscardsListPage(html: string): DbscardsIndexEntry[] {
  return parseDbscardsTiles(html);
}

/**
 * The two Dragon Ball card games they run, on two hosts with the same software.
 *
 * Product hosts for the rest of the family (lorcards, pkmcards, opecards, …)
 * live in `sites.ts`. This table is the `/cards` index only: Masters on `www`,
 * Fusion World on `fw`. Markup is identical down to the tile classes.
 *
 * Only the locales they actually fill are listed. Measured 2026-08-15: both
 * sites answer 200 on *every* locale route, including Masters' Japanese list
 * and Fusion World's French one, and both of those render **zero tiles** —
 * their own navigation does not even link them. A route that exists is not a
 * catalogue, so registering them would buy nothing but a crawl of empty pages
 * and an index file full of nothing. They go in the day they hold cards.
 *
 * `/cards` alone is Masters' French list as well, but the named path says which
 * locale it is instead of relying on the site's default. Every locale then
 * reads the same way, which is the point.
 */
export type DbscardsSiteId = "masters" | "fusion";

export type DbscardsSite = {
  id: string;
  origin: string;
  /** Our locale id → their list path. Empty when the site is products-only. */
  lists: Readonly<Record<string, string>>;
};

export const DBSCARDS_SITES: Readonly<Record<DbscardsSiteId, DbscardsSite>> = {
  masters: {
    id: "masters",
    origin: "https://www.dbscards.fr",
    lists: {
      fr: "/cards/liste-cartes-francaises",
      en: "/cards/liste-cartes-anglaises",
    },
  },
  fusion: {
    id: "fusion",
    origin: "https://fw.dbscards.fr",
    lists: {
      en: "/cards/liste-cartes-anglaises",
      ja: "/cards/liste-cartes-japonaises",
    },
  },
};

export function dbscardsListPageUrl(
  page: number,
  lang = "fr",
  site: DbscardsSite = DBSCARDS_SITES.masters,
): string {
  const base = site.lists[lang.toLowerCase()];
  if (!base) {
    throw new Error(`dbscards: no ${site.id} list page for locale ${lang}`);
  }
  const suffix = page <= 1 ? "" : `/${page}`;
  return `${site.origin}${base}${suffix}`;
}

/** The front image of a Leader, whose list entry points at its awakened side. */
export function dbscardsFrontFromBack(image: string): string {
  return image.replace(/-back\.webp$/i, ".webp");
}

export function dbscardsIsBackImage(image: string): boolean {
  return /-back\.webp$/i.test(image);
}

/**
 * Real URLs by collector reference, read once from the crawled list.
 *
 * A card can appear several times — one entry per rarity — so the value is a
 * list and the caller narrows by rarity when it can. Missing the file is not
 * an error: the pass falls back to constructing URLs, which is what it did
 * before this index existed.
 */
export type DbscardsIndex = Map<string, DbscardsIndexEntry[]>;

export function buildDbscardsIndex(
  entries: readonly DbscardsIndexEntry[],
): DbscardsIndex {
  const index: DbscardsIndex = new Map();
  for (const entry of entries) {
    /*
      Recomputed rather than trusted: files crawled before the reference was
      taken from the printed code carry `null` for every English promo, and
      `ex2-01` where the catalogue says `ex02-01`. Deriving it here fixes those
      on load, so a 387-request crawl is not owed to a spelling fix.
    */
    const ref = dbscardsPrintRef(entry);
    if (!ref) continue;
    const bucket = index.get(ref);
    if (bucket) bucket.push(entry);
    else index.set(ref, [entry]);
  }
  return index;
}

/**
 * Every entry listed under one collector number, likeliest first.
 *
 * Rarity is the only thing telling `bt31-001-uc` from `bt31-001-slr`, and both
 * are real prints with different art. It is not always enough — the base card
 * and its promo reprint share a code — so the others follow: a caller that can
 * check the picture tries them in turn.
 */
export function listDbscardsEntries(
  index: DbscardsIndex,
  ref: string,
  rarityCode?: string | null,
): DbscardsIndexEntry[] {
  const bucket = index.get(ref.toLowerCase()) ?? [];
  const wanted = rarityCode?.trim().toLowerCase();
  if (!wanted) return [...bucket];
  const code = `${ref.toLowerCase()}-${wanted}`;
  /*
    The printed code first, the slug second — for the same reason the
    reference is taken from it: on EX02 the slug says `ex2-01-ex-…`, so
    matching it against `ex02-01-ex-` never fired and every rarity of the set
    collapsed onto whichever print happened to be first.
  */
  const bySku = bucket.filter((entry) => entry.sku?.toLowerCase() === code);
  const bySlug = bucket.filter((entry) =>
    dbscardsBareSlug(entry.slug).startsWith(`${code}-`),
  );
  return [...new Set([...bySku, ...bySlug, ...bucket])];
}

/**
 * The likeliest entry for one print. On an unknown rarity the first one is
 * returned rather than none: a face from the right card beats no face.
 */
export function lookupDbscardsEntry(
  index: DbscardsIndex,
  ref: string,
  rarityCode?: string | null,
): DbscardsIndexEntry | null {
  return listDbscardsEntries(index, ref, rarityCode)[0] ?? null;
}
