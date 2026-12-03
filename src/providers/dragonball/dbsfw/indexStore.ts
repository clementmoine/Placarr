/**
 * Fusion World local catalogue — `data/dragonball/fw/catalog.sqlite`.
 * Faces stay on Bandai's FW CDN (SAMPLE watermark); we index metadata.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import type { CardsIndexLangFiles, CardsIndexV1 } from "@/effects/cardsIndex";
import {
  finalizeSetOptions,
  pickCatalogueSetNameByCount,
} from "@/providers/shared/cardCatalogue/sets";
import { attachSiblingTitlesToCardsIndex } from "@/providers/shared/cardCatalogue/attachIndexTitles";
import {
  normalizePrintAssetColumns,
  printAssetsArtSql,
  printAssetsMissingLocalArtSql,
} from "@/providers/shared/cardCatalogue/printAssetsCore";
import { replaceSqliteLiveFile } from "@/providers/shared/sqliteLiveReplace";
import {
  ensureSqliteFold,
  foldedLikePattern,
} from "@/providers/shared/sqliteFold";

import { dataRoot } from "@/lib/runtimeData";
import { packCardDir } from "@/lib/packPaths";

import {
  DBS_FW_FACE_DECISION_FILE,
  parseFwFaceDecision,
  type DbsFwFaceRole,
} from "./disk/faceChoice";
import { DBS_FW_GAME } from "./identity";
import { printCardFolder } from "@/core/identify/printKey";
import { sqliteTableColumns } from "@/providers/shared/sqliteIndexHandle";

export const DBS_FW_SCHEMA_VERSION = "1";
export const DBS_FW_PACK_ID = "dragonball/fw";

export type DbsFwPrintRow = {
  printKey: string;
  setCode: string;
  number: string;
  grouping?: string | null;
  sourceUrl?: string | null;
};

export type DbsFwTitleRow = {
  printKey: string;
  lang: string;
  fullName: string;
  setName?: string | null;
};

export type DbsFwAssetRow = {
  printKey: string;
  lang: string;
  /** Core face column (preferred). */
  art?: string | null;
  /** @deprecated Legacy alias — prefer {@link art}. */
  imageUrl?: string | null;
};

function assetArt(row: DbsFwAssetRow): string | null {
  return normalizePrintAssetColumns({
    art: row.art,
    imageUrl: row.imageUrl,
  }).art;
}

let activeDb: DatabaseSync | null = null;
let activePath: string | null = null;
let activeMtimeMs: number | null = null;

export function dbsFwDbPath(): string {
  const override = process.env.PLACARR_DBSFW_DB?.trim();
  if (override) return path.resolve(override);
  return path.join(dataRoot(), DBS_FW_PACK_ID, "catalog.sqlite");
}

