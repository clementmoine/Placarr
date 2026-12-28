import { existsSync } from "node:fs";

import { load } from "cheerio";

import { httpGet } from "@/lib/http/httpClient";

import { dbhSyncedSourcePath } from "../pack";
import { parseDbhPrinted } from "../printKey";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const ORIGIN = "https://www.carddass.com";

export type DbhCard = {
  printed: string;
  set: string;
  number: string;
  nameJa: string;
  rarity?: string;
  categoryId: string;
  categoryLabel: string;
  faceUrl: string;
  /** Page de la série (absente des relevés d'avant la Super DBH). */
  pageUrl?: string;
};

async function fetchHtml(url: string): Promise<string> {
  const res = await httpGet<string>(url, {
    headers: {
      "User-Agent": SAFARI_USER_AGENT,
      Accept: "text/html",
      "Accept-Language": "ja,en;q=0.8",
    },
    responseType: "text",
    timeout: 45_000,
    validateStatus: (s) => s === 200,
  });
  return typeof res.data === "string" ? res.data : "";
}

/** Une liste officielle : la page qui porte le menu des séries et les cartes. */
type DbhCardlist = { url: string };

/**
 * Les deux listes de carddass.com, de l'ancienne à la récente. Celle de la
 * Super DBH reprend dans son menu les séries de la première : une série déjà
 * vue garde la page de sa propre liste.
 */
const DBH_CARDLISTS: readonly DbhCardlist[] = [
  { url: `${ORIGIN}/dbh/cardlist/index.php` },
  { url: `${ORIGIN}/dbh/sdbh_mm/cardlist/index.php` },
];

export type DbhCategory = { id: string; label: string };

/** Page d'une série : lien profond cité pour chacune de ses cartes. */
export function dbhCategoryUrl(listUrl: string, categoryId: string): string {
  return `${listUrl}?search=true&category=${categoryId}`;
}

