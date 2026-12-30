/**
 * Data Carddass harvest — Chitoroshop crawl, nao-yoshi Seesaa, official
 * checklist assembly, Suruga live search.
 *
 * Merged from: harvestChitoroshop, harvest/chitoroshop, harvestNaoYoshiSeesaa,
 * harvestOfficialChecklist, harvestSuruga.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { httpGet } from "@/lib/http/httpClient";
import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import { packStagingDir } from "@/lib/packPaths";
import {
  loadHinokunianFacts,
  type HinokunianFactsFile,
} from "../narutocarddass/scrape/hinokunian";

import {
  dataCarddassCuratedSourcePath,
  dataCarddassEbayListings,
} from "@/providers/naruto/narutodatacarddass/sources/faces";
import {
  dataCarddassChecklistPath,
  readDataCarddassChecklist,
  type DataCarddassChecklistCard,
} from "@/providers/naruto/narutodatacarddass/pipeline/ledgers";
import {
  decodeOfficialCardlistBytes,
  looksLikeMojibakeJa,
  repairMojibakeJa,
  mergeNaoYoshiSeesaaRows,
  NAO_YOSHI_SEESAA_ARTICLES,
  NAO_YOSHI_SEESAA_ORIGIN,
  normalizeOfficialPrinted,
  parseBattleCardCsv,
  parseBattleCardHtml,
  parseCrossCardlistHtml,
  parseFormationCardlistHtml,
  parseMissionCardlistHtml,
  parseNaoYoshiSeesaaBytes,
  loadSurugaDataCarddassCuratedListings,
  type SurugaDataCarddassListing,
  type NaoYoshiSeesaaRow,
  type OfficialDcdCard,
} from "@/providers/naruto/narutodatacarddass/parse/catalogues";
import { mergeSurugaHtmlIntoListingsTsv } from "@/providers/naruto/narutodatacarddass/pipeline/surugaPaste";
import {
  NARUTO_DATA_CARDDASS_PACK_ID,
  narutoDataCarddassSyncedSourcePath,
} from "@/providers/naruto/narutodatacarddass/pack";
import {
  formatDataCarddassReference,
  isDataCarddassSetCode,
  parseDataCarddassPrinted,
} from "@/providers/naruto/narutodatacarddass/printKey";
import { CHROME_USER_AGENT, SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { normalizeChitoroshopImageUrl } from "@/providers/shared/chitoroshop";
import type { ShopifyCollectionProduct } from "@/providers/shopify/collection";
import { mergeListRows } from "@/providers/shared/syncedLists";
import { waybackRawUrl } from "@/providers/shared/wayback/waybackRawUrl";
import { reportSyncGap } from "@/lib/http/syncReport";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { isChallengeSolverConfigured } from "@/lib/http/challengeSolver";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const surugaDcdLog = createLog("suruga-dcd");

// ─── Chitoroshop Shopify crawl ─────────────────────────────────────────────

export const CHITOROSHOP_COLLECTION =
  "https://chitoroshop.com/collections/naruto-tcg-cartes-a-lunite-japonaises-naruto/products.json?limit=250";

/** Printed ref in Shopify title / handle. */
const PRINTED_RE =
  /\b((?:NFP|NFM|NFC|NXPF|NXP|DNP|DMP|DN|DT|NM|NC|NF|NX)[-]?0*\d+(?:[-]?[A-Za-z])?)\b/i;

export type ChitoroshopFaceRow = {
  printed: string;
  handle: string;
  productUrl: string;
  url: string;
  title: string;
  ingest: boolean;
};

export type ChitoroshopLedger = {
  source: string;
  observed: string;
  ingest: string;
  crawl: boolean;
  note: string;
  listed: number;
  faces: ChitoroshopFaceRow[];
};

export function extractPrintedFromChitoroshopProduct(
  product: Pick<ShopifyCollectionProduct, "handle" | "title">,
): string | null {
  const handle = product.handle ?? "";
  const title = product.title ?? "";
  // Slug quirk documented in the ledger: NX-0271 → NX-271.
  if (/nx-0271/i.test(handle) || /nx-0271/i.test(title)) return "NX-271";
  const m = title.match(PRINTED_RE) || handle.match(PRINTED_RE);
  if (!m) return null;
  const parsed = parseDataCarddassPrinted(m[1]!);
  if (!parsed) return null;
  return formatDataCarddassReference(parsed.set, parsed.number);
}

