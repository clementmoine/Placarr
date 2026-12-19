import { type CheerioAPI, load } from "cheerio";
import { decodeHtmlEntities } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";
import {
  cardTypeFromCollectorNumber,
  createNarutoLedgerPrintTargets,
  narutoDiskCardId,
  parseNarutoCollector,
} from "../identity";
import type { NarutoPrintRow, NarutoTitleRow } from "../indexStore";
import { narutoLedgerTitleKey } from "../mergeLedgerTitles";
import { goatCdnOriginal } from "../sources/packshots";
import { parseEnCcgPrintedRef } from "./bandai";

// ─── parseGoatCatalogue ──────────────────────────────────────────────────────────
/**
 * Goat CrystalCommerce — the catalogue data behind the faces.
 *
 * We already take names and 350×490 scans from this shop. Each product also
 * carries a `data-name` on its add-to-cart form, and that string holds more
 * than a name:
 *
 *   `8 Trigram Divination Seal Spell Fomula - J-006 - Common - 1st Edition - Wavy Foil`
 *    └ nom ────────────────────────────────┘ └ ref ┘ └ rareté ┘ └ édition ──┘ └ finish ┘
 *
 * Three axes the catalogue does not hold for EN today:
 *   - **rareté** (3 062 des 4 437 tirages EN n'en ont aucune) ;
 *   - **édition** — 1st Edition vs Unlimited, deux tirages du même numéro ;
 *   - **finish** — Diamond Foil / Wavy Foil, qui sont des vernis distincts.
 *
 * The string is written by shop staff, so the parser reads it defensively:
 * the ref anchors everything, what precedes is the name, what follows is
 * classified by vocabulary rather than by position. A segment it cannot place
 * is kept in `extra` instead of being guessed at — `1st Edition on top left` is
 * a real printing quirk, not noise to drop.
 */

export type GoatCatalogueRow = {
  /** Printed ref as the shop writes it: `J-006`, `N-1646`, `M-US043`. */
  printedRef: string;
  name: string;
  rarity: string | null;
  edition: string | null;
  finish: string | null;
  /** Segments the vocabulary did not recognise, kept verbatim. */
  extra: string[];
  raw: string;
};
const goatCatalogue_REF_RE = /^((?:N|J|M|C|PR)-(?:US-?)?\d{1,4})$/i;
const goatCatalogue_RARITY = new Set([
  "common",
  "uncommon",
  "rare",
  "super rare",
  "ultra rare",
  "secret rare",
  "promo",
  "starter deck",
  "fixed",
]);
const EDITION = new Set(["1st edition", "unlimited edition", "unlimited"]);
/** Finishes the shop names — distinct varnishes, not a rarity. */
const FINISH = new Set([
  "foil",
  "diamond foil",
  "wavy foil",
  "holo",
  "holo foil",
]);
/**
 * Shop staff type the same value several ways — `PROMO` / `Promo`, `COMMON` /
 * `Common`, `Unlimited` / `Unlimited Edition`, `FOIL` / `Foil`. Same fact, so
 * it must land under one label; the shop's wording is kept, only its typing is
 * settled.
 */

export function normalizeGoatValue(value: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const key = trimmed.toLowerCase();
  const canon: Record<string, string> = {
    common: "Common",
    uncommon: "Uncommon",
    rare: "Rare",
    "super rare": "Super Rare",
    "ultra rare": "Ultra Rare",
    "secret rare": "Secret Rare",
    promo: "Promo",
    "starter deck": "Starter Deck",
    fixed: "Fixed",
    "1st edition": "1st Edition",
    unlimited: "Unlimited Edition",
    "unlimited edition": "Unlimited Edition",
    foil: "Foil",
    "diamond foil": "Diamond Foil",
    "wavy foil": "Wavy Foil",
    holo: "Holo",
    "holo foil": "Holo Foil",
  };
  return canon[key] ?? trimmed;
}

