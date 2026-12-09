/**
 * Index SQLite local des bases GameTDB (une par plateforme). Construit par la
 * Sync catalogue (zips téléchargés seulement s'ils ont changé) ; le scan ne
 * fait qu'ouvrir l'index, jamais de téléchargement.
 */
import { existsSync, mkdirSync, promises as fs } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  downloadRemoteArtifactIfChanged,
  filesListFingerprint,
} from "@/providers/shared/remoteArtifactFreshness";
import {
  replaceSqliteLiveFile,
  unlinkSqliteSidecars,
} from "@/providers/shared/sqliteLiveReplace";

import {
  gameTdbProductCode,
  parseGameTdbXml,
  type GameTdbGame,
  type GameTdbLocale,
} from "./parse";

import { readZipText } from "@/providers/shared/zipArchive";
import { searchableText } from "@/lib/text/fold";
import { createSqliteIndexHandle } from "@/providers/shared/sqliteIndexHandle";
import { packCacheDir } from "@/lib/packPaths";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const gameTDBLog = createLog("GameTDB");
export const GAMETDB_INDEX_SCHEMA_VERSION = "1";

/** Bases publiées par GameTDB : fichier, dossier d'images, plateforme. */
export const GAMETDB_DATABASES = [
  { file: "dstdb", art: "ds", platform: "Nintendo DS" },
  { file: "3dstdb", art: "3ds", platform: "Nintendo 3DS" },
  { file: "wiitdb", art: "wii", platform: "Wii" },
  { file: "wiiutdb", art: "wiiu", platform: "Wii U" },
  { file: "switchtdb", art: "switch", platform: "Nintendo Switch" },
  { file: "ps3tdb", art: "ps3", platform: "PlayStation 3" },
] as const;

export type GameTdbIndexedGame = GameTdbGame & {
  rowId: number;
  /** Dossier `art.gametdb.com/<art>/…`. */
  art: string;
  platform: string;
  productCode: string;
};

function cacheDir(): string {
  return packCacheDir("gametdb", "GAMETDB_CACHE_DIR");
}

const index = createSqliteIndexHandle({
  file: () => getGameTdbIndexPath(),
  schemaVersion: GAMETDB_INDEX_SCHEMA_VERSION,
  label: "GameTDB",
});

export function getGameTdbIndexPath(): string {
  return path.join(cacheDir(), "gametdb.sqlite");
}

function buildMetaPath(): string {
  return path.join(cacheDir(), "build-meta.json");
}

function zipUrl(file: string): string {
  const base = readEnv("GAMETDB_BASE_URL") || "https://www.gametdb.com";
  // LANG=EN : base complète (tous les titres régionaux), libellés en anglais.
  return `${base}/${file}.zip?LANG=EN`;
}

