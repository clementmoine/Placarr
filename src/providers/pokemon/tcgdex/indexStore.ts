import { SET_ENUMERATION_LIMIT } from "@/providers/shared/cardCatalogue/setPrints";
/**
 * Catalogue Pokémon **local**, sous `data/pokemon/catalog.sqlite`.
 *
 * Même contrat que les autres packs TCG. Le dump TCG Live (`live_cards`,
 * `card_foil`) vit à part dans `live.sqlite` — son écrivain réécrit le fichier
 * entier à chaque synchro, donc il ne partage pas ce fichier.
 *
 * Les deux magasins ne disent d'ailleurs pas la même chose : Live dit
 * *comment une carte brille*, celui-ci dit *ce qu'elle est*.
 *
 * Une entrée par **carte et par langue** : le même tirage s'appelle
 * « Mystherbe » en français et « Oddish » en anglais, et les deux se cherchent.
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { resolveFaceArtMetaForDig } from "@/core/enrich/media/faceArtMeta";
import { parsePrintKey } from "@/core/identify/printKey";
import {
  finalizeSetOptions,
  isAnsweredQuery,
  isUsableSetLabel,
  setScopedWhere,
} from "@/providers/shared/cardCatalogue/sets";
import {
  ensureSqliteFold,
  foldedLikePattern,
} from "@/providers/shared/sqliteFold";

import {
  ensurePokemonDbLayout,
  pokemonIdentityDbPath,
} from "@/providers/pokemon/paths";
import { liveSetCandidatesFromTcgdexSet } from "@/effects/pokemon/liveSetId";
import { remapCollectorNumberForLive } from "@/effects/pokemon/liveJoin";
import {
  pokemonCardFolderId,
  resolvePokemonCatalogueArtFilename,
} from "./disk/paperCardDisk";
import { POKEMON_GAME } from "./fetch";
import { foldMarks } from "@/lib/text/fold";

const TCGDEX_SQLITE_BUSY_MS = 30_000;

function isSqliteBusy(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return String(error).includes("database is locked");
  }
  const row = error as {
    errcode?: number;
    errstr?: string;
    code?: string;
    message?: string;
  };
  if (row.errcode === 5) return true;
  const blob = `${row.errstr ?? ""} ${row.message ?? ""} ${row.code ?? ""}`;
  return blob.includes("database is locked") || blob.includes("SQLITE_BUSY");
}

/** Busy wait + WAL so Next / worker / icollect can share `catalog.sqlite`. */
function configureTcgdexSqlite(
  db: DatabaseSync,
  opts?: { readOnly?: boolean },
): void {
  db.exec(`PRAGMA busy_timeout = ${TCGDEX_SQLITE_BUSY_MS}`);
  if (opts?.readOnly) return;
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
  } catch {
    /* read-only mount / mid-replace */
  }
}

function openTcgdexSqliteWrite(dbPath: string): DatabaseSync {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  configureTcgdexSqlite(db);
  return db;
}

function openTcgdexSqliteRead(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  configureTcgdexSqlite(db, { readOnly: true });
  return db;
}

export type TcgdexPrintRow = {
  printKey: string;
  setId: string;
  localId: string;
  providerId: string;
  imageBaseUrl: string | null;
  /** False = digital-only / non-cardboard (Pocket, misc Jumbo). Default true. */
  printed?: boolean;
};

export type TcgdexTitleRow = {
  printKey: string;
  lang: string;
  name: string;
  setName: string | null;
  serieName: string | null;
  /** Localized TCGdex rarity (`Commune`, `Holo Rare V`, …) — detail enrich. */
  rarity?: string | null;
  /** Localized stage (`Base`, `Niveau 1`, …) — detail enrich. */
  stage?: string | null;
};

export type TcgdexSetRow = {
  setId: string;
  lang: string;
  name: string;
  serieName: string | null;
  releasedAt: string | null;
  totalCount: number | null;
  /** Main-set size for collector labels (`cardCount.official`). */
  officialCount: number | null;
};

/** Une ligne de recherche : le tirage et son titre, joints. */
export type TcgdexSearchRow = {
  printKey: string;
  setId: string;
  localId: string;
  providerId: string;
  imageBaseUrl: string | null;
  lang: string;
  name: string;
  setName: string | null;
  serieName: string | null;
  rarity: string | null;
  stage: string | null;
  /**
   * Printed set size for `004/015` labels — **official only**, never the
   * harvest `total` (secrets push past the corner denominator: 158/128).
   */
  setOfficialCount: number | null;
  /** 0 / false = not cardboard (Pocket, misc). Omitted columns read as 1. */
  printed?: number | boolean | null;
  /**
   * Local face basename under `cards/{lang}/{set}/{num}/` when known
   * (`print_assets.art`). Null → fall back to CDN `imageBaseUrl`.
   */
  art?: string | null;
  artKind?: string | null;
  watermarked?: boolean | number | null;
};

/** Shared projection for search / lookup / checklist SQL. */
const TCGDEX_SEARCH_SELECT = `p.print_key AS printKey, p.set_id AS setId,
              p.local_id AS localId, p.provider_id AS providerId,
              p.image_base_url AS imageBaseUrl,
              COALESCE(p.printed, 1) AS printed,
              t.lang, t.name, t.set_name AS setName, t.serie_name AS serieName,
              t.rarity, t.stage,
              s.official_count AS setOfficialCount,
              a.art AS art,
              a.art_kind AS artKind,
              a.watermarked AS watermarked`;

/** Join face assets on the title language (same contract as other TCG packs). */
const TCGDEX_SEARCH_FROM = `prints p
         JOIN print_titles t ON t.print_key = p.print_key
         LEFT JOIN print_assets a
                ON a.print_key = p.print_key AND a.lang = t.lang
         LEFT JOIN sets s
                ON s.set_id = p.set_id AND s.lang = t.lang`;

export function tcgdexDbPath(): string {
  ensurePokemonDbLayout();
  return pokemonIdentityDbPath();
}

let activeDb: DatabaseSync | null = null;
let activePath: string | null = null;
let activeMtimeMs: number | null = null;

type TcgdexLocalSetsCache = {
  mtimeMs: number;
  key: string;
  rows: { id: string; label: string; sortKey?: number }[];
};
let localSetsCache: TcgdexLocalSetsCache | null = null;

export function resetTcgdexIndexCache(): void {
  try {
    activeDb?.close();
  } catch {
    /* déjà fermée */
  }
  activeDb = null;
  activePath = null;
  activeMtimeMs = null;
  localSetsCache = null;
}

