/**
 * YGOPRODeck API v7 — EN/FR titles + card images for Yu-Gi-Oh! TCG prints.
 *
 * Konami Neuron / db.yugioh-card.com has no public API; YGOPRODeck is the
 * community mirror (passcode + konami_id via misc). French `language=fr`
 * returns FR *names*; EN set codes (LOB-EN001…) stay EN printings — do not
 * mint `print_titles.lang=fr` for them. ScanFlip FR codes (LDD-F000) remain
 * separate printKeys with real FR faces.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { retry } from "@/lib/http/retry";
import { packCardDir, packLogsDir, packStagingDir } from "@/lib/packPaths";
import { dropMisfiledFaces } from "@/providers/shared/cardCatalogue/dropMisfiledFaces";
import {
  downloadCardFaceBytes,
  installCardFace,
} from "@/providers/shared/cardCatalogue/faceInstall";
import type {
  LocalPrintAssetWrite,
  LocalPrintsIndex,
  LocalPrintWrite,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  hashCatalogArtefactBytes,
  packCatalogIngestLedgerPath,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";

import { YUGIOH_PACK_ID } from "./pack";
import {
  formatYugiohReference,
  isYugiohFrRegionalNumber,
  parseYugiohPrintedCode,
  yugiohPrintKey,
} from "./printKey";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";
import { finiteNumber, trimmedString } from "@/lib/shared/coerce";

export const YGOPRODECK_CARDINFO =
  "https://db.ygoprodeck.com/api/v7/cardinfo.php";

const YGOPRODECK_ART = "art.ygoprodeck.webp";

const UA = "Mozilla/5.0 (compatible; Placarr/1.0; +https://github.com/placarr)";

export type YgoprodeckCardSet = {
  set_name?: string;
  set_code: string;
  set_rarity?: string;
  set_rarity_code?: string;
};

export type YgoprodeckCardImage = {
  id: number;
  image_url?: string;
  image_url_small?: string;
};

export type YgoprodeckCard = {
  id: number;
  name: string;
  type?: string;
  race?: string;
  frameType?: string;
  attribute?: string;
  level?: number;
  linkval?: number;
  archetype?: string;
  ygoprodeck_url?: string;
  misc_info?: { konami_id?: number }[];
  card_sets?: YgoprodeckCardSet[];
  card_images?: YgoprodeckCardImage[];
};

/** Ce qui sert à relier et à trier les cartes (ADR-060). */
export type YgoprodeckCardFacts = {
  frame: string | null;
  attribute: string | null;
  race: string | null;
  /** Niveau, rang ou classification lien selon le cadre. */
  level: number | null;
  archetype: string | null;
  konamiId: number | null;
  url: string | null;
};

export type YgoprodeckLedger = {
  source: string;
  observed: string;
  format: string;
  enCount: number;
  frCount: number;
  /** passcode → EN name */
  enNames: Record<string, string>;
  /** passcode → FR name */
  frNames: Record<string, string>;
  /** passcode → primary image URL */
  images: Record<string, string>;
  /** passcode → faits de jeu ; absent d'un relevé d'avant l'ADR-060. */
  cards?: Record<string, YgoprodeckCardFacts>;
  /** Expanded TCG printings from EN harvest */
  prints: {
    passcode: number;
    setCode: string;
    number: string;
    printed: string;
    rarity: string | null;
    /** Toutes, quand le code en a plusieurs. */
    rarities?: string[];
  }[];
};

export function ygoprodeckLedgerPath(): string {
  return path.join(packLogsDir(YUGIOH_PACK_ID), "ygoprodeck", "cards-tcg.json");
}

/** Legacy staging path (pre–promote→ledger). */
function legacyYgoprodeckLedgerPath(): string {
  return path.join(
    packStagingDir(YUGIOH_PACK_ID),
    "ygoprodeck",
    "cards-tcg.json",
  );
}

type PageMeta = {
  rows_remaining?: number;
  next_page_offset?: number;
  total_rows?: number;
};