export function facesFromChitoroshopProducts(
  products: readonly ShopifyCollectionProduct[],
): ChitoroshopFaceRow[] {
  const faces: ChitoroshopFaceRow[] = [];
  const seen = new Set<string>();
  for (const product of products) {
    const printed = extractPrintedFromChitoroshopProduct(product);
    if (!printed) continue;
    const key = printed.toUpperCase();
    if (seen.has(key)) continue;
    const img = product.images?.[0]?.src;
    if (!img) continue;
    const url = normalizeChitoroshopImageUrl(img);
    if (!url) continue;
    seen.add(key);
    faces.push({
      printed: key,
      handle: product.handle,
      productUrl: `https://chitoroshop.com/products/${product.handle}`,
      url,
      title: product.title,
      ingest: true,
    });
  }
  faces.sort((a, b) =>
    a.printed.localeCompare(b.printed, undefined, { numeric: true }),
  );
  return faces;
}

export function buildChitoroshopLedger(
  products: readonly ShopifyCollectionProduct[],
  observed = new Date().toISOString().slice(0, 10),
): ChitoroshopLedger {
  const faces = facesFromChitoroshopProducts(products);
  return {
    source:
      "chitoroshop.com — Naruto Data Carddass singles (Shopify products.json)",
    observed,
    ingest: "faces",
    crawl: false,
    note: "Boutique FR Shopify. Collection paginée limit=250. Titres EN « Name DN-038T | … ». Images /cdn/shop/files/*.jpg. NX-0271 slug → NX-271.",
    listed: faces.length,
    faces,
  };
}

// ─── nao-yoshi Seesaa ───────────────────────────────────────────────────────

const LEDGER_FILE = "nao-yoshi-seesaa.json";

export type NaoYoshiSeesaaLedger = {
  source: string;
  sourceId: string;
  origin: string;
  harvestedAt: string;
  articles: Array<{
    id: string;
    cabinet: string;
    label: string;
    url: string;
    rows: number;
  }>;
  rows: NaoYoshiSeesaaRow[];
};

export function naoYoshiSeesaaLedgerPath(): string {
  return narutoDataCarddassSyncedSourcePath(LEDGER_FILE);
}

/**
 * Articles que le site refuse (403) et sans copie Wayback lisible : relevés
 * quand ils répondaient encore. Ils complètent une lecture, sans la remplacer.
 */
function curatedNaoYoshiLedger(): Pick<
  NaoYoshiSeesaaLedger,
  "articles" | "rows"
> {
  const { articles } = readJsonFile<{ articles: Record<string, string[][]> }>(
    dataCarddassCuratedSourcePath(LEDGER_FILE),
  );
  const known = NAO_YOSHI_SEESAA_ARTICLES.filter(({ id }) => articles[id]);
  return {
    articles: known.map(({ path: page, id, cabinet, label }) => ({
      id,
      cabinet,
      label,
      url: `${NAO_YOSHI_SEESAA_ORIGIN}${page}`,
      rows: articles[id]!.length,
    })),
    rows: known.flatMap(({ id, cabinet }) =>
      articles[id]!.map(([printed, nameJa, barcodeData, rarity]) => ({
        printed: printed!,
        nameJa: nameJa!,
        rarity: rarity ?? null,
        barcodeData: barcodeData || null,
        cabinet,
        articleId: id,
      })),
    ),
  };
}

export function readNaoYoshiSeesaaLedger(): NaoYoshiSeesaaLedger | null {
  const p = naoYoshiSeesaaLedgerPath();
  if (!existsSync(p)) return null;
  return readJsonFile<NaoYoshiSeesaaLedger>(p);
}

async function fetchArticleBytes(url: string): Promise<Buffer | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "text/html" },
      responseType: "arraybuffer",
      timeout: 40_000,
      validateStatus: (status: number) => status === 200,
    });
    if (!res.data || res.data.byteLength < 400) return null;
    return Buffer.from(res.data);
  } catch {
    return null;
  }
}