function createSchema(db: DatabaseSync): void {
  /*
    `IF NOT EXISTS`, jamais de `DROP` : la moisson est **incrémentale**. Un jeu
    qui sort encore se rattrape set par set, et repartir de zéro à chaque passe
    coûterait deux cents requêtes pour retrouver ce qu'on avait déjà.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS prints (
      print_key TEXT PRIMARY KEY,
      set_id TEXT NOT NULL,
      local_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      image_base_url TEXT,
      printed INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS print_titles (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      name TEXT NOT NULL,
      set_name TEXT,
      serie_name TEXT,
      rarity TEXT,
      stage TEXT,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sets (
      set_id TEXT NOT NULL,
      lang TEXT NOT NULL,
      name TEXT NOT NULL,
      serie_name TEXT,
      released_at TEXT,
      total_count INTEGER,
      official_count INTEGER,
      harvested_at TEXT,
      PRIMARY KEY (set_id, lang)
    );

    CREATE TABLE IF NOT EXISTS print_assets (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      art TEXT,
      thumb TEXT,
      back TEXT,
      source_url TEXT,
      printed INTEGER NOT NULL DEFAULT 1,
      art_kind TEXT,
      watermarked INTEGER,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_prints_set ON prints(set_id);
    CREATE INDEX IF NOT EXISTS idx_titles_name ON print_titles(name);
  `);
  migrateTcgdexSetsColumns(db);
  migrateTcgdexTitleColumns(db);
  migrateTcgdexPrintColumns(db);
  migrateTcgdexPrintAssetsTable(db);
}

/** Older catalogs lacked `print_assets` — CREATE IF NOT EXISTS is enough. */
function migrateTcgdexPrintAssetsTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS print_assets (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      art TEXT,
      thumb TEXT,
      back TEXT,
      source_url TEXT,
      printed INTEGER NOT NULL DEFAULT 1,
      art_kind TEXT,
      watermarked INTEGER,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );
  `);
  migrateTableColumns(db, "print_assets", ADDED_ASSET_COLUMNS);
}

/**
 * Bases déjà moissonnées n'ont pas `official_count` dans le CREATE initial.
 * Sans ALTER, la requête de recherche échoue entière → checklist sans /015.
 */
const ADDED_SET_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "official_count", ddl: "INTEGER" },
];

/** Detail enrich (per-card API) — absent from set briefs. */
const ADDED_TITLE_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "rarity", ddl: "TEXT" },
  { name: "stage", ddl: "TEXT" },
];

/** Cardboard flag — Pocket / misc stay in DB with printed=0. */
const ADDED_PRINT_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "printed", ddl: "INTEGER NOT NULL DEFAULT 1" },
];

const ADDED_ASSET_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "art_kind", ddl: "TEXT" },
  { name: "watermarked", ddl: "INTEGER" },
];

function migrateTableColumns(
  db: DatabaseSync,
  table: string,
  columns: ReadonlyArray<{ name: string; ddl: string }>,
): void {
  try {
    const present = new Set(
      (
        db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
      ).map((row) => row.name),
    );
    for (const column of columns) {
      if (present.has(column.name)) continue;
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column.name} ${column.ddl}`);
    }
  } catch {
    /* illisible / verrouillée — la lecture retombera sans la colonne */
  }
}

function migrateTcgdexSetsColumns(db: DatabaseSync): void {
  migrateTableColumns(db, "sets", ADDED_SET_COLUMNS);
}

function migrateTcgdexTitleColumns(db: DatabaseSync): void {
  migrateTableColumns(db, "print_titles", ADDED_TITLE_COLUMNS);
}

function migrateTcgdexPrintColumns(db: DatabaseSync): void {
  migrateTableColumns(db, "prints", ADDED_PRINT_COLUMNS);
}

export function writeTcgdexSet(input: {
  set: TcgdexSetRow;
  prints: readonly TcgdexPrintRow[];
  titles: readonly TcgdexTitleRow[];
  dbPath?: string;
  /** Override paper cards root (tests). */
  cardsRoot?: string;
}): { prints: number; titles: number; assetsFromDisk: number } {
  const dbPath = input.dbPath ?? tcgdexDbPath();
  const db = openTcgdexSqliteWrite(dbPath);
  try {
    createSchema(db);
    const insertPrint = db.prepare(`
      INSERT INTO prints (print_key, set_id, local_id, provider_id, image_base_url, printed)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(print_key) DO UPDATE SET
        set_id = excluded.set_id,
        local_id = excluded.local_id,
        provider_id = excluded.provider_id,
        printed = excluded.printed,
        -- Une URL par tirage : préférer FR, puis EN, puis le reste (souvent JA).
        -- Sans ça, une passe EN (ou JA) figeait la face anglaise pour la check-list FR.
        image_base_url = CASE
          WHEN excluded.image_base_url IS NULL OR excluded.image_base_url = ''
            THEN prints.image_base_url
          WHEN prints.image_base_url IS NULL OR prints.image_base_url = ''
            THEN excluded.image_base_url
          WHEN excluded.image_base_url LIKE '%://assets.tcgdex.net/fr/%'
            THEN excluded.image_base_url
          WHEN prints.image_base_url LIKE '%://assets.tcgdex.net/fr/%'
            THEN prints.image_base_url
          WHEN excluded.image_base_url LIKE '%://assets.tcgdex.net/en/%'
            THEN excluded.image_base_url
          WHEN prints.image_base_url LIKE '%://assets.tcgdex.net/en/%'
            THEN prints.image_base_url
          ELSE prints.image_base_url
        END
    `);
    const insertTitle = db.prepare(`
      INSERT INTO print_titles (print_key, lang, name, set_name, serie_name, rarity, stage)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(print_key, lang) DO UPDATE SET
        name = excluded.name,
        set_name = excluded.set_name,
        serie_name = excluded.serie_name,
        rarity = COALESCE(excluded.rarity, print_titles.rarity),
        stage = COALESCE(excluded.stage, print_titles.stage)
    `);
    const insertSet = db.prepare(`
      INSERT INTO sets (set_id, lang, name, serie_name, released_at, total_count, official_count, harvested_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(set_id, lang) DO UPDATE SET
        name = excluded.name,
        serie_name = excluded.serie_name,
        released_at = excluded.released_at,
        total_count = excluded.total_count,
        official_count = excluded.official_count,
        harvested_at = excluded.harvested_at
    `);
    const insertAsset = db.prepare(`
      INSERT INTO print_assets (print_key, lang, art, thumb, back, source_url, printed)
      VALUES (?, ?, ?, NULL, NULL, ?, ?)
      ON CONFLICT(print_key, lang) DO UPDATE SET
        art = COALESCE(excluded.art, print_assets.art),
        source_url = COALESCE(excluded.source_url, print_assets.source_url),
        printed = excluded.printed
    `);

    const imageByPrint = new Map(
      input.prints.map((row) => [row.printKey, row.imageBaseUrl] as const),
    );
    const printedByPrint = new Map(
      input.prints.map(
        (row) => [row.printKey, row.printed === false ? 0 : 1] as const,
      ),
    );

    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of input.prints) {
        insertPrint.run(
          row.printKey,
          row.setId,
          row.localId,
          row.providerId,
          row.imageBaseUrl,
          row.printed === false ? 0 : 1,
        );
      }
      for (const row of input.titles) {
        insertTitle.run(
          row.printKey,
          row.lang,
          row.name,
          row.setName,
          row.serieName,
          row.rarity ?? null,
          row.stage ?? null,
        );
        /*
          Mirror other TCG packs: one print_assets row per title lang.
          `art` filled later from disk (`syncTcgdexPrintAssetsFromDisk`);
          `source_url` keeps the CDN base until a local face wins.
        */
        insertAsset.run(
          row.printKey,
          row.lang,
          null,
          imageByPrint.get(row.printKey) ?? null,
          printedByPrint.get(row.printKey) ?? 1,
        );
      }
      insertSet.run(
        input.set.setId,
        input.set.lang,
        input.set.name,
        input.set.serieName,
        input.set.releasedAt,
        input.set.totalCount,
        input.set.officialCount,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    const diskSynced = syncTcgdexPrintAssetsFromDisk({
      dbPath,
      printKeys: input.prints.map((row) => row.printKey),
      languages: [...new Set(input.titles.map((row) => row.lang))],
      cardsRoot: input.cardsRoot,
    });
    return {
      prints: input.prints.length,
      titles: input.titles.length,
      assetsFromDisk: diskSynced,
    };
  } finally {
    db.close();
    resetTcgdexIndexCache();
  }
}

/**
 * Index on-disk catalogue faces into `print_assets.art` (basename only).
 *
 * Probes lang-first paper harvest **and** Live set-first dumps — same print,
 * same card. When no face file exists for `(printKey, lang)`, clears a stale
 * `art` basename (ghost rows that would invent `/assets/…` 404s). CDN stays
 * on `source_url` / `prints.image_base_url` as Sync input only.
 */
