/**
 * Kayou catalogue crawls — official, narutodb, narutopia, external (CCG / alertehit).
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { parseNarutopiaChecklistHtml } from "@/providers/naruto/shared/narutopia/parseChecklistPage";

import { kayouOfficialIdSlug, type KayouChecklist } from "../identity";
import { narutoKayouSyncedSourcePath } from "../pack";
import {
  ALERTEHIT_NARUTODEX_JS,
  buildAlertehitImageIndex,
  buildCapsulecorpChecklist,
  buildNarutodbKayouChecklist,
  buildNarutopiaKayouImageIndex,
  CAPSULECORPGEAR_LIST_URL,
  extractCapsulecorpCardsJson,
  KAYOU_OFFICIAL_EDITIONS,
  KAYOU_OFFICIAL_SERIES_URL,
  kayouOfficialIpCollectionsUrl,
  NARUTOPIA_KAYOU_PAGE_URLS,
  narutodbSetCardsApiUrl,
  narutodbSetsApiUrl,
  parseKayouOfficialIpSeriesIndex,
  parseKayouOfficialSeriesDetail,
  parseKayouOfficialSeriesIds,
  parseNarutodbCardsJson,
  parseNarutodbSetsJson,
  type AlerteHitImageIndex,
  type KayouOfficialEdition,
  type KayouOfficialSeriesDetail,
  type NarutodbCardListRow,
  type NarutopiaKayouImageIndex,
} from "../parse/hosts";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import {
  fetchJson,
  fetchText,
} from "@/providers/naruto/narutokayou/sources/fetchText";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

// ─── kayouOfficialCrawl ───

export const KAYOU_OFFICIAL_CATALOG_FILE = "kayou-official-catalog.json";

export type KayouOfficialCatalogSeries = KayouOfficialSeriesDetail & {
  sectionEyebrow: string;
  sectionTitle: string;
  seriesTitle?: string;
  url: string;
  /** Édition du site où la série a été lue (`en-US`, `en-SG`). */
  locale?: string;
};

export type KayouOfficialCatalog = {
  source: string;
  ipId: string;
  observed: string;
  crawledAt: string;
  contentHash: string;
  previousHash: string | null;
  changed: boolean;
  series: KayouOfficialCatalogSeries[];
};

export type KayouOfficialCrawlReport = {
  series: number;
  cards: number;
  changed: boolean;
  contentHash: string;
  path: string;
};

export function kayouOfficialCatalogPath(): string {
  return narutoKayouSyncedSourcePath(KAYOU_OFFICIAL_CATALOG_FILE);
}

export function readKayouOfficialCatalog(): KayouOfficialCatalog | null {
  const manifestPath = kayouOfficialCatalogPath();
  if (!existsSync(manifestPath)) return null;
  try {
    return readJsonFile<KayouOfficialCatalog>(manifestPath);
  } catch {
    return null;
  }
}

/** Stable hash over series ids + card idCodes (detects additions / removals). */
export function hashKayouOfficialCatalog(
  series: readonly Pick<KayouOfficialCatalogSeries, "seriesId" | "cards">[],
): string {
  const lines: string[] = [];
  for (const row of [...series].sort((a, b) =>
    a.seriesId.localeCompare(b.seriesId),
  )) {
    lines.push(row.seriesId);
    for (const card of row.cards) {
      lines.push(
        `${card.idCode}|${card.rarity}|${card.backImage}|${card.frontImage}`,
      );
    }
  }
  return createHash("sha256")
    .update(lines.join("\n"))
    .digest("hex")
    .slice(0, 16);
}

