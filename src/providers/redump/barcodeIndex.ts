/**
 * Index local code-barres → disques Redump, construit par la Sync catalogue
 * depuis l'export `/barcodes/` (≈ 78 000 disques). Le scan n'ouvre que cet
 * index ; seule la fiche du disque trouvé est lue en ligne (et mise en cache).
 */
import { existsSync, mkdirSync, promises as fs } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { downloadRemoteArtifactIfChanged } from "@/providers/shared/remoteArtifactFreshness";
import {
  replaceSqliteLiveFile,
  unlinkSqliteSidecars,
} from "@/providers/shared/sqliteLiveReplace";

import {
  REDUMP_BASE_URL,
  parseRedumpBarcodeExport,
  type RedumpBarcodeRow,
} from "./parse";

import { readZipText } from "@/providers/shared/zipArchive";
import { createSqliteIndexHandle } from "@/providers/shared/sqliteIndexHandle";
import { packCacheDir } from "@/lib/packPaths";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const redumpLog = createLog("Redump");
export const REDUMP_INDEX_SCHEMA_VERSION = "1";

function cacheDir(): string {
  return packCacheDir("redump", "REDUMP_CACHE_DIR");
}

const index = createSqliteIndexHandle({
  file: () => getRedumpIndexPath(),
  schemaVersion: REDUMP_INDEX_SCHEMA_VERSION,
  label: "Redump",
});

export function getRedumpIndexPath(): string {
  return path.join(cacheDir(), "redump.sqlite");
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE index_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE barcodes (code TEXT NOT NULL, discId INTEGER NOT NULL);
    CREATE INDEX idx_barcodes_code ON barcodes(code);
  `);
}

/** Clé de recherche : sans zéros de tête (UPC-A ↔ EAN-13 « 0… »). */
export function redumpBarcodeKey(code: string): string {
  return code.replace(/[^\d]/g, "").replace(/^0+/, "");
}

export function loadRedumpBarcodesIntoDb(
  db: DatabaseSync,
  rows: RedumpBarcodeRow[],
): number {
  const insert = db.prepare(
    "INSERT INTO barcodes (code, discId) VALUES (?, ?)",
  );
  let count = 0;
  for (const row of rows) {
    for (const code of new Set(row.barcodes.map(redumpBarcodeKey))) {
      if (!code) continue;
      insert.run(code, row.discId);
      count += 1;
    }
  }
  db.prepare(
    "INSERT INTO index_meta (key, value) VALUES ('schema_version', ?)",
  ).run(REDUMP_INDEX_SCHEMA_VERSION);
  return count;
}

/** Sync : retélécharge l'export s'il a changé, reconstruit l'index. */
export async function buildRedumpBarcodeIndex(): Promise<DatabaseSync | null> {
  const dir = cacheDir();
  mkdirSync(dir, { recursive: true });
  const zipPath = path.join(dir, "barcodes.zip");
  const downloaded = await downloadRemoteArtifactIfChanged({
    url: readEnv("REDUMP_BARCODES_URL") || `${REDUMP_BASE_URL}/barcodes/`,
    destPath: zipPath,
    metaPath: path.join(dir, "barcodes.source.json"),
    timeoutMs: 5 * 60_000,
    maxContentLength: 64 * 1024 * 1024,
  });
  const live = getRedumpIndexPath();
  if (downloaded && !downloaded.changed && existsSync(live)) {
    const existing = await ensureRedumpBarcodeIndex();
    if (existing) return existing;
  }
  if (!existsSync(zipPath)) return null;
  const content = await readZipText(zipPath, "Redump");
  const rows = content ? parseRedumpBarcodeExport(content) : [];
  if (rows.length === 0) {
    redumpLog.warn("Export des codes-barres vide ou illisible");
    return null;
  }

  const building = `${live}.building`;
  unlinkSqliteSidecars(building);
  await fs.rm(building, { force: true });
  const db = new DatabaseSync(building);
  createSchema(db);
  db.exec("BEGIN TRANSACTION");
  const count = loadRedumpBarcodesIntoDb(db, rows);
  db.exec("COMMIT");
  db.close();
  index.close();
  replaceSqliteLiveFile(live, building);
  redumpLog.info(`Index prêt (${count} codes-barres, ${rows.length} disques)`);
  return index.adopt(live);
}

export async function ensureRedumpBarcodeIndex(): Promise<DatabaseSync | null> {
  return index.open();
}

export function listRedumpBarcodePreview(
  db: DatabaseSync,
  input: { query: string; page: number; limit: number },
): {
  entries: Array<{ discId: number; barcodes: string[] }>;
  total: number;
  page: number;
  pages: number;
} {
  const query = input.query.trim();
  const where = query ? "WHERE code LIKE ? OR CAST(discId AS TEXT) LIKE ?" : "";
  const pattern = `%${query}%`;
  const parameters = query ? [pattern, pattern] : [];
  const count = db
    .prepare(`SELECT COUNT(DISTINCT discId) AS total FROM barcodes ${where}`)
    .get(...parameters) as { total: number };
  const pages = Math.max(1, Math.ceil(count.total / input.limit));
  const page = Math.min(Math.max(1, input.page), pages);
  const rows = db
    .prepare(
      `SELECT discId, group_concat(code, ', ') AS barcodes
       FROM barcodes ${where}
       GROUP BY discId ORDER BY discId LIMIT ? OFFSET ?`,
    )
    .all(...parameters, input.limit, (page - 1) * input.limit) as Array<{
    discId: number;
    barcodes: string;
  }>;
  return {
    entries: rows.map((row) => ({
      discId: row.discId,
      barcodes: row.barcodes.split(", ").slice(0, 4),
    })),
    total: count.total,
    page,
    pages,
  };
}

/** Disques portant ce code-barres (au plus quelques-uns : éditions). */
export function lookupRedumpDiscIds(
  db: DatabaseSync,
  barcode: string,
): number[] {
  const key = redumpBarcodeKey(barcode);
  if (!key) return [];
  const rows = db
    .prepare("SELECT DISTINCT discId FROM barcodes WHERE code = ? LIMIT 5")
    .all(key) as Array<{ discId: number }>;
  return rows.map((row) => row.discId);
}

export function __setRedumpIndexForTests(rows: RedumpBarcodeRow[]): void {
  const memoryDb = new DatabaseSync(":memory:");
  createSchema(memoryDb);
  loadRedumpBarcodesIntoDb(memoryDb, rows);
  index.useMemory(memoryDb);
}

export function __resetRedumpIndexForTests(): void {
  index.useMemory(null);
}