export async function harvestNaoYoshiSeesaa(
  opts: {
    force?: boolean;
    stagingDir?: string;
  } = {},
): Promise<NaoYoshiSeesaaLedger> {
  const staging =
    opts.stagingDir ??
    path.join(packStagingDir(NARUTO_DATA_CARDDASS_PACK_ID), "nao-yoshi-seesaa");
  mkdirSync(staging, { recursive: true });

  const allRows: NaoYoshiSeesaaRow[] = [];
  const articleMeta: NaoYoshiSeesaaLedger["articles"] = [];

  for (const article of NAO_YOSHI_SEESAA_ARTICLES) {
    const url = `${NAO_YOSHI_SEESAA_ORIGIN}${article.path}`;
    const cachePath = path.join(staging, `${article.id}.html`);
    let buf: Buffer | null = null;
    if (!opts.force && existsSync(cachePath)) {
      buf = readFileSync(cachePath);
    }
    if (!buf || buf.byteLength < 400) {
      // Le blog refuse souvent les robots : capture Wayback connue en secours.
      buf =
        (await fetchArticleBytes(url)) ??
        (article.capture
          ? await fetchArticleBytes(waybackRawUrl(article.capture, url))
          : null);
      if (!buf) {
        rawLog.warn(`── nao-yoshi — échec fetch ${article.id}`);
        continue;
      }
      writeFileSync(cachePath, buf);
    }
    const rows = parseNaoYoshiSeesaaBytes(buf, {
      articleId: article.id,
      cabinet: article.cabinet,
    });
    allRows.push(...rows);
    articleMeta.push({
      id: article.id,
      cabinet: article.cabinet,
      label: article.label,
      url,
      rows: rows.length,
    });
    rawLog.info(
      `── nao-yoshi ${article.cabinet} — ${article.id} : ${rows.length} ligne(s)`,
    );
  }

  const previous = readNaoYoshiSeesaaLedger();
  if (allRows.length === 0) {
    reportSyncGap("nao-yoshi Seesaa", "aucun article lisible");
  }
  const curated = curatedNaoYoshiLedger();
  // Un article muet ne retire pas les lignes déjà relevées.
  const merged = mergeNaoYoshiSeesaaRows([
    ...curated.rows,
    ...allRows,
    ...(previous?.rows ?? []),
  ]);
  const ledger: NaoYoshiSeesaaLedger = {
    source: "nao-yoshi.seesaa.net",
    sourceId: "nao-yoshi-seesaa",
    origin: NAO_YOSHI_SEESAA_ORIGIN,
    // Rien de lu aujourd'hui : la date reste celle de la dernière lecture.
    harvestedAt:
      (allRows.length ? null : previous?.harvestedAt) ??
      new Date().toISOString(),
    articles: mergeListRows(
      mergeListRows(
        curated.articles,
        previous?.articles ?? [],
        (article) => article.id,
      ),
      articleMeta,
      (article) => article.id,
    ),
    rows: [...merged.values()].sort((a, b) =>
      a.printed.localeCompare(b.printed),
    ),
  };
  writeJsonFile(naoYoshiSeesaaLedgerPath(), ledger);
  return ledger;
}

export type NaoYoshiApplyReport = {
  total: number;
  nameFixed: number;
  raritySet: number;
  unmatched: number;
  unchanged: number;
};

function shouldReplaceName(
  card: DataCarddassChecklistCard,
  next: string,
): boolean {
  const current = (card.nameJa ?? card.name ?? "").trim();
  if (!next.trim()) return false;
  if (!current) return true;
  if (current === card.printed) return true;
  if (looksLikeMojibakeJa(current)) return true;
  return false;
}

/**
 * Overlay Seesaa names + rarities onto the checklist JSON (in place).
 */
export function applyNaoYoshiSeesaaToChecklist(
  opts: {
    ledger?: NaoYoshiSeesaaLedger | null;
    dryRun?: boolean;
  } = {},
): NaoYoshiApplyReport {
  const ledger = opts.ledger ?? readNaoYoshiSeesaaLedger();
  if (!ledger) {
    return {
      total: 0,
      nameFixed: 0,
      raritySet: 0,
      unmatched: 0,
      unchanged: 0,
    };
  }
  const byPrinted = mergeNaoYoshiSeesaaRows(ledger.rows);
  const checklist = readDataCarddassChecklist();
  let nameFixed = 0;
  let raritySet = 0;
  let unmatched = 0;
  let unchanged = 0;

  const nextCards: DataCarddassChecklistCard[] = checklist.cards.map((card) => {
    const hit = byPrinted.get(card.printed.toUpperCase());
    if (!hit) {
      unmatched += 1;
      return card;
    }
    const updated: DataCarddassChecklistCard = { ...card };
    let changed = false;
    if (shouldReplaceName(card, hit.nameJa)) {
      updated.nameJa = hit.nameJa;
      updated.name = hit.nameJa;
      nameFixed += 1;
      changed = true;
    }
    if (hit.rarity) {
      if (updated.rarity !== hit.rarity) {
        updated.rarity = hit.rarity;
        raritySet += 1;
        changed = true;
      }
    }
    if (hit.barcodeData) {
      updated.barcodeData = hit.barcodeData;
    }
    if (!changed) unchanged += 1;
    return updated;
  });

  const report: NaoYoshiApplyReport = {
    total: checklist.cards.length,
    nameFixed,
    raritySet,
    unmatched,
    unchanged,
  };
  if (opts.dryRun) return report;

  const out = {
    ...checklist,
    cards: nextCards,
    naoYoshiAppliedAt: new Date().toISOString(),
    naoYoshiSource: ledger.source,
  };
  writeJsonFile(dataCarddassChecklistPath(), out);
  return report;
}