export function resetDbsFwDbCache(): void {
  try {
    activeDb?.close();
  } catch {
    /* ignore */
  }
  activeDb = null;
  activePath = null;
  activeMtimeMs = null;
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    DROP TABLE IF EXISTS meta;
    DROP TABLE IF EXISTS print_assets;
    DROP TABLE IF EXISTS print_titles;
    DROP TABLE IF EXISTS prints;

    CREATE TABLE meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE prints (
      print_key TEXT PRIMARY KEY,
      set_code TEXT NOT NULL,
      number TEXT NOT NULL,
      grouping TEXT,
      source_url TEXT
    );

    CREATE TABLE print_titles (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      full_name TEXT NOT NULL,
      set_name TEXT,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE TABLE print_assets (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      art TEXT,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );
  `);
}

export function writeDbsFwIndex(input: {
  prints: DbsFwPrintRow[];
  titles?: DbsFwTitleRow[];
  assets: DbsFwAssetRow[];
  dbPath?: string;
  meta?: Record<string, string>;
}): { dbPath: string; printCount: number } {
  const dbPath = input.dbPath ?? dbsFwDbPath();
  resetDbsFwDbCache();
  mkdirSync(path.dirname(dbPath), { recursive: true });

  if (input.prints.length === 0 && existsSync(dbPath)) {
    let priorCount = 0;
    try {
      const prior = new DatabaseSync(dbPath, { readOnly: true });
      try {
        priorCount = (
          prior.prepare(`SELECT COUNT(*) AS n FROM prints`).get() as {
            n: number;
          }
        ).n;
      } finally {
        prior.close();
      }
    } catch {
      priorCount = 0;
    }
    if (priorCount > 0) {
      throw new Error(
        `Refusing to replace Fusion World catalogue (${priorCount} prints) with an empty write — ${dbPath}`,
      );
    }
  }

  const tmpPath = `${dbPath}.tmp-${process.pid}-${Date.now()}`;
  if (existsSync(tmpPath)) {
    try {
      unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
  }

  const db = new DatabaseSync(tmpPath);
  createSchema(db);

  const insertPrint = db.prepare(`
    INSERT INTO prints (print_key, set_code, number, grouping, source_url)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(print_key) DO UPDATE SET
      set_code = excluded.set_code,
      number = excluded.number,
      grouping = excluded.grouping,
      source_url = excluded.source_url
  `);
  const insertTitle = db.prepare(`
    INSERT INTO print_titles (print_key, lang, full_name, set_name)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(print_key, lang) DO UPDATE SET
      full_name = excluded.full_name,
      set_name = excluded.set_name
  `);
  const insertAsset = db.prepare(`
    INSERT INTO print_assets (print_key, lang, art)
    VALUES (?, ?, ?)
    ON CONFLICT(print_key, lang) DO UPDATE SET
      art = COALESCE(excluded.art, print_assets.art)
  `);

  db.exec("BEGIN");
  try {
    const metaInsert = db.prepare(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    );
    metaInsert.run("schemaVersion", DBS_FW_SCHEMA_VERSION);
    metaInsert.run("game", DBS_FW_GAME);
    metaInsert.run("pack", DBS_FW_PACK_ID);
    metaInsert.run("generatedAt", new Date().toISOString());
    for (const [key, value] of Object.entries(input.meta ?? {})) {
      metaInsert.run(key, value);
    }

    for (const print of input.prints) {
      insertPrint.run(
        print.printKey,
        print.setCode,
        print.number,
        print.grouping ?? null,
        print.sourceUrl ?? null,
      );
    }
    for (const title of input.titles ?? []) {
      insertTitle.run(
        title.printKey,
        title.lang,
        title.fullName,
        title.setName ?? null,
      );
    }
    for (const asset of input.assets) {
      insertAsset.run(asset.printKey, asset.lang, assetArt(asset));
    }
    db.exec("COMMIT");
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    db.close();
    try {
      unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
    throw error;
  }

  db.close();
  try {
    replaceSqliteLiveFile(dbPath, tmpPath);
  } catch (error) {
    try {
      unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
    throw error;
  }
  resetDbsFwDbCache();
  return { dbPath, printCount: input.prints.length };
}

export function ensureDbsFwIndex(): DatabaseSync | null {
  const dbPath = dbsFwDbPath();
  if (!existsSync(dbPath)) {
    resetDbsFwDbCache();
    return null;
  }
  let mtimeMs = 0;
  try {
    mtimeMs = statSync(dbPath).mtimeMs;
  } catch {
    resetDbsFwDbCache();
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
  resetDbsFwDbCache();
  try {
    activeDb = new DatabaseSync(dbPath, { readOnly: true });
    ensureSqliteFold(activeDb);
    activePath = dbPath;
    activeMtimeMs = mtimeMs;
    return activeDb;
  } catch {
    return null;
  }
}

export function exportDbsFwCardsIndexJson(
  prints: DbsFwPrintRow[],
  titles: DbsFwTitleRow[] | undefined,
  assets: DbsFwAssetRow[] | undefined,
  /** Test-only disk dump. Production browse uses catalog.sqlite. */
  outPath?: string | null,
): void {
  const titlesByPrint = new Map<string, Map<string, DbsFwTitleRow>>();
  for (const title of titles ?? []) {
    const lang = title.lang.trim().toLowerCase();
    if (!lang) continue;
    const inner = titlesByPrint.get(title.printKey) ?? new Map();
    inner.set(lang, title);
    titlesByPrint.set(title.printKey, inner);
  }
  const assetsByPrint = new Map<string, Map<string, DbsFwAssetRow>>();
  for (const asset of assets ?? []) {
    const lang = asset.lang.trim().toLowerCase();
    if (!lang) continue;
    const inner = assetsByPrint.get(asset.printKey) ?? new Map();
    inner.set(lang, asset);
    assetsByPrint.set(asset.printKey, inner);
  }

  const cards: CardsIndexV1["cards"] = {};
  for (const print of prints) {
    const card = dbsFwCardFolder(print);
    const titlesFor = titlesByPrint.get(print.printKey);
    const assetsFor = assetsByPrint.get(print.printKey);
    const langs = new Set<string>([
      ...(titlesFor?.keys() ?? []),
      ...(assetsFor?.keys() ?? []),
      "en",
      "ja",
    ]);
    const langFiles: Record<string, CardsIndexLangFiles> = {};
    for (const lang of langs) {
      const files: CardsIndexLangFiles = {};
      const name = titlesFor?.get(lang)?.fullName?.trim();
      const imageUrl = assetArt(
        assetsFor?.get(lang) ?? { printKey: "", lang: "" },
      );
      const art = dbsFwLocalArtFilename(print, lang);
      const back = dbsFwLocalBackFilename(print, lang);
      if (name) files.name = name;
      if (imageUrl) files.artUrl = imageUrl;
      if (art) files.art = art;
      if (back) files.back = back;
      if (Object.keys(files).length) langFiles[lang] = files;
    }
    const display =
      titlesFor?.get("en") ??
      titlesFor?.get("ja") ??
      (titlesFor ? [...titlesFor.values()][0] : undefined);
    cards[print.printKey] = {
      set: print.setCode,
      card,
      langs: langFiles,
      ...(display?.fullName ? { name: display.fullName } : {}),
    };
  }

  const index: CardsIndexV1 = {
    version: 1,
    pack: DBS_FW_PACK_ID,
    generatedAt: new Date().toISOString(),
    cards,
  };
  attachSiblingTitlesToCardsIndex(index);
  if (outPath) {
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(`${outPath}`, `${JSON.stringify(index)}\n`);
  }
}

/**
 * The folder one printing owns, under `cards/<set>/<lang>/`.
 *
 * A parallel (`_p1`) is a different printing with different art, so it gets its
 * own folder rather than overwriting the base card's face.
 */
export function dbsFwCardFolder(
  print: Pick<DbsFwPrintRow, "number" | "grouping">,
): string {
  return printCardFolder(print.number, print.grouping);
}

export const DBS_FW_FACE_LANGS = ["en", "ja"] as const;

export type DbsFwBrowseRow = {
  printKey: string;
  setCode: string;
  number: string;
  grouping: string | null;
  lang: string;
  fullName: string | null;
  imageUrl: string | null;
};

/** Toutes les lignes titre d'une langue — admin Catalogue (= checklist). */
export function listDbsFwRowsForLanguage(language = "en"): DbsFwBrowseRow[] {
  const db = ensureDbsFwIndex();
  if (!db) return [];
  const lang = language.trim().toLowerCase() || "en";
  const artSql = printAssetsArtSql(sqliteTableColumns(db, "print_assets"));
  return db
    .prepare(
      `SELECT p.print_key AS printKey, p.set_code AS setCode, p.number,
              p.grouping, t.lang, t.full_name AS fullName,
              ${artSql} AS imageUrl
         FROM prints p
         JOIN print_titles t
           ON t.print_key = p.print_key AND t.lang = ?
         LEFT JOIN print_assets a
                ON a.print_key = p.print_key AND a.lang = t.lang
        ORDER BY LOWER(p.set_code), CAST(p.number AS INTEGER), p.number,
                 COALESCE(p.grouping, '')`,
    )
    .all(lang) as DbsFwBrowseRow[];
}

export type DbsFwCatalogueBrowsePageOpts = {
  langs: readonly string[];
  q?: string;
  offset: number;
  limit: number;
  missingArtOnly?: boolean;
  missingNameOnly?: boolean;
  incompleteOnly?: boolean;
};

export function listDbsFwCatalogueBrowsePage(
  opts: DbsFwCatalogueBrowsePageOpts,
): { rows: DbsFwBrowseRow[]; total: number } {
  const db = ensureDbsFwIndex();
  if (!db) return { rows: [], total: 0 };
  const langs = [
    ...new Set(
      opts.langs.map((lang) => lang.trim().toLowerCase()).filter(Boolean),
    ),
  ];
  if (!langs.length) return { rows: [], total: 0 };
  const offset = Math.max(0, Math.floor(opts.offset));
  const limit = Math.max(1, Math.min(1000, Math.floor(opts.limit)));
  const artSql = printAssetsArtSql(sqliteTableColumns(db, "print_assets"));
  const params: SQLInputValue[] = [];
  const where: string[] = [`t.lang IN (${langs.map(() => "?").join(",")})`];
  params.push(...langs);
  const missingArtSql = printAssetsMissingLocalArtSql(artSql);
  const missingNameSql = `(t.full_name IS NULL OR TRIM(t.full_name) = '')`;
  if (opts.incompleteOnly) {
    where.push(`((${missingArtSql}) OR (${missingNameSql}))`);
  } else {
    if (opts.missingArtOnly) where.push(missingArtSql);
    if (opts.missingNameOnly) where.push(missingNameSql);
  }
  const q = opts.q?.trim().toLowerCase();
  if (q) {
    where.push(
      `(LOWER(p.print_key) LIKE ? OR LOWER(p.set_code) LIKE ? OR LOWER(p.number) LIKE ?
        OR placarr_fold(COALESCE(t.full_name, '')) LIKE ?)`,
    );
    const like = `%${q}%`;
    params.push(like, like, like, foldedLikePattern(q));
  }
  const whereSql = where.join(" AND ");
  const from = `prints p
         JOIN print_titles t ON t.print_key = p.print_key
         LEFT JOIN print_assets a
                ON a.print_key = p.print_key AND a.lang = t.lang`;
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS n FROM ${from} WHERE ${whereSql}`)
    .get(...params) as { n: number };
  const rows = db
    .prepare(
      `SELECT p.print_key AS printKey, p.set_code AS setCode, p.number,
              p.grouping, t.lang, t.full_name AS fullName,
              ${artSql} AS imageUrl
         FROM ${from}
        WHERE ${whereSql}
        ORDER BY LOWER(p.set_code), CAST(p.number AS INTEGER), p.number,
                 COALESCE(p.grouping, ''), t.lang
        LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as DbsFwBrowseRow[];
  return { rows, total: Number(totalRow?.n ?? 0) };
}

/**
 * The synced face for one printing *in its own language*.
 *
 * Locale is a parameter, not a constant: English and Japanese are different
 * printings with different art, and a card must show its own.
 */
export function dbsFwLocalArtFilename(
  print: Pick<DbsFwPrintRow, "setCode" | "number" | "grouping">,
  lang = "en",
  role: DbsFwFaceRole = "art",
): string | null {
  const cardDir = packCardDir(DBS_FW_PACK_ID, {
    set: print.setCode,
    lang: lang.toLowerCase(),
    card: dbsFwCardFolder(print),
  });
  const decision = path.join(cardDir, DBS_FW_FACE_DECISION_FILE);
  if (!existsSync(decision)) return null;
  try {
    const named = parseFwFaceDecision(readFileSync(decision, "utf8"), role);
    if (named && existsSync(path.join(cardDir, named))) return named;
  } catch {
    /* unreadable decision — the remote URL still stands in */
  }
  return null;
}

export function dbsFwLocalBackFilename(
  print: Pick<DbsFwPrintRow, "setCode" | "number" | "grouping">,
  lang = "en",
): string | null {
  return dbsFwLocalArtFilename(print, lang, "back");
}

/** Everything the faces pass needs, in one read. */
export function loadDbsFwIndex(): {
  prints: DbsFwPrintRow[];
  titles: DbsFwTitleRow[];
  assets: DbsFwAssetRow[];
} | null {
  const db = ensureDbsFwIndex();
  if (!db) return null;
  try {
    const prints = db
      .prepare(
        `SELECT print_key AS printKey, set_code AS setCode, number, grouping,
                source_url AS sourceUrl
           FROM prints
          ORDER BY set_code, number, grouping`,
      )
      .all() as DbsFwPrintRow[];
    const titles = db
      .prepare(
        `SELECT print_key AS printKey, lang, full_name AS fullName,
                set_name AS setName
           FROM print_titles`,
      )
      .all() as DbsFwTitleRow[];
    const artExpr = printAssetsArtSql(
      sqliteTableColumns(db, "print_assets"),
    ).replace(/\ba\./g, "");
    const assets = db
      .prepare(
        `SELECT print_key AS printKey, lang,
                ${artExpr} AS art,
                ${artExpr} AS imageUrl
           FROM print_assets`,
      )
      .all() as DbsFwAssetRow[];
    return { prints, titles, assets };
  } catch {
    return null;
  }
}

/**
 * Les extensions du catalogue, telles qu'un joueur les nomme.
 *
 * `set_name` vit sur le titre, pas sur le tirage : un même code peut donc
 * porter plusieurs libellés selon la langue. On garde le premier non vide, et
 * on retombe sur le code quand aucun titre ne l'a nommé — un set réel sans
 * libellé vaut mieux qu'un set absent de la liste.
 */
export function listDbsFwPrintSets(): { id: string; label: string }[] {
  const db = ensureDbsFwIndex();
  if (!db) return [];
  /*
    Même logique que Masters : ne pas laisser un `set_name` décoratif (`-`)
    gagner un `MIN` lexicographique face au vrai libellé.
  */
  const rows = db
    .prepare(
      `SELECT p.set_code AS setCode,
              NULLIF(TRIM(t.set_name), '') AS setName,
              COUNT(*) AS n
         FROM prints p
         LEFT JOIN print_titles t ON t.print_key = p.print_key
        GROUP BY p.set_code, NULLIF(TRIM(t.set_name), '')`,
    )
    .all() as { setCode: string; setName: string | null; n: number }[];

  const namesBySet = new Map<
    string,
    { name?: string | null; count: number }[]
  >();
  for (const row of rows) {
    const list = namesBySet.get(row.setCode) ?? [];
    list.push({ name: row.setName, count: row.n });
    namesBySet.set(row.setCode, list);
  }

  return finalizeSetOptions(
    [...namesBySet].map(([id, names]) => ({
      id,
      label: pickCatalogueSetNameByCount(names),
    })),
  );
}
