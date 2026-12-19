/**
 * TCDB (tcdb.com, Trading Card Database) → recto + verso par carte Leclerc.
 *
 * La Sync récupère les galeries via le transport scrape/Byparr partagé et les
 * images via HTTP puis Byparr en repli. Les réponses réutilisables sont
 * conservées en staging famille (`data/leclerc/staging/tcdb/`) :
 * - `gallery.txt` — galeries des sets E.Leclerc, une ligne par carte
 *   `<cid> <n° TCDB> <nom> <F|B|FB>` sous chaque en-tête `#<sid> <nom du set>` ;
 * - `images/<sid>-<cid>{Fr,Bk}.jpg` — versions « Large » (~525×718).
 *
 * La Sync écrit le ledger
 * `data/leclerc/sources/tcdb-<set>-faces.json` (fiche ouvrable par carte),
 * pose le recto en face candidate `art.tcdb.jpg` (le moteur de priorité
 * choisit l'affichage) et le verso propre à chaque carte en `back.tcdb.jpg`
 * (dos de jeu, jetons Cosmic Shells, pièces de puzzle).
 *
 * Quand une galerie reprend le même fichier de verso pour toutes ses cartes,
 * ce verso est le dos du set (ou le papier d'un autocollant), pas un dos propre
 * à la carte : il est posé une seule fois en candidat de dos commun
 * `back.tcdb.jpg` dans le dossier du set, à côté du dos déjà affiché.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { load, type CheerioAPI } from "cheerio";
import sharp from "sharp";

import { packCardDir, packStagingDir } from "@/lib/packPaths";
import { elementLine } from "@/providers/shared/jsonLdHtml";
import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import { flareSolverrDownloadImages } from "@/lib/http/flareSolverr";
import { sharedStockBackHash } from "@/providers/shared/cardCatalogue/discoverDistinctBacks";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { bestArtFile } from "./collexFaces";
import { leclercWatermarkCheck } from "./faceWatermarks";
import {
  LECLERC_FAMILY_PACK_ID,
  leclercSourcePath,
  leclercSyncedSourcePath,
} from "./curatedPaths";
import { leclercOpForSetCode } from "./pack";
import { leclercPrintKey } from "./printKey";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";
import { decodeHtmlEntities } from "@/lib/text/html";

export const TCDB_LECLERC_SOURCE_ID = "tcdb";
const LANG = "fr";
const ORIGIN = "https://www.tcdb.com";

/**
 * Numéro TCDB → numéro catalogue. Le numéro TCDB est celui imprimé sur la
 * carte ; seuls changent le remplissage (`001`) et le préfixe des lignes
 * annexes (dos de jeu `j01`, cartes mémoire `c01`).
 */
type TcdbNumbering = {
  prefix: string;
  width: number;
  /** Numéros non numériques chez TCDB → numéro catalogue (avec citation). */
  letters?: Readonly<Record<string, string>>;
  lettersSource?: string;
};

export type TcdbLeclercSet = {
  sid: string;
  setCode: string;
  galleryUrl: string;
  numbering: TcdbNumbering;
};

const PLAIN: TcdbNumbering = { prefix: "", width: 3 };

function set(
  sid: string,
  slug: string,
  setCode: string,
  numbering: TcdbNumbering = PLAIN,
): TcdbLeclercSet {
  return {
    sid,
    setCode,
    galleryUrl: `${ORIGIN}/Gallery.cfm/sid/${sid}/${slug}`,
    numbering,
  };
}