async function fetchCardinfoPage(opts: {
  language?: string;
  offset: number;
  num: number;
  format?: string;
}): Promise<{ data: YgoprodeckCard[]; meta?: PageMeta }> {
  const params = new URLSearchParams();
  params.set("num", String(opts.num));
  params.set("offset", String(opts.offset));
  if (opts.format) params.set("format", opts.format);
  if (opts.language) params.set("language", opts.language);
  // `misc` porte l'identifiant Konami, le même dans toutes les bases.
  else params.set("misc", "yes");
  const url = `${YGOPRODECK_CARDINFO}?${params.toString()}`;
  const res = await retry(
    () =>
      httpGet<{ data?: YgoprodeckCard[]; meta?: PageMeta }>(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        timeout: 120_000,
        noDedup: true,
        validateStatus: (s) => s === 200,
      }),
    4,
    800,
  );
  return {
    data: res.data?.data ?? [],
    meta: res.data?.meta,
  };
}

async function harvestLanguage(opts: {
  language?: string;
  format?: string;
  maxCards?: number;
  pageSize?: number;
  delayMs?: number;
}): Promise<YgoprodeckCard[]> {
  const pageSize = Math.min(opts.pageSize ?? 100, 100);
  const delayMs = opts.delayMs ?? 120;
  const maxCards = opts.maxCards ?? Infinity;
  const out: YgoprodeckCard[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchCardinfoPage({
      language: opts.language,
      offset,
      num: pageSize,
      format: opts.format ?? "tcg",
    });
    out.push(...page.data);
    if (out.length >= maxCards) return out.slice(0, maxCards);
    const remaining = page.meta?.rows_remaining ?? 0;
    if (!page.data.length || remaining <= 0) break;
    offset = page.meta?.next_page_offset ?? offset + page.data.length;
    if (delayMs > 0) await sleep(delayMs);
  }
  return out;
}

/** Expand one API card into print rows (pure). */
export function expandYgoprodeckCardPrints(card: YgoprodeckCard): {
  passcode: number;
  setCode: string;
  number: string;
  printed: string;
  rarity: string | null;
  printKey: string;
}[] {
  const rows = [];
  for (const set of card.card_sets ?? []) {
    const parsed = parseYugiohPrintedCode(set.set_code);
    if (!parsed) continue;
    const printKey = yugiohPrintKey(parsed.set, parsed.number);
    if (!printKey) continue;
    rows.push({
      passcode: card.id,
      setCode: parsed.set,
      number: parsed.number,
      printed: parsed.printed,
      rarity: set.set_rarity?.trim() || set.set_rarity_code?.trim() || null,
      printKey,
    });
  }
  return rows;
}

export function primaryYgoprodeckImageUrl(card: YgoprodeckCard): string | null {
  const img = card.card_images?.[0];
  return img?.image_url?.trim() || null;
}

export function ygoprodeckCardFacts(card: YgoprodeckCard): YgoprodeckCardFacts {
  return {
    frame: trimmedString(card.frameType),
    attribute: trimmedString(card.attribute),
    race: trimmedString(card.race),
    level: finiteNumber(card.level ?? card.linkval),
    archetype: trimmedString(card.archetype),
    konamiId: finiteNumber(card.misc_info?.[0]?.konami_id),
    url: trimmedString(card.ygoprodeck_url),
  };
}

