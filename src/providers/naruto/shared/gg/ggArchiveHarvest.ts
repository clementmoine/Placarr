/**
 * Shared harvest of narutocardgame.gg archive pages (cards + prices staging).
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import { load } from "cheerio";

import { sleep } from "@/lib/async";
import { httpGet } from "@/lib/http/httpClient";
import { packStagingDir } from "@/lib/packPaths";
import {
  ggArchiveIndexUrl,
  ggArchivePricesUrl,
  parseGgCardIndex,
  type GgArchiveLine,
  type GgCard,
} from "./parseNarutoCardGameGg";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import type { GgPriceRow } from "./ggArchivePrices";
import { writeJsonFile } from "@/lib/fs/jsonFile";

export const GG_STAGING_FOLDER = "narutocardgame-gg";

/** Pause entre deux pages de la table de prix. */
const GG_PAGE_DELAY_MS = 800;

export function ggPackStagingDir(packId: string): string {
  return path.join(packStagingDir(packId), GG_STAGING_FOLDER);
}

export async function fetchGgArchiveCards(
  line: GgArchiveLine,
): Promise<GgCard[]> {
  const response = await httpGet(ggArchiveIndexUrl(line), {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    timeout: 90_000,
  });
  const html = String((response as { data?: unknown }).data ?? "");
  return parseGgCardIndex(html, line);
}

export function writeGgArchiveIndex(
  packId: string,
  line: GgArchiveLine,
  cards: readonly GgCard[],
): string {
  const dir = ggPackStagingDir(packId);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "cards.json");
  writeJsonFile(file, {
    source: ggArchiveIndexUrl(line),
    line,
    observed: new Date().toISOString().slice(0, 10),
    cards: cards.length,
    rows: cards,
  });
  return file;
}

/**
 * Lien de fiche dans les tables de prix gg, ancienne et nouvelle adresse :
 * - `/archive/{line}/cards/{slug}`, `/archive/classic-ccg/{set}/{n001-slug}` ;
 * - depuis décembre 2026 `/{jeu}/cards/{slug}`, `/naruto-ccg/{set}/{n001-slug}`.
 * Le lien « Details » (`…/prices`) et l'ancre `#prices` n'en sont pas.
 */
const GG_CARD_HREF =
  /^\/(?:archive\/)?[a-z0-9-]+\/(?:cards\/[^/#?]+|[^/#?]+\/[a-z][a-z0-9]*\d+[a-z0-9-]*)$/i;
const GG_PRICE_RE = /(\$[\d,.]+|€[\d,.]+|[\d,.]+\s*USD)/i;
/** Numéro imprimé : `NRZ08-SR-003`, `KS-134`, `j023`. */
const GG_CODE = /^(?:[A-Z]{1,6}\d{0,3}[-–][A-Z0-9][-A-Z0-9]*|[a-z]\d{2,4})$/i;

/** Lignes de la table de prix gg (une carte par `<tr>`). */
export function parseGgPricesHtml(html: string): GgPriceRow[] {
  const $ = load(html);
  const rows: GgPriceRow[] = [];
  const seen = new Set<string>();
  $("tr").each((_, tr) => {
    const row = $(tr);
    const link = row
      .find("a[href]")
      .toArray()
      .map((a) => $(a))
      .find((a) => GG_CARD_HREF.test(a.attr("href") ?? ""));
    const href = link?.attr("href");
    if (!link || !href || href.endsWith("/prices") || seen.has(href)) return;
    const price = GG_PRICE_RE.exec(row.text())?.[1];
    if (!price) return;
    seen.add(href);
    // Le numéro : une cellule (ancienne table) ou un span du lien (nouvelle).
    const number = row
      .find("td, span")
      .toArray()
      .map((el) => $(el).text().trim())
      .find((text) => GG_CODE.test(text));
    // Le nom : premier span feuille non vide du lien.
    const name =
      link
        .find("span")
        .toArray()
        .filter((span) => $(span).children().length === 0)
        .map((span) => $(span).text().trim())
        .find(Boolean) ||
      href.split("/").pop() ||
      href;
    rows.push({
      name,
      price: price.replace(/\s+/g, " ").trim(),
      href,
      ...(number ? { number } : {}),
    });
  });
  return rows;
}

/** Pages de la table, d'après sa légende « rows 1 to 100 of 952 ». */
export function ggPricesPageCount(html: string): number {
  const caption = load(html)("caption").first().text();
  const m = /rows\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)/i.exec(caption);
  if (!m) return 1;
  const perPage = Number(m[2]) - Number(m[1]) + 1;
  const total = Number(m[3]);
  if (!(perPage > 0) || !(total > 0)) return 1;
  return Math.max(1, Math.ceil(total / perPage));
}

async function fetchGgPricesPage(url: string): Promise<string> {
  const response = await httpGet(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    timeout: 90_000,
  });
  return String((response as { data?: unknown }).data ?? "");
}

export async function harvestGgArchivePrices(input: {
  packId: string;
  line: GgArchiveLine;
}): Promise<{ rows: number; file: string }> {
  const first = await fetchGgPricesPage(ggArchivePricesUrl(input.line));
  const rows = parseGgPricesHtml(first);
  const seen = new Set(rows.map((row) => row.href));
  const pages = ggPricesPageCount(first);
  for (let page = 2; page <= pages; page += 1) {
    await sleep(GG_PAGE_DELAY_MS);
    const html = await fetchGgPricesPage(ggArchivePricesUrl(input.line, page));
    for (const row of parseGgPricesHtml(html)) {
      if (seen.has(row.href)) continue;
      seen.add(row.href);
      rows.push(row);
    }
  }
  const dir = ggPackStagingDir(input.packId);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "prices.json");
  writeJsonFile(file, {
    source: ggArchivePricesUrl(input.line),
    line: input.line,
    observed: new Date().toISOString().slice(0, 10),
    rows,
  });
  return { rows: rows.length, file };
}

export async function harvestGgArchiveCards(input: {
  packId: string;
  line: GgArchiveLine;
}): Promise<{ cards: number; file: string }> {
  const cards = await fetchGgArchiveCards(input.line);
  const file = writeGgArchiveIndex(input.packId, input.line, cards);
  return { cards: cards.length, file };
}
