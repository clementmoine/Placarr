/**
 * Scryfall bulk client — UA + cache under data/mtg/staging/scryfall/.
 *
 * Prefer bulk download over /cards crawl (Scryfall ToS + rate limits).
 */
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";

import { httpGet, HTTP_DEFAULT_USER_AGENT } from "@/lib/http/httpClient";
import {
  packCatalogDb,
  packStagingDir,
  packSyncedSourcePath,
} from "@/lib/packPaths";
import {
  catalogArtefactIsFresh,
  packCatalogIngestLedgerPath,
  readCatalogIngestLedger,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";

import { MTG_PACK_ID } from "../pack";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

export const SCRYFALL_UA = `${HTTP_DEFAULT_USER_AGENT} Scryfall-bulk`;
const BULK_META_URL = "https://api.scryfall.com/bulk-data";

export type ScryfallBulkType = "default_cards" | "all_cards";

const SCRYFALL_ARTEFACT = (type: ScryfallBulkType) => `scryfall:${type}`;

export type ScryfallCardFace = {
  name?: string;
  printed_name?: string;
  oracle_id?: string;
  illustration_id?: string;
  colors?: string[];
  image_uris?: { normal?: string; small?: string; large?: string };
};

export type ScryfallCard = {
  id: string;
  /** Identité de règles, la même pour toutes les rééditions. */
  oracle_id?: string;
  illustration_id?: string;
  printed_type_line?: string;
  colors?: string[];
  color_identity?: string[];
  legalities?: Record<string, string>;
  all_parts?: { id: string; component: string }[];
  name: string;
  /** Localized face name when `lang` ≠ English — prefer over `name`. */
  printed_name?: string;
  lang?: string;
  set?: string;
  collector_number?: string;
  rarity?: string;
  digital?: boolean;
  layout?: string;
  type_line?: string;
  finishes?: string[];
  image_uris?: { normal?: string; small?: string; large?: string };
  card_faces?: ScryfallCardFace[];
  released_at?: string;
  set_type?: string;
  /** Cadre imprimé et traitement, pour les masques de foil. */
  mtgo_id?: number;
  mana_cost?: string;
  power?: string;
  frame?: string;
  frame_effects?: string[];
  border_color?: string;
  full_art?: boolean;
  promo_types?: string[];
  security_stamp?: string;
};

type BulkListRow = {
  type: string;
  updated_at?: string;
  download_uri?: string;
  /** Scryfall now ships gzipped JSON Lines under this key. */
  jsonl_download_uri?: string;
  compressed_size?: number;
};

export function scryfallStagingDir(): string {
  return path.join(packStagingDir(MTG_PACK_ID), "scryfall");
}

export async function fetchScryfallBulkMeta(): Promise<BulkListRow[]> {
  const res = await httpGet<{ data?: BulkListRow[] }>(BULK_META_URL, {
    headers: {
      "User-Agent": SCRYFALL_UA,
      Accept: "application/json",
    },
    timeout: 60_000,
    hostProfile: "api",
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

function bulkDownloadUri(row: BulkListRow): string | null {
  return row.jsonl_download_uri?.trim() || row.download_uri?.trim() || null;
}

/**
 * Download + gunzip Scryfall bulk to staging (cached by updated_at).
 * Returns path to the uncompressed `.jsonl` (or legacy `.json`) file.
 *
 * When the durable ingest ledger already holds this `updated_at` and the pack
 * catalogue is seeded, returns `skippedFresh: true` with `path: null` — no
 * re-download even if staging was purged.
 */
export async function ensureScryfallBulkFile(
  type: ScryfallBulkType = "all_cards",
  opts: { force?: boolean } = {},
): Promise<{
  path: string | null;
  cardsApprox: number;
  updatedAt: string;
  skippedFresh?: boolean;
}> {
  const meta = await fetchScryfallBulkMeta();
  const row = meta.find((r) => r.type === type);
  const downloadUri = row ? bulkDownloadUri(row) : null;
  if (!row?.updated_at || !downloadUri) {
    throw new Error(`Scryfall bulk type « ${type} » introuvable`);
  }
  const stamp = row.updated_at.replace(/[:.]/g, "-");
  const dir = scryfallStagingDir();
  mkdirSync(dir, { recursive: true });
  const isJsonl = downloadUri.includes(".jsonl");
  const dest = path.join(
    dir,
    `${type}-${stamp}${isJsonl ? ".jsonl" : ".json"}`,
  );
  const metaPath = path.join(dir, `${type}.meta.json`);
  const ledgerPath = packCatalogIngestLedgerPath(MTG_PACK_ID);
  const ledger = readCatalogIngestLedger(ledgerPath);
  const artefactId = SCRYFALL_ARTEFACT(type);

  if (
    !opts.force &&
    catalogArtefactIsFresh(ledger, artefactId, row.updated_at) &&
    scryfallCatalogueLooksSeeded() &&
    // Liens (ADR-060) ou foils jamais relevés : le fichier du jour est relu.
    ["scryfall-relations.json", "scryfall-foils.json"].every((name) =>
      existsSync(packSyncedSourcePath(MTG_PACK_ID, name)),
    )
  ) {
    return {
      path: existsSync(dest) ? dest : null,
      cardsApprox: 0,
      updatedAt: row.updated_at,
      skippedFresh: true,
    };
  }

  if (!opts.force && existsSync(dest)) {
    writeJsonFile(metaPath, { type, updatedAt: row.updated_at, path: dest });
    return { path: dest, cardsApprox: 0, updatedAt: row.updated_at };
  }

  const gzPath = `${dest}.gz.partial`;
  const res = await httpGet<ArrayBuffer>(downloadUri, {
    headers: { "User-Agent": SCRYFALL_UA, Accept: "*/*" },
    responseType: "arraybuffer",
    timeout: 600_000,
    // all_cards gzip ≈ 400 MB ; leave headroom for growth.
    maxContentLength: 700 * 1024 * 1024,
    maxBodyLength: 700 * 1024 * 1024,
    hostProfile: "api",
    noDedup: true,
  });
  writeFileSync(gzPath, Buffer.from(res.data));

  const tmpOut = `${dest}.partial`;
  await pipeline(
    Readable.from(readFileSync(gzPath)),
    createGunzip(),
    createWriteStream(tmpOut),
  );
  renameSync(tmpOut, dest);
  try {
    const { unlinkSync } = await import("node:fs");
    unlinkSync(gzPath);
  } catch {
    /* ignore */
  }

  writeJsonFile(metaPath, {
    type,
    updatedAt: row.updated_at,
    path: dest,
    bytes: statSync(dest).size,
  });
  return { path: dest, cardsApprox: 0, updatedAt: row.updated_at };
}

/** After seed into catalog.sqlite — ledger + purge this bulk (and stale siblings). */
export function recordScryfallBulkPromotedAndPurge(input: {
  type: ScryfallBulkType;
  updatedAt: string;
  stagingPath: string;
}): void {
  const dir = scryfallStagingDir();
  recordCatalogPromoteAndPurgeStaging({
    ledgerPath: packCatalogIngestLedgerPath(MTG_PACK_ID),
    artefactId: SCRYFALL_ARTEFACT(input.type),
    contentHash: input.updatedAt,
    stagingPath: input.stagingPath,
  });
  // Drop other stamped dumps of the same type left from older syncs.
  try {
    for (const name of readdirSync(dir)) {
      if (!name.startsWith(`${input.type}-`)) continue;
      if (!name.endsWith(".jsonl") && !name.endsWith(".json")) continue;
      const abs = path.join(dir, name);
      if (abs === input.stagingPath) continue;
      try {
        unlinkSync(abs);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

function scryfallCatalogueLooksSeeded(): boolean {
  const dbPath = packCatalogDb(MTG_PACK_ID);
  if (!existsSync(dbPath)) return false;
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const row = db.prepare(`SELECT COUNT(*) AS n FROM prints`).get() as
        { n?: number } | undefined;
      return (row?.n ?? 0) > 1000;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

/** Stream-load bulk file — JSON Lines (current) or small JSON array (tests). */
export async function loadScryfallBulkCards(
  filePath: string,
): Promise<ScryfallCard[]> {
  if (filePath.endsWith(".json") && !filePath.endsWith(".jsonl")) {
    // Small fixture arrays only — never full Scryfall dumps as one string.
    const size = statSync(filePath).size;
    if (size < 50 * 1024 * 1024) {
      const raw = readJsonFile(filePath);
      if (Array.isArray(raw)) return raw as ScryfallCard[];
    }
  }
  const out: ScryfallCard[] = [];
  const rl = createInterface({
    input: createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    out.push(JSON.parse(trimmed) as ScryfallCard);
  }
  return out;
}

/** Front-face art URL for catalogue tiles. */
export function scryfallFrontImageUrl(card: ScryfallCard): string | null {
  const direct = card.image_uris?.normal ?? card.image_uris?.large ?? null;
  if (direct) return direct;
  const face = card.card_faces?.[0];
  return face?.image_uris?.normal ?? face?.image_uris?.large ?? null;
}

export function scryfallFrontName(card: ScryfallCard): string {
  // Foreign printings keep the EN oracle string in `name`; the face text is
  // `printed_name` (Scryfall docs). Prefer that so FR search finds « Éclair ».
  const printed = card.printed_name?.trim();
  if (printed) return printed;
  if (card.name?.trim()) {
    // DFC: "Front // Back" — keep full printed / oracle name.
    return card.name.trim();
  }
  const facePrinted = card.card_faces?.[0]?.printed_name?.trim();
  if (facePrinted) return facePrinted;
  return card.card_faces?.[0]?.name?.trim() || "Unknown";
}