export async function harvestYugiohYgoprodeck(
  opts: {
    maxCards?: number;
    skipFr?: boolean;
  } = {},
): Promise<{ path: string; en: number; fr: number; prints: number }> {
  const enCards = await harvestLanguage({
    format: "tcg",
    maxCards: opts.maxCards,
  });
  const frCards = opts.skipFr
    ? []
    : await harvestLanguage({
        language: "fr",
        format: "tcg",
        maxCards: opts.maxCards,
      });

  const enNames: Record<string, string> = {};
  const frNames: Record<string, string> = {};
  const images: Record<string, string> = {};
  const cards: Record<string, YgoprodeckCardFacts> = {};
  const prints: YgoprodeckLedger["prints"] = [];
  const seenPrint = new Map<string, YgoprodeckLedger["prints"][number]>();

  for (const card of enCards) {
    const id = String(card.id);
    if (card.name?.trim()) enNames[id] = card.name.trim();
    cards[id] = ygoprodeckCardFacts(card);
    const img = primaryYgoprodeckImageUrl(card);
    if (img) images[id] = img;
    for (const row of expandYgoprodeckCardPrints(card)) {
      const known = seenPrint.get(row.printKey);
      if (known) {
        const { rarity } = row;
        const listed =
          known.rarities ?? [known.rarity].filter((r) => r !== null);
        if (rarity && !listed.includes(rarity)) {
          known.rarities = [...listed, rarity];
        }
        continue;
      }
      const print = {
        passcode: row.passcode,
        setCode: row.setCode,
        number: row.number,
        printed: row.printed,
        rarity: row.rarity,
      };
      seenPrint.set(row.printKey, print);
      prints.push(print);
    }
  }
  for (const card of frCards) {
    const id = String(card.id);
    if (card.name?.trim()) frNames[id] = card.name.trim();
    if (!images[id]) {
      const img = primaryYgoprodeckImageUrl(card);
      if (img) images[id] = img;
    }
  }

  const ledger: YgoprodeckLedger = {
    source: YGOPRODECK_CARDINFO,
    observed: new Date().toISOString().slice(0, 10),
    format: "tcg",
    enCount: enCards.length,
    frCount: frCards.length,
    enNames,
    frNames,
    images,
    cards,
    prints,
  };

  const out = ygoprodeckLedgerPath();
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(ledger)}\n`, "utf8");
  const contentHash = hashCatalogArtefactBytes(readFileSync(out));
  recordCatalogPromoteAndPurgeStaging({
    ledgerPath: packCatalogIngestLedgerPath(YUGIOH_PACK_ID),
    artefactId: "yugioh:ygoprodeck-tcg",
    contentHash,
    stagingPath: path.join(packStagingDir(YUGIOH_PACK_ID), "ygoprodeck"),
  });
  return {
    path: out,
    en: enCards.length,
    fr: frCards.length,
    prints: prints.length,
  };
}

export function loadYgoprodeckLedger(): YgoprodeckLedger | null {
  for (const p of [ygoprodeckLedgerPath(), legacyYgoprodeckLedgerPath()]) {
    if (!existsSync(p)) continue;
    try {
      const ledger = readJsonFile<YgoprodeckLedger>(p);
      if (p === legacyYgoprodeckLedgerPath()) {
        mkdirSync(path.dirname(ygoprodeckLedgerPath()), { recursive: true });
        writeFileSync(
          ygoprodeckLedgerPath(),
          `${JSON.stringify(ledger)}\n`,
          "utf8",
        );
      }
      return ledger;
    } catch {
      /* try next */
    }
  }
  return null;
}

export async function installYugiohYgoprodeck(
  index: LocalPrintsIndex,
  opts: {
    downloadFaces?: boolean;
    limit?: number;
    /** Prefer EN as catalogue original; FR titles when attested. */
    languages?: ("en" | "fr")[];
  } = {},
): Promise<{ prints: number; titles: number; faces: number }> {
  const ledger = loadYgoprodeckLedger();
  if (!ledger) return { prints: 0, titles: 0, faces: 0 };

  const langs = opts.languages ?? ["en", "fr"];
  let printsList = ledger.prints;
  if (opts.limit && opts.limit > 0)
    printsList = printsList.slice(0, opts.limit);

  const printRows: LocalPrintWrite[] = [];
  const assets: LocalPrintAssetWrite[] = [];
  let faces = 0;
  const downloadedPasscodes = new Map<string, Buffer>();

  for (const row of printsList) {
    const printKey = yugiohPrintKey(row.setCode, row.number);
    if (!printKey) continue;
    const id = String(row.passcode);
    const titles: { lang: string; fullName: string; rarity?: string | null }[] =
      [];
    if (langs.includes("en") && ledger.enNames[id]) {
      titles.push({
        lang: "en",
        fullName: ledger.enNames[id]!,
        rarity: row.rarity,
      });
    }
    /*
      FR name from YGOPRODeck is a translation, not a FR printing. Only attach
      `lang=fr` when the collector is itself a French regional code.
    */
    if (
      langs.includes("fr") &&
      ledger.frNames[id] &&
      isYugiohFrRegionalNumber(row.number)
    ) {
      titles.push({
        lang: "fr",
        fullName: ledger.frNames[id]!,
        rarity: row.rarity,
      });
    }
    if (!titles.length) {
      titles.push({
        lang: "en",
        fullName: formatYugiohReference(row.setCode, row.number),
        rarity: row.rarity,
      });
    }

    printRows.push({
      printKey,
      setCode: row.setCode,
      number: row.number,
      cardType: row.setCode,
      sourceUrl: `https://ygoprodeck.com/card/?search=${row.passcode}`,
      titles,
    });

    if (opts.downloadFaces === false) continue;
    const faceUrl = ledger.images[id];
    if (!faceUrl) continue;

    const destDir = packCardDir(YUGIOH_PACK_ID, {
      set: row.setCode,
      lang: "en",
      card: row.number,
    });
    const artName = YGOPRODECK_ART;
    const installed = await installCardFace({
      destDir,
      artName,
      url: faceUrl,
      webpQuality: 85,
      referer: "https://ygoprodeck.com/",
      fetchImage: async (url) => {
        let buf = downloadedPasscodes.get(id) ?? null;
        if (!buf) {
          buf = await downloadCardFaceBytes(url, {
            referer: "https://ygoprodeck.com/",
            timeoutMs: 40_000,
          });
          if (buf) downloadedPasscodes.set(id, buf);
        }
        return buf;
      },
    });
    if (!installed) continue;
    if (installed.downloaded) faces += 1;
    assets.push({
      printKey,
      lang: "en",
      art: installed.art,
      sourceUrl: faceUrl,
    });
  }

  let prints = 0;
  let titles = 0;
  if (printRows.length) {
    const w = index.writePrints(printRows);
    prints = w.prints;
    titles = w.titles;
  }
  if (assets.length) index.writeAssets(assets);

  // Drop FR title rows previously minted on EN/PT collectors (translations ≠ FR prints).
  purgeYgoprodeckFrTitlesOnNonFrPrints(index);

  dropYgoprodeckFacesFiledAsFrench(index);

  return { prints, titles, faces };
}

