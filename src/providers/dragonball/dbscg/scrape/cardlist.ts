/**
 * Scrape Bandai FR + EN cardlists → `data/dragonball/cg/catalog.sqlite`.
 *
 * Category ids differ per locale — each list is fetched on its own and
 * merged on printKey. Titles and SAMPLE URLs stay per language. Local
 * faces come from the Deckplanet dump (`fetchFaces`), not this scrape.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

import { httpGet, httpPost } from "@/lib/http/httpClient";
import { retry } from "@/lib/http/retry";
import { dataPackPath } from "@/providers/shared/catalogCorpus";

import {
  dbsCgCardlistUrls,
  parseDbsCardlistHtml,
  parseDbsSeriesOptions,
  type DbsCardlistLocaleId,
  type DbsParsedCard,
} from "../parse/cardlist";
import {
  cardlistSeries,
  saveCardlistSeries,
  type DbsCardlistSeries,
} from "../harvest/cardlistSeries";
import {
  loadDbscardsIndex,
  loadDbscardsTokenCards,
} from "./mergeDbscardsTokens";
import { dbsPrintKey } from "../identity";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";
import {
  DBS_CG_PACK_ID,
  loadDbsCgIndex,
  writeDbsCgIndex,
  type DbsAssetRow,
  type DbsPrintRow,
  type DbsTitleRow,
} from "../indexStore";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();
const SEARCH_TIMEOUT_MS = 45_000;
const DEFAULT_DELAY_MS = 350;
const DEFAULT_LANGS: readonly DbsCardlistLocaleId[] = ["fr", "en"];

export type ScrapeDbsCgOptions = {
  force?: boolean;
  /** First N series only, per locale (debug). */
  limit?: number;
  delayMs?: number;
  /** Locales to scrape. Default FR then EN. */
  langs?: readonly DbsCardlistLocaleId[];
  /** Skip HTTP; rewrite sqlite from nothing is a no-op unless cards are passed. */
  indexOnly?: boolean;
};

function localeHeaders(locale: DbsCardlistLocaleId): Record<string, string> {
  const acceptLanguage =
    locale === "en" ? "en-US,en;q=0.9" : "fr-FR,fr;q=0.9,en;q=0.8";
  return {
    "User-Agent": CHROME_USER_AGENT,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": acceptLanguage,
  };
}

/**
 * Collapse locale batches onto one print row; keep every language's title
 * and SAMPLE URL. First locale to mention a print owns `sourceUrl`.
 */
export function rowsFromCards(cards: readonly DbsParsedCard[]): {
  prints: DbsPrintRow[];
  titles: DbsTitleRow[];
  assets: DbsAssetRow[];
} {
  const prints: DbsPrintRow[] = [];
  const titles: DbsTitleRow[] = [];
  const assets: DbsAssetRow[] = [];
  const seenPrint = new Set<string>();
  const seenTitle = new Set<string>();
  const seenAsset = new Set<string>();
  for (const card of cards) {
    const lang = card.lang || "fr";
    if (!seenPrint.has(card.printKey)) {
      seenPrint.add(card.printKey);
      prints.push({
        printKey: card.printKey,
        setCode: card.setCode,
        number: card.number,
        grouping: card.grouping,
        cardType: card.cardType,
        sourceUrl: card.sourceUrl,
      });
    }
    const titleKey = `${card.printKey}:${lang}`;
    if (!seenTitle.has(titleKey)) {
      seenTitle.add(titleKey);
      titles.push({
        printKey: card.printKey,
        lang,
        fullName: card.name,
        rarity: card.rarity,
        setName: card.setName,
        color: card.color,
        character: card.character,
        power: card.power,
        awakenedName: card.awakenedName,
      });
    }
    const assetKey = `${card.printKey}:${lang}`;
    if (!seenAsset.has(assetKey)) {
      seenAsset.add(assetKey);
      assets.push({
        printKey: card.printKey,
        lang,
        imageUrl: card.imageUrl,
        backUrl: card.backImageUrl,
      });
    }
  }
  return { prints, titles, assets };
}

async function fetchIndexHtml(locale: DbsCardlistLocaleId): Promise<string> {
  const urls = dbsCgCardlistUrls(locale);
  // Bandai drops keep-alive mid-scrape (ECONNRESET / socket hang up) — same
  // as Fusion World. Three attempts beat aborting FR after ~15 series.
  return retry(
    async () => {
      const response = await httpGet<string>(urls.index, {
        headers: localeHeaders(locale),
        timeout: SEARCH_TIMEOUT_MS,
        responseType: "text",
      });
      return typeof response.data === "string"
        ? response.data
        : String(response.data);
    },
    3,
    800,
  );
}