export type MojibakeRepairReport = {
  total: number;
  scanned: number;
  repaired: number;
  unresolved: string[];
};

/**
 * Fix UTF-8→Shift_JIS mojibake titles in the checklist using clean names from
 * the checklist itself + nao-yoshi Seesaa (+ seed names).
 */
export function applyMojibakeRepairToChecklist(
  opts: { dryRun?: boolean } = {},
): MojibakeRepairReport {
  const checklist = readDataCarddassChecklist();
  const corpus = new Set<string>();
  for (const card of checklist.cards) {
    const name = (card.nameJa ?? card.name ?? "").trim();
    if (name) corpus.add(name);
  }
  const nao = readNaoYoshiSeesaaLedger();
  if (nao) {
    for (const row of nao.rows) {
      const name = (row.nameJa ?? "").trim();
      if (name) corpus.add(name);
    }
  }

  let scanned = 0;
  let repaired = 0;
  const unresolved: string[] = [];
  const nextCards: DataCarddassChecklistCard[] = checklist.cards.map((card) => {
    const current = (card.nameJa ?? card.name ?? "").trim();
    if (!looksLikeMojibakeJa(current)) return card;
    scanned += 1;
    const hit = repairMojibakeJa(current, corpus);
    if (!hit) {
      unresolved.push(card.printed);
      return card;
    }
    repaired += 1;
    return { ...card, nameJa: hit.nameJa, name: hit.nameJa };
  });

  const report: MojibakeRepairReport = {
    total: checklist.cards.length,
    scanned,
    repaired,
    unresolved,
  };
  if (opts.dryRun) return report;

  writeJsonFile(dataCarddassChecklistPath(), {
    ...checklist,
    cards: nextCards,
  });
  return report;
}

// ─── Official checklist assembly ────────────────────────────────────────────

export type OfficialChecklistAssembly = {
  cards: DataCarddassChecklistCard[];
  byPrefix: Record<string, number>;
  sources: string[];
};

function officialRoot(root?: string): string {
  return path.join(
    root ?? packStagingDir(NARUTO_DATA_CARDDASS_PACK_ID),
    "official",
  );
}

function readOfficialText(filePath: string): string {
  return decodeOfficialCardlistBytes(readFileSync(filePath));
}

function toChecklistCard(
  card: OfficialDcdCard,
  note?: string,
): DataCarddassChecklistCard | null {
  const parsed = parseDataCarddassPrinted(card.printed);
  if (!parsed || !isDataCarddassSetCode(parsed.set)) return null;
  const nameJa = card.nameJa.trim();
  // Wayback corruption (ex. NFP-004 → `?????`) — keep the slot with the printed ref.
  const safeName = !nameJa || /^\?+$/.test(nameJa) ? parsed.printed : nameJa;
  return {
    printed: parsed.printed,
    set: parsed.set,
    number: parsed.number,
    name: safeName,
    nameJa: safeName,
    note,
  };
}

function mergeCard(
  into: Map<string, DataCarddassChecklistCard>,
  card: DataCarddassChecklistCard,
): void {
  const prev = into.get(card.printed);
  if (!prev) {
    into.set(card.printed, card);
    return;
  }
  // Prefer Japanese name when previous was a Latin listing title.
  const prevJa = (prev.nameJa ?? prev.name).trim();
  const nextJa = (card.nameJa ?? card.name).trim();
  const prevLooksLatin = /^[\x00-\x7F]+$/.test(prevJa);
  const nextLooksJa = /[^\x00-\x7F]/.test(nextJa);
  if (prevLooksLatin && nextLooksJa) {
    into.set(card.printed, { ...prev, ...card, name: nextJa, nameJa: nextJa });
  }
}

