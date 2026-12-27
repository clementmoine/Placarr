import {
  dbsPrintKey,
  formatDbsCollectorNumber,
  parseDbsCollectorNumber,
} from "../identity";
import { load, type CheerioAPI } from "cheerio";

import { elementLine } from "@/providers/shared/jsonLdHtml";

export const DBS_CG_CARDLIST_ORIGIN = "https://www.dbs-cardgame.com";

export const DBS_CG_CARDLIST_LOCALES = {
  fr: { lang: "fr", path: "/europe-fr/cartes/" },
  en: { lang: "en", path: "/us-en/cardlist/" },
} as const;

export type DbsCardlistLocaleId = keyof typeof DBS_CG_CARDLIST_LOCALES;

export type DbsCardlistUrls = {
  lang: DbsCardlistLocaleId;
  index: string;
  search: string;
  base: string;
};

export function dbsCgCardlistUrls(
  locale: DbsCardlistLocaleId = "fr",
): DbsCardlistUrls {
  const { lang, path } = DBS_CG_CARDLIST_LOCALES[locale];
  const index = `${DBS_CG_CARDLIST_ORIGIN}${path}`;
  return {
    lang,
    index,
    search: `${index}index.php?search=true`,
    base: index,
  };
}

export type DbsSeriesOption = {
  categoryId: string;
  label: string;
};

export type DbsParsedCard = {
  /** As printed: `BT1-001` or `BT1-011_SPR`. */
  cardNumber: string;
  setCode: string;
  number: string;
  grouping: string | null;
  printKey: string;
  lang: DbsCardlistLocaleId;
  name: string;
  awakenedName: string | null;
  setName: string | null;
  rarity: string | null;
  cardType: string | null;
  color: string | null;
  character: string | null;
  power: string | null;
  imageUrl: string | null;
  backImageUrl: string | null;
  sourceUrl: string;
  /** Ce qui relie la carte à d'autres ; absent hors du cardlist Bandai. */
  relations?: DbsCardlistRelations;
};

/** Les deux faces réunies : un Leader peut changer de traits au verso. */
export type DbsCardlistRelations = {
  characters: string[];
  traits: string[];
  eras: string[];
  /** Noms cités par le texte, avec leurs signes : `<Frost>`, `{Spirit}`. */
  cited: string[];
};

export function resolveCardlistUrl(
  src: string | null | undefined,
  base = dbsCgCardlistUrls("fr").base,
): string | null {
  const trimmed = src?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed, base).href;
  } catch {
    return null;
  }
}

type Nodes = ReturnType<CheerioAPI>;

function dlDd(face: Nodes, className: string): string | null {
  return elementLine(face.find(`dl.${className} dd`).first()) || null;
}

/** `Saiyan/Universe 7` → deux traits ; `-` = aucun. */
function slashList(value: string | null): string[] {
  return (value ?? "")
    .split("/")
    .map((entry) => entry.trim())
    .filter((entry) => entry && entry !== "-");
}

function parseRelations(faces: readonly Nodes[]): DbsCardlistRelations {
  const union = (read: (face: Nodes) => string[]) => [
    ...new Set(faces.flatMap(read)),
  ];
  return {
    characters: union((face) => slashList(dlDd(face, "characterCol"))),
    traits: union((face) => slashList(dlDd(face, "specialTraitCol"))),
    eras: union((face) => slashList(dlDd(face, "eraCol"))),
    cited: union((face) =>
      dbsCitedNames(face.find("dl.skillCol dd").first().text()),
    ),
  };
}

/** `<Personnage>` et `{Carte}` d'un texte Masters, signes compris. */
export function dbsCitedNames(text: string): string[] {
  return [
    ...new Set(
      [...text.matchAll(/<[^<>\n]{2,60}>|\{[^{}\n]{2,90}\}/g)].map((match) =>
        match[0].replace(/\s+/g, " "),
      ),
    ),
  ];
}