/** Sets E.Leclerc de la recherche TCDB Non-Sport « leclerc » (2026-11-26). */
export const TCDB_LECLERC_SETS: readonly TcdbLeclercSet[] = [
  set("457234", "2015-E.Leclerc-Star-Wars-Cosmic-Shells", "sw15"),
  set("457236", "2016-E.Leclerc-Star-Wars-Cosmic-Shells-II", "sw16"),
  set("457201", "2018-E.Leclerc-Star-Wars", "sw18"),
  set("465306", "2019-Leclerc-Star-Wars:-Ma%C3%AEtriser-la-Force", "sw19", {
    ...PLAIN,
    // TCDB numérote A–H les 8 stickers que l'album et Coleka numérotent
    // 089–096 : mêmes personnages, même ordre (contrôle 2026-11-26).
    letters: {
      A: "089",
      B: "090",
      C: "091",
      D: "092",
      E: "093",
      F: "094",
      G: "095",
      H: "096",
    },
    lettersSource:
      "https://www.coleka.com/fr/cartes-de-collection/cartes-star-wars/autres-cartes-star-wars/star-wars-maitriser-la-force-leclerc-2019_r11922",
  }),
  set(
    "465307",
    "2019-Leclerc-Star-Wars:-Ma%C3%AEtriser-la-Force---Sticker-Backs",
    "sw19",
    { prefix: "j", width: 2 },
  ),
  set("470099", "2020-Leclerc-Marvel:-Deviens-un-H%C3%A9ros", "marvel20"),
  set(
    "470102",
    "2020-Leclerc-Marvel:-Deviens-un-H%C3%A9ros---Sticker-Backs",
    "marvel20",
    {
      prefix: "c",
      width: 2,
    },
  ),
  set(
    "454652",
    "2021-E.Leclerc-Marvel:-R%C3%A9v%C3%A8le-ton-Pouvoir",
    "marvel21",
  ),
  set("454491", "2022-E.Leclerc-Marvel:-Pars-en-Mission", "marvel22"),
  set("454641", "2023-E.Leclerc-Marvel:-D%C3%A9fie-tes-H%C3%A9ros", "marvel23"),
  set(
    "463876",
    "2024-E.Leclerc-Marvel:-Explore-L'Univers-Marvel-avec-Groot",
    "marvel24",
  ),
];

export function tcdbLeclercCatalogueNumber(
  spec: Pick<TcdbLeclercSet, "numbering">,
  tcdbNumber: string,
): string | null {
  const { prefix, width, letters } = spec.numbering;
  const raw = tcdbNumber.trim();
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n > 0 ? `${prefix}${String(n).padStart(width, "0")}` : null;
  }
  return letters?.[raw.toUpperCase()] ?? null;
}

export type TcdbGalleryCard = {
  cid: string;
  tcdbNumber: string;
  name: string;
  front: boolean;
  back: boolean;
};

export type TcdbGallerySet = {
  sid: string;
  setName: string;
  cards: TcdbGalleryCard[];
};

const CARD_LINE = /^(\d+)\s+(\S+)\s+(.+?)\s+(FB|F|B)$/;