async function crawlKayouOfficialEdition(
  edition: KayouOfficialEdition,
  opts: { report: (message: string) => void; delayMs: number },
): Promise<KayouOfficialCatalogSeries[]> {
  const { locale, ipId } = edition;
  opts.report(`index IP ${ipId} (${locale})…`);
  const ipHtml = await fetchText(kayouOfficialIpCollectionsUrl(locale));
  const index = new Map(
    parseKayouOfficialIpSeriesIndex(ipHtml, ipId).map((row) => [
      row.seriesId,
      row,
    ]),
  );
  // L'index d'abord ; puis les séries liées sur la page mais hors section.
  const seriesIds = new Set([
    ...index.keys(),
    ...parseKayouOfficialSeriesIds(ipHtml, ipId),
  ]);

  const out: KayouOfficialCatalogSeries[] = [];
  for (const seriesId of seriesIds) {
    const entry = index.get(seriesId);
    if (opts.delayMs > 0) await sleep(opts.delayMs);
    const title = [entry?.sectionTitle, entry?.seriesTitle]
      .filter(Boolean)
      .join(" ");
    opts.report(`${title || "série orpheline"} (${seriesId})…`);
    const url = KAYOU_OFFICIAL_SERIES_URL(seriesId, locale);
    out.push({
      ...parseKayouOfficialSeriesDetail(await fetchText(url), seriesId),
      sectionEyebrow: entry?.sectionEyebrow ?? "",
      sectionTitle: entry?.sectionTitle ?? "",
      ...(entry?.seriesTitle ? { seriesTitle: entry.seriesTitle } : {}),
      url,
      locale,
    });
  }
  return out;
}

export async function crawlKayouOfficialNaruto(
  opts: {
    onProgress?: (message: string) => void;
    delayMs?: number;
  } = {},
): Promise<KayouOfficialCatalog> {
  const report =
    opts.onProgress ?? ((m: string) => rawLog.info(`   kayou crawl — ${m}`));
  const crawlOpts = { report, delayMs: opts.delayMs ?? 0 };
  const previous = readKayouOfficialCatalog();
  const [home, ...abroad] = KAYOU_OFFICIAL_EDITIONS;

  const seriesOut = await crawlKayouOfficialEdition(home, crawlOpts);
  const known = new Set(
    seriesOut.flatMap((row) =>
      row.cards.map((card) => kayouOfficialIdSlug(card.idCode)),
    ),
  );
  for (const edition of abroad) {
    let rows: KayouOfficialCatalogSeries[];
    try {
      rows = await crawlKayouOfficialEdition(edition, crawlOpts);
    } catch (err) {
      // Une édition d'appoint muette ne doit ni bloquer la Sync ni faire
      // disparaître les cartes qu'elle avait déjà données.
      rawLog.warn(
        `   kayou crawl — édition ${edition.locale} illisible, relevé précédent gardé : ${err instanceof Error ? err.message : err}`,
      );
      rows =
        previous?.series.filter((row) => row.locale === edition.locale) ?? [];
    }
    for (const row of rows) {
      const cards = row.cards.filter(
        (card) => !known.has(kayouOfficialIdSlug(card.idCode)),
      );
      if (!cards.length) continue;
      for (const card of cards) known.add(kayouOfficialIdSlug(card.idCode));
      seriesOut.push({ ...row, cards });
    }
  }

  const contentHash = hashKayouOfficialCatalog(seriesOut);
  const previousHash = previous?.contentHash ?? null;
  const now = new Date();

  return {
    source: "kayouofficial.com — Naruto IP catalogue crawl",
    ipId: home.ipId,
    observed: now.toISOString().slice(0, 10),
    crawledAt: now.toISOString(),
    contentHash,
    previousHash,
    changed: contentHash !== previousHash,
    series: seriesOut.sort((a, b) => a.seriesId.localeCompare(b.seriesId)),
  };
}

export async function writeKayouOfficialCatalog(
  catalog: KayouOfficialCatalog,
): Promise<KayouOfficialCrawlReport> {
  const manifestPath = kayouOfficialCatalogPath();
  writeJsonFile(manifestPath, catalog);

  const cards = catalog.series.reduce((n, row) => n + row.cards.length, 0);
  return {
    series: catalog.series.length,
    cards,
    changed: catalog.changed,
    contentHash: catalog.contentHash,
    path: manifestPath,
  };
}