export function parseGoatProductName(raw: string): GoatCatalogueRow | null {
  const text = decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
  const parts = text.split(" - ").map((p) => p.trim());
  const refAt = parts.findIndex((p) => goatCatalogue_REF_RE.test(p));
  if (refAt <= 0) return null;

  const row: GoatCatalogueRow = {
    printedRef: parts[refAt]!.toUpperCase(),
    name: parts.slice(0, refAt).join(" - "),
    rarity: null,
    edition: null,
    finish: null,
    extra: [],
    raw: text,
  };
  for (const part of parts.slice(refAt + 1)) {
    const key = part.toLowerCase();
    if (!row.rarity && goatCatalogue_RARITY.has(key)) row.rarity = part;
    else if (!row.edition && EDITION.has(key)) row.edition = part;
    else if (!row.finish && FINISH.has(key)) row.finish = part;
    else row.extra.push(part);
  }
  row.rarity = normalizeGoatValue(row.rarity);
  row.edition = normalizeGoatValue(row.edition);
  row.finish = normalizeGoatValue(row.finish);
  return row;
}
/**
 * Every product the page lists, by its full name
 * (`name - ref - rarity - edition - finish`). The add-to-cart form carries it
 * only while the product is in stock; the product tile's `h4.name` carries it
 * always, so an out-of-stock printing is still read.
 */

export function parseGoatCataloguePage(
  html: string | CheerioAPI,
): GoatCatalogueRow[] {
  const $ = typeof html === "string" ? load(html) : html;
  const seen = new Set<string>();
  const rows: GoatCatalogueRow[] = [];
  const names = [
    ...$("li.product h4.name").map((_, node) => elementLine($(node)) ?? ""),
    ...$("[data-name]").map((_, node) => $(node).attr("data-name") ?? ""),
  ];
  for (const name of names) {
    const raw = name.replace(/\s+/g, " ").trim();
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    const row = parseGoatProductName(raw);
    if (row) rows.push(row);
  }
  return rows;
}
// ─── parseGoatEnCcg ──────────────────────────────────────────────────────────
/**
 * Goat CrystalCommerce singles for Bandai USA CCG.
 * Titles as the shop printed them. Faces are the 350×490 CDN JPEG the shop
 * actually serves (same pixels as Storm 3 stop2shop) — drop `/medium/`.
 */

export type GoatEnCcgVariant = {
  edition: string | null;
  finish: string | null;
  /** Segments the shop wrote that no vocabulary covers (`1st Edition on top left`). */
  extra?: string[];
};

export type GoatEnCcgCard = {
  number: string;
  cardType: "n" | "j" | "m" | "c";
  name: string;
  setCode: string;
  faceUrl?: string | null;
  /** Common / Uncommon / Rare / Starter Deck… — the shop's own word. */
  rarity?: string | null;
  /**
   * One entry per product the shop sells for this number: 1st vs Unlimited
   * edition, plain vs Diamond Foil vs Wavy Foil. Same card, different printings
   * — the catalogue had no record of either axis before.
   */
  variants?: GoatEnCcgVariant[];
};
function sameVariant(a: GoatEnCcgVariant, b: GoatEnCcgVariant): boolean {
  return (
    a.edition === b.edition &&
    a.finish === b.finish &&
    (a.extra ?? []).join("|") === (b.extra ?? []).join("|")
  );
}
const ALT_RE = /^([^<]{1,80}?)\s*-\s*([NJMC])-(\d{1,4})\s*-/i;
/**
 * Adds a card to the by-number map, or completes the one already there: face
 * and rarity when missing, and every variant not held yet. A card the shop
 * lists on two pages keeps what both pages say.
 */

export function rememberGoatEnCcgCard(
  byNumber: Map<string, GoatEnCcgCard>,
  row: GoatEnCcgCard,
): void {
  const prev = byNumber.get(row.number);
  if (!prev) {
    byNumber.set(row.number, row);
    return;
  }
  if (!prev.faceUrl && row.faceUrl) prev.faceUrl = row.faceUrl;
  if (!prev.rarity && row.rarity) prev.rarity = row.rarity;
  for (const variant of row.variants ?? []) {
    prev.variants ??= [];
    if (!prev.variants.some((held) => sameVariant(held, variant))) {
      prev.variants.push(variant);
    }
  }
}
function cardFromTitle(
  name: string,
  type: string,
  digits: string,
  setCode: string,
  faceUrl?: string,
): GoatEnCcgCard | null {
  const trimmed = name.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.includes("<") || /^(img|src|alt)$/i.test(trimmed)) {
    return null;
  }
  const printed = parseEnCcgPrintedRef(`${type}-${digits}`);
  if (!printed?.number || printed.usExclusive) return null;
  if (
    printed.cardType !== "n" &&
    printed.cardType !== "j" &&
    printed.cardType !== "m" &&
    printed.cardType !== "c"
  ) {
    return null;
  }
  return {
    number: printed.number,
    cardType: printed.cardType,
    name: trimmed,
    setCode,
    ...(faceUrl ? { faceUrl } : {}),
  };
}

