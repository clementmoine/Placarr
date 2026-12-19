import {
  dbsFwPrintKey,
  formatDbsFwCollectorNumber,
  normalizeDbsFwParallel,
  parseDbsFwCollectorNumber,
} from "../identity";
import { load, type CheerioAPI } from "cheerio";

import { escapeRegExp } from "@/lib/text/regex";
import { htmlToLine as stripHtml } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";

export const DBS_FW_CARDLIST_ORIGIN = "https://www.dbs-cardgame.com";

/**
 * Every locale Bandai publishes this game in.
 *
 * Five of them, not one — the pack shipped reading `/fw/en/` alone and calling
 * that the catalogue. The Japanese path is `/fw/jp/`, which is worth writing
 * down: probing `/fw/ja/` returns 404 and reads as "Bandai publishes no
 * Japanese", which is how this stayed English-only.
 *
 * Category ids differ per locale, so each list is discovered from its own
 * index page rather than reusing another's.
 *
 * `lang` is our id and it names the **printing**, not the script of the text —
 * the same rule Masters follows. Four of these paths describe one printing, the
 * Japanese one, so all four file under `ja`; only the names differ, 孫悟天 at
 * `/fw/jp/`, 克林 at `/fw/asia-tc/`, and "Son Goten" at `/fw/asia-en/`.
 *
 * That is why `asia-en` is the default rather than `jp`: same cards, same
 * images, readable in Roman script. Running two of them writes the same rows
 * twice, last one winning — pick one.
 */
export const DBS_FW_CARDLIST_LOCALES = {
  en: { lang: "en", path: "/fw/en/cardlist/" },
  "asia-en": { lang: "ja", path: "/fw/asia-en/cardlist/" },
  jp: { lang: "ja", path: "/fw/jp/cardlist/" },
  "asia-tc": { lang: "ja", path: "/fw/asia-tc/cardlist/" },
  "asia-th": { lang: "ja", path: "/fw/asia-th/cardlist/" },
} as const;

export type DbsFwLocaleId = keyof typeof DBS_FW_CARDLIST_LOCALES;

/**
 * What a run reads unless told otherwise: the two Roman-script catalogues.
 *
 * `en` is the English printing, `asia-en` the Japanese one named in English.
 * Between them every Fusion World card is listed once, readably. The CJK and
 * Thai locales stay reachable through `--locales` for the day a script other
 * than Latin is wanted.
 */
export const DBS_FW_DEFAULT_LOCALES = ["en", "asia-en"] as const;

export function dbsFwCardlistUrls(locale: DbsFwLocaleId = "en"): {
  lang: string;
  index: string;
  base: string;
} {
  const { lang, path } = DBS_FW_CARDLIST_LOCALES[locale];
  const index = `${DBS_FW_CARDLIST_ORIGIN}${path}`;
  return { lang, index, base: index };
}

export const DBS_FW_INDEX_URL = dbsFwCardlistUrls("en").index;

const SEARCH_BASE = DBS_FW_INDEX_URL;

export type DbsFwSeriesOption = {
  categoryId: string;
  label: string;
};

export type DbsFwParsedCard = {
  cardNumber: string;
  setCode: string;
  number: string;
  grouping: string | null;
  printKey: string;
  name: string;
  setName: string | null;
  imageUrl: string | null;
  sourceUrl: string;
};

export function resolveFwCardlistUrl(
  src: string | null | undefined,
  base = SEARCH_BASE,
): string | null {
  const trimmed = src?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed, base).href;
  } catch {
    return null;
  }
}

/** `FS09-01 Shallot` → `Shallot` (the attribute is already decoded). */
function nameFromAlt(alt: string, cardNumber: string): string {
  const stripped = alt.replace(/\s+/g, " ").trim();
  const prefix = new RegExp(`^${escapeRegExp(cardNumber)}\\s+`, "i");
  return stripped.replace(prefix, "").trim() || stripped;
}

const WEBP = /\.webp$/i;

function parseCardItem(
  item: ReturnType<CheerioAPI>,
  setName: string | null,
): DbsFwParsedCard | null {
  const detail = item
    .find('[data-src^="detail.php?"]')
    .first()
    .attr("data-src")
    ?.slice("detail.php?".length);
  if (!detail) return null;
  const params = new URLSearchParams(detail);
  const cardNo = params.get("card_no")?.trim();
  if (!cardNo) return null;
  const parallel = normalizeDbsFwParallel(params.get("p"));
  const parsed = parseDbsFwCollectorNumber(cardNo);
  const printKey = dbsFwPrintKey(cardNo, parallel);
  if (!parsed || !printKey) return null;

  // `src` is the lazy-loading placeholder; the face is in `data-src`.
  const images = item.find("img").toArray();
  const webp = (attr: "data-src" | "src") =>
    images
      .map((img) => item.find(img).attr(attr)?.trim())
      .find((url): url is string => Boolean(url && WEBP.test(url)));
  const image = webp("data-src") ?? webp("src");
  const alt = item.find("[alt]").first().attr("alt");
  const name = alt != null ? nameFromAlt(alt, cardNo) : cardNo;

  return {
    cardNumber: formatDbsFwCollectorNumber(
      parsed.set,
      parsed.number,
      parallel ?? parsed.grouping,
    ),
    setCode: parsed.set,
    number: parsed.number,
    grouping: parallel ?? parsed.grouping,
    printKey,
    name,
    setName,
    imageUrl: resolveFwCardlistUrl(image),
    sourceUrl: `${DBS_FW_INDEX_URL}?search=true`,
  };
}

export function parseDbsFwCardlistHtml(
  html: string,
  setName?: string | null,
): DbsFwParsedCard[] {
  const $ = load(html);
  const cards: DbsFwParsedCard[] = [];
  const seen = new Set<string>();
  for (const item of $("li.cardItem").toArray()) {
    const card = parseCardItem($(item), setName ?? null);
    if (!card || seen.has(card.printKey)) continue;
    seen.add(card.printKey);
    cards.push(card);
  }
  return cards;
}

/** Category chips: `<a data-val="583301">STORY BOOSTER 01 [ST01]</a>`. */
export function parseDbsFwSeriesOptions(html: string): DbsFwSeriesOption[] {
  const $ = load(html);
  const options: DbsFwSeriesOption[] = [];
  const seen = new Set<string>();
  for (const chip of $('a[href="javascript:void(0);"][data-val]').toArray()) {
    const categoryId = $(chip).attr("data-val")?.trim() ?? "";
    if (!/^\d+$/.test(categoryId)) continue;
    const label = elementLine($(chip));
    if (!label || seen.has(categoryId)) continue;
    seen.add(categoryId);
    options.push({ categoryId, label });
  }
  return options;
}

export function dbsFwSeriesSearchUrl(
  categoryId: string,
  locale: DbsFwLocaleId = "en",
): string {
  const params = new URLSearchParams({
    search: "true",
    "category[0]": categoryId,
  });
  return `${dbsFwCardlistUrls(locale).index}?${params.toString()}`;
}

export { stripHtml };
