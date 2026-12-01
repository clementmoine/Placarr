/**
 * Index local code-barres → disques Redump, construit par la Sync catalogue
 * depuis l'export `/barcodes/` (≈ 78 000 disques). Le scan n'ouvre que cet
 * index ; seule la fiche du disque trouvé est lue en ligne (et mise en cache).
 */
import { spawn } from "node:child_process";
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

export const REDUMP_INDEX_SCHEMA_VERSION = "1";

let activeDb: DatabaseSync | null = null;
let memoryDb: DatabaseSync | null = null;

function cacheDir(): string {
  return (
    process.env.REDUMP_CACHE_DIR?.trim() ||
    path.join(process.cwd(), "data", "redump")
  );
}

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

async function unzipText(zipFile: string): Promise<string | null> {
  return new Promise((resolve) => {
    const unzip = spawn("unzip", ["-p", zipFile], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    unzip.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    unzip.on("error", () => resolve(null));
    unzip.on("close", (code) =>
      resolve(code === 0 ? Buffer.concat(chunks).toString("utf8") : null),
    );
  });
}

function closeActive(): void {
  if (!activeDb) return;
  try {
    activeDb.close();
  } catch {
    /* ignore */
  }
  activeDb = null;
}

/** Sync : retélécharge l'export s'il a changé, reconstruit l'index. */
export async function buildRedumpBarcodeIndex(): Promise<DatabaseSync | null> {
  const dir = cacheDir();
  mkdirSync(dir, { recursive: true });
  const zipPath = path.join(dir, "barcodes.zip");
  const downloaded = await downloadRemoteArtifactIfChanged({
    url:
      process.env.REDUMP_BARCODES_URL?.trim() || `${REDUMP_BASE_URL}/barcodes/`,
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
  const content = await unzipText(zipPath);
  const rows = content ? parseRedumpBarcodeExport(content) : [];
  if (rows.length === 0) {
    console.warn("[Redump] Export des codes-barres vide ou illisible");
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
  closeActive();
  replaceSqliteLiveFile(live, building);
  console.info(
    `[Redump] Index prêt (${count} codes-barres, ${rows.length} disques)`,
  );
  activeDb = new DatabaseSync(live);
  return activeDb;
}

export async function ensureRedumpBarcodeIndex(): Promise<DatabaseSync | null> {
  if (memoryDb) return memoryDb;
  if (activeDb) return activeDb;
  const file = getRedumpIndexPath();
  if (!existsSync(file)) return null;
  try {
    const db = new DatabaseSync(file);
    const row = db
      .prepare("SELECT value FROM index_meta WHERE key = 'schema_version'")
      .get() as { value?: string } | undefined;
    if (row?.value !== REDUMP_INDEX_SCHEMA_VERSION) {
      db.close();
      return null;
    }
    activeDb = db;
    return db;
  } catch (error) {
    console.warn("[Redump] Index illisible", error);
    return null;
  }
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
  memoryDb = new DatabaseSync(":memory:");
  createSchema(memoryDb);
  loadRedumpBarcodesIntoDb(memoryDb, rows);
}

export function __resetRedumpIndexForTests(): void {
  memoryDb = null;
  closeActive();
}
