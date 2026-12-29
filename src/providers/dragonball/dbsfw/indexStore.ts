import {
  listPrintCatalogueBrowsePage,
  type PrintCatalogueBrowsePageOptions,
} from "@/providers/shared/cardCatalogue/printCatalogueBrowseSql";
/**
 * Fusion World local catalogue — `data/dragonball/fw/catalog.sqlite`.
 * Faces stay on Bandai's FW CDN (SAMPLE watermark); we index metadata.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { CardsIndexLangFiles, CardsIndexV1 } from "@/effects/cardsIndex";
import {
  finalizeSetOptions,
  pickCatalogueSetNameByCount,
} from "@/providers/shared/cardCatalogue/sets";
import { attachSiblingTitlesToCardsIndex } from "@/providers/shared/cardCatalogue/attachIndexTitles";
import {
  normalizePrintAssetColumns,
  printAssetsArtSql,
} from "@/providers/shared/cardCatalogue/printAssetsCore";
import { rebuildPrintCatalogueSqlite } from "@/providers/shared/cardCatalogue/rebuildPrintCatalogueSqlite";
import { ensureSqliteFold } from "@/providers/shared/sqliteFold";

import { dataRoot } from "@/lib/runtimeData";
import { packCardDir, packDataDir } from "@/lib/packPaths";

import { isClientFaceIncomplete } from "./disk/clientFaceGaps";
import { resolveFwFaceFile, type DbsFwFaceRole } from "./disk/faceChoice";
import { DBS_FW_GAME } from "./identity";
import { printCardFolder } from "@/core/identify/printKey";
import {
  createSqliteIndexHandle,
  sqliteTableColumns,
} from "@/providers/shared/sqliteIndexHandle";
import { readEnv } from "@/lib/env";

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

export function dbsFwDbPath(): string {
  const override = readEnv("PLACARR_DBSFW_DB");
  if (override) return path.resolve(override);
  return path.join(dataRoot(), DBS_FW_PACK_ID, "catalog.sqlite");
}

const index = createSqliteIndexHandle({
  file: dbsFwDbPath,
  label: "DBS FW",
  readOnly: true,
  reopen: "mtime",
  configure: ensureSqliteFold,
});

export function resetDbsFwDbCache(): void {
  index.close();
}

export function ensureDbsFwIndex(): DatabaseSync | null {
  return index.open();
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
  const result = rebuildPrintCatalogueSqlite({
    dbPath,
    label: "Fusion World",
    printCount: input.prints.length,
    createSchema,
    write(db) {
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
    },
  });
  resetDbsFwDbCache();
  return result;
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

export type DbsFwCatalogueBrowsePageOpts = PrintCatalogueBrowsePageOptions;

export function listDbsFwCatalogueBrowsePage(
  opts: DbsFwCatalogueBrowsePageOpts,
): { rows: DbsFwBrowseRow[]; total: number } {
  return listPrintCatalogueBrowsePage(ensureDbsFwIndex(), opts);
}

/**
 * The synced face for one printing *in its own language*.
 *
 * Locale is a parameter, not a constant: English and Japanese are different
 * printings with different art, and a card must show its own.
 */
/**
 * The synced face of one printing, in its own language.
 *
 * Ranked from what is on disk at every call. Bandai's own picture carries
 * SAMPLE, so it only stands in when no other source holds the card; the client
 * face steps back when it lost part of the card ({@link isClientFaceIncomplete}).
 */
export function dbsFwLocalArtFilename(
  print: Pick<DbsFwPrintRow, "setCode" | "number" | "grouping">,
  lang = "en",
  role: DbsFwFaceRole = "art",
): string | null {
  const disk = {
    set: print.setCode,
    lang: lang.toLowerCase(),
    card: dbsFwCardFolder(print),
  };
  return resolveFwFaceFile(
    packCardDir(DBS_FW_PACK_ID, disk),
    disk.lang,
    role,
    (source) => {
      if (source !== "client") return { watermarked: source === "bandai" };
      const id = `${disk.lang}/${disk.set}/${disk.card}`;
      return isClientFaceIncomplete(packDataDir(DBS_FW_PACK_ID), id)
        ? null
        : {};
    },
  );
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