export function syncTcgdexPrintAssetsFromDisk(input: {
  dbPath?: string;
  printKeys?: readonly string[];
  languages?: readonly string[];
  cardsRoot?: string;
}): number {
  const dbPath = input.dbPath ?? tcgdexDbPath();
  if (!existsSync(dbPath)) return 0;
  const db = openTcgdexSqliteWrite(dbPath);
  try {
    createSchema(db);

    const printKeys =
      input.printKeys?.map((key) => key.trim()).filter(Boolean) ??
      (
        db.prepare(`SELECT print_key AS printKey FROM prints`).all() as {
          printKey: string;
        }[]
      ).map((row) => row.printKey);

    const languages =
      input.languages
        ?.map((lang) => lang.trim().toLowerCase())
        .filter(Boolean) ??
      (
        db.prepare(`SELECT DISTINCT lang FROM print_titles`).all() as {
          lang: string;
        }[]
      ).map((row) => row.lang.trim().toLowerCase());

    if (printKeys.length === 0 || languages.length === 0) return 0;

    const upsert = db.prepare(`
      INSERT INTO print_assets (print_key, lang, art, thumb, back, source_url, printed, art_kind, watermarked)
      VALUES (?, ?, ?, NULL, NULL, NULL, 1, ?, ?)
      ON CONFLICT(print_key, lang) DO UPDATE SET
        art = COALESCE(excluded.art, print_assets.art),
        art_kind = COALESCE(excluded.art_kind, print_assets.art_kind),
        watermarked = COALESCE(excluded.watermarked, print_assets.watermarked)
    `);
    const clearGhostArt = db.prepare(`
      UPDATE print_assets
      SET art = NULL
      WHERE print_key = ? AND lang = ? AND art IS NOT NULL
    `);
    const printExists = db.prepare(
      `SELECT 1 AS ok FROM prints WHERE print_key = ? LIMIT 1`,
    );

    let synced = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const printKey of printKeys) {
        if (!printExists.get(printKey)) continue;
        const id = parsePrintKey(printKey);
        if (!id || id.game !== POKEMON_GAME) continue;
        const liveNumber = remapCollectorNumberForLive(id.set, id.number);
        const liveStems = liveSetCandidatesFromTcgdexSet(id.set);
        for (const lang of languages) {
          let art = resolvePokemonCatalogueArtFilename({
            setId: id.set,
            lang,
            localId: id.number,
            cardsRoot: input.cardsRoot,
          });
          if (!art && liveNumber) {
            for (const stem of liveStems) {
              art = resolvePokemonCatalogueArtFilename({
                setId: stem,
                lang,
                localId: liveNumber,
                cardsRoot: input.cardsRoot,
              });
              if (art) break;
            }
          }
          if (!art) {
            const cleared = clearGhostArt.run(printKey, lang);
            if (Number(cleared.changes) > 0) synced += 1;
            continue;
          }
          const meta = resolveFaceArtMetaForDig({ artFile: art });
          upsert.run(
            printKey,
            lang,
            art,
            meta.artKind,
            meta.watermarked ? 1 : 0,
          );
          synced += 1;
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return synced;
  } finally {
    db.close();
    resetTcgdexIndexCache();
  }
}

/** Build `/assets/pokemon/cards/…` disk id from a printKey + art basename. */
export function tcgdexAssetDiskId(
  printKey: string,
  lang: string,
): { set: string; lang: string; card: string } | null {
  const id = parsePrintKey(printKey);
  if (!id || id.game !== POKEMON_GAME) return null;
  return {
    set: id.set.trim().toLowerCase(),
    lang: lang.trim().toLowerCase() || "fr",
    card: pokemonCardFolderId(id.number),
  };
}

/**
 * Patch `official_count` / `total_count` on existing set rows (no card rewrite).
 * Used when the set index already announced sizes but an older harvest left
 * `official_count` null — labels then fell back to total (`158/158`).
 */
export function patchTcgdexSetCounts(
  rows: readonly {
    setId: string;
    lang: string;
    officialCount?: number | null;
    totalCount?: number | null;
  }[],
  dbPath = tcgdexDbPath(),
): number {
  if (rows.length === 0 || !existsSync(dbPath)) return 0;
  const db = openTcgdexSqliteWrite(dbPath);
  try {
    createSchema(db);
    const update = db.prepare(`
      UPDATE sets
         SET official_count = COALESCE(?, official_count),
             total_count = COALESCE(?, total_count)
       WHERE LOWER(set_id) = LOWER(?) AND lang = ?
    `);
    let touched = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of rows) {
        const setId = row.setId.trim();
        const lang = row.lang.trim().toLowerCase();
        if (!setId || !lang) continue;
        const official =
          row.officialCount != null && Number.isFinite(row.officialCount)
            ? Math.trunc(row.officialCount)
            : null;
        const total =
          row.totalCount != null && Number.isFinite(row.totalCount)
            ? Math.trunc(row.totalCount)
            : null;
        if (official == null && total == null) continue;
        const result = update.run(official, total, setId, lang);
        touched += Number(result.changes ?? 0);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return touched;
  } finally {
    db.close();
    resetTcgdexIndexCache();
  }
}

export function ensureTcgdexIndex(): DatabaseSync | null {
  const dbPath = tcgdexDbPath();
  if (!existsSync(dbPath)) {
    resetTcgdexIndexCache();
    return null;
  }
  let mtimeMs = 0;
  try {
    mtimeMs = statSync(dbPath).mtimeMs;
  } catch {
    resetTcgdexIndexCache();
    return null;
  }
  if (
    activeDb &&
    activePath === dbPath &&
    activeMtimeMs != null &&
    activeMtimeMs === mtimeMs
  ) {
    ensureSqliteFold(activeDb);
    return activeDb;
  }
  resetTcgdexIndexCache();
  try {
    const writable = openTcgdexSqliteWrite(dbPath);
    try {
      migrateTcgdexSetsColumns(writable);
      migrateTcgdexTitleColumns(writable);
      migrateTcgdexPrintColumns(writable);
      migrateTcgdexPrintAssetsTable(writable);
    } finally {
      writable.close();
    }
  } catch (error) {
    // Writer (harvest / Sync) holds the file — skip migrate; read with timeout.
    if (!isSqliteBusy(error)) throw error;
  }
  try {
    const db = openTcgdexSqliteRead(dbPath);
    // Base créée par une étape scellé / documents avant la première moisson :
    // pas encore de catalogue cartes — même réponse que sans fichier.
    const hasCardTables =
      (
        db
          .prepare(
            "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('sets', 'prints')",
          )
          .get() as { n: number }
      ).n === 2;
    if (!hasCardTables) {
      db.close();
      return null;
    }
    ensureSqliteFold(db);
    activeDb = db;
    activePath = dbPath;
    activeMtimeMs = mtimeMs;
    return db;
  } catch (error) {
    if (isSqliteBusy(error)) return null;
    throw error;
  }
}

/**
 * Ce qui est déjà moissonné, par set et par langue.
 *
 * Sert au rattrapage : un set dont le compte annoncé est atteint n'est pas
 * redemandé. C'est ce qui rend la moisson incrémentale plutôt qu'un
 * recommencement de deux cents requêtes à chaque passe.
 */
export function tcgdexHarvestedSets(): Map<string, number> {
  const db = ensureTcgdexIndex();
  if (!db) return new Map();
  const rows = db
    .prepare(
      `SELECT s.set_id AS setId, s.lang, COUNT(t.print_key) AS held
         FROM sets s
         LEFT JOIN prints p ON p.set_id = s.set_id
         LEFT JOIN print_titles t
                ON t.print_key = p.print_key AND t.lang = s.lang
        GROUP BY s.set_id, s.lang`,
    )
    .all() as { setId: string; lang: string; held: number }[];
  return new Map(rows.map((row) => [`${row.setId}|${row.lang}`, row.held]));
}

/**
 * Sets that have a FR catalogue row but still only EN (or null) CDN faces.
 * The FR API often gains `image` later — we must re-fetch those sets even when
 * the card count already matches (incremental harvest would otherwise skip).
 */
export function tcgdexSetIdsNeedingFrImageRefresh(): string[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const rows = db
    .prepare(
      `SELECT LOWER(s.set_id) AS setId
         FROM sets s
         JOIN prints p ON LOWER(p.set_id) = LOWER(s.set_id)
        WHERE s.lang = 'fr'
        GROUP BY LOWER(s.set_id)
       HAVING sum(
                CASE
                  WHEN p.image_base_url LIKE '%://assets.tcgdex.net/fr/%'
                  THEN 1 ELSE 0
                END
              ) = 0
          AND sum(
                CASE
                  WHEN p.image_base_url LIKE '%://assets.tcgdex.net/en/%'
                  THEN 1 ELSE 0
                END
              ) > 0`,
    )
    .all() as { setId: string }[];
  return rows.map((row) => row.setId);
}

/**
 * JA sets whose prints still have no CDN URL at all.
 * Incremental harvest skips when card counts match — re-fetch so JA `image`
 * gained later (or never written on first pass) can fill `image_base_url`.
 */
export function tcgdexSetIdsNeedingJaImageRefresh(): string[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const rows = db
    .prepare(
      `SELECT LOWER(s.set_id) AS setId
         FROM sets s
         JOIN prints p ON LOWER(p.set_id) = LOWER(s.set_id)
        WHERE s.lang = 'ja'
        GROUP BY LOWER(s.set_id)
       HAVING sum(
                CASE
                  WHEN p.image_base_url IS NOT NULL
                       AND TRIM(p.image_base_url) != ''
                  THEN 1 ELSE 0
                END
              ) = 0
          AND count(p.print_key) > 0`,
    )
    .all() as { setId: string }[];
  return rows.map((row) => row.setId);
}

/**
 * Exact print + preferred-language title from the local identity store.
 */
export function lookupTcgdexSearchRow(
  printKey: string,
  opts: { language?: string } = {},
): TcgdexSearchRow | null {
  const key = printKey.trim();
  if (!key) return null;
  const db = ensureTcgdexIndex();
  if (!db) return null;
  const lang = (opts.language || "fr").toLowerCase();
  const row = db
    .prepare(
      `SELECT ${TCGDEX_SEARCH_SELECT}
         FROM ${TCGDEX_SEARCH_FROM}
        WHERE p.print_key = ?
        ORDER BY (t.lang = ?) DESC, t.lang ASC
        LIMIT 1`,
    )
    .get(key, lang) as TcgdexSearchRow | undefined;
  return row ?? null;
}

export function searchTcgdexRows(
  query: string,
  opts: {
    language?: string;
    limit?: number;
    setId?: string | null;
    catalogueBrowse?: boolean;
    /** Admin — keep `printed: false` (Pocket / misc). Default false. */
    includeUnprinted?: boolean;
  } = {},
): TcgdexSearchRow[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];

  const trimmed = query.trim().toLowerCase();
  const setId = opts.setId?.trim().toLowerCase();
  // Une extension seule — ou un parcours catalogue — est une question complète.
  if (!isAnsweredQuery(trimmed, setId, opts.catalogueBrowse)) return [];

  const lang = (opts.language || "fr").toLowerCase();
  const includeUnprinted = opts.includeUnprinted === true;
  /*
    Le plafond monte à `SET_ENUMERATION_LIMIT` pour la check-list, qui doit
    énumérer un set entier : compté sur les deux cents premières lignes, un set
    de 452 cartes annonçait une complétion fausse, et fausse par excès. Le
    sélecteur, lui, ne demande jamais autant.
  */
  const limit = Math.max(1, Math.min(opts.limit ?? 40, SET_ENUMERATION_LIMIT));
  const like = `%${trimmed}%`;
  const nameLike = foldedLikePattern(trimmed);

  const scope = setScopedWhere({
    setColumn: "p.set_id",
    setId,
    textClause: trimmed
      ? `placarr_fold(t.name) LIKE ?
           OR LOWER(p.print_key) LIKE ?
           OR LOWER(p.set_id || '-' || p.local_id) LIKE ?`
      : null,
    textParams: [nameLike, like, like],
  });
  const printedGate = includeUnprinted
    ? ""
    : " AND COALESCE(p.printed, 1) != 0";

  return db
    .prepare(
      `SELECT ${TCGDEX_SEARCH_SELECT}
         FROM ${TCGDEX_SEARCH_FROM}
        WHERE ${scope.where}${printedGate}
        ORDER BY (t.lang = ?) DESC, p.set_id, CAST(p.local_id AS INTEGER)
        LIMIT ?`,
    )
    .all(...scope.params, lang, limit * 4) as TcgdexSearchRow[];
}