/** Plateforme d'une sortie : la base, sauf GameCube rangé avec la Wii. */
function platformOf(
  database: (typeof GAMETDB_DATABASES)[number],
  game: GameTdbGame,
): string {
  if (/gamecube/i.test(game.type ?? "")) return "GameCube";
  return database.platform;
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE index_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE games (
      rowId INTEGER PRIMARY KEY,
      id TEXT NOT NULL,
      productCode TEXT NOT NULL,
      art TEXT NOT NULL,
      platform TEXT NOT NULL,
      dumpName TEXT,
      type TEXT,
      region TEXT,
      languages TEXT,
      developer TEXT,
      publisher TEXT,
      releaseDate TEXT,
      genres TEXT,
      ratingType TEXT,
      ratingValue TEXT,
      players INTEGER
    );
    CREATE INDEX idx_games_productCode ON games(productCode);
    CREATE TABLE locales (
      gameRowId INTEGER NOT NULL,
      lang TEXT NOT NULL,
      title TEXT NOT NULL,
      synopsis TEXT
    );
    CREATE INDEX idx_locales_game ON locales(gameRowId);
    CREATE VIRTUAL TABLE games_fts USING fts5(gameRowId UNINDEXED, titles);
  `);
}

/** Charge une base parsée (les jeux d'une plateforme) dans l'index. */
export function loadGameTdbGamesIntoDb(
  db: DatabaseSync,
  games: GameTdbGame[],
  database: (typeof GAMETDB_DATABASES)[number],
  startRowId: number,
): number {
  const insertGame = db.prepare(`
    INSERT INTO games (
      rowId, id, productCode, art, platform, dumpName, type, region,
      languages, developer, publisher, releaseDate, genres, ratingType,
      ratingValue, players
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLocale = db.prepare(
    "INSERT INTO locales (gameRowId, lang, title, synopsis) VALUES (?, ?, ?, ?)",
  );
  const insertFts = db.prepare(
    "INSERT INTO games_fts (gameRowId, titles) VALUES (?, ?)",
  );
  let rowId = startRowId;
  for (const game of games) {
    insertGame.run(
      rowId,
      game.id,
      gameTdbProductCode(game.id),
      database.art,
      platformOf(database, game),
      game.dumpName ?? null,
      game.type ?? null,
      game.region ?? null,
      game.languages.length ? JSON.stringify(game.languages) : null,
      game.developer ?? null,
      game.publisher ?? null,
      game.releaseDate ?? null,
      game.genres.length ? JSON.stringify(game.genres) : null,
      game.rating?.type ?? null,
      game.rating?.value ?? null,
      game.players ?? null,
    );
    for (const locale of game.locales) {
      insertLocale.run(
        rowId,
        locale.lang,
        locale.title,
        locale.synopsis ?? null,
      );
    }
    insertFts.run(
      rowId,
      searchableText(
        [...new Set(game.locales.map((locale) => locale.title))].join(" "),
      ),
    );
    rowId += 1;
  }
  return rowId;
}

type BuildMeta = { schemaVersion: string; zipsFp: string; builtAt: string };

function readBuildMeta(): BuildMeta | null {
  try {
    if (!existsSync(buildMetaPath())) return null;
    return readJsonFile<BuildMeta>(buildMetaPath());
  } catch {
    return null;
  }
}

/**
 * Sync : télécharge les bases qui ont changé, puis reconstruit l'index si un
 * zip ou le schéma a changé. Une base injoignable garde sa copie locale.
 */
export async function buildGameTdbIndex(options?: {
  allowDownload?: boolean;
  force?: boolean;
}): Promise<DatabaseSync | null> {
  const dir = cacheDir();
  mkdirSync(dir, { recursive: true });
  const zips: Array<{
    database: (typeof GAMETDB_DATABASES)[number];
    path: string;
  }> = [];
  for (const database of GAMETDB_DATABASES) {
    const zipPath = path.join(dir, `${database.file}.zip`);
    if (options?.allowDownload) {
      await downloadRemoteArtifactIfChanged({
        url: zipUrl(database.file),
        destPath: zipPath,
        metaPath: path.join(dir, `${database.file}.source.json`),
        timeoutMs: 5 * 60_000,
        maxContentLength: 128 * 1024 * 1024,
      });
    }
    if (existsSync(zipPath)) zips.push({ database, path: zipPath });
  }
  if (zips.length === 0) {
    gameTDBLog.warn("Aucune base disponible — Sync depuis l'admin");
    return null;
  }

  const zipsFp = await filesListFingerprint(zips.map((zip) => zip.path));
  const prior = readBuildMeta();
  const live = getGameTdbIndexPath();
  if (
    !options?.force &&
    prior?.zipsFp === zipsFp &&
    prior.schemaVersion === GAMETDB_INDEX_SCHEMA_VERSION &&
    existsSync(live)
  ) {
    const existing = await ensureGameTdbIndex();
    if (existing) return existing;
  }

  const building = `${live}.building`;
  unlinkSqliteSidecars(building);
  await fs.rm(building, { force: true });
  const db = new DatabaseSync(building);
  createSchema(db);
  let rowId = 1;
  let total = 0;
  db.exec("BEGIN TRANSACTION");
  for (const zip of zips) {
    const xml = await readZipText(zip.path, "GameTDB", "*.xml");
    if (!xml) {
      gameTDBLog.warn(`${zip.database.file}.zip illisible, ignoré`);
      continue;
    }
    const games = parseGameTdbXml(xml);
    rowId = loadGameTdbGamesIntoDb(db, games, zip.database, rowId);
    total += games.length;
  }
  db.prepare(
    "INSERT INTO index_meta (key, value) VALUES ('schema_version', ?)",
  ).run(GAMETDB_INDEX_SCHEMA_VERSION);
  db.exec("COMMIT");
  db.close();
  if (total === 0) {
    await fs.rm(building, { force: true });
    return null;
  }

  index.close();
  replaceSqliteLiveFile(live, building);
  writeJsonFile(buildMetaPath(), {
    schemaVersion: GAMETDB_INDEX_SCHEMA_VERSION,
    zipsFp,
    builtAt: new Date().toISOString(),
  } satisfies BuildMeta);
  gameTDBLog.info(`Index prêt (${total} jeux, ${zips.length} bases)`);
  return index.adopt(live);
}

/** Ouvre l'index existant — jamais de téléchargement au scan. */
export async function ensureGameTdbIndex(): Promise<DatabaseSync | null> {
  return index.open();
}

type GameRow = {
  rowId: number;
  id: string;
  productCode: string;
  art: string;
  platform: string;
  dumpName: string | null;
  type: string | null;
  region: string | null;
  languages: string | null;
  developer: string | null;
  publisher: string | null;
  releaseDate: string | null;
  genres: string | null;
  ratingType: string | null;
  ratingValue: string | null;
  players: number | null;
};

function jsonList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === "string")
      : [];
  } catch {
    return [];
  }
}