export function assembleOfficialDataCarddassChecklist(opts?: {
  stagingRoot?: string;
  /** Live hinokunian harvest (Carddass pack); default: its facts file. */
  hinokunianFacts?: HinokunianFactsFile | null;
  ebaySeed?: ReadonlyArray<{
    printed: string;
    name?: string;
    nameJa?: string | null;
    note?: string;
  }>;
  /** Défaut : relevé Suruga du pack. */
  surugaListings?: readonly SurugaDataCarddassListing[];
}): OfficialChecklistAssembly {
  const root = officialRoot(opts?.stagingRoot);
  const byPrinted = new Map<string, DataCarddassChecklistCard>();
  const sources: string[] = [];

  const dnCsv = path.join(root, "dn", "battle_card.csv");
  if (existsSync(dnCsv)) {
    sources.push("dn/battle_card.csv");
    for (const row of parseBattleCardCsv(readOfficialText(dnCsv))) {
      const card = toChecklistCard(row, "carddass.com battle_card.csv");
      if (card) mergeCard(byPrinted, card);
    }
  }
  // Same DN table, from the page the Sync re-fetches on the Wayback (the CSV
  // it links to was never archived).
  const dnPage = path.join(root, "dn", "battle_card.shtml");
  if (existsSync(dnPage)) {
    sources.push("dn/battle_card.shtml");
    for (const row of parseBattleCardHtml(readOfficialText(dnPage))) {
      const card = toChecklistCard(row, "carddass.com battle_card.shtml");
      if (card) mergeCard(byPrinted, card);
    }
  }

  const nmDir = path.join(root, "nm");
  if (existsSync(nmDir)) {
    for (const name of readdirSync(nmDir).sort()) {
      if (!/\.(shtml|php|html)$/i.test(name)) continue;
      sources.push(`nm/${name}`);
      const html = readOfficialText(path.join(nmDir, name));
      for (const row of parseMissionCardlistHtml(html)) {
        const card = toChecklistCard(row, `carddass.com mission/${name}`);
        if (card) mergeCard(byPrinted, card);
      }
    }
  }

  const nfDir = path.join(root, "nf");
  if (existsSync(nfDir)) {
    for (const name of readdirSync(nfDir).sort()) {
      if (!/\.(php|html)$/i.test(name)) continue;
      sources.push(`nf/${name}`);
      const html = readOfficialText(path.join(nfDir, name));
      for (const row of parseFormationCardlistHtml(html)) {
        const card = toChecklistCard(row, `fudanin formation/${name}`);
        if (card) mergeCard(byPrinted, card);
      }
    }
  }

  const nxDir = path.join(root, "nx");
  if (existsSync(nxDir)) {
    for (const name of readdirSync(nxDir).sort()) {
      if (!/\.(php|html)$/i.test(name)) continue;
      sources.push(`nx/${name}`);
      const html = readOfficialText(path.join(nxDir, name));
      for (const row of parseCrossCardlistHtml(html)) {
        const card = toChecklistCard(row, `fudanin cross/${name}`);
        if (card) mergeCard(byPrinted, card);
      }
    }
  }

  // DN / DT : pages « cardbattle » du relevé hinokunian, moissonné par
  // l'Extract Carddass (`scrapeHinokunian`, le site couvre les deux lignes).
  const hinokunian =
    opts?.hinokunianFacts !== undefined
      ? opts.hinokunianFacts
      : loadHinokunianFacts();
  const cardbattle = (hinokunian?.releases ?? []).filter((release) =>
    /^cardbattle\d*\.html$/i.test(release.path),
  );
  if (cardbattle.length > 0) {
    sources.push("hinokunian cardbattle");
    for (const release of cardbattle) {
      for (const row of release.cards) {
        const printed = normalizeOfficialPrinted(row.printed);
        const nameJa = row.name?.trim();
        if (!printed || !nameJa) continue;
        const card = toChecklistCard(
          { printed, nameJa },
          "hinokunian cardbattle",
        );
        if (card) mergeCard(byPrinted, card);
      }
    }
  }

  for (const seed of opts?.ebaySeed ?? []) {
    const printed = normalizeOfficialPrinted(seed.printed);
    if (!printed) continue;
    const nameJa = (seed.nameJa ?? seed.name ?? printed).trim();
    const card = toChecklistCard({ printed, nameJa }, seed.note ?? "ebay seed");
    if (card) mergeCard(byPrinted, card);
  }

  // Annonces Suruga titrées : seulement les cartes qu'aucune liste ne nomme.
  const listed = (
    opts?.surugaListings ?? loadSurugaDataCarddassCuratedListings()
  ).filter((row) => row.title && !byPrinted.has(row.printed));
  if (listed.length > 0) {
    sources.push("suruga-ya listings");
    for (const row of listed) {
      const nameJa = /[：:]([^：:]+)$/.exec(row.title!)?.[1]?.trim();
      const card = toChecklistCard(
        { printed: row.printed, nameJa: nameJa ?? row.printed },
        `suruga-ya ${row.id}`,
      );
      if (card) mergeCard(byPrinted, card);
    }
  }

  const cards = [...byPrinted.values()].sort((a, b) =>
    a.printed.localeCompare(b.printed, "en"),
  );
  const byPrefix: Record<string, number> = {};
  for (const card of cards) {
    const pref = card.printed.split("-")[0] ?? "?";
    byPrefix[pref] = (byPrefix[pref] ?? 0) + 1;
  }
  return { cards, byPrefix, sources };
}