export function parseTcdbGalleryDump(text: string): TcdbGallerySet[] {
  const sets: TcdbGallerySet[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const header = trimmed.match(/^#(\d+)\s+(.*)$/);
    if (header) {
      sets.push({ sid: header[1]!, setName: header[2]!.trim(), cards: [] });
      continue;
    }
    const current = sets.at(-1);
    const m = trimmed.match(CARD_LINE);
    if (!current || !m) continue;
    current.cards.push({
      cid: m[1]!,
      tcdbNumber: m[2]!,
      name: m[3]!,
      front: m[4]!.includes("F"),
      back: m[4]!.includes("B"),
    });
  }
  return sets;
}

function decodeTcdbText(value: string): string {
  const decoded = decodeHtmlEntities(value);
  if (!decoded.includes("%")) return decoded;
  try {
    return decodeURIComponent(decoded);
  } catch {
    return decoded;
  }
}

function tcdbSlugName(slug: string): string {
  return decodeTcdbText(slug).replace(/-/g, " ").replace(/\s+/g, " ").trim();
}

type Row = ReturnType<CheerioAPI>;

/**
 * Nom de la carte dans sa ligne : le personnage lié, sinon le `title` du lien,
 * sinon son texte (s'il n'est pas qu'un numéro), sinon le texte du titre
 * `<h3>` après le numéro (« 1 - Bienvenue dans L'Univers Marvel! »), qui garde
 * apostrophes et accents que le slug perd.
 */
function tcdbCardName(
  $: CheerioAPI,
  row: Row,
  anchor: Row,
  anchorText: string,
): string | null {
  const person = row.find('a[href*="/Person.cfm/"]').first().text().trim();
  if (person) return person;
  const title = anchor.attr("title")?.trim();
  if (title) return title;
  if (anchorText && !/^(?:\d+|[A-H]|view\s*card|details?)$/i.test(anchorText)) {
    return anchorText;
  }
  const heading = row.find("h3").first();
  if (heading.length) {
    const own = heading.clone();
    own.find("font, em, div").remove();
    const text = (elementLine(own) ?? "").match(
      /^\s*(?:\d+|[A-H])\s*-\s*(.+?)\s*$/i,
    )?.[1];
    if (text) return text;
  }
  return null;
}

const VIEW_CARD = /\/ViewCard\.cfm\/sid\/(\d+)\/cid\/(\d+)\/([^?#]+)/i;

/** Extrait les cartes d'une page de galerie TCDB, sans inventer les faces absentes. */
export function parseTcdbGalleryHtml(
  html: string,
  spec: TcdbLeclercSet,
): TcdbGalleryCard[] {
  const $ = load(html);
  const numberPattern = spec.numbering.letters ? "(\\d+|[A-H])" : "(\\d+)";
  const cardSuffix = new RegExp(`^.*-${numberPattern}-(.+)$`, "i");
  const byCid = new Map<string, TcdbGalleryCard>();
  for (const link of $('a[href*="/ViewCard.cfm/"]').toArray()) {
    const anchor = $(link);
    const match = anchor.attr("href")?.match(VIEW_CARD);
    if (!match || match[1] !== spec.sid) continue;
    const cid = match[2]!;
    const slug = decodeTcdbText(match[3]!);
    const numberName = slug.match(cardSuffix);
    if (!numberName) continue;
    const row = anchor.closest("tr");
    // Sans tableau, la page entière fait une seule ligne (comme avant).
    const scope = row.length ? row : $.root();
    const anchorText = elementLine(anchor) ?? "";
    const existing = byCid.get(cid);
    const rowName = tcdbCardName($, scope, anchor, anchorText);
    const printedNumber = /^\s*(\d+|[A-H])\s*$/i.exec(anchorText)?.[1];
    const hasImage = (side: "Fr" | "Bk") =>
      scope
        .find("img[src]")
        .toArray()
        .some((img) =>
          new RegExp(
            `Images/Cards/.*${spec.sid}-${cid}${side}\\.jpg`,
            "i",
          ).test($(img).attr("src") ?? ""),
        );
    byCid.set(cid, {
      cid,
      tcdbNumber: printedNumber ?? existing?.tcdbNumber ?? numberName[1]!,
      name: rowName ?? existing?.name ?? tcdbSlugName(numberName[2]!),
      front: Boolean(existing?.front) || hasImage("Fr"),
      back: Boolean(existing?.back) || hasImage("Bk"),
    });
  }
  return [...byCid.values()];
}

export type TcdbLeclercHarvestDeps = {
  stagingDir: string;
  maxPages?: number;
  fetchPage?: (url: string) => Promise<string | null>;
  fetchImage?: (url: string, referer: string) => Promise<Buffer | null>;
  sleep?: (ms: number) => Promise<void>;
};

export type TcdbLeclercHarvestReport = {
  cards: number;
  grand: number;
  small: number;
  refused: number;
};

function smallImageUrl(sid: string, cid: string, side: "Fr" | "Bk"): string {
  return `${ORIGIN}/Images/Cards/Non-Sport/${sid}/${sid}-${cid}${side}.jpg`;
}

function tcdbSetName(spec: TcdbLeclercSet): string {
  const slug = spec.galleryUrl.split("/").at(-1) ?? spec.sid;
  return decodeTcdbText(slug)
    .replace(/---/g, " __TCDB_DASH__ ")
    .replace(/-/g, " ")
    .replace(/__TCDB_DASH__/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function renderTcdbGalleryDump(sets: readonly TcdbGallerySet[]): string {
  return `${sets
    .map((set) =>
      [
        `#${set.sid} ${set.setName}`,
        ...set.cards.map((card) =>
          `${card.cid} ${card.tcdbNumber} ${card.name} ${
            card.front && card.back
              ? "FB"
              : card.front
                ? "F"
                : card.back
                  ? "B"
                  : ""
          }`.trimEnd(),
        ),
      ].join("\n"),
    )
    .join("\n")}\n`;
}

function isJpeg(buffer: Buffer | null): buffer is Buffer {
  return Boolean(
    buffer &&
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff,
  );
}

async function stagedImageFormat(
  file: string,
): Promise<"grand" | "small" | null> {
  if (!existsSync(file)) return null;
  const buffer = readFileSync(file);
  if (!isJpeg(buffer)) return null;
  try {
    const metadata = await sharp(buffer).metadata();
    return metadata.width && metadata.height && metadata.width >= 400
      ? "grand"
      : "small";
  } catch {
    return null;
  }
}

async function defaultFetchTcdbImage(
  url: string,
  referer: string,
): Promise<Buffer | null> {
  const direct = await downloadCardFaceBytes(url, {
    referer,
    minBytes: 800,
    timeoutMs: 40_000,
  });
  if (isJpeg(direct)) return direct;
  const flare = await flareSolverrDownloadImages(referer, [url], 30_000);
  const result = flare.find((image) => image.url === url)?.buffer ?? null;
  return isJpeg(result) ? result : null;
}

/** Fetch des galeries et des images TCDB dans le staging rejouable. */
export async function harvestTcdbLeclercSet(
  spec: TcdbLeclercSet,
  opts: TcdbLeclercHarvestDeps,
): Promise<TcdbLeclercHarvestReport> {
  const stagingDir = opts.stagingDir;
  const imagesDir = path.join(stagingDir, "images");
  mkdirSync(imagesDir, { recursive: true });
  const fetchPage =
    opts.fetchPage ??
    ((url: string) =>
      fetchTextWithFlareFallback(url, {
        flareMaxTimeoutMs: 60_000,
        responseType: "text",
        timeout: 65_000,
      }));
  const fetchImage = opts.fetchImage ?? defaultFetchTcdbImage;
  const wait = opts.sleep ?? sleep;

  const byCid = new Map<string, TcdbGalleryCard>();
  let reachedEnd = false;
  for (let pageIndex = 1; pageIndex <= (opts.maxPages ?? 200); pageIndex += 1) {
    const url =
      pageIndex === 1
        ? spec.galleryUrl
        : `${spec.galleryUrl}?PageIndex=${pageIndex}`;
    const html = await fetchPage(url);
    if (!html) {
      throw new Error(
        `TCDB ${spec.sid} gallery fetch failed at page ${pageIndex}`,
      );
    }
    const cards = parseTcdbGalleryHtml(html, spec);
    if (!cards.length) {
      reachedEnd = true;
      break;
    }
    let added = 0;
    for (const card of cards) {
      if (!byCid.has(card.cid)) {
        byCid.set(card.cid, card);
        added += 1;
      }
    }
    if (!added) {
      throw new Error(`TCDB ${spec.sid} gallery repeated page ${pageIndex}`);
    }
  }

  if (!reachedEnd) {
    throw new Error(`TCDB ${spec.sid} gallery exceeded the page limit`);
  }
  const cards = [...byCid.values()];
  if (!cards.length) {
    throw new Error(`TCDB ${spec.sid} gallery contained no readable cards`);
  }
  const nextSet: TcdbGallerySet = {
    sid: spec.sid,
    setName: tcdbSetName(spec),
    cards,
  };
  const galleryPath = path.join(stagingDir, "gallery.txt");
  const previousSets = existsSync(galleryPath)
    ? parseTcdbGalleryDump(readFileSync(galleryPath, "utf8"))
    : [];
  const preservedSets = previousSets.filter((set) => set.sid !== spec.sid);
  const setPosition = previousSets.findIndex((set) => set.sid === spec.sid);
  preservedSets.splice(
    setPosition < 0 ? preservedSets.length : setPosition,
    0,
    nextSet,
  );
  writeFileSync(galleryPath, renderTcdbGalleryDump(preservedSets));

  const report: TcdbLeclercHarvestReport = {
    cards: cards.length,
    grand: 0,
    small: 0,
    refused: 0,
  };
  const smallFallbacks: Array<{ card: TcdbGalleryCard; side: "Fr" | "Bk" }> =
    [];
  let consecutiveLargeRefusals = 0;
  const fetchLarge = async (url: string): Promise<Buffer | null> => {
    const buffer = await fetchImage(url, spec.galleryUrl);
    await wait(1_500);
    if (isJpeg(buffer)) {
      consecutiveLargeRefusals = 0;
      return buffer;
    }
    consecutiveLargeRefusals += 1;
    if (consecutiveLargeRefusals >= 5) {
      await wait(120_000);
      consecutiveLargeRefusals = 0;
    }
    return null;
  };
  for (const card of cards) {
    for (const side of [
      ["Fr", card.front],
      ["Bk", card.back],
    ] as const) {
      if (!side[1]) continue;
      const sideName = side[0];
      const imagePath = path.join(
        imagesDir,
        `${spec.sid}-${card.cid}${sideName}.jpg`,
      );
      const existingFormat = await stagedImageFormat(imagePath);
      if (existingFormat === "grand") {
        report.grand += 1;
        continue;
      }
      if (existingFormat === "small") {
        report.small += 1;
        smallFallbacks.push({ card, side: sideName });
        continue;
      }
      const grandUrl = largeImageUrl(spec.sid, card.cid, sideName);
      const smallUrl = smallImageUrl(spec.sid, card.cid, sideName);
      const large = await fetchLarge(grandUrl);
      if (large) {
        report.grand += 1;
        writeFileSync(imagePath, large);
        continue;
      }
      const buffer = await fetchImage(smallUrl, spec.galleryUrl);
      await wait(1_500);
      if (!buffer) {
        report.refused += 1;
        continue;
      }
      if (!isJpeg(buffer)) {
        report.refused += 1;
        continue;
      }
      report.small += 1;
      writeFileSync(imagePath, buffer);
      smallFallbacks.push({ card, side: sideName });
    }
  }
  for (const { card, side } of smallFallbacks) {
    const imagePath = path.join(
      imagesDir,
      `${spec.sid}-${card.cid}${side}.jpg`,
    );
    const large = await fetchLarge(largeImageUrl(spec.sid, card.cid, side));
    if (!large) continue;
    writeFileSync(imagePath, large);
    report.small -= 1;
    report.grand += 1;
  }
  return report;
}

export type TcdbLeclercLedgerItem = {
  sid: string;
  cid: string;
  tcdbNumber: string;
  /** Numéro catalogue Leclerc, `null` quand TCDB n'en donne pas de lisible. */
  number: string | null;
  name: string;
  cardUrl: string;
  frontUrl: string | null;
  backUrl: string | null;
};

export type TcdbLeclercLedger = {
  source: string;
  observed: string;
  setCode: string;
  galleries: string[];
  items: TcdbLeclercLedgerItem[];
};

function largeImageUrl(sid: string, cid: string, side: "Fr" | "Bk"): string {
  return `${ORIGIN}/Images/Large/Non-Sport/${sid}/${sid}-${cid}${side}.jpg`;
}

export function buildTcdbLeclercLedger(
  setCode: string,
  dump: readonly TcdbGallerySet[],
  observed: string,
): TcdbLeclercLedger {
  const specs = TCDB_LECLERC_SETS.filter((s) => s.setCode === setCode);
  const items: TcdbLeclercLedgerItem[] = [];
  for (const spec of specs) {
    const gallery = dump.find((g) => g.sid === spec.sid);
    for (const card of gallery?.cards ?? []) {
      items.push({
        sid: spec.sid,
        cid: card.cid,
        tcdbNumber: card.tcdbNumber,
        number: tcdbLeclercCatalogueNumber(spec, card.tcdbNumber),
        name: card.name,
        cardUrl: `${ORIGIN}/ViewCard.cfm/sid/${spec.sid}/cid/${card.cid}`,
        frontUrl: card.front ? largeImageUrl(spec.sid, card.cid, "Fr") : null,
        backUrl: card.back ? largeImageUrl(spec.sid, card.cid, "Bk") : null,
      });
    }
  }
  return {
    source:
      "tcdb.com — galeries des sets E.Leclerc (fetch Sync via HTTP/Byparr)",
    observed,
    setCode,
    galleries: specs.map((s) => s.galleryUrl),
    items,
  };
}

export function tcdbLeclercStagingDir(): string {
  return path.join(packStagingDir(LECLERC_FAMILY_PACK_ID), "tcdb");
}

function ledgerFileName(setCode: string): string {
  return `tcdb-${setCode}-faces.json`;
}

/** Ledger depuis le dump de staging ; `null` sans dump ni set TCDB déclaré. */
export function writeTcdbLeclercLedger(
  setCode: string,
  opts: { dumpPath?: string; ledgerPath?: string; observed?: string } = {},
): { items: number } | null {
  if (!TCDB_LECLERC_SETS.some((s) => s.setCode === setCode)) return null;
  const dumpPath =
    opts.dumpPath ?? path.join(tcdbLeclercStagingDir(), "gallery.txt");
  if (!existsSync(dumpPath)) return null;
  const ledger = buildTcdbLeclercLedger(
    setCode,
    parseTcdbGalleryDump(readFileSync(dumpPath, "utf8")),
    opts.observed ?? new Date().toISOString(),
  );
  if (!ledger.items.length) return { items: 0 };
  const ledgerPath =
    opts.ledgerPath ?? leclercSyncedSourcePath(ledgerFileName(setCode));
  writeJsonFile(ledgerPath, ledger);
  return { items: ledger.items.length };
}

export async function installTcdbLeclercFaces(
  index: {
    listRowsForLanguage: (
      lang?: string,
    ) => readonly { number: string; fullName: string | null }[];
    writeAssets: LocalPrintsIndex["writeAssets"];
    clearBacks: LocalPrintsIndex["clearBacks"];
  },
  setCode: string,
  opts: {
    ledgerPath?: string;
    imagesDir?: string;
    cardDir?: (number: string) => string;
  } = {},
): Promise<{
  faces: number;
  backs: number;
  /** Cartes dont le verso TCDB est le dos commun de leur galerie. */
  stockBacks: number;
  kept: number;
  missingImages: string[];
  unmatched: string[];
}> {
  const result = {
    faces: 0,
    backs: 0,
    stockBacks: 0,
    kept: 0,
    missingImages: [] as string[],
    unmatched: [] as string[],
  };
  const ledgerPath =
    opts.ledgerPath ?? leclercSourcePath(ledgerFileName(setCode));
  if (!existsSync(ledgerPath)) return result;
  const ledger = readJsonFile<TcdbLeclercLedger>(ledgerPath);
  const imagesDir =
    opts.imagesDir ?? path.join(tcdbLeclercStagingDir(), "images");
  const op = leclercOpForSetCode(setCode);
  const cardDir =
    opts.cardDir ??
    ((number: string) =>
      packCardDir(op?.packId ?? `leclerc/${setCode}`, {
        set: setCode,
        lang: LANG,
        card: number,
      }));
  const known = new Set(index.listRowsForLanguage(LANG).map((r) => r.number));

  const stagedBack = (item: TcdbLeclercLedgerItem): Buffer | null => {
    if (!item.backUrl) return null;
    const file = path.join(imagesDir, `${item.sid}-${item.cid}Bk.jpg`);
    if (!existsSync(file)) return null;
    const bytes = readFileSync(file);
    return isJpeg(bytes) ? bytes : null;
  };
  const stockBySid = stockBacksBySid(ledger.items, stagedBack);
  const stockFile = stockBackFileNames(stockBySid);
  const stockInstalled = new Set<string>();
  const cleared: Parameters<LocalPrintsIndex["clearBacks"]>[0][number][] = [];

  const assets: Parameters<LocalPrintsIndex["writeAssets"]>[0][number][] = [];
  for (const item of ledger.items) {
    const printKey =
      item.number && known.has(item.number)
        ? leclercPrintKey(setCode, item.number)
        : null;
    if (!item.number || !printKey) {
      result.unmatched.push(item.number ?? `${item.sid}:${item.tcdbNumber}`);
      continue;
    }
    const front = path.join(imagesDir, `${item.sid}-${item.cid}Fr.jpg`);
    const back = path.join(imagesDir, `${item.sid}-${item.cid}Bk.jpg`);
    const hasFront =
      Boolean(item.frontUrl) &&
      existsSync(front) &&
      isJpeg(readFileSync(front));
    const stock = item.backUrl ? stockBySid.get(item.sid) : undefined;
    const hasBack = !stock && stagedBack(item) !== null;
    if (!hasFront && !hasBack && !stock) {
      result.missingImages.push(item.number);
      continue;
    }
    const dir = cardDir(item.number);
    mkdirSync(dir, { recursive: true });
    const backFile = `back.${TCDB_LECLERC_SOURCE_ID}.jpg`;
    if (stock) {
      result.stockBacks += 1;
      // Le dos commun posé par carte lors d'une Sync précédente est retiré
      // (il reste en staging) : un seul exemplaire, au niveau du set.
      rmSync(path.join(dir, backFile), { force: true });
      cleared.push({ printKey, lang: LANG, back: backFile });
      const setDir = path.dirname(dir);
      const name = stockFile.get(item.sid)!;
      if (!stockInstalled.has(item.sid)) {
        copyFileSync(back, path.join(setDir, name));
        stockInstalled.add(item.sid);
      }
    }
    const asset: (typeof assets)[number] = {
      printKey,
      lang: LANG,
    };
    if (hasFront) {
      const art = `art.${TCDB_LECLERC_SOURCE_ID}.jpg`;
      copyFileSync(front, path.join(dir, art));
      // Candidate gardée sur disque ; l'index ne pointe dessus que si elle gagne.
      if (
        (await bestArtFile(
          dir,
          leclercWatermarkCheck(setCode, item.number),
        )) === art
      ) {
        asset.art = art;
        result.faces += 1;
      } else {
        result.kept += 1;
      }
    }
    if (hasBack) {
      copyFileSync(back, path.join(dir, backFile));
      asset.back = backFile;
      result.backs += 1;
    }
    // `source_url` est la provenance du recto affiché : un verso seul ne
    // la réécrit pas (la face d'une autre source garde sa citation).
    if (asset.art) asset.sourceUrl = item.cardUrl;
    if (asset.art || asset.back) assets.push(asset);
  }
  if (assets.length) index.writeAssets(assets);
  if (cleared.length) index.clearBacks(cleared);
  return result;
}

/** Galerie TCDB → hash du verso qu'elle reprend pour toutes ses cartes. */
function stockBacksBySid(
  items: readonly TcdbLeclercLedgerItem[],
  stagedBack: (item: TcdbLeclercLedgerItem) => Buffer | null,
): Map<string, string> {
  const backsBySid = new Map<string, Buffer[]>();
  for (const item of items) {
    if (!item.backUrl) continue;
    const bytes = stagedBack(item);
    const list = backsBySid.get(item.sid) ?? [];
    // Un verso annoncé mais pas en staging : on ne peut pas conclure.
    list.push(bytes ?? Buffer.from(`${item.sid}-${item.cid}`));
    backsBySid.set(item.sid, list);
  }
  const out = new Map<string, string>();
  for (const [sid, backs] of backsBySid) {
    const hash = sharedStockBackHash(backs);
    if (hash) out.set(sid, hash);
  }
  return out;
}

/**
 * Nom du candidat de dos commun par galerie : `back.tcdb.jpg`, ou un nom par
 * galerie quand un même set en a plusieurs distincts (cartes + autocollants).
 */
function stockBackFileNames(
  stockBySid: ReadonlyMap<string, string>,
): Map<string, string> {
  const distinct = new Set(stockBySid.values());
  const out = new Map<string, string>();
  for (const sid of stockBySid.keys()) {
    out.set(
      sid,
      distinct.size > 1
        ? `back.${TCDB_LECLERC_SOURCE_ID}-${sid}.jpg`
        : `back.${TCDB_LECLERC_SOURCE_ID}.jpg`,
    );
  }
  return out;
}

export type TcdbLeclercSyncReport = {
  harvests: Array<{
    sid: string;
    report: TcdbLeclercHarvestReport | null;
    error?: string;
  }>;
  ledger: { items: number } | null;
  installed: Awaited<ReturnType<typeof installTcdbLeclercFaces>> | null;
};

/**
 * Étape Sync TCDB d'une opération : fetch de chaque galerie, puis ledger +
 * faces depuis le staging. Un fetch en échec (Cloudflare, Byparr absent) est
 * rapporté sans casser la Sync : le staging déjà présent reste installé.
 */
export async function syncTcdbLeclercFaces(
  index: Parameters<typeof installTcdbLeclercFaces>[0],
  setCode: string,
  opts: {
    harvest?: typeof harvestTcdbLeclercSet;
    stagingDir?: string;
    ledgerPath?: string;
    cardDir?: (number: string) => string;
  } = {},
): Promise<TcdbLeclercSyncReport> {
  const stagingDir = opts.stagingDir ?? tcdbLeclercStagingDir();
  const harvest = opts.harvest ?? harvestTcdbLeclercSet;
  const harvests: TcdbLeclercSyncReport["harvests"] = [];
  for (const spec of TCDB_LECLERC_SETS.filter((s) => s.setCode === setCode)) {
    try {
      harvests.push({
        sid: spec.sid,
        report: await harvest(spec, { stagingDir }),
      });
    } catch (error) {
      harvests.push({
        sid: spec.sid,
        report: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const ledger = writeTcdbLeclercLedger(setCode, {
    dumpPath: path.join(stagingDir, "gallery.txt"),
    ledgerPath: opts.ledgerPath,
  });
  const installed = ledger
    ? await installTcdbLeclercFaces(index, setCode, {
        ledgerPath: opts.ledgerPath,
        imagesDir: path.join(stagingDir, "images"),
        cardDir: opts.cardDir,
      })
    : null;
  return { harvests, ledger, installed };
}