/**
 * Remove `print_titles.lang=fr` on collectors that are not French regional
 * printings (`en001`, `pt028`…). Keeps ScanFlip / ygocards FR codes.
 */
export function purgeYgoprodeckFrTitlesOnNonFrPrints(
  index: LocalPrintsIndex,
): number {
  const db = index.openForWrite();
  const result = db
    .prepare(
      `DELETE FROM print_titles
        WHERE lang = 'fr'
          AND print_key IN (
            SELECT print_key FROM prints p
             WHERE lower(p.number) NOT LIKE 'fr%'
               AND lower(p.number) NOT GLOB 'f[0-9]*'
          )`,
    )
    .run() as { changes?: number };
  return Number(result.changes ?? 0);
}

/**
 * YGOPRODeck ne sert que des images anglaises. Les Syncs d'avant en copiaient
 * dans le dossier français des tirages sans scan : on les retire, un tirage
 * français sans image reste un trou que les sources françaises peuvent combler.
 */
export function dropYgoprodeckFacesFiledAsFrench(
  index: LocalPrintsIndex,
): number {
  const rows = (index
    .ensure()
    ?.prepare(
      `SELECT print_key AS printKey, lang, art FROM print_assets
        WHERE lang = 'fr' AND art = ?`,
    )
    .all(YGOPRODECK_ART) ?? []) as {
    printKey: string;
    lang: string;
    art: string;
  }[];
  if (rows.length) dropMisfiledFaces(index, YUGIOH_PACK_ID, rows);
  return rows.length;
}
