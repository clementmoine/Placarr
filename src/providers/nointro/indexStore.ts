/**
 * No-Intro local SQLite index — build from Logiqx DAT XML (prebuild only).
 * Scan path opens an existing index; never downloads DATs.
 * admin Local indexes may sync a DAT pack zip first (allowDownload).
 */
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  filesListFingerprint,
  type ArtifactSourceMeta,
} from "@/providers/shared/remoteArtifactFreshness";
import { unlinkSqliteSidecars } from "@/providers/shared/sqliteLiveReplace";

import { productCodeFromSerial } from "@/providers/shared/productCode";

import { parseRetoolCloneList } from "./cloneLists";
import {
  parseNoIntroDatText,
  stripNoIntroReleaseFlags,
  type NoIntroDatGame,
  type NoIntroDatRom,
} from "./parseDat";
import { foldDiacritics } from "@/lib/text/fold";

import { fileExists } from "@/lib/fs/fileExists";
import { createSqliteIndexHandle } from "@/providers/shared/sqliteIndexHandle";
import { searchableText } from "@/lib/text/fold";
import { nointroCacheDir as cacheDir } from "./paths";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { readEnv } from "@/lib/env";
// v2 : région, langues, code produit et groupe de clones Retool.
export const NOINTRO_INDEX_SCHEMA_VERSION = "2";

export type NoIntroIndexedGame = {
  id: number;
  name: string;
  description?: string;
  cloneOf?: string;
  datName: string;
  region?: string;
  languages?: string[];
  productCode?: string;
  /** Groupe Retool : même jeu sous d'autres noms selon les régions. */
  cloneGroup?: string;
  roms: NoIntroDatRom[];
};

export type NoIntroPreviewGame = Pick<
  NoIntroIndexedGame,
  "id" | "name" | "datName" | "region" | "languages" | "productCode"
>;

export type NoIntroChecksumQuery = {
  crc?: string | null;
  md5?: string | null;
  sha1?: string | null;
};

function indexPath(): string {
  const customPath = readEnv("NOINTRO_INDEX_PATH");
  if (customPath) return customPath;
  return path.join(cacheDir(), "nointro.sqlite");
}

const index = createSqliteIndexHandle({
  file: indexPath,
  schemaVersion: NOINTRO_INDEX_SCHEMA_VERSION,
  label: "No-Intro",
});

export function getNoIntroIndexPath(): string {
  return indexPath();
}

function configuredDatPath(): string | null {
  return readEnv("NOINTRO_DAT_PATH") || null;
}

function normalizeChecksum(value?: string | null): string | null {
  const cleaned = value
    ?.trim()
    .toLowerCase()
    .replace(/[^a-f0-9]/g, "");
  return cleaned || null;
}

/** FTS-facing text: strip diacritics so "Pokémon" matches "pokemon". */
export const ftsNormalizeNoIntroText = searchableText;

function createIndexSchema(db: DatabaseSync): void {
  db.exec(`
    DROP TABLE IF EXISTS index_meta;
    DROP TABLE IF EXISTS roms;
    DROP TABLE IF EXISTS games;
    DROP TABLE IF EXISTS games_fts;

    CREATE TABLE index_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE games (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      cloneOf TEXT,
      datName TEXT NOT NULL,
      baseName TEXT NOT NULL,
      region TEXT,
      languages TEXT,
      productCode TEXT,
      cloneGroup TEXT
    );
    CREATE INDEX idx_games_productCode ON games(productCode);
    CREATE INDEX idx_games_base ON games(datName, baseName);
    CREATE INDEX idx_games_cloneGroup ON games(datName, cloneGroup);

    CREATE TABLE roms (
      id INTEGER PRIMARY KEY,
      gameId INTEGER NOT NULL,
      name TEXT NOT NULL,
      size INTEGER,
      crc TEXT,
      md5 TEXT,
      sha1 TEXT,
      status TEXT,
      FOREIGN KEY(gameId) REFERENCES games(id) ON DELETE CASCADE
    );

    CREATE INDEX idx_roms_crc ON roms(crc);
    CREATE INDEX idx_roms_md5 ON roms(md5);
    CREATE INDEX idx_roms_sha1 ON roms(sha1);
    CREATE INDEX idx_roms_gameId ON roms(gameId);

    CREATE VIRTUAL TABLE games_fts USING fts5(
      gameId UNINDEXED,
      name,
      description
    );
  `);
}