async function fetchSeriesHtml(
  locale: DbsCardlistLocaleId,
  categoryId: string,
): Promise<string> {
  const urls = dbsCgCardlistUrls(locale);
  const body = new URLSearchParams({
    free: "",
    category_exp: categoryId,
    rank: "",
    energy: "",
    comboEnergy: "",
    comboPower: "",
    rarity: "",
    attribute: "",
    character: "",
    character2: "",
    specialTrait: "",
    era: "",
    keywordSkill: "",
  });
  return retry(
    async () => {
      const response = await httpPost<string>(urls.search, body.toString(), {
        headers: {
          ...localeHeaders(locale),
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: urls.index,
        },
        timeout: SEARCH_TIMEOUT_MS,
        responseType: "text",
      });
      return typeof response.data === "string"
        ? response.data
        : String(response.data);
    },
    3,
    800,
  );
}

type DbsIndexRows = {
  prints: DbsPrintRow[];
  titles: DbsTitleRow[];
  assets: DbsAssetRow[];
};

/**
 * Une locale en échec (cardlist coupée en route) garde ses lignes de l'index
 * déjà sur disque : sans ça, l'index réécrit perdait les tirages que seule
 * cette locale nomme (Sync du 2026-11-22 : FR `stream has been aborted`,
 * −13 tirages). Une source absente n'efface pas, elle laisse en l'état.
 */
export function keepFailedLocaleRows(
  next: DbsIndexRows,
  existing: DbsIndexRows | null,
  failedLangs: readonly string[],
): DbsIndexRows {
  if (!existing || failedLangs.length === 0) return next;
  const failed = new Set(failedLangs);
  const rowKey = (row: { printKey: string; lang: string }) =>
    `${row.printKey}:${row.lang}`;
  const nextTitles = new Set(next.titles.map(rowKey));
  const nextAssets = new Set(next.assets.map(rowKey));
  const keptTitles = existing.titles.filter(
    (row) => failed.has(row.lang) && !nextTitles.has(rowKey(row)),
  );
  const keptAssets = existing.assets.filter(
    (row) => failed.has(row.lang) && !nextAssets.has(rowKey(row)),
  );
  const nextPrints = new Set(next.prints.map((row) => row.printKey));
  const keptKeys = new Set(
    [...keptTitles, ...keptAssets].map((row) => row.printKey),
  );
  const keptPrints = existing.prints.filter(
    (row) => keptKeys.has(row.printKey) && !nextPrints.has(row.printKey),
  );
  return {
    prints: [...next.prints, ...keptPrints],
    titles: [...next.titles, ...keptTitles],
    assets: [...next.assets, ...keptAssets],
  };
}

async function scrapeLocale(
  locale: DbsCardlistLocaleId,
  opts: ScrapeDbsCgOptions,
): Promise<{
  cards: DbsParsedCard[];
  series: DbsCardlistSeries[];
  seriesCount: number;
  /** Series still failing after retries — the locale is only partly read. */
  failedSeries: string[];
}> {
  const indexHtml = await fetchIndexHtml(locale);
  let series = parseDbsSeriesOptions(indexHtml);
  if (opts.limit && opts.limit > 0) {
    series = series.slice(0, opts.limit);
  }
  const urls = dbsCgCardlistUrls(locale);
  rawLog.info(
    `── DBS Masters ${locale} — ${series.length} série(s) ${urls.index}`,
  );

  const byKey = new Map<string, DbsParsedCard>();
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const failedSeries: string[] = [];
  const read: DbsCardlistSeries[] = [];

  for (const [index, option] of series.entries()) {
    let html: string;
    try {
      html = await fetchSeriesHtml(locale, option.categoryId);
    } catch (error) {
      // One series down must not throw away the series already read.
      failedSeries.push(option.label);
      rawLog.warn(
        `   ${locale} ${index + 1}/${series.length} ${option.label} : échec — série sautée`,
        error instanceof Error ? error.message : error,
      );
      continue;
    }
    const parsed = parseDbsCardlistHtml(html, locale);
    for (const card of parsed) {
      byKey.set(card.printKey, card);
    }
    read.push(cardlistSeries(locale, option.categoryId, parsed));
    rawLog.info(
      `   ${locale} ${index + 1}/${series.length} ${option.label} → ${parsed.length} cartes (total ${byKey.size})`,
    );
    if (index < series.length - 1 && delayMs > 0) await sleep(delayMs);
  }

  return {
    cards: [...byKey.values()],
    series: read,
    seriesCount: series.length,
    failedSeries,
  };
}