/** One side of a card: its own `dl.cardListCol` (front or `.cardBack`). */
function parseFace(
  face: Nodes,
  base: string,
): {
  cardNumber: string | null;
  name: string | null;
  imageUrl: string | null;
  setName: string | null;
  rarity: string | null;
  cardType: string | null;
  color: string | null;
  character: string | null;
  power: string | null;
} {
  return {
    cardNumber: elementLine(face.find("dt.cardNumber").first()) || null,
    name: elementLine(face.find("dd.cardName").first()) || null,
    imageUrl: resolveCardlistUrl(
      face.find("div.cardimg img[src]").first().attr("src"),
      base,
    ),
    setName: dlDd(face, "seriesCol"),
    rarity: dlDd(face, "rarityCol"),
    cardType: dlDd(face, "typeCol"),
    color: dlDd(face, "colorCol"),
    character: dlDd(face, "characterCol"),
    power: dlDd(face, "powerCol"),
  };
}

function parseListItem(
  front: Nodes,
  back: Nodes | null,
  locale: DbsCardlistLocaleId,
): DbsParsedCard | null {
  const urls = dbsCgCardlistUrls(locale);
  const frontFace = parseFace(front, urls.base);
  if (!frontFace.cardNumber || !frontFace.name) return null;
  const parsed = parseDbsCollectorNumber(frontFace.cardNumber);
  const printKey = dbsPrintKey(frontFace.cardNumber);
  if (!parsed || !printKey) return null;

  const backFace = back ? parseFace(back, urls.base) : null;
  const awakened =
    backFace?.name && backFace.name !== frontFace.name ? backFace.name : null;

  return {
    cardNumber: formatDbsCollectorNumber(
      parsed.set,
      parsed.number,
      parsed.grouping,
    ),
    setCode: parsed.set,
    number: parsed.number,
    grouping: parsed.grouping,
    printKey,
    lang: locale,
    name: frontFace.name,
    awakenedName: awakened,
    setName: frontFace.setName,
    rarity: frontFace.rarity,
    cardType: frontFace.cardType,
    color: frontFace.color,
    character: frontFace.character,
    power: frontFace.power,
    imageUrl: frontFace.imageUrl,
    backImageUrl: backFace?.imageUrl ?? null,
    sourceUrl: urls.search,
    relations: parseRelations(back ? [front, back] : [front]),
  };
}

/** Page publique d'une série : tous ses tirages, ouvrable telle quelle. */
export function dbsCgSeriesUrl(
  locale: DbsCardlistLocaleId,
  categoryId: string,
): string {
  return `${dbsCgCardlistUrls(locale).index}?search=true&category=${categoryId}`;
}

/**
 * Every print in a cardlist result page. A card is the `dl` holding a
 * `dt.cardNumber` outside any `.cardBack`; its back (a Leader's awakened side)
 * is the `.cardBack` of the same `<li>`. Duplicates collapse by printKey.
 */
export function parseDbsCardlistHtml(
  html: string,
  locale: DbsCardlistLocaleId = "fr",
): DbsParsedCard[] {
  const $ = load(html);
  const cards: DbsParsedCard[] = [];
  const seen = new Set<string>();
  for (const number of $("dt.cardNumber").toArray()) {
    if ($(number).closest(".cardBack").length > 0) continue;
    const front = $(number).closest("dl");
    const back = $(number).closest("li").find(".cardBack").first();
    const card = parseListItem(front, back.length ? back : null, locale);
    if (!card || seen.has(card.printKey)) continue;
    seen.add(card.printKey);
    cards.push(card);
  }
  return cards;
}

/** Series `<select name="category_exp">` — numeric Bandai category ids only. */
export function parseDbsSeriesOptions(html: string): DbsSeriesOption[] {
  const $ = load(html);
  const options: DbsSeriesOption[] = [];
  for (const option of $('select[name="category_exp"]')
    .first()
    .find("option[value]")
    .toArray()) {
    const categoryId = $(option).attr("value")?.trim() ?? "";
    if (!/^\d+$/.test(categoryId)) continue;
    const label = elementLine($(option));
    if (!label) continue;
    options.push({ categoryId, label });
  }
  return options;
}
