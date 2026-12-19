import { load } from "cheerio";

import { httpGet } from "@/lib/http/httpClient";

import { dbhSyncedSourcePath } from "../pack";
import { parseDbhPrinted } from "../printKey";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { writeJsonFile } from "@/lib/fs/jsonFile";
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

/** Discover category ids from the cardlist hub. */
export function parseDbhCategories(
  html: string,
): Array<{ id: string; label: string }> {
  const $ = load(html);
  const out: Array<{ id: string; label: string }> = [];
  const seen = new Set<string>();
  for (const link of $(
    'a[href^="/dbh/cardlist/?search=true&category="]',
  ).toArray()) {
    const id = $(link)
      .attr("href")
      ?.match(/^\/dbh\/cardlist\/\?search=true&category=(\d+)$/)?.[1];
    // Un lien de catégorie n'a que son libellé (les bannières portent une image).
    if (!id || $(link).children().length > 0) continue;
    const label = $(link).text().trim();
    if (seen.has(id) || !label) continue;
    seen.add(id);
    out.push({ id, label });
  }
  return out;
}

export function parseDbhCategoryCards(
  html: string,
  categoryId: string,
  categoryLabel: string,
): DbhCard[] {
  const $ = load(html);
  const cards: DbhCard[] = [];
  const seen = new Set<string>();
  // Une carte : `div.card` → face `dummys/H1-01.jpg` + `.rare` (étoiles),
  // puis `ul.prof` → `<li>H1-01</li><li>孫悟空</li>`.
  for (const element of $("div.card").toArray()) {
    const card = $(element);
    const file = card
      .find('img[src*="dummys/"]')
      .toArray()
      .map(
        (img) =>
          $(img)
            .attr("src")
            ?.match(/dummys\/([^"'/]+\.(?:jpg|png))$/i)?.[1],
      )
      .find(Boolean);
    const items = card.find("ul.prof > li").toArray();
    if (!file || items.length < 2) continue;
    const rarity = card.find(".rare").first().text().trim();
    const printedRaw = $(items[0]).text().trim();
    const nameJa = $(items[1]).text().trim();
    const parsed = parseDbhPrinted(printedRaw);
    if (!parsed || !nameJa) continue;
    if (seen.has(parsed.printed)) continue;
    seen.add(parsed.printed);
    cards.push({
      printed: parsed.printed,
      set: parsed.set,
      number: parsed.number,
      nameJa,
      rarity: rarity || undefined,
      categoryId,
      categoryLabel,
      faceUrl: `${ORIGIN}/dbh/image/cardlist/dummys/${file}`,
    });
  }
  // Repli : paires `<li>CODE</li><li>NOM</li>` sans tuile de carte.
  if (!cards.length) {
    for (const list of $("ul").toArray()) {
      const items = $(list).children("li").toArray();
      for (let i = 0; i + 1 < items.length; i += 1) {
        const printedRaw = $(items[i]).text().trim();
        if (!/^[A-Z0-9][A-Z0-9-]*-[A-Z0-9]+$/.test(printedRaw)) continue;
        const nameJa = $(items[i + 1])
          .text()
          .trim();
        if (!nameJa || nameJa.length > 40) continue;
        const parsed = parseDbhPrinted(printedRaw);
        if (!parsed || seen.has(parsed.printed)) continue;
        seen.add(parsed.printed);
        cards.push({
          printed: parsed.printed,
          set: parsed.set,
          number: parsed.number,
          nameJa,
          categoryId,
          categoryLabel,
          faceUrl: `${ORIGIN}/dbh/image/cardlist/dummys/${parsed.printed}.jpg`,
        });
      }
    }
  }
  return cards;
}

export async function scrapeDbhCardlists(
  opts: { delayMs?: number; maxCategories?: number } = {},
): Promise<{ cards: DbhCard[]; outPath: string; categories: number }> {
  const delayMs = opts.delayMs ?? 400;
  const hub = await fetchHtml(`${ORIGIN}/dbh/cardlist/?search=true`);
  let categories = parseDbhCategories(hub);
  if (opts.maxCategories && opts.maxCategories > 0) {
    categories = categories.slice(0, opts.maxCategories);
  }

  const byPrinted = new Map<string, DbhCard>();
  for (const cat of categories) {
    const url = `${ORIGIN}/dbh/cardlist/?search=true&category=${cat.id}`;
    try {
      const html = await fetchHtml(url);
      for (const card of parseDbhCategoryCards(html, cat.id, cat.label)) {
        if (!byPrinted.has(card.printed)) byPrinted.set(card.printed, card);
      }
      rawLog.info(
        `── DBH ${cat.label} (${cat.id}) — ${byPrinted.size} unique so far`,
      );
    } catch (err) {
      rawLog.warn(
        `── DBH category ${cat.id} failed:`,
        err instanceof Error ? err.message : err,
      );
    }
    await sleep(delayMs);
  }

  const cards = [...byPrinted.values()].sort((a, b) =>
    a.printed.localeCompare(b.printed),
  );
  const outPath = dbhSyncedSourcePath("carddass-dbh.json");
  writeJsonFile(outPath, {
    source: "carddass.com/dbh/cardlist",
    lang: "ja",
    observed: new Date().toISOString().slice(0, 10),
    url: `${ORIGIN}/dbh/cardlist/`,
    categories: categories.length,
    cards,
  });
  return { cards, outPath, categories: categories.length };
}