/** IP index → each SKU page → manifest JSON (Catalogue Sync hook). */
export async function runKayouOfficialCatalogCrawl(
  opts: {
    onProgress?: (message: string) => void;
    delayMs?: number;
  } = {},
): Promise<KayouOfficialCrawlReport> {
  const catalog = await crawlKayouOfficialNaruto(opts);
  return writeKayouOfficialCatalog(catalog);
}

// ─── narutodbCrawl ───

export const NARUTODB_CHECKLIST_FILE = "narutodb-kayou-checklist.json";

export function narutodbChecklistPath(): string {
  return narutoKayouSyncedSourcePath(NARUTODB_CHECKLIST_FILE);
}

export function readNarutodbChecklist(): KayouChecklist | null {
  try {
    return readJsonFile<KayouChecklist>(narutodbChecklistPath());
  } catch {
    return null;
  }
}

export async function crawlNarutodbKayouChecklist(opts?: {
  onProgress?: (message: string) => void;
}): Promise<{
  checklist: KayouChecklist;
  sets: number;
  cards: number;
  changed: boolean;
}> {
  const report =
    opts?.onProgress ?? ((m: string) => rawLog.info(`   narutodb — ${m}`));
  report("sets…");
  const sets = parseNarutodbSetsJson(await fetchJson(narutodbSetsApiUrl()));
  const cardsBySet: Record<string, NarutodbCardListRow[]> = {};
  for (const set of sets) {
    report(`set ${set.id} (${set.name})…`);
    const rows = parseNarutodbCardsJson(
      await fetchJson(narutodbSetCardsApiUrl(set.id)),
    );
    cardsBySet[set.id] = rows;
  }
  const observed = new Date().toISOString().slice(0, 10);
  const checklist = buildNarutodbKayouChecklist({
    sets,
    cardsBySet,
    observed,
  });
  const dest = narutodbChecklistPath();
  mkdirSync(path.dirname(dest), { recursive: true });
  const next = `${JSON.stringify(checklist, null, 2)}\n`;
  let changed = true;
  if (existsSync(dest)) {
    changed = readFileSync(dest, "utf8") !== next;
  }
  if (changed) writeFileSync(dest, next);
  return {
    checklist,
    sets: checklist.sets.length,
    cards: checklist.sets.reduce((n, s) => n + s.cards.length, 0),
    changed,
  };
}

// ─── narutopiaCrawl ───

export const NARUTOPIA_KAYOU_INDEX_FILE = "narutopia-kayou-images.json";

export function narutopiaKayouImageIndexPath(): string {
  return narutoKayouSyncedSourcePath(NARUTOPIA_KAYOU_INDEX_FILE);
}

export function readNarutopiaKayouImageIndex(): NarutopiaKayouImageIndex | null {
  try {
    return readJsonFile<NarutopiaKayouImageIndex>(
      narutopiaKayouImageIndexPath(),
    );
  } catch {
    return null;
  }
}

export async function crawlNarutopiaKayouImageIndex(
  opts: {
    urls?: readonly string[];
    delayMs?: number;
  } = {},
): Promise<NarutopiaKayouImageIndex> {
  const urls = opts.urls ?? NARUTOPIA_KAYOU_PAGE_URLS;
  const delayMs = opts.delayMs ?? 120;
  const pages: {
    url: string;
    entries: ReturnType<typeof parseNarutopiaChecklistHtml>;
  }[] = [];
  for (const url of urls) {
    try {
      const res = await httpGet<string>(url, {
        headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "text/html" },
        timeout: 90_000,
      });
      pages.push({
        url,
        entries: parseNarutopiaChecklistHtml(String(res.data)),
      });
    } catch {
      pages.push({ url, entries: [] });
    }
    if (delayMs > 0) await sleep(delayMs);
  }
  return buildNarutopiaKayouImageIndex(pages);
}