/**
 * Toutes les lignes titre d'une langue — **une** requête pour la check-list
 * (évite ~180× `searchTcgdexRows` par set).
 */
export function listTcgdexRowsForLanguage(
  language = "fr",
  opts?: { includeUnprinted?: boolean },
): TcgdexSearchRow[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const lang = language.trim().toLowerCase() || "fr";
  const includeUnprinted = opts?.includeUnprinted === true;
  const printedGate = includeUnprinted
    ? ""
    : " AND COALESCE(p.printed, 1) != 0";
  return db
    .prepare(
      `SELECT ${TCGDEX_SEARCH_SELECT}
         FROM ${TCGDEX_SEARCH_FROM}
        WHERE t.lang = ?${printedGate}
        ORDER BY LOWER(p.set_id), CAST(p.local_id AS INTEGER), p.local_id`,
    )
    .all(lang) as TcgdexSearchRow[];
}

export type TcgdexCatalogueBrowsePageOpts = {
  langs: readonly string[];
  q?: string;
  offset: number;
  limit: number;
  /** Admin default: include Pocket / unprinted. */
  includeUnprinted?: boolean;
  printedOnly?: boolean;
  unprintedOnly?: boolean;
  missingArtOnly?: boolean;
  missingNameOnly?: boolean;
  /** Missing art OR missing name (admin « incomplet »). */
  incompleteOnly?: boolean;
};

/**
 * Paginated admin Catalogue browse — COUNT + LIMIT/OFFSET (no full materialize).
 */
export function listTcgdexCatalogueBrowsePage(
  opts: TcgdexCatalogueBrowsePageOpts,
): { rows: TcgdexSearchRow[]; total: number } {
  const db = ensureTcgdexIndex();
  if (!db) return { rows: [], total: 0 };
  const langs = [
    ...new Set(
      opts.langs.map((lang) => lang.trim().toLowerCase()).filter(Boolean),
    ),
  ];
  if (!langs.length) return { rows: [], total: 0 };
  const offset = Math.max(0, Math.floor(opts.offset));
  const limit = Math.max(1, Math.min(1000, Math.floor(opts.limit)));
  const params: SQLInputValue[] = [];
  const where: string[] = [`t.lang IN (${langs.map(() => "?").join(",")})`];
  params.push(...langs);

  if (opts.printedOnly) {
    where.push("COALESCE(p.printed, 1) != 0");
  } else if (opts.unprintedOnly) {
    where.push("COALESCE(p.printed, 1) = 0");
  } else if (opts.includeUnprinted !== true) {
    where.push("COALESCE(p.printed, 1) != 0");
  }

  // SQL candidate = no local basename. `image_base_url` is Sync densify
  // *input* only — CDN-only rows must stay visible as « sans image ».
  // Browse post-filter still drops rows that resolve on disk via
  // `localPokemonCatalogueArtUrl`.
  const missingArtSql = `(a.art IS NULL OR TRIM(a.art) = '')`;
  const missingNameSql = `(t.name IS NULL OR TRIM(t.name) = '')`;
  if (opts.incompleteOnly) {
    where.push(`((${missingArtSql}) OR (${missingNameSql}))`);
  } else {
    if (opts.missingArtOnly) where.push(missingArtSql);
    if (opts.missingNameOnly) where.push(missingNameSql);
  }
  const q = opts.q?.trim().toLowerCase();
  if (q) {
    where.push(
      `(LOWER(p.print_key) LIKE ? OR LOWER(p.set_id) LIKE ? OR LOWER(p.local_id) LIKE ? OR placarr_fold(COALESCE(t.name, '')) LIKE ?)`,
    );
    const like = `%${q}%`;
    params.push(like, like, like, foldedLikePattern(q));
  }

  const whereSql = where.join(" AND ");
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS n
         FROM ${TCGDEX_SEARCH_FROM}
        WHERE ${whereSql}`,
    )
    .get(...params) as { n: number };
  const rows = db
    .prepare(
      `SELECT ${TCGDEX_SEARCH_SELECT}
         FROM ${TCGDEX_SEARCH_FROM}
        WHERE ${whereSql}
        ORDER BY LOWER(p.set_id), CAST(p.local_id AS INTEGER), p.local_id, t.lang
        LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as TcgdexSearchRow[];
  return { rows, total: Number(totalRow?.n ?? 0) };
}