export function parseGoatEnCcgListing(
  html: string,
  setCode: string,
): GoatEnCcgCard[] {
  const $ = load(html);
  const byNumber = new Map<string, GoatEnCcgCard>();
  // Product names as the shop prints them, on its links and tile headings.
  for (const node of $("a, h4").toArray()) {
    const title = ALT_RE.exec(elementLine($(node)) ?? "");
    if (!title) continue;
    const row = cardFromTitle(title[1]!, title[2]!, title[3]!, setCode);
    if (row) rememberGoatEnCcgCard(byNumber, row);
  }
  for (const img of $(
    'img[src^="https://crystalcommerce-assets"][alt]',
  ).toArray()) {
    const src = $(img).attr("src")!;
    const title = ALT_RE.exec($(img).attr("alt") ?? "");
    if (!title) continue;
    const row = cardFromTitle(
      title[1]!,
      title[2]!,
      title[3]!,
      setCode,
      goatCdnOriginal(src),
    );
    if (row) rememberGoatEnCcgCard(byNumber, row);
  }
  /*
The add-to-cart forms carry `name - ref - rarity - edition - finish`, which
is strictly richer than the link titles read above. Same numbers, extra
columns — merged onto whatever the title pass already found.
*/
  for (const product of parseGoatCataloguePage($)) {
    const ref = /^([NJMC])-(?:US-?)?(\d{1,4})$/i.exec(product.printedRef);
    if (!ref) continue;
    const row = cardFromTitle(product.name, ref[1]!, ref[2]!, setCode);
    if (!row) continue;
    row.rarity = product.rarity;
    row.variants = [
      {
        edition: product.edition,
        finish: product.finish,
        ...(product.extra.length ? { extra: product.extra } : {}),
      },
    ];
    rememberGoatEnCcgCard(byNumber, row);
  }
  return [...byNumber.values()].sort((a, b) =>
    a.number.localeCompare(b.number),
  );
}

export function mergeGoatEnCcgCardsIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  cards: readonly GoatEnCcgCard[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  addedPrints: string[];
  titled: string[];
  /** Prints that gained a rarity from the shop — EN had none anywhere else. */
  rarityFilled: string[];
} {
  const prints = [...input.prints];
  const targets = createNarutoLedgerPrintTargets(prints);
  const titles = input.titles.map((title) => ({ ...title }));
  /*
Indexed once, not searched per card: the shop ledger carries 3 348 rows and
a linear `find` inside the loop turned this merge quadratic — it timed the
suite out at 15 s before this map existed.
*/
  const titleByKey = new Map<string, NarutoTitleRow>();
  for (const t of titles) {
    titleByKey.set(narutoLedgerTitleKey(t.printKey, t.lang), t);
  }
  const addedPrints: string[] = [];
  const titled: string[] = [];
  const rarityFilled: string[] = [];

  for (const row of input.cards) {
    const target = targets.resolve(row.number, row.setCode);
    if (!target) continue;
    const printKey = target.printKey;
    const diskId = narutoDiskCardId(row.number) ?? row.number;
    const parsed = parseNarutoCollector(row.number);
    if (!target.exists) {
      const print: NarutoPrintRow = {
        printKey,
        setCode: row.setCode,
        number: diskId,
        cardType: cardTypeFromCollectorNumber(diskId),
        family: parsed?.family ?? null,
      };
      prints.push(print);
      targets.add(print);
      addedPrints.push(printKey);
    }
    const titleKey = `${printKey}\0en`;
    const held = titleByKey.get(titleKey);
    if (held) {
      /*
The name was already known — but the rarity may not be. The shop is the
only EN source that states it, so fill the hole instead of skipping the
row whole.
*/
      if (row.rarity) {
        if (!held.rarity) {
          held.rarity = normalizeGoatValue(row.rarity);
          rarityFilled.push(printKey);
        }
      }
      continue;
    }
    const name = row.name.trim();
    if (!name) continue;
    titles.push({
      printKey,
      lang: "en",
      fullName: name,
      ...(row.rarity ? { rarity: normalizeGoatValue(row.rarity) } : {}),
    });
    if (row.rarity) rarityFilled.push(printKey);
    titleByKey.set(titleKey, titles[titles.length - 1]!);
    titled.push(printKey);
  }

  prints.sort((a, b) => a.printKey.localeCompare(b.printKey));
  addedPrints.sort((a, b) => a.localeCompare(b));
  titled.sort((a, b) => a.localeCompare(b));
  rarityFilled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, addedPrints, titled, rarityFilled };
}