export async function scrapeDbsCgCardlist(
  opts: ScrapeDbsCgOptions = {},
): Promise<{ printCount: number; seriesCount: number }> {
  if (opts.indexOnly) {
    return { printCount: 0, seriesCount: 0 };
  }

  const langs = opts.langs?.length ? opts.langs : DEFAULT_LANGS;
  const allCards: DbsParsedCard[] = [];
  const seriesByLang: Record<string, number> = {};
  const failedLangs: string[] = [];
  let lastError: unknown;

  for (const locale of langs) {
    try {
      const { cards, series, seriesCount, failedSeries } = await scrapeLocale(
        locale,
        opts,
      );
      allCards.push(...cards);
      saveCardlistSeries(series);
      seriesByLang[locale] = seriesCount;
      // Partly read: keep this locale's indexed rows for what was not reread.
      if (failedSeries.length > 0) failedLangs.push(locale);
    } catch (error) {
      lastError = error;
      failedLangs.push(locale);
      rawLog.warn(
        `── cardlist ${locale} : échec — ses lignes déjà indexées sont gardées`,
        error,
      );
    }
  }

  if (!allCards.length) {
    if (lastError) throw lastError;
    return { printCount: 0, seriesCount: 0 };
  }

  const tokens = loadDbscardsTokenCards();
  if (tokens.length) {
    const before = new Set(allCards.map((c) => c.printKey)).size;
    allCards.push(...tokens);
    const after = new Set(allCards.map((c) => c.printKey)).size;
    rawLog.info(
      `── jetons et Merit Cards dbscards : +${after - before} print(s) (${tokens.length} titre(s) FR/EN)`,
    );
  }

  const existing = loadDbsCgIndex();
  const { prints, titles, assets } = keepFailedLocaleRows(
    rowsFromCards(allCards),
    existing,
    failedLangs,
  );
  const seriesCount = Object.values(seriesByLang).reduce((a, b) => a + b, 0);

  // Same printKey set as on disk → leave catalog.sqlite mtime alone so the
  // identify visual-index fast-path still holds on an immediate re-Sync.
  if (existing && !opts.force) {
    const nextKeys = prints.map((row) => row.printKey).sort();
    const prevKeys = existing.prints.map((row) => row.printKey).sort();
    if (
      nextKeys.length === prevKeys.length &&
      nextKeys.every((key, i) => key === prevKeys[i])
    ) {
      rawLog.info(
        `── index inchangé (${nextKeys.length} prints) — sqlite non réécrit`,
      );
      return { printCount: nextKeys.length, seriesCount };
    }
  }

  const { dbPath, printCount } = writeDbsCgIndex({
    prints,
    titles,
    assets,
    meta: {
      seriesCount: String(seriesCount),
      langs: langs.join(","),
      ...Object.fromEntries(
        Object.entries(seriesByLang).map(([lang, count]) => [
          `seriesCount.${lang}`,
          String(count),
        ]),
      ),
    },
  });
  const indexPath = dataPackPath(DBS_CG_PACK_ID, "scrape-summary.json");
  mkdirSync(path.dirname(dbPath), { recursive: true });
  writeFileSync(
    indexPath,
    `${JSON.stringify({ printCount, seriesCount, seriesByLang, langs, at: new Date().toISOString() })}\n`,
  );
  rawLog.info(`── index ${printCount} prints → ${dbPath}`);
  return { printCount, seriesCount };
}

/** Build sqlite from already-parsed cards (tests / fixtures). */
export function indexDbsCgCards(cards: DbsParsedCard[], dbPath?: string) {
  const { prints, titles, assets } = rowsFromCards(cards);
  return writeDbsCgIndex({ prints, titles, assets, dbPath });
}