/**
 * Fusionne l'assemblage du jour avec la checklist déjà tenue : une fiche
 * relue gagne, une fiche dont la source n'a pas été relue reste. Le miroir
 * officiel vient de la Wayback (`harvest/officialMirror`), souvent
 * indisponible : sans cette fusion, la Sync du 2026-11-22 a réécrit 1 482
 * fiches en 125.
 */
export function mergeChecklistWithPrevious(
  assembled: OfficialChecklistAssembly,
  previous: {
    cards?: readonly DataCarddassChecklistCard[];
    sources?: readonly string[];
  } | null,
): OfficialChecklistAssembly {
  if (!previous?.cards?.length) return assembled;
  const byPrinted = new Map<string, DataCarddassChecklistCard>();
  for (const card of previous.cards) byPrinted.set(card.printed, card);
  for (const card of assembled.cards) byPrinted.set(card.printed, card);
  const cards = [...byPrinted.values()].sort((a, b) =>
    a.printed.localeCompare(b.printed, "en"),
  );
  const byPrefix: Record<string, number> = {};
  for (const card of cards) {
    const pref = card.printed.split("-")[0] ?? "?";
    byPrefix[pref] = (byPrefix[pref] ?? 0) + 1;
  }
  const sources = [
    ...new Set([...(previous.sources ?? []), ...assembled.sources]),
  ];
  return { cards, byPrefix, sources };
}

function readPreviousChecklist(outPath: string): {
  cards?: DataCarddassChecklistCard[];
  sources?: string[];
} | null {
  // Checklist tenue par la Sync précédente (data/) : une source muette
  // (Wayback indisponible) ne retire pas ses fiches.
  if (!existsSync(outPath)) return null;
  try {
    return readJsonFile<{
      cards?: DataCarddassChecklistCard[];
      sources?: string[];
    }>(outPath);
  } catch {
    return null;
  }
}