function rebuildGamesFts(db: DatabaseSync): void {
  db.exec(`DELETE FROM games_fts`);
  const rows = db
    .prepare(`SELECT id, name, description FROM games`)
    .all() as Array<{
    id: number;
    name: string;
    description: string | null;
  }>;
  const insertFts = db.prepare(`
    INSERT INTO games_fts (gameId, name, description)
    VALUES (?, ?, ?)
  `);
  for (const row of rows) {
    insertFts.run(
      row.id,
      ftsNormalizeNoIntroText(row.name),
      ftsNormalizeNoIntroText(row.description || ""),
    );
  }
}

function insertDatGames(
  db: DatabaseSync,
  games: NoIntroDatGame[],
  datName: string,
  startId: number,
): { nextId: number; games: number; roms: number } {
  const insertGame = db.prepare(`
    INSERT INTO games (
      id, name, description, cloneOf, datName, baseName, region, languages,
      productCode
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRom = db.prepare(`
    INSERT INTO roms (gameId, name, size, crc, md5, sha1, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  let id = startId;
  let romCount = 0;
  for (const game of games) {
    insertGame.run(
      id,
      game.name,
      game.description ?? null,
      game.cloneOf ?? null,
      datName,
      stripNoIntroReleaseFlags(game.name).toLowerCase(),
      game.region ?? null,
      game.languages?.length ? JSON.stringify(game.languages) : null,
      productCodeFromSerial(game.serial),
    );
    for (const rom of game.roms) {
      insertRom.run(
        id,
        rom.name,
        rom.size ?? null,
        normalizeChecksum(rom.crc),
        normalizeChecksum(rom.md5),
        normalizeChecksum(rom.sha1),
        rom.status ?? null,
      );
      romCount += 1;
    }
    id += 1;
  }
  return { nextId: id, games: games.length, roms: romCount };
}

/** Build / replace schema and load games from one parsed DAT. */
export function loadNoIntroDatIntoDb(
  db: DatabaseSync,
  xml: string,
  options?: { datName?: string; replaceSchema?: boolean; startId?: number },
): { games: number; roms: number; nextId: number } {
  if (options?.replaceSchema !== false) {
    createIndexSchema(db);
  }
  const parsed = parseNoIntroDatText(xml);
  const datName =
    options?.datName?.trim() || parsed.header.name?.trim() || "Unknown DAT";
  const startId = options?.startId ?? 1;
  db.exec("BEGIN TRANSACTION");
  const stats = insertDatGames(db, parsed.games, datName, startId);
  if (options?.replaceSchema !== false) {
    rebuildGamesFts(db);
    db.prepare(
      "INSERT INTO index_meta (key, value) VALUES ('schema_version', ?)",
    ).run(NOINTRO_INDEX_SCHEMA_VERSION);
  }
  db.exec("COMMIT");
  return {
    games: stats.games,
    roms: stats.roms,
    nextId: stats.nextId,
  };
}

export type NoIntroIndexBuildOptions = {
  /**
   * Path to a Logiqx `.dat` / `.xml` file **or** a directory of them.
   * Defaults to `NOINTRO_DAT_PATH`.
   */
  datPath?: string;
  /**
   * Intentional prebuild (admin Local indexes) — may sync a DAT pack zip
   * (local `NOINTRO_DAT_PACK` or URL when download is allowed).
   */
  allowDownload?: boolean;
  /** Local zip path override (else `NOINTRO_DAT_PACK`). */
  packPath?: string;
  /** Remote zip URL override (else `NOINTRO_DAT_PACK_URL`). */
  packUrl?: string;
  /** Rebuild even when pack / DAT fingerprints match. */
  force?: boolean;
};

type NoIntroBuildMeta = {
  version: 1;
  schemaVersion: string;
  datsFp: string;
  pack?: ArtifactSourceMeta;
  builtAt: string;
};

function buildMetaPath(): string {
  return path.join(cacheDir(), "build-meta.json");
}

function readBuildMeta(): NoIntroBuildMeta | null {
  try {
    if (!existsSync(buildMetaPath())) return null;
    const parsed = readJsonFile<NoIntroBuildMeta>(buildMetaPath());
    if (parsed?.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeBuildMeta(meta: NoIntroBuildMeta): void {
  writeJsonFile(buildMetaPath(), meta);
}

const DAT_FILE_RE = /\.(dat|xml)$/i;

/** Resolve one DAT file or every `.dat`/`.xml` in a directory (sorted). */
export async function resolveNoIntroDatFiles(
  rootPath: string,
): Promise<string[]> {
  const trimmed = rootPath.trim();
  if (!trimmed) return [];
  if (!(await fileExists(trimmed))) return [];

  const stat = await fs.stat(trimmed);
  if (stat.isFile()) {
    return DAT_FILE_RE.test(trimmed) ? [trimmed] : [];
  }
  if (!stat.isDirectory()) return [];

  const entries = await fs.readdir(trimmed);
  return entries
    .filter((entry) => DAT_FILE_RE.test(entry))
    .map((entry) => path.join(trimmed, entry))
    .sort((a, b) => a.localeCompare(b, "en"));
}

type NoIntroDatRootResolution = {
  datPath: string;
  packChanged: boolean | null;
  packMeta?: ArtifactSourceMeta;
  /** Clone lists Retool à appliquer après le chargement des DAT. */
  cloneListFiles?: string[];
};

/**
 * Prefer pack sync when a pack is configured (change-detected); otherwise
 * use existing DAT files at the configured path.
 */
async function resolveDatRootForBuild(
  options?: NoIntroIndexBuildOptions,
): Promise<NoIntroDatRootResolution | null> {
  const explicit = options?.datPath?.trim() || configuredDatPath();
  const { syncNoIntroDatPack, resolveNoIntroDatPackSource } =
    await import("./syncDatPack");
  const packSource = resolveNoIntroDatPackSource({
    allowDownload: options?.allowDownload,
    packPath: options?.packPath,
    packUrl: options?.packUrl,
  });

  if (packSource) {
    const synced = await syncNoIntroDatPack({
      allowDownload: options?.allowDownload,
      packPath: options?.packPath,
      packUrl: options?.packUrl,
      destDir: explicit || undefined,
      force: options?.force,
    });
    if (synced?.destDir) {
      return {
        datPath: synced.destDir,
        packChanged: synced.changed,
        packMeta: synced.packMeta,
      };
    }
  }

  if (explicit) {
    const existing = await resolveNoIntroDatFiles(explicit);
    if (existing.length > 0) {
      return { datPath: explicit, packChanged: null };
    }
    return { datPath: explicit, packChanged: null };
  }

  return resolveLibretroDatRoot(options);
}

/** Source par défaut : copie locale de libretro-database + clone lists Retool. */
async function resolveLibretroDatRoot(
  options?: NoIntroIndexBuildOptions,
): Promise<NoIntroDatRootResolution | null> {
  const {
    isLibretroNoIntroSourceEnabled,
    libretroDatDir,
    retoolCloneListDir,
    RETOOL_NOINTRO_LIST_RE,
    syncLibretroNoIntroSources,
  } = await import("./libretroSource");
  if (!isLibretroNoIntroSourceEnabled()) return null;
  if (options?.allowDownload) {
    const synced = await syncLibretroNoIntroSources();
    if (synced.datFiles.length === 0) return null;
    return {
      datPath: synced.datDir,
      packChanged: synced.changed,
      cloneListFiles: synced.cloneListFiles,
    };
  }
  const local = await resolveNoIntroDatFiles(libretroDatDir());
  if (local.length === 0) return null;
  const entries = await fs.readdir(retoolCloneListDir()).catch(() => []);
  const cloneListFiles = entries
    .filter((entry) => RETOOL_NOINTRO_LIST_RE.test(entry))
    .map((entry) => path.join(retoolCloneListDir(), entry));
  return { datPath: libretroDatDir(), packChanged: null, cloneListFiles };
}

/** Prebuild SQLite from local DAT file(s), optionally syncing a pack first. */
export async function buildNoIntroIndex(
  options?: NoIntroIndexBuildOptions,
): Promise<DatabaseSync | null> {
  const resolved = await resolveDatRootForBuild(options);
  if (!resolved) {
    console.warn(
      "[No-Intro] No DAT path — set NOINTRO_DAT_PATH, or NOINTRO_DAT_PACK / URL, then admin Local indexes",
    );
    return null;
  }

  const files = await resolveNoIntroDatFiles(resolved.datPath);
  if (files.length === 0) {
    console.warn(
      `[No-Intro] No .dat/.xml files found at ${resolved.datPath} — sync No-Intro from admin Local indexes with a pack or DAT path`,
    );
    return null;
  }

  const cloneListFiles = resolved.cloneListFiles ?? [];
  const datsFp = await filesListFingerprint([...files, ...cloneListFiles]);
  const prior = readBuildMeta();
  const packUnchanged = resolved.packChanged !== true;
  const datsUnchanged = prior?.datsFp === datsFp;
  const schemaMatches = prior?.schemaVersion === NOINTRO_INDEX_SCHEMA_VERSION;

  if (!options?.force && packUnchanged && datsUnchanged && schemaMatches) {
    const existing = index.open();
    if (existing) {
      console.info(
        "[No-Intro] DAT pack / files unchanged — skipping index rebuild",
      );
      return existing;
    }
  }

  const file = indexPath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  index.close();
  try {
    if (await fileExists(file)) {
      unlinkSqliteSidecars(file);
      await fs.unlink(file);
      unlinkSqliteSidecars(file);
    }
  } catch (error) {
    console.warn("[No-Intro] Error unlinking old database", error);
  }

  try {
    console.info(
      `[No-Intro] Building SQLite index from ${files.length} DAT file(s)...`,
    );
    const db = new DatabaseSync(file);
    createIndexSchema(db);

    let nextId = 1;
    let totalGames = 0;
    let totalRoms = 0;
    for (const datFile of files) {
      console.info(`[No-Intro] Loading ${datFile}`);
      const xml = await fs.readFile(datFile, "utf8");
      const stats = loadNoIntroDatIntoDb(db, xml, {
        replaceSchema: false,
        startId: nextId,
      });
      nextId = stats.nextId;
      totalGames += stats.games;
      totalRoms += stats.roms;
    }

    db.exec("BEGIN TRANSACTION");
    let cloneTagged = 0;
    for (const listFile of cloneListFiles) {
      cloneTagged += applyRetoolCloneListToDb(
        db,
        await fs.readFile(listFile, "utf8"),
      );
    }
    if (cloneTagged > 0) {
      console.info(
        `[No-Intro] ${cloneTagged} sortie(s) rattachée(s) à un groupe Retool`,
      );
    }
    rebuildGamesFts(db);
    db.prepare(
      "INSERT INTO index_meta (key, value) VALUES ('schema_version', ?)",
    ).run(NOINTRO_INDEX_SCHEMA_VERSION);
    db.exec("COMMIT");

    console.info(
      `[No-Intro] SQLite index ready (${totalGames} games, ${totalRoms} roms from ${files.length} DAT(s))`,
    );
    db.close();
    const live = index.adopt(file);
    writeBuildMeta({
      version: 1,
      schemaVersion: NOINTRO_INDEX_SCHEMA_VERSION,
      datsFp,
      ...(resolved.packMeta ? { pack: resolved.packMeta } : {}),
      builtAt: new Date().toISOString(),
    });
    return live;
  } catch (error) {
    console.error("[No-Intro] Failed to build SQLite index", error);
    return null;
  }
}

/** Open existing index only — no build / download at scan. */
export async function ensureNoIntroIndex(): Promise<DatabaseSync | null> {
  const db = index.open();
  if (!db && !(await fileExists(indexPath()))) {
    console.info(
      "[No-Intro] Index unavailable — sync No-Intro from admin Local indexes",
    );
  }
  return db;
}

function loadRomsForGame(db: DatabaseSync, gameId: number): NoIntroDatRom[] {
  const rows = db
    .prepare(
      `SELECT name, size, crc, md5, sha1, status FROM roms WHERE gameId = ?`,
    )
    .all(gameId) as Array<{
    name: string;
    size: number | null;
    crc: string | null;
    md5: string | null;
    sha1: string | null;
    status: string | null;
  }>;
  return rows.map((row) => ({
    name: row.name,
    size: row.size ?? undefined,
    crc: row.crc ?? undefined,
    md5: row.md5 ?? undefined,
    sha1: row.sha1 ?? undefined,
    status: row.status ?? undefined,
  }));
}

type NoIntroGameRow = {
  id: number;
  name: string;
  description: string | null;
  cloneOf: string | null;
  datName: string;
  region: string | null;
  languages: string | null;
  productCode: string | null;
  cloneGroup: string | null;
};

const GAME_COLUMNS =
  "g.id, g.name, g.description, g.cloneOf, g.datName, g.region, g.languages, g.productCode, g.cloneGroup";

function parseLanguages(raw: string | null): string[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === "string")
      : undefined;
  } catch {
    return undefined;
  }
}

function mapGameRow(db: DatabaseSync, row: NoIntroGameRow): NoIntroIndexedGame {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    cloneOf: row.cloneOf ?? undefined,
    datName: row.datName,
    region: row.region ?? undefined,
    languages: parseLanguages(row.languages),
    productCode: row.productCode ?? undefined,
    cloneGroup: row.cloneGroup ?? undefined,
    roms: loadRomsForGame(db, row.id),
  };
}

/** Sorties portant ce code produit (exact, la région en fait partie). */
export function lookupNoIntroGamesByProductCode(
  db: DatabaseSync,
  productCode: string,
): NoIntroIndexedGame[] {
  const code = productCode.trim().toUpperCase();
  if (!code) return [];
  const rows = db
    .prepare(
      `SELECT ${GAME_COLUMNS} FROM games g WHERE g.productCode = ? ORDER BY g.id LIMIT 20`,
    )
    .all(code) as NoIntroGameRow[];
  return rows.map((row) => mapGameRow(db, row));
}

/** Autres sorties du même jeu (groupe Retool), toutes régions. */
export function listNoIntroCloneSiblings(
  db: DatabaseSync,
  game: Pick<NoIntroIndexedGame, "id" | "datName" | "cloneGroup">,
): NoIntroIndexedGame[] {
  if (!game.cloneGroup) return [];
  const rows = db
    .prepare(
      `SELECT ${GAME_COLUMNS} FROM games g WHERE g.datName = ? AND g.cloneGroup = ? AND g.id <> ? ORDER BY g.id LIMIT 40`,
    )
    .all(game.datName, game.cloneGroup, game.id) as NoIntroGameRow[];
  return rows.map((row) => mapGameRow(db, row));
}

/**
 * Pose le groupe Retool sur chaque sortie dont le nom court figure dans un
 * groupe de la clone list de son système.
 */
export function applyRetoolCloneListToDb(
  db: DatabaseSync,
  json: string,
): number {
  const { system, groups } = parseRetoolCloneList(json);
  if (!system || groups.length === 0) return 0;
  const update = db.prepare(
    "UPDATE games SET cloneGroup = ? WHERE datName = ? AND baseName = ?",
  );
  let tagged = 0;
  for (const group of groups) {
    for (const title of group.titles) {
      const result = update.run(group.group, system, title.toLowerCase());
      tagged += Number(result.changes ?? 0);
    }
  }
  return tagged;
}

/** Exact checksum lookup (crc / md5 / sha1). Prefers sha1 > md5 > crc. */
export function lookupNoIntroGamesByChecksum(
  db: DatabaseSync,
  query: NoIntroChecksumQuery,
): NoIntroIndexedGame[] {
  const sha1 = normalizeChecksum(query.sha1);
  const md5 = normalizeChecksum(query.md5);
  const crc = normalizeChecksum(query.crc);
  if (!sha1 && !md5 && !crc) return [];

  let sql = `
    SELECT DISTINCT ${GAME_COLUMNS}
    FROM games g
    INNER JOIN roms r ON r.gameId = g.id
    WHERE
  `;
  const params: string[] = [];
  if (sha1) {
    sql += " r.sha1 = ?";
    params.push(sha1);
  } else if (md5) {
    sql += " r.md5 = ?";
    params.push(md5);
  } else {
    sql += " r.crc = ?";
    params.push(crc!);
  }
  sql += " ORDER BY g.id LIMIT 20";

  const rows = db.prepare(sql).all(...params) as NoIntroGameRow[];
  return rows.map((row) => mapGameRow(db, row));
}

function tokenizeTitleQuery(name: string): string[] {
  return foldDiacritics(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 || /^\d+$/.test(token));
}

function ftsPrefixToken(token: string): string | null {
  const safe = token.replace(/[^a-z0-9]/g, "");
  return safe ? `${safe}*` : null;
}

/** Title FTS search over indexed game names. */
export function searchNoIntroGamesByTitle(
  db: DatabaseSync,
  query: string,
  limit = 8,
): NoIntroIndexedGame[] {
  const tokens = tokenizeTitleQuery(query)
    .map(ftsPrefixToken)
    .filter((token): token is string => Boolean(token));
  if (tokens.length === 0) return [];

  const match = tokens.join(" AND ");
  const rows = db
    .prepare(
      `
      SELECT ${GAME_COLUMNS}
      FROM games_fts
      INNER JOIN games g ON g.id = games_fts.gameId
      WHERE games_fts MATCH ?
      LIMIT ?
    `,
    )
    .all(match, Math.max(1, Math.min(limit, 50))) as NoIntroGameRow[];
  return rows.map((row) => mapGameRow(db, row));
}

export function listNoIntroGamesForPreview(
  db: DatabaseSync,
  input: { query: string; page: number; limit: number },
): {
  entries: NoIntroPreviewGame[];
  total: number;
  page: number;
  pages: number;
} {
  const query = input.query.trim();
  const match = tokenizeTitleQuery(query)
    .map(ftsPrefixToken)
    .filter((token): token is string => Boolean(token))
    .join(" AND ");
  if (query && !match) {
    return { entries: [], total: 0, page: 1, pages: 1 };
  }

  const from = match
    ? `FROM games_fts INNER JOIN games g ON g.id = games_fts.gameId
       WHERE games_fts MATCH ?`
    : "FROM games g";
  const parameters = match ? [match] : [];
  const count = db
    .prepare(`SELECT COUNT(*) AS total ${from}`)
    .get(...parameters) as { total: number };
  const pages = Math.max(1, Math.ceil(count.total / input.limit));
  const page = Math.min(Math.max(1, input.page), pages);
  const rows = db
    .prepare(
      `SELECT g.id, g.name, g.datName, g.region, g.languages, g.productCode
       ${from}
       ORDER BY g.id LIMIT ? OFFSET ?`,
    )
    .all(...parameters, input.limit, (page - 1) * input.limit) as Array<{
    id: number;
    name: string;
    datName: string;
    region: string | null;
    languages: string | null;
    productCode: string | null;
  }>;
  const entries = rows.map((row) => ({
    id: row.id,
    name: row.name,
    datName: row.datName,
    region: row.region ?? undefined,
    languages: parseLanguages(row.languages),
    productCode: row.productCode ?? undefined,
  }));
  return { entries, total: count.total, page, pages };
}

export function __resetNoIntroIndexForTests(): void {
  index.useMemory(null);
}

/** In-memory index from DAT XML for unit tests. */
export function __setNoIntroIndexFromXmlForTests(
  xml: string,
  cloneListJson?: string,
): DatabaseSync {
  const memoryDb = new DatabaseSync(":memory:");
  loadNoIntroDatIntoDb(memoryDb, xml);
  if (cloneListJson) applyRetoolCloneListToDb(memoryDb, cloneListJson);
  index.useMemory(memoryDb);
  return memoryDb;
}

export function __noIntroPathsForTests() {
  return {
    cacheDir: cacheDir(),
    indexPath: indexPath(),
    datPath: configuredDatPath(),
    exists: existsSync,
  };
}