/**
 * Titres FR à ajouter depuis dbscards : la liste officielle Bandai FR oublie
 * des séries EX (relevé du 29 décembre : 80 tirages imprimés en français mais
 * sans titre FR, surtout EX13). On ne les ajoute que pour des tirages qui
 * existent déjà, et seulement quand aucun titre FR ne les couvre ; les champs
 * de structure (rareté, couleur…) sont repris du titre anglais du même tirage.
 */
export function frNameTitlesFromDbscards(
  current: { prints: readonly DbsPrintRow[]; titles: readonly DbsTitleRow[] },
  frEntries: readonly DbscardsIndexEntry[],
): DbsTitleRow[] {
  const known = new Set(current.prints.map((p) => p.printKey));
  const hasFr = new Set(
    current.titles.filter((t) => t.lang === "fr").map((t) => t.printKey),
  );
  const enByKey = new Map(
    current.titles
      .filter((t) => t.lang === "en")
      .map((t) => [t.printKey, t] as const),
  );
  const out: DbsTitleRow[] = [];
  const seen = new Set<string>();
  for (const entry of frEntries) {
    const name = entry.name?.trim();
    if (!name) continue;
    const printKey = dbsPrintKey(entry.ref);
    if (!printKey || !known.has(printKey) || hasFr.has(printKey)) continue;
    if (seen.has(printKey)) continue;
    seen.add(printKey);
    const en = enByKey.get(printKey);
    out.push({
      printKey,
      lang: "fr",
      fullName: name,
      rarity: en?.rarity ?? null,
      setName: en?.setName ?? null,
      color: en?.color ?? null,
      character: en?.character ?? null,
      power: en?.power ?? null,
      awakenedName: en?.awakenedName ?? null,
    });
  }
  return out;
}

/**
 * Pose les noms FR manquants depuis dbscards sur un index déjà écrit, sans
 * re-scraper Bandai. Appelé par la Sync après le merge des jetons.
 */
export function mergeDbscardsFrNamesIntoCatalog(): {
  added: number;
  printCount: number;
} {
  const current = loadDbsCgIndex();
  if (!current?.prints.length) {
    return { added: 0, printCount: 0 };
  }
  const extra = frNameTitlesFromDbscards(current, loadDbscardsIndex("fr"));
  if (!extra.length) {
    return { added: 0, printCount: current.prints.length };
  }
  const { printCount } = writeDbsCgIndex({
    prints: current.prints,
    titles: [...current.titles, ...extra],
    assets: current.assets,
    meta: { frNamesMerged: String(extra.length) },
  });
  return { added: extra.length, printCount };
}

/**
 * Ajoute les jetons et Merit Cards dbscards à un index déjà écrit, sans re-scraper
 * Bandai. Utile après un sync cardlist antérieur à ce merge.
 */
export function mergeDbscardsTokensIntoCatalog(): {
  added: number;
  printCount: number;
} {
  const current = loadDbsCgIndex();
  if (!current?.prints.length) {
    return { added: 0, printCount: 0 };
  }
  const tokens = loadDbscardsTokenCards();
  if (!tokens.length) {
    return { added: 0, printCount: current.prints.length };
  }
  const {
    prints: tokenPrints,
    titles: tokenTitles,
    assets: tokenAssets,
  } = rowsFromCards(tokens);
  const known = new Set(current.prints.map((p) => p.printKey));
  const prints: DbsPrintRow[] = [...current.prints];
  const titles: DbsTitleRow[] = [...current.titles];
  const assets: DbsAssetRow[] = [...current.assets];
  let added = 0;
  for (const print of tokenPrints) {
    if (known.has(print.printKey)) continue;
    known.add(print.printKey);
    prints.push(print);
    added += 1;
  }
  const titleKeys = new Set(titles.map((t) => `${t.printKey}:${t.lang}`));
  for (const title of tokenTitles) {
    const key = `${title.printKey}:${title.lang}`;
    if (titleKeys.has(key)) continue;
    titleKeys.add(key);
    titles.push(title);
  }
  const assetKeys = new Set(assets.map((a) => `${a.printKey}:${a.lang}`));
  for (const asset of tokenAssets) {
    const key = `${asset.printKey}:${asset.lang}`;
    if (assetKeys.has(key)) continue;
    assetKeys.add(key);
    assets.push(asset);
  }
  if (added === 0) {
    return { added: 0, printCount: current.prints.length };
  }
  const { printCount } = writeDbsCgIndex({
    prints,
    titles,
    assets,
    meta: { tokensMerged: String(added) },
  });
  return { added, printCount };
}