export function writeOfficialDataCarddassChecklist(opts?: {
  stagingRoot?: string;
  outPath?: string;
}): OfficialChecklistAssembly & { outPath: string } {
  // Annonces relevées à la main : seules à nommer une centaine de cartes.
  const ebaySeed = dataCarddassEbayListings().flatMap(
    (face): DataCarddassChecklistCard[] => {
      const printed = normalizeOfficialPrinted(face.printedRef);
      const parsed = printed ? parseDataCarddassPrinted(printed) : null;
      if (!parsed) return [];
      return [
        {
          printed: parsed.printed,
          set: parsed.set,
          number: parsed.number,
          name: face.title,
          nameJa: null,
          note: "ebay mikanshop seed",
        },
      ];
    },
  );

  const outPath =
    opts?.outPath ??
    narutoDataCarddassSyncedSourcePath("data-carddass-checklist.json");
  const assembled = mergeChecklistWithPrevious(
    assembleOfficialDataCarddassChecklist({
      stagingRoot: opts?.stagingRoot,
      ebaySeed,
    }),
    readPreviousChecklist(outPath),
  );
  const payload = {
    source:
      "carddass.com mission (miroir) + fudanin formation/cross (Wayback) + hinokunian DN/DT + ebay seed",
    observed: new Date().toISOString().slice(0, 10),
    url: "http://www.carddass.com/naruto/mission/cardlist/battle_card.shtml",
    line: "data-carddass",
    note: "Catalogue officiel assemblé 2026-09-09. NX hors chapitre 1 encore partiel (Wayback popups). SKU scellés retail non attestés.",
    cabinets: [
      { code: "dn", titleJa: "ナルティメットカードバトル", prefix: "DN" },
      {
        code: "dt",
        titleJa: "ナルティメットカードバトル（第4弾）",
        prefix: "DT",
      },
      { code: "nm", titleJa: "ナルティメットミッション", prefix: "NM" },
      { code: "nc", titleJa: "疾風クリアカード", prefix: "NC" },
      { code: "nf", titleJa: "ナルティメットフォーメーション", prefix: "NF" },
      { code: "nfc", titleJa: "疾風クリアカード2", prefix: "NFC" },
      { code: "nff", titleJa: "フォーメーションファイル", prefix: "NFF" },
      { code: "nx", titleJa: "ナルティメットクロス", prefix: "NX" },
      { code: "nxp", titleJa: "クロスプロモ", prefix: "NXP" },
      { code: "nxpf", titleJa: "クロス特別", prefix: "NXPF" },
      { code: "nxmac", titleJa: "クロスマクドナルドプロモ", prefix: "NX-MAC" },
      { code: "nxcam", titleJa: "クロスデザインレア", prefix: "NX-CAM" },
      { code: "nxsp", titleJa: "クロスSP", prefix: "NX-SP" },
      { code: "nxpsp", titleJa: "クロスプロモSP", prefix: "NXP-SP" },
      { code: "can", titleJa: "CANプロモ", prefix: "CAN" },
      { code: "nfm", titleJa: "フォーメーション特別", prefix: "NFM" },
      { code: "nfp", titleJa: "フォーメーションプロモ", prefix: "NFP" },
      { code: "dnp", titleJa: "DNプロモ", prefix: "DNP" },
      { code: "dmp", titleJa: "ミッションプロモ", prefix: "DMP" },
    ],
    byPrefix: assembled.byPrefix,
    sources: assembled.sources,
    cards: assembled.cards,
    not: [
      "carddass",
      "en-ccg",
      "ni",
      "te",
      "ta",
      "n",
      "j",
      "m",
      "ultimate-ninja-mission-physical",
    ],
  };
  writeJsonFile(outPath, payload);
  return { ...assembled, outPath };
}

// ─── Suruga live harvest ────────────────────────────────────────────────────

/** JP category — same shelf as `SURUGA_DCD_CATEGORY` (EN). Cloudflare → Flare. */
const SURUGA_DCD_JP_CATEGORY =
  "https://www.suruga-ya.jp/search?category=501080113";

/** JP buyback catalogue — denser than used-stock search (~1100 vs ~600). */
const SURUGA_DCD_JP_KAITORI =
  "https://www.suruga-ya.jp/kaitori/search_buy?category=501080113";