export async function runNarutopiaKayouCrawl(): Promise<{
  images: number;
  pages: number;
  changed: boolean;
}> {
  const pathOut = narutopiaKayouImageIndexPath();
  const prev = readNarutopiaKayouImageIndex();
  const next = await crawlNarutopiaKayouImageIndex();
  const changed = JSON.stringify(prev) !== JSON.stringify(next);
  if (changed) {
    writeJsonFile(pathOut, next);
  }
  return {
    images: next.images.length,
    pages: next.pages.length,
    changed,
  };
}

// ─── kayouExternalCrawl ───

export const CAPSULECORPGEAR_CHECKLIST_FILE =
  "capsulecorpgear-kayou-checklist.json";
export const ALERTEHIT_IMAGE_INDEX_FILE = "alertehit-narutodex-images.json";

export function capsulecorpgearChecklistPath(): string {
  return narutoKayouSyncedSourcePath(CAPSULECORPGEAR_CHECKLIST_FILE);
}

export function alertehitImageIndexPath(): string {
  return narutoKayouSyncedSourcePath(ALERTEHIT_IMAGE_INDEX_FILE);
}

export function readCapsulecorpgearChecklist(): KayouChecklist | null {
  try {
    return readJsonFile<KayouChecklist>(capsulecorpgearChecklistPath());
  } catch {
    return null;
  }
}

export function readAlertehitImageIndex(): AlerteHitImageIndex | null {
  try {
    return readJsonFile<AlerteHitImageIndex>(alertehitImageIndexPath());
  } catch {
    return null;
  }
}

export type KayouExternalCrawlReport = {
  capsulecorp: { sets: number; cards: number; changed: boolean };
  alertehit: { images: number; changed: boolean };
  narutopia: { images: number; pages: number; changed: boolean };
};

export async function crawlCapsulecorpgearChecklist(): Promise<KayouChecklist> {
  const res = await httpGet<string>(CAPSULECORPGEAR_LIST_URL, {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    timeout: 60_000,
  });
  const raw = extractCapsulecorpCardsJson(res.data);
  return buildCapsulecorpChecklist(raw);
}

export async function crawlAlertehitImageIndex(): Promise<AlerteHitImageIndex> {
  const res = await httpGet<string>(ALERTEHIT_NARUTODEX_JS, {
    headers: {
      "User-Agent": SAFARI_USER_AGENT,
      Referer: "https://alertehit.fr/narutodex",
    },
    timeout: 60_000,
  });
  return buildAlertehitImageIndex(res.data);
}

export async function runKayouExternalCatalogCrawl(): Promise<KayouExternalCrawlReport> {
  const capsulePath = capsulecorpgearChecklistPath();
  const alertePath = alertehitImageIndexPath();
  const prevCapsule = readCapsulecorpgearChecklist();
  const prevAlerte = readAlertehitImageIndex();

  const capsule = await crawlCapsulecorpgearChecklist();
  const alerte = await crawlAlertehitImageIndex();

  const capsuleJson = JSON.stringify(capsule);
  const alerteJson = JSON.stringify(alerte);
  const capsuleChanged = JSON.stringify(prevCapsule) !== capsuleJson;
  const alerteChanged = JSON.stringify(prevAlerte) !== alerteJson;

  if (capsuleChanged) writeJsonFile(capsulePath, capsule);
  if (alerteChanged) writeJsonFile(alertePath, alerte);

  let narutopia = { images: 0, pages: 0, changed: false };
  try {
    narutopia = await runNarutopiaKayouCrawl();
  } catch {
    narutopia = { images: 0, pages: 0, changed: false };
  }

  return {
    capsulecorp: {
      sets: capsule.sets.length,
      cards: capsule.sets.reduce((n, s) => n + s.cards.length, 0),
      changed: capsuleChanged,
    },
    alertehit: {
      images: alerte.images.length,
      changed: alerteChanged,
    },
    narutopia,
  };
}