/** Séries du menu déroulant ; le titre du groupe lève l'ambiguïté (« 1弾 »). */
export function parseDbhCategories(html: string): DbhCategory[] {
  const $ = load(html);
  const out: DbhCategory[] = [];
  const seen = new Set<string>();
  for (const element of $("select option").toArray()) {
    const option = $(element);
    const id = option.attr("value")?.trim() ?? "";
    const name = option.text().trim();
    if (!/^\d{6}$/.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    const group = option
      .closest("optgroup")
      .attr("label")
      ?.replace(/^―/, "")
      .trim();
    out.push({ id, label: group ? `${group} ${name}` : name });
  }
  return out;
}

/** `../images/…/BM11-ASEC_P.png` → `BM11-ASEC P`. */
function printedFromFaceFile(faceUrl: string): string {
  const file = decodeURIComponent(faceUrl.split("/").pop() ?? "");
  return file.replace(/\.[^.]+$/, "").replace(/_/g, " ");
}

/**
 * Cartes d'une page de série, dans les deux gabarits du site :
 * - DBH : `div.card` → `ul.prof > li` (code, nom), `.rare` ;
 * - Super DBH : `li.cardCol` → `.cardNumber`, `.cardName`, `.rareCol dd`.
 */
export function parseDbhCategoryCards(
  html: string,
  category: DbhCategory,
  pageUrl: string,
): DbhCard[] {
  const $ = load(html);
  const cards: DbhCard[] = [];
  const seen = new Set<string>();
  for (const element of $("div.card, li.cardCol").toArray()) {
    const card = $(element);
    const src = card.find('img[src*="dummys/"]').first().attr("src");
    const prof = card.find("ul.prof > li");
    const printedRaw = (
      prof.length ? prof.eq(0) : card.find(".cardNumber").first()
    ).text();
    // Une carte duo (« 孫悟空 » et « ベジータ ») porte deux noms.
    const names = (prof.length ? prof.eq(1) : card.find(".cardName"))
      .toArray()
      .map((name) => $(name).text().trim())
      .filter(Boolean);
    const nameJa = [...new Set(names)].join(" / ");
    if (!src || !nameJa) continue;
    const faceUrl = new URL(src, pageUrl).href;
    let parsed = parseDbhPrinted(printedRaw);
    // Même code imprimé deux fois sur la page : la version parallèle n'est
    // distinguée que par le nom de son image.
    if (parsed && seen.has(parsed.printed)) {
      parsed = parseDbhPrinted(printedFromFaceFile(faceUrl));
    }
    if (!parsed || seen.has(parsed.printed)) continue;
    seen.add(parsed.printed);
    const rarity = card.find(".rare, .rareCol dd").first().text().trim();
    cards.push({
      printed: parsed.printed,
      set: parsed.set,
      number: parsed.number,
      nameJa,
      rarity: rarity || undefined,
      categoryId: category.id,
      categoryLabel: category.label,
      faceUrl,
      pageUrl,
    });
  }
  return cards;
}

/**
 * Relevé d'une passe : une série qui n'a pas répondu garde ses cartes du
 * relevé précédent au lieu de disparaître.
 */
export function mergeDbhLedger(
  scraped: readonly DbhCard[],
  previous: readonly DbhCard[],
  missedCategoryIds: ReadonlySet<string>,
): DbhCard[] {
  const byPrinted = new Map<string, DbhCard>();
  const kept = previous.filter((c) => missedCategoryIds.has(c.categoryId));
  for (const card of [...scraped, ...kept]) {
    if (!byPrinted.has(card.printed)) byPrinted.set(card.printed, card);
  }
  return [...byPrinted.values()].sort((a, b) =>
    a.printed.localeCompare(b.printed),
  );
}

export function readDbhLedger(): DbhCard[] {
  const ledgerPath = dbhSyncedSourcePath("carddass-dbh.json");
  if (!existsSync(ledgerPath)) return [];
  return readJsonFile<{ cards?: DbhCard[] }>(ledgerPath).cards ?? [];
}

export async function scrapeDbhCardlists(
  opts: { delayMs?: number; maxCategories?: number } = {},
): Promise<{ cards: DbhCard[]; outPath: string; categories: number }> {
  const delayMs = opts.delayMs ?? 400;
  const known = new Set<string>();
  let categories: Array<DbhCategory & { pageUrl: string }> = [];
  for (const list of DBH_CARDLISTS) {
    for (const category of parseDbhCategories(await fetchHtml(list.url))) {
      if (known.has(category.id)) continue;
      known.add(category.id);
      categories.push({
        ...category,
        pageUrl: dbhCategoryUrl(list.url, category.id),
      });
    }
  }
  if (opts.maxCategories && opts.maxCategories > 0) {
    categories = categories.slice(0, opts.maxCategories);
  }

  const scraped: DbhCard[] = [];
  const answered = new Set<string>();
  for (const category of categories) {
    try {
      const html = await fetchHtml(category.pageUrl);
      const cards = parseDbhCategoryCards(html, category, category.pageUrl);
      if (cards.length) answered.add(category.id);
      scraped.push(...cards);
      rawLog.info(
        `── DBH ${category.label} (${category.id}) — ${cards.length} cartes`,
      );
    } catch (err) {
      rawLog.warn(
        `── DBH category ${category.id} failed:`,
        err instanceof Error ? err.message : err,
      );
    }
    await sleep(delayMs);
  }

  const previous = readDbhLedger();
  const missed = new Set(
    previous.map((c) => c.categoryId).filter((id) => !answered.has(id)),
  );
  const cards = mergeDbhLedger(scraped, previous, missed);
  const outPath = dbhSyncedSourcePath("carddass-dbh.json");
  writeJsonFile(outPath, {
    source: "carddass.com/dbh",
    lang: "ja",
    observed: new Date().toISOString().slice(0, 10),
    url: DBH_CARDLISTS.map((list) => list.url),
    categories: categories.length,
    cards,
  });
  return { cards, outPath, categories: categories.length };
}