function hydrate(db: DatabaseSync, rows: GameRow[]): GameTdbIndexedGame[] {
  if (rows.length === 0) return [];
  const placeholders = rows.map(() => "?").join(",");
  const locales = db
    .prepare(
      `SELECT gameRowId, lang, title, synopsis FROM locales WHERE gameRowId IN (${placeholders})`,
    )
    .all(...rows.map((row) => row.rowId)) as Array<{
    gameRowId: number;
    lang: string;
    title: string;
    synopsis: string | null;
  }>;
  const byGame = new Map<number, GameTdbLocale[]>();
  for (const locale of locales) {
    const list = byGame.get(locale.gameRowId) ?? [];
    list.push({
      lang: locale.lang,
      title: locale.title,
      synopsis: locale.synopsis ?? undefined,
    });
    byGame.set(locale.gameRowId, list);
  }
  return rows.map((row) => ({
    rowId: row.rowId,
    id: row.id,
    productCode: row.productCode,
    art: row.art,
    platform: row.platform,
    dumpName: row.dumpName ?? undefined,
    type: row.type ?? undefined,
    region: row.region ?? undefined,
    languages: jsonList(row.languages),
    locales: byGame.get(row.rowId) ?? [],
    developer: row.developer ?? undefined,
    publisher: row.publisher ?? undefined,
    releaseDate: row.releaseDate ?? undefined,
    genres: jsonList(row.genres),
    rating:
      row.ratingType && row.ratingValue
        ? { type: row.ratingType, value: row.ratingValue }
        : undefined,
    players: row.players ?? undefined,
  }));
}

export function lookupGameTdbByProductCode(
  db: DatabaseSync,
  productCode: string,
): GameTdbIndexedGame[] {
  const rows = db
    .prepare("SELECT * FROM games WHERE productCode = ? LIMIT 20")
    .all(productCode.trim().toUpperCase()) as GameRow[];
  return hydrate(db, rows);
}

export function searchGameTdbByTitle(
  db: DatabaseSync,
  query: string,
  limit = 30,
): GameTdbIndexedGame[] {
  const tokens = searchableText(query)
    .split(" ")
    .filter((token) => token.length > 1 || /^\d+$/.test(token))
    .map((token) => `"${token}"*`);
  if (tokens.length === 0) return [];
  const rows = db
    .prepare(
      `SELECT g.* FROM games_fts f JOIN games g ON g.rowId = f.gameRowId
       WHERE games_fts MATCH ? LIMIT ?`,
    )
    .all(tokens.join(" AND "), limit) as GameRow[];
  return hydrate(db, rows);
}

export function listGameTdbGamesForPreview(
  db: DatabaseSync,
  input: { query: string; page: number; limit: number },
): {
  entries: GameTdbIndexedGame[];
  total: number;
  page: number;
  pages: number;
} {
  const tokens = searchableText(input.query)
    .split(" ")
    .filter((token) => token.length > 1 || /^\d+$/.test(token))
    .map((token) => `"${token}"*`);
  if (input.query.trim() && tokens.length === 0) {
    return { entries: [], total: 0, page: 1, pages: 1 };
  }

  const from = tokens.length
    ? `FROM games_fts f JOIN games g ON g.rowId = f.gameRowId
       WHERE games_fts MATCH ?`
    : "FROM games g";
  const parameters = tokens.length ? [tokens.join(" AND ")] : [];
  const count = db
    .prepare(`SELECT COUNT(*) AS total ${from}`)
    .get(...parameters) as { total: number };
  const pages = Math.max(1, Math.ceil(count.total / input.limit));
  const page = Math.min(Math.max(1, input.page), pages);
  const rows = db
    .prepare(
      `SELECT g.* ${from}
       ORDER BY g.rowId LIMIT ? OFFSET ?`,
    )
    .all(...parameters, input.limit, (page - 1) * input.limit) as GameRow[];
  return {
    entries: hydrate(db, rows),
    total: count.total,
    page,
    pages,
  };
}

/** Index en mémoire pour les tests. */
export function __setGameTdbIndexForTests(
  games: GameTdbGame[],
  database: (typeof GAMETDB_DATABASES)[number] = GAMETDB_DATABASES[0],
): DatabaseSync {
  const memoryDb = new DatabaseSync(":memory:");
  createSchema(memoryDb);
  loadGameTdbGamesIntoDb(memoryDb, games, database, 1);
  index.useMemory(memoryDb);
  memoryDb
    .prepare("INSERT INTO index_meta (key, value) VALUES ('schema_version', ?)")
    .run(GAMETDB_INDEX_SCHEMA_VERSION);
  return memoryDb;
}

export function __resetGameTdbIndexForTests(): void {
  index.useMemory(null);
}