export type TcgdexTitleDetailGap = {
  printKey: string;
  lang: string;
  providerId: string;
};

/** Titles still missing rarity after set-brief harvest — detail API candidates. */
export function listTcgdexTitlesMissingRarity(
  limit = 200,
): TcgdexTitleDetailGap[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const cap = Math.max(1, Math.min(Math.floor(limit), 5_000));
  return db
    .prepare(
      `SELECT t.print_key AS printKey, t.lang, p.provider_id AS providerId
         FROM print_titles t
         JOIN prints p ON p.print_key = t.print_key
        WHERE t.rarity IS NULL OR TRIM(t.rarity) = ''
        ORDER BY (t.lang = 'fr') DESC,
                 (t.lang = 'en') DESC,
                 LOWER(p.set_id),
                 CAST(p.local_id AS INTEGER),
                 p.local_id
        LIMIT ?`,
    )
    .all(cap) as TcgdexTitleDetailGap[];
}

/**
 * Fill empty `prints.image_base_url` (+ matching `print_assets.source_url`).
 * Never overwrites a non-empty CDN base — harvest / locale preference stay
 * authoritative once a URL exists.
 */
export function patchTcgdexPrintImageBases(
  patches: readonly {
    printKey: string;
    imageBaseUrl: string;
    /** Title langs that should mirror `source_url` (default: ja). */
    langs?: readonly string[];
  }[],
  dbPath?: string,
): number {
  if (patches.length === 0) return 0;
  const pathToDb = dbPath ?? tcgdexDbPath();
  mkdirSync(path.dirname(pathToDb), { recursive: true });
  const db = openTcgdexSqliteWrite(pathToDb);
  try {
    createSchema(db);
    const updatePrint = db.prepare(`
      UPDATE prints
         SET image_base_url = ?
       WHERE print_key = ?
         AND (image_base_url IS NULL OR TRIM(image_base_url) = '')
    `);
    const upsertAsset = db.prepare(`
      INSERT INTO print_assets (print_key, lang, art, thumb, back, source_url, printed)
      VALUES (?, ?, NULL, NULL, NULL, ?, COALESCE(
        (SELECT printed FROM prints WHERE print_key = ?), 1))
      ON CONFLICT(print_key, lang) DO UPDATE SET
        source_url = COALESCE(print_assets.source_url, excluded.source_url)
    `);
    let written = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of patches) {
        const base = row.imageBaseUrl.trim();
        if (!base) continue;
        const result = updatePrint.run(base, row.printKey);
        const changed = Number(result.changes ?? 0);
        if (changed === 0) continue;
        written += changed;
        const langs = row.langs?.length ? row.langs : ["ja"];
        for (const lang of langs) {
          const locale = lang.trim().toLowerCase();
          if (!locale) continue;
          upsertAsset.run(row.printKey, locale, base, row.printKey);
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return written;
  } finally {
    db.close();
    resetTcgdexIndexCache();
  }
}

/**
 * Unprinted (Pocket / misc) titles still without local `print_assets.art`.
 * Limitless Pocket densify reads this — no hard-coded set list.
 */
export function listTcgdexUnprintedMissingArt(opts?: {
  dbPath?: string;
  lang?: string;
  limit?: number;
}): {
  printKey: string;
  setId: string;
  localId: string;
  imageBaseUrl: string | null;
}[] {
  const pathToDb = opts?.dbPath ?? tcgdexDbPath();
  if (!existsSync(pathToDb)) return [];
  const lang = (opts?.lang ?? "fr").trim().toLowerCase() || "fr";
  const db = openTcgdexSqliteRead(pathToDb);
  try {
    const lim =
      opts?.limit != null
        ? Math.max(1, Math.min(Math.floor(opts.limit), 50_000))
        : null;
    const sql = `
      SELECT p.print_key AS printKey,
             p.set_id AS setId,
             p.local_id AS localId,
             p.image_base_url AS imageBaseUrl
        FROM print_titles t
        JOIN prints p ON p.print_key = t.print_key
        LEFT JOIN print_assets a
               ON a.print_key = t.print_key AND a.lang = t.lang
       WHERE t.lang = ?
         AND COALESCE(p.printed, 1) = 0
         AND (a.art IS NULL OR TRIM(a.art) = '')
       ORDER BY LOWER(p.set_id), CAST(p.local_id AS INTEGER), p.local_id
       ${lim != null ? "LIMIT ?" : ""}
    `;
    return (
      lim != null ? db.prepare(sql).all(lang, lim) : db.prepare(sql).all(lang)
    ) as {
      printKey: string;
      setId: string;
      localId: string;
      imageBaseUrl: string | null;
    }[];
  } finally {
    db.close();
  }
}

/**
 * Printed titles missing local art whose `image_base_url` already points at
 * the requested locale CDN segment — densify-ready without cross-locale copy.
 */
export function listTcgdexPrintsMissingArtWithLocaleCdn(opts: {
  lang: string;
  dbPath?: string;
  limit?: number;
}): {
  printKey: string;
  setId: string;
  localId: string;
  imageBaseUrl: string;
}[] {
  const pathToDb = opts.dbPath ?? tcgdexDbPath();
  if (!existsSync(pathToDb)) return [];
  const lang = opts.lang.trim().toLowerCase();
  if (!lang) return [];
  const db = openTcgdexSqliteRead(pathToDb);
  try {
    const lim =
      opts.limit != null
        ? Math.max(1, Math.min(Math.floor(opts.limit), 50_000))
        : null;
    const like = `%://assets.tcgdex.net/${lang}/%`;
    const sql = `
      SELECT p.print_key AS printKey,
             p.set_id AS setId,
             p.local_id AS localId,
             p.image_base_url AS imageBaseUrl
        FROM print_titles t
        JOIN prints p ON p.print_key = t.print_key
        LEFT JOIN print_assets a
               ON a.print_key = t.print_key AND a.lang = t.lang
       WHERE t.lang = ?
         AND COALESCE(p.printed, 1) != 0
         AND (a.art IS NULL OR TRIM(a.art) = '')
         AND p.image_base_url IS NOT NULL
         AND TRIM(p.image_base_url) != ''
         AND p.image_base_url LIKE ?
       ORDER BY LOWER(p.set_id), CAST(p.local_id AS INTEGER), p.local_id
       ${lim != null ? "LIMIT ?" : ""}
    `;
    const rows =
      lim != null
        ? db.prepare(sql).all(lang, like, lim)
        : db.prepare(sql).all(lang, like);
    return rows as {
      printKey: string;
      setId: string;
      localId: string;
      imageBaseUrl: string;
    }[];
  } finally {
    db.close();
  }
}

export type TcgdexLangImageBase = {
  setId: string;
  localId: string;
  lang: string;
  imageBaseUrl: string;
};

/**
 * (tirage, langue) dont la langue a sa propre image sur le CDN TCGdex :
 * `print_assets.source_url` pointe sur `assets.tcgdex.net/<lang>/`. Le
 * miroir de faces ne demande que ceux-là — les autres langues répondent 404
 * (×6 URL candidates), et cette rafale à chaque Sync faisait couper le CDN.
 */
export function listTcgdexLangImageBases(
  langs: readonly string[],
  dbPath?: string,
): TcgdexLangImageBase[] {
  const wanted = [
    ...new Set(langs.map((l) => l.trim().toLowerCase()).filter(Boolean)),
  ];
  if (wanted.length === 0) return [];
  const pathToDb = dbPath ?? tcgdexDbPath();
  if (!existsSync(pathToDb)) return [];
  const db = openTcgdexSqliteRead(pathToDb);
  try {
    return db
      .prepare(
        `SELECT p.set_id AS setId, p.local_id AS localId,
                LOWER(a.lang) AS lang, TRIM(a.source_url) AS imageBaseUrl
           FROM print_assets a
           JOIN prints p ON p.print_key = a.print_key
          WHERE LOWER(a.lang) IN (${wanted.map(() => "?").join(", ")})
            AND a.source_url LIKE '%://assets.tcgdex.net/' || LOWER(a.lang) || '/%'
          ORDER BY p.set_id, CAST(p.local_id AS INTEGER), p.local_id, LOWER(a.lang)`,
      )
      .all(...wanted) as TcgdexLangImageBase[];
  } finally {
    db.close();
  }
}

/** JA printed titles still without any CDN base (for CDN HEAD backfill). */
export function listTcgdexJaPrintsMissingImageBase(opts?: {
  dbPath?: string;
  limit?: number;
}): {
  printKey: string;
  setId: string;
  localId: string;
  providerId: string;
}[] {
  const pathToDb = opts?.dbPath ?? tcgdexDbPath();
  if (!existsSync(pathToDb)) return [];
  const db = openTcgdexSqliteRead(pathToDb);
  try {
    const lim =
      opts?.limit != null
        ? Math.max(1, Math.min(Math.floor(opts.limit), 50_000))
        : null;
    const sql = `
      SELECT p.print_key AS printKey,
             p.set_id AS setId,
             p.local_id AS localId,
             p.provider_id AS providerId
        FROM print_titles t
        JOIN prints p ON p.print_key = t.print_key
       WHERE t.lang = 'ja'
         AND COALESCE(p.printed, 1) != 0
         AND (p.image_base_url IS NULL OR TRIM(p.image_base_url) = '')
       ORDER BY LOWER(p.set_id), CAST(p.local_id AS INTEGER), p.local_id
       ${lim != null ? "LIMIT ?" : ""}
    `;
    return (lim != null ? db.prepare(sql).all(lim) : db.prepare(sql).all()) as {
      printKey: string;
      setId: string;
      localId: string;
      providerId: string;
    }[];
  } finally {
    db.close();
  }
}

/** Patch rarity/stage from per-card detail enrich (does not touch names). */
export function patchTcgdexTitleDetails(
  patches: readonly {
    printKey: string;
    lang: string;
    rarity: string | null;
    stage: string | null;
  }[],
  dbPath?: string,
): number {
  if (patches.length === 0) return 0;
  const pathToDb = dbPath ?? tcgdexDbPath();
  mkdirSync(path.dirname(pathToDb), { recursive: true });
  const db = openTcgdexSqliteWrite(pathToDb);
  try {
    createSchema(db);
    const update = db.prepare(`
      UPDATE print_titles
         SET rarity = COALESCE(?, rarity),
             stage = COALESCE(?, stage)
       WHERE print_key = ? AND lang = ?
    `);
    let written = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of patches) {
        const rarity = row.rarity?.trim() || null;
        const stage = row.stage?.trim() || null;
        if (!rarity && !stage) continue;
        const result = update.run(rarity, stage, row.printKey, row.lang);
        written += Number(result.changes ?? 0);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return written;
  } finally {
    db.close();
    resetTcgdexIndexCache();
  }
}

/**
 * Les extensions du catalogue local, nommées dans la langue demandée.
 *
 * Uniquement les sets qui ont une ligne `sets` dans **cette** langue — sinon la
 * check-list FR listait des extensions JP (スカーレットex…) en « Sans catalogue »
 * alors que le catalogue japonais, lui, est bien rempli. Le sélecteur de langue
 * de l'étagère ouvre ce corpus ; on ne le mélange pas.
 *
 * Libellé = `bloc — extension` (ex. « Écarlate et Violet — Évolutions
 * Prismatiques »), pas `SV08.5 — …`. Les McDo TCGdex vivent dans une série
 * marketing « Collection McDonald's » : on les rattache au bloc de l'ère lue
 * dans l'id (`2024sv` → `sv` → Écarlate et Violet), observé sur le catalogue.
 *
 * `sortKey` = **bloc puis date** : d'abord la sortie du bloc (1ʳᵉ extension de
 * l'ère), puis la date de l'extension dans le bloc — pour ne pas intercaler
 * POP / promos au milieu d'EX (le chrono pur le faisait).
 */
export function listTcgdexLocalSets(
  language = "fr",
  opts?: { includeUnprinted?: boolean },
): { id: string; label: string; sortKey?: number }[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const lang = language.trim().toLowerCase();
  const includeUnprinted = opts?.includeUnprinted === true;
  const cacheKey = `${lang}\0${includeUnprinted ? 1 : 0}`;
  const mtimeMs = activeMtimeMs ?? 0;
  if (
    localSetsCache &&
    localSetsCache.mtimeMs === mtimeMs &&
    localSetsCache.key === cacheKey
  ) {
    return localSetsCache.rows;
  }
  /*
    Shelf / checklist: hide sets whose every print is `printed=0` (Pocket).
    Admin browse reads rows directly and does not use this list.
  */
  const cardboardOnly = includeUnprinted
    ? ""
    : ` AND EXISTS (
          SELECT 1 FROM prints p
           WHERE LOWER(p.set_id) = LOWER(sets.set_id)
             AND COALESCE(p.printed, 1) != 0
        )`;
  let rows: {
    setId: string;
    name: string | null;
    serieName: string | null;
    releasedAt: string | null;
  }[];
  try {
    rows = db
      .prepare(
        `SELECT LOWER(set_id) AS setId,
                MIN(NULLIF(TRIM(name), '')) AS name,
                MIN(NULLIF(TRIM(serie_name), '')) AS serieName,
                MIN(released_at) AS releasedAt
           FROM sets
          WHERE lang = ?${cardboardOnly}
          GROUP BY LOWER(set_id)`,
      )
      .all(lang) as typeof rows;
  } catch (error) {
    if (isSqliteBusy(error)) return localSetsCache?.rows ?? [];
    throw error;
  }
  const eraSerie = tcgdexEraSerieNames(rows);
  const ids = new Set(rows.map((row) => row.setId));
  const sortKeys = tcgdexBlockAwareSortKeys(rows);
  const out = finalizeSetOptions(
    rows
      .filter((row) => !isLegacyTcgdexTrainerGalleryId(row.setId, ids))
      .map((row) => {
        const era = tcgdexEraKey(row.setId);
        return {
          id: row.setId,
          label: tcgdexSetDisplayLabel({
            setId: row.setId,
            name: row.name,
            serieName: row.serieName,
            eraSerie: tcgdexEraSerieForKey(era, eraSerie),
          }),
          sortKey: sortKeys.get(row.setId) ?? null,
          prefixCode: false,
        };
      }),
  );
  localSetsCache = { mtimeMs, key: cacheKey, rows: out };
  return out;
}

/** `YYYY-MM-DD` / ISO → epoch ms for checklist `sortKey`. Invalid → null. */
export function tcgdexReleaseSortKey(
  releasedAt: string | null | undefined,
): number | null {
  const raw = releasedAt?.trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Encode « index de bloc × 1e12 + rang dans le bloc » — un seul `sortKey`
 * numérique (bloc d'abord, puis ordre interne).
 */
export function tcgdexBlockSetSortKey(
  blockIndex: number,
  indexInBlock: number,
): number {
  return blockIndex * 1_000_000_000_000 + indexInBlock;
}

/**
 * Rang dans le bloc : extensions (chrono) → promos → énergies.
 * Observé sur les ids TCGdex (`bwp`, `sve`) et les libellés Promo / Énergie.
 */
export function tcgdexWithinBlockKind(
  setId: string,
  name?: string | null,
): "main" | "promo" | "energy" {
  const id = setId.trim().toLowerCase();
  if (!id) return "main";
  // `sve` / `mee` — ère + « e », sans chiffre.
  if (/^[a-z]{2,}e$/.test(id) && !/\d/.test(id)) return "energy";
  // Black Star / promo d'ère : `bwp`, `swshp`, `basep`, `svp`… (pas `pop1`).
  if (/^[a-z]{2,}p$/.test(id) && !id.startsWith("pop")) return "promo";
  if (id === "np") return "promo";

  const label = name?.trim() ?? "";
  if (label && !id.startsWith("tk-")) {
    if (/\bénergies?\b|\benergies?\b/i.test(label)) return "energy";
    if (/\bpromo\b|black\s*star\s*promos?/i.test(label)) return "promo";
  }
  return "main";
}

const WITHIN_BLOCK_RANK: Record<
  ReturnType<typeof tcgdexWithinBlockKind>,
  number
> = {
  main: 0,
  promo: 1,
  energy: 2,
};

/**
 * Clé de tri par set : blocs ordonnés par leur 1ʳᵉ sortie, sets ordonnés
 * main → promo → énergie (chrono dans chaque tranche). Clé de bloc =
 * `tcgdexEraKey` (McDo/kits/promos/énergies → même ère).
 */
export function tcgdexBlockAwareSortKeys(
  rows: readonly {
    setId: string;
    releasedAt: string | null;
    name?: string | null;
  }[],
): Map<string, number> {
  type BlockAcc = { firstMs: number; members: string[] };
  const blocks = new Map<string, BlockAcc>();
  const byId = new Map(rows.map((row) => [row.setId, row]));

  for (const row of rows) {
    const block = tcgdexEraKey(row.setId) ?? `_${row.setId}`;
    const ms = tcgdexReleaseSortKey(row.releasedAt);
    const acc = blocks.get(block);
    if (!acc) {
      blocks.set(block, {
        firstMs: ms ?? Number.MAX_SAFE_INTEGER,
        members: [row.setId],
      });
      continue;
    }
    acc.members.push(row.setId);
    if (ms != null && ms < acc.firstMs) acc.firstMs = ms;
  }

  const orderedBlocks = [...blocks.entries()].sort((a, b) => {
    if (a[1].firstMs !== b[1].firstMs) return a[1].firstMs - b[1].firstMs;
    return a[0].localeCompare(b[0]);
  });

  const out = new Map<string, number>();
  orderedBlocks.forEach(([, acc], blockIndex) => {
    const ordered = [...acc.members].sort((a, b) => {
      const rowA = byId.get(a);
      const rowB = byId.get(b);
      const rankA = WITHIN_BLOCK_RANK[tcgdexWithinBlockKind(a, rowA?.name)];
      const rankB = WITHIN_BLOCK_RANK[tcgdexWithinBlockKind(b, rowB?.name)];
      if (rankA !== rankB) return rankA - rankB;
      const msA =
        tcgdexReleaseSortKey(rowA?.releasedAt) ?? Number.MAX_SAFE_INTEGER;
      const msB =
        tcgdexReleaseSortKey(rowB?.releasedAt) ?? Number.MAX_SAFE_INTEGER;
      if (msA !== msB) return msA - msB;
      return a.localeCompare(b);
    });
    ordered.forEach((setId, indexInBlock) => {
      out.set(setId, tcgdexBlockSetSortKey(blockIndex, indexInBlock));
    });
  });
  return out;
}

/**
 * Clé d'ère d'un set id TCGdex : `sv08` / `sv08.5` → `sv`, `2024sv` → `sv`,
 * `me05.5` → `me`, `tk-ex-latia` → `ex`, `bwp` / `swshp` → `bw` / `swsh`.
 * Sert à rattacher McDo / kits / promos au même bloc que les extensions
 * principales, sans liste magique de noms.
 */
export function tcgdexEraKey(setId: string): string | null {
  const id = setId.trim().toLowerCase();
  if (!id) return null;
  // Trainer kits: `tk-xy-n` → era of the kit line (`xy`), not `tk`.
  const kit = id.match(/^tk-([a-z]+)/);
  if (kit?.[1]) {
    // TCGdex numérote la ligne HeartGold `tk-hs-*` alors que les sets sont `hgss*`.
    if (kit[1] === "hs") return "hgss";
    return kit[1];
  }
  const mcdonalds = id.match(/^\d{4}([a-z]+)/);
  if (mcdonalds?.[1]) return mcdonalds[1];
  /*
    Promos Black Star / ère : `bwp`→`bw`, `swshp`→`swsh`, `hgssp`→`hgss`.
    Pas `pop*` (ère POP) ni `np` (Promo Nintendo sous POP).
  */
  const promo = id.match(/^([a-z]{2,})p$/);
  if (promo?.[1] && promo[1] !== "po" && id !== "np") {
    return promo[1];
  }
  // Énergies d'ère : `sve`→`sv`, `mee`→`me`.
  const energy = id.match(/^([a-z]{2,})e$/);
  if (energy?.[1] && !/\d/.test(id)) return energy[1];
  /*
    Sous-collections lettre sans chiffre : `exu` (Zarbi) → `ex`.
    On évite les préfixes qui casseraient une ère réelle (`neo`, `pop`).
  */
  const letterSub = id.match(/^([a-z]{2,3})[a-z]$/);
  if (letterSub?.[1] && !/\d/.test(id)) {
    const prefix = letterSub[1];
    if (prefix !== "ne" && prefix !== "po") return prefix;
  }
  const main = id.match(/^([a-z]+)/);
  return main?.[1] ?? null;
}

/**
 * Ancien id Galerie (`swsh9tg`) quand le canon TCGdex `.5tg` (`swsh9.5tg`)
 * est aussi présent — mêmes 30 cartes, double ligne en check-list.
 */
export function isLegacyTcgdexTrainerGalleryId(
  setId: string,
  presentIds: ReadonlySet<string>,
): boolean {
  const id = setId.trim().toLowerCase();
  const m = id.match(/^(swsh\d+)tg$/);
  if (!m?.[1]) return false;
  return presentIds.has(`${m[1]}.5tg`);
}

/** Vote majoritaire `ère → nom de bloc` hors seaux marketing (McDo, kits). */
export function tcgdexEraSerieNames(
  rows: readonly { setId: string; serieName: string | null }[],
): Map<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const serie = row.serieName?.trim();
    if (!serie || !isUsableSetLabel(serie)) continue;
    // Seaux transverses : pas un bloc d'ère.
    if (/mcdonald|kits?\s+du\s+dresseur/i.test(serie)) continue;
    const era = tcgdexEraKey(row.setId);
    if (!era) continue;
    // McDo `2024sv` / kits `tk-…` ne votent pas : leur serie TCGdex n'est pas l'ère.
    const id = row.setId.trim().toLowerCase();
    if (/^\d{4}/.test(id) || id.startsWith("tk-")) continue;
    const bySerie = votes.get(era) ?? new Map<string, number>();
    bySerie.set(serie, (bySerie.get(serie) ?? 0) + 1);
    votes.set(era, bySerie);
  }
  const out = new Map<string, string>();
  for (const [era, bySerie] of votes) {
    let best: string | null = null;
    let bestN = 0;
    for (const [serie, n] of bySerie) {
      if (n > bestN) {
        best = serie;
        bestN = n;
      }
    }
    if (best) out.set(era, best);
  }
  return out;
}

/**
 * `Écarlate et Violet — Évolutions Prismatiques`.
 *
 * Règles d'affichage (observations TCGdex, pas de listes magiques de sets) :
 * - set nommé comme son bloc → bloc seul (`sv01`) ;
 * - « Set de Base » / « Base Set » sous le bloc Base → `Base` ;
 * - nom déjà préfixé du bloc → `Bloc — reste` (`Neo — Genesis`, `POP — Série 1`)
 *   plutôt que la phrase collée TCGdex ;
 * - codes d'ère redondants retirés du nom (`Promo BW` → `Promo`,
 *   `BW Kit…` → `Kit…`) via `tcgdexEraKey` ;
 * - libellés kit normalisés (`Kit du Dresseur`).
 */
export function tcgdexSetDisplayLabel(opts: {
  setId: string;
  name: string | null | undefined;
  serieName: string | null | undefined;
  eraSerie?: string | null;
}): string {
  const era = tcgdexEraKey(opts.setId);
  const rawName = polishTcgdexSetName((opts.name ?? "").trim(), {
    eraKey: era,
    setId: opts.setId,
  });
  const setName = isUsableSetLabel(rawName)
    ? rawName
    : opts.setId.trim().toUpperCase();
  const serie = (opts.eraSerie?.trim() || opts.serieName?.trim() || "").trim();
  if (!serie || !isUsableSetLabel(serie)) return setName;

  const foldedSerie = foldLabel(serie);
  const foldedName = foldLabel(setName);
  if (foldedName === foldedSerie) return serie;
  // « Set de Base » sous Base, « Base Set » EN, etc.
  if (isBlockEponymousSet(foldedName, foldedSerie)) return serie;

  // « Énergies Écarlate et Violet » / « Promos Noir & Blanc » under that
  // serie → short kind label (… — Énergie / … — Promo).
  const kindStem = setName.match(/^(energies?|énergies?|promos?)\b/i)?.[1];
  if (
    kindStem ||
    tcgdexWithinBlockKind(opts.setId) === "energy" ||
    tcgdexWithinBlockKind(opts.setId) === "promo"
  ) {
    const withoutSerie = setName
      .replace(new RegExp(`${escapeRegExpLiteral(serie)}\\s*$`, "i"), "")
      .trim();
    if (
      /^(energies?|énergies?)$/i.test(withoutSerie) ||
      (!withoutSerie && tcgdexWithinBlockKind(opts.setId) === "energy")
    ) {
      return `${serie} — Énergie`;
    }
    if (
      /^promos?$/i.test(withoutSerie) ||
      (!withoutSerie && tcgdexWithinBlockKind(opts.setId) === "promo")
    ) {
      return `${serie} — Promo`;
    }
    if (kindStem && /^(energies?|énergies?|promos?)$/i.test(withoutSerie)) {
      return `${serie} — ${/promo/i.test(kindStem) ? "Promo" : "Énergie"}`;
    }
  }

  if (
    foldedName.startsWith(foldedSerie) &&
    (foldedName.length === foldedSerie.length ||
      /[\s—–-]/.test(foldedName.charAt(foldedSerie.length)))
  ) {
    const rest = setName
      .slice(leadingPrefixLength(setName, serie))
      .replace(/^[\s.:：—–-]+/, "")
      .trim();
    if (!rest) return serie;
    return `${serie} — ${rest}`;
  }
  return `${serie} — ${setName}`;
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Longueur du préfixe `serie` dans `name` (casse / accents ignorés). */
function leadingPrefixLength(name: string, serie: string): number {
  const foldedSerie = foldLabel(serie);
  let i = 0;
  let j = 0;
  while (i < name.length && j < foldedSerie.length) {
    const foldedChar = foldLabel(name.charAt(i));
    if (!foldedChar) {
      i += 1;
      continue;
    }
    if (foldedChar !== foldedSerie.charAt(j)) break;
    i += 1;
    j += 1;
  }
  return j === foldedSerie.length ? i : 0;
}

/** Nom qui ne fait que redire le bloc (« Set de Base », « Base Set »). */
function isBlockEponymousSet(foldedName: string, foldedSerie: string): boolean {
  if (!foldedSerie) return false;
  if (
    foldedName === `set de ${foldedSerie}` ||
    foldedName === `${foldedSerie} set` ||
    foldedName === `set ${foldedSerie}`
  ) {
    return true;
  }
  // EN leak / WotC shadowless reprint named under the Base block.
  if (foldedSerie === "base") {
    return (
      foldedName === "base set" ||
      foldedName === "base set shadowless" ||
      foldedName === "set de base"
    );
  }
  return false;
}

/**
 * Répare les collages TCGdex et retire les échos d'ère déjà portés par le bloc.
 */
export function polishTcgdexSetName(
  name: string,
  opts:
    { eraKey?: string | null; setId?: string | null } | string | null = null,
): string {
  const eraKey =
    typeof opts === "string" || opts == null ? opts : (opts.eraKey ?? null);
  const setId =
    typeof opts === "string" || opts == null ? null : (opts.setId ?? null);

  let out = name
    .replace(/Classique(?=\d|30)/gi, "Classique ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = new Set<string>();
  for (const raw of [eraKey, setId?.match(/^tk-([a-z]+)/i)?.[1] ?? null]) {
    const token = raw?.replace(/[^a-z0-9]/gi, "").toLowerCase();
    if (token && token.length >= 2) tokens.add(token);
  }

  for (const token of tokens) {
    const promo = out.match(new RegExp(`^(Promo)\\s+${token}$`, "i"));
    if (promo?.[1]) {
      out = promo[1];
      break;
    }
    const kit = out.match(new RegExp(`^${token}\\s+(.+)$`, "i"));
    if (kit?.[1]) {
      // « EX : Rubis & Saphir » → strip era token then leftover punctuation.
      let rest = kit[1].trim().replace(/^[:：.\-–—]+\s*/, "");
      // « POP 1 » after stripping the era token → « Série 1 » (FR POP sets).
      if (/^\d+$/.test(rest) && token === "pop") {
        rest = `Série ${rest}`;
      }
      out = rest;
      break;
    }
  }

  // Promo + code d'ère (`Promo BW`, `Promo SWSH`) même si la clé id diverge.
  if (/^Promo\s+[A-Za-z0-9]{1,6}$/i.test(out)) {
    out = "Promo";
  }

  // `MEP Black Star Promos` / `SVP Black Star Promos` → le code est déjà le bloc.
  out = out.replace(/^[A-Za-z0-9]{2,6}\s+(Black Star Promos)$/i, "$1");

  out = out
    .replace(/\bKit\s+dresseur\b/gi, "Kit du Dresseur")
    .replace(/\bKit\s+du\s+dresseur\b/gi, "Kit du Dresseur")
    // TCGdex FR sometimes parenthesises the TG suffix; shelf wants it flat.
    .replace(/\s*\(Galerie des? Dresseurs?\)\s*/gi, " Galerie de Dresseurs ")
    .replace(/\bGalerie des Dresseurs\b/gi, "Galerie de Dresseurs");

  // « Kit du Dresseur BW (Zoroark) » — era code already carried by the bloc.
  for (const token of tokens) {
    out = out.replace(
      new RegExp(`(Kit du Dresseur)\\s+${token}\\b`, "i"),
      "$1",
    );
  }

  return out.replace(/\s+/g, " ").trim();
}

/**
 * Serie de bloc pour une ère — si la clé kit est courte (`hs`) et que le
 * catalogue vote sous une clé plus longue unique (`hgss`), on suit ce vote.
 */
export function tcgdexEraSerieForKey(
  eraKey: string | null | undefined,
  eraSerie: ReadonlyMap<string, string>,
): string | null {
  const era = eraKey?.trim().toLowerCase();
  if (!era) return null;
  const direct = eraSerie.get(era);
  if (direct) return direct;
  const longer = [...eraSerie.keys()].filter(
    (key) => key.startsWith(era) && key.length > era.length,
  );
  if (longer.length === 1) return eraSerie.get(longer[0]!) ?? null;
  return null;
}

function foldLabel(value: string): string {
  return foldMarks(value).toLowerCase();
}

/**
 * Retire du catalogue les sets qu'on ne sert pas.
 *
 * Une étagère tient du carton : les sets 100 % numériques n'y entrent pas. Le
 * filtre vit désormais à la moisson, mais une base déjà écrite les contient —
 * et un catalogue qui garde ce qu'il refuse de servir finit toujours par le
 * servir quand même, au premier chemin de lecture qui oublie le filtre.
 */
export function pruneTcgdexSets(
  setIds: readonly string[],
  dbPath = tcgdexDbPath(),
): number {
  if (setIds.length === 0 || !existsSync(dbPath)) return 0;
  const db = openTcgdexSqliteWrite(dbPath);
  try {
    createSchema(db);
    const dropAssets = db.prepare(
      `DELETE FROM print_assets
        WHERE print_key IN (SELECT print_key FROM prints WHERE LOWER(set_id) = ?)`,
    );
    const dropTitles = db.prepare(
      `DELETE FROM print_titles
        WHERE print_key IN (SELECT print_key FROM prints WHERE LOWER(set_id) = ?)`,
    );
    const dropPrints = db.prepare(`DELETE FROM prints WHERE LOWER(set_id) = ?`);
    const dropSet = db.prepare(`DELETE FROM sets WHERE LOWER(set_id) = ?`);
    let removed = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const raw of setIds) {
        const setId = raw.trim().toLowerCase();
        if (!setId) continue;
        dropAssets.run(setId);
        dropTitles.run(setId);
        const result = dropPrints.run(setId);
        dropSet.run(setId);
        removed += Number(result.changes ?? 0);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return removed;
  } finally {
    db.close();
    resetTcgdexIndexCache();
  }
}