async function fetchSurugaHtml(url: string): Promise<string> {
  // Suruga always serves Cloudflare on direct GET — skip straight to Flare.
  const html = await fetchTextWithFlareFallback(url, {
    headers: {
      "User-Agent": CHROME_USER_AGENT,
      "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      Accept: "text/html,*/*",
      Referer: "https://www.suruga-ya.jp/",
    },
    timeout: 25_000,
    flareMaxTimeoutMs: 90_000,
    skipDirect: true,
  });
  return html ?? "";
}

async function harvestSurugaDcdPages(
  label: string,
  urlForPage: (page: number) => string,
  maxPages: number,
  options: { stopAfterEmptyPages?: number } = {},
): Promise<{ added: number; pages: number }> {
  const stopAfterEmpty = options.stopAfterEmptyPages ?? 1;
  let added = 0;
  let pages = 0;
  let emptyStreak = 0;
  for (let page = 1; page <= maxPages; page++) {
    const url = urlForPage(page);
    try {
      surugaDcdLog.info(`${label} page ${page}...`);
      const html = await fetchSurugaHtml(url);
      if (!html || html.includes("Just a moment...")) {
        surugaDcdLog.warn(
          `Cloudflare challenge on ${label} page ${page}, stopping.`,
        );
        break;
      }
      const resMerge = mergeSurugaHtmlIntoListingsTsv(html);
      added += resMerge.added;
      pages += 1;
      surugaDcdLog.info(
        `${label} page ${page}: listings ${resMerge.after} (+${resMerge.added})`,
      );
      const rowCount = (
        html.match(/name="shinaban"\s+value="[A-Za-z0-9]+"/g) ?? []
      ).length;
      const hasNext =
        html.includes(`page=${page + 1}`) ||
        html.includes(`page=${page + 1}&`) ||
        /rel=["']next["']/i.test(html) ||
        // kaitori serves ~20 rows/page; empty page ⇒ end of shelf
        (label === "kaitori" && rowCount > 0 && page < maxPages);
      if (resMerge.added === 0) {
        emptyStreak += 1;
        if (page > 1 && emptyStreak >= stopAfterEmpty) {
          surugaDcdLog.info(`${emptyStreak} empty page(s) on ${label}, stop.`);
          break;
        }
      } else {
        emptyStreak = 0;
      }
      if (label === "kaitori" && rowCount === 0) {
        surugaDcdLog.info(`Empty kaitori page ${page}, stop.`);
        break;
      }
      if (!hasNext && page > 1) {
        surugaDcdLog.info(`No next page for ${label}.`);
        break;
      }
      await sleep(400);
    } catch (err: unknown) {
      surugaDcdLog.error(
        `Error on ${label} page ${page}:`,
        err instanceof Error ? err.message : err,
      );
      break;
    }
  }
  return { added, pages };
}

export async function harvestSurugaDcd(
  queries: string[] = [
    "NARUTO フォーメーション",
    "NARUTO ナルティメットクロス",
    "NARUTO DT-",
    "NARUTO 疾風伝 カードダス",
    "NARUTO ナルティメット",
  ],
  maxPagesPerQuery = 26,
): Promise<{ added: number; pages: number }> {
  if (!isChallengeSolverConfigured()) {
    throw new Error(
      "TRAWL_URL requis pour le crawl Suruga — ex. http://127.0.0.1:8191",
    );
  }

  let grandTotalAdded = 0;
  let pages = 0;
  const count = (shelf: { added: number; pages: number }): number => {
    pages += shelf.pages;
    grandTotalAdded += shelf.added;
    return shelf.added;
  };

  // Buyback catalogue first — denser SKU shelf (~55 pages / ~1100 ids).
  rawLog.info(`\n=== Harvesting Suruga DCD kaitori 501080113 ===`);
  count(
    await harvestSurugaDcdPages(
      "kaitori",
      (page) =>
        page <= 1
          ? SURUGA_DCD_JP_KAITORI
          : `${SURUGA_DCD_JP_KAITORI}&search_word=&page=${page}`,
      Math.max(maxPagesPerQuery, 55),
      // New IDs can sit on late pages while early pages are already in TSV.
      { stopAfterEmptyPages: Number.POSITIVE_INFINITY },
    ),
  );

  // Bare used-stock category — covers whatever search_word would miss.
  rawLog.info(`\n=== Harvesting Suruga DCD category 501080113 ===`);
  count(
    await harvestSurugaDcdPages(
      "category",
      (page) =>
        page <= 1
          ? SURUGA_DCD_JP_CATEGORY
          : `${SURUGA_DCD_JP_CATEGORY}&page=${page}`,
      maxPagesPerQuery,
    ),
  );

  for (const q of queries) {
    const encoded = encodeURIComponent(q);
    rawLog.info(`\n=== Harvesting query: "${q}" ===`);
    const queryAdded = count(
      await harvestSurugaDcdPages(
        `"${q}"`,
        (page) =>
          `${SURUGA_DCD_JP_CATEGORY}&search_word=${encoded}&page=${page}`,
        maxPagesPerQuery,
      ),
    );
    surugaDcdLog.info(`Query "${q}" finished: added ${queryAdded}.`);
  }

  rawLog.info(
    `\n[suruga-dcd] Grand total new listings added: ${grandTotalAdded}`,
  );
  if (pages === 0) throw new Error("aucune page Suruga lisible");
  return { added: grandTotalAdded, pages };
}

const isDirectCli =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  harvestSurugaDcd();
}

export { normalizeChitoroshopImageUrl };
