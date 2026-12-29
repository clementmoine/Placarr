/**
 * Index SQLite d'une ligne de cartes locale — même forme partout
 * (`prints` / `print_titles` / `print_assets`).
 *
 * Un pack vide a le droit d'exister : le schéma sqlite à
 * zéro carte dit « pas encore ingéré », ce qui est vrai. Inventer une
 * première carte pour que le catalogue « ait l'air peuplé » serait un faux
 * positif.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { sqliteMtimeMs } from "@/lib/fs/dirs";
import { sanitizePublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { resolveFaceArtMetaForDig } from "@/core/enrich/media/faceArtMeta";
import type { CardsIndexEntry, CardsIndexV1 } from "@/effects/cardsIndex";
import { packCatalogDb } from "@/lib/packPaths";

import { attachSiblingTitlesToCardsIndex } from "./attachIndexTitles";
import { SET_ENUMERATION_LIMIT } from "./setPrints";
import {
  collectorNumberPrefix,
  finalizeSetOptions,
  isAnsweredQuery,
  setScopedWhere,
} from "./sets";
import { migrateProductsSchema } from "../sealedProducts/productsSqlite";
import {
  ensureSqliteFold,
  foldedLikePattern,
} from "@/providers/shared/sqliteFold";
import { printCardFolder } from "@/core/identify/printKey";
import { createTtlCache, type TtlCache } from "@/lib/cache";
import {
  addMissingSqliteColumns,
  createSqliteIndexHandle,
  sqliteTableColumns,
} from "@/providers/shared/sqliteIndexHandle";

export type LocalPrintSearchRow = {
  printKey: string;
  setCode: string;
  number: string;
  cardType: string;
  grouping: string | null;
  /** Card type label when the catalogue has one (OPTCG Leader / Event / …). */
  category: string | null;
  lang: string;
  fullName: string | null;
  rarity: string | null;
  art: string | null;
  thumb: string | null;
  back: string | null;
  /** Sqlite 0/1 — false/0 = not cardboard in this locale. */
  printed?: number | boolean | null;
  /** Proof URL for the face dump (print_assets.source_url). */
  sourceUrl?: string | null;
  /** Ingest-stamped face meta (print_assets.art_kind). */
  artKind?: string | null;
  /** Ingest-stamped watermark flag (print_assets.watermarked). */
  watermarked?: boolean | null;
};

/** Face attestée — le fichier est déjà sous `cards/`, on n'enregistre que le nom. */
export type LocalPrintAssetWrite = {
  printKey: string;
  lang: string;
  art?: string;
  back?: string;
  sourceUrl?: string | null;
  /** Dig observation — preferred over basename at write. */
  artKind?: string | null;
  watermarked?: boolean | null;
};

/** Une ligne à poser dans l'index — titres attestés, faces plus tard. */
export type LocalPrintWrite = {
  printKey: string;
  setCode: string;
  number: string;
  cardType: string;
  grouping?: string | null;
  /**
   * Appartenances multi-set (comme Naruto `print_sets`). Absent → seule
   * `setCode` compte. Home = `setCode` ; les autres séries apparaissent
   * quand même dans la check-list / le filtre set.
   */
  setCodes?: readonly string[];
  /** Card type when known (OPTCG Leader / Character / Event / Stage). */
  category?: string | null;
  sourceUrl?: string | null;
  titles: readonly {
    lang: string;
    fullName: string;
    rarity?: string | null;
  }[];
};

export type LocalPrintsIndex = {
  packId: string;
  dbPath: () => string;
  resetCache: () => void;
  ensure: () => DatabaseSync | null;
  openForWrite: () => DatabaseSync;
  searchRows: (
    query: string,
    opts?: {
      language?: string;
      limit?: number;
      setId?: string | null;
      catalogueBrowse?: boolean;
    },
  ) => LocalPrintSearchRow[];
  lookupRow: (
    printKey: string,
    opts?: { language?: string },
  ) => LocalPrintSearchRow | null;
  /**
   * Face files for a print, preferring ``preferLang`` then any lang with art.
   * Used when titles exist in a locale that has no local scan yet.
   */
  lookupAssets: (
    printKey: string,
    opts?: { preferLang?: string },
  ) => {
    lang: string;
    art: string | null;
    thumb: string | null;
    back: string | null;
  } | null;
  listSets: (opts?: {
    setLabel?: (setCode: string, language?: string | null) => string;
    setDisplayCode?: (setCode: string) => string | null;
    setPrefixCode?: (setCode: string) => boolean;
    setSortKey?: (setCode: string) => number | null;
    languages?: readonly string[];
  }) => { id: string; label: string }[];
  /**
   * Toutes les lignes titre d'une langue — admin Catalogue / anti-désync
   * checklist (même sqlite que searchRows).
   */
  listRowsForLanguage: (language?: string) => LocalPrintSearchRow[];
  /**
   * Admin Catalogue page — SQL LIMIT/OFFSET (no full-language `.all()`).
   */
  listBrowsePage: (opts: {
    langs: readonly string[];
    q?: string;
    offset: number;
    limit: number;
    missingArtOnly?: boolean;
    missingNameOnly?: boolean;
    incompleteOnly?: boolean;
    printed?: "all" | "printed" | "unprinted";
  }) => { rows: LocalPrintSearchRow[]; total: number };
  /** True when `catalog.sqlite` exists and exposes LocalPrints `art` assets. */
  hasIdentityCorpus: () => boolean;
  writePrints: (rows: readonly LocalPrintWrite[]) => {
    prints: number;
    titles: number;
  };
  /**
   * Drop prints (and their titles / assets) whose keys are not in `keep`.
   * Full-corpus seeds (Scryfall MTG) must call this after `writePrints` so
   * renamed/removed collector numbers do not linger as « sans image » ghosts.
   */
  prunePrintsExcept: (keep: ReadonlySet<string>) => { removed: number };
  /**
   * Copie chaque titre `en` vers les langues cibles qui n'en ont pas encore.
   * Les titres déjà attestés (traduction, graphie locale…) ne sont pas touchés.
   */
  fillMissingTitlesFromEnglish: (targetLangs: readonly string[]) => {
    copied: number;
  };
  writeAssets: (rows: readonly LocalPrintAssetWrite[]) => { assets: number };
  /**
   * Retire un verso de l'index, seulement s'il pointe encore sur `back`
   * (une autre source posée depuis n'est pas effacée).
   */
  clearBacks: (
    rows: readonly { printKey: string; lang: string; back: string }[],
  ) => { cleared: number };
  /**
   * Retire un recto de l'index avec sa provenance, seulement s'il pointe
   * encore sur `art`.
   */
  clearArts: (
    rows: readonly { printKey: string; lang: string; art: string }[],
  ) => { cleared: number };
  exportIndex: () => {
    path: string;
    cards: number;
    index: CardsIndexV1;
  } | null;
  /**
   * Crée le schéma sqlite, même à zéro carte. C'est ce qui rend un
   * onglet Catalogue ouvrable avant la première moisson.
   */
  bootstrapEmpty: () => {
    path: string;
    cards: number;
    index: CardsIndexV1;
  };
};

const SELECT_ROW = `SELECT p.print_key AS printKey, p.set_code AS setCode, p.number,
              p.card_type AS cardType, p.grouping, p.category,
              t.lang, t.full_name AS fullName, t.rarity,
              a.art, a.thumb, a.back,
              COALESCE(a.printed, 1) AS printed,
              a.source_url AS sourceUrl,
              a.art_kind AS artKind,
              a.watermarked AS watermarked
         FROM prints p
         LEFT JOIN print_titles t ON t.print_key = p.print_key
         LEFT JOIN print_assets a
                ON a.print_key = p.print_key AND a.lang = t.lang`;

/*
  Les faces dont la langue n'a pas de titre.

  `SELECT_ROW` apparie face et titre par la langue. Une face dans une langue que
  les titres ne couvrent pas tombe donc de l'index — elle est sur le disque, elle
  est en base, et elle n'apparaît nulle part. Mesuré le 2026-08-22 : 262 faces du
  Carddass et 4 des 17 du 疾風伝 étaient perdues ainsi.

  Or la langue d'une face et celle d'un titre sont deux faits **indépendants** :
  avoir le scan d'un tirage italien n'oblige pas à connaître son nom italien.
  Cette seconde requête récupère ces faces orphelines ; elles entrent dans
  l'index avec leur image et sans nom, ce que `CardsIndexEntry` permet déjà.
*/
const SELECT_ORPHAN_ASSETS = `SELECT a.print_key AS printKey, p.card_type AS cardType,
              p.number, a.lang, a.art, a.thumb, a.back,
              COALESCE(a.printed, 1) AS printed,
              a.source_url AS sourceUrl,
              a.art_kind AS artKind,
              a.watermarked AS watermarked
         FROM print_assets a
         JOIN prints p ON p.print_key = a.print_key
        WHERE NOT EXISTS (
              SELECT 1 FROM print_titles t
               WHERE t.print_key = a.print_key AND t.lang = a.lang)`;

const ADDED_PRINT_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "category", ddl: "TEXT" },
];

const ADDED_ASSET_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "printed", ddl: "INTEGER NOT NULL DEFAULT 1" },
  { name: "art_kind", ddl: "TEXT" },
  { name: "watermarked", ddl: "INTEGER" },
];

/** Add columns / tables that older pack DBs may lack. */
export function migrateLocalPrintsSchema(db: DatabaseSync): void {
  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'prints'`,
    )
    .all() as { name: string }[];
  if (tables.length === 0) return;
  addMissingSqliteColumns(db, "prints", ADDED_PRINT_COLUMNS);
  addMissingSqliteColumns(db, "print_assets", ADDED_ASSET_COLUMNS);
  db.exec(`
    CREATE TABLE IF NOT EXISTS print_sets (
      print_key TEXT NOT NULL,
      set_code TEXT NOT NULL,
      PRIMARY KEY (print_key, set_code),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_print_sets_set ON print_sets(set_code);
    CREATE INDEX IF NOT EXISTS idx_prints_browse ON prints(set_code, number);
    CREATE INDEX IF NOT EXISTS idx_print_titles_lang_key ON print_titles(lang, print_key);
  `);
}

export function createPrintsSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS prints (
      print_key TEXT PRIMARY KEY,
      set_code TEXT NOT NULL,
      number TEXT NOT NULL,
      card_type TEXT NOT NULL,
      grouping TEXT,
      source_url TEXT,
      category TEXT
    );

    CREATE TABLE IF NOT EXISTS print_titles (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      full_name TEXT NOT NULL,
      rarity TEXT,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS print_assets (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      art TEXT,
      thumb TEXT,
      back TEXT,
      source_url TEXT,
      art_kind TEXT,
      watermarked INTEGER,
      printed INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS print_sets (
      print_key TEXT NOT NULL,
      set_code TEXT NOT NULL,
      PRIMARY KEY (print_key, set_code),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_prints_set ON prints(set_code);
    CREATE INDEX IF NOT EXISTS idx_print_sets_set ON print_sets(set_code);
    CREATE INDEX IF NOT EXISTS idx_print_titles_lang ON print_titles(lang);
    CREATE INDEX IF NOT EXISTS idx_prints_browse ON prints(set_code, number);
    CREATE INDEX IF NOT EXISTS idx_print_titles_lang_key ON print_titles(lang, print_key);
  `);
  migrateLocalPrintsSchema(db);
  migrateProductsSchema(db);
}

/**
 * Process-level browse COUNT cache — one bounded cache per pack, keyed by db
 * mtime + filter. The filter carries the search text, hence the bound.
 */
const browseTotalCaches = new Map<string, TtlCache<number>>();

function browseTotalCacheFor(packId: string): TtlCache<number> {
  let cache = browseTotalCaches.get(packId);
  if (!cache) {
    cache = createTtlCache<number>({ ttlMs: 60 * 60 * 1000, max: 500 });
    browseTotalCaches.set(packId, cache);
  }
  return cache;
}

const indexSingletons = new Map<string, LocalPrintsIndex>();

/**
 * Reuse one {@link LocalPrintsIndex} per pack across admin requests so
 * migrate/open is paid once (Magic ~100k rows).
 */
export function getLocalPrintsIndex(packId: string): LocalPrintsIndex {
  const existing = indexSingletons.get(packId);
  if (existing) return existing;
  const created = createLocalPrintsIndex(packId);
  indexSingletons.set(packId, created);
  return created;
}

/** Test / Sync seam — drop cached handles after corpus rewrite. */
export function clearLocalPrintsIndexSingletons(packId?: string): void {
  if (packId) {
    indexSingletons.get(packId)?.resetCache();
    indexSingletons.delete(packId);
    browseTotalCaches.delete(packId);
    return;
  }
  for (const index of indexSingletons.values()) index.resetCache();
  indexSingletons.clear();
  browseTotalCaches.clear();
}

export function createLocalPrintsIndex(packId: string): LocalPrintsIndex {
  const dbPath = () => packCatalogDb(packId);

  const index = createSqliteIndexHandle({
    file: dbPath,
    label: packId,
    readOnly: true,
    reopen: "path",
    // Writable pass first: older pack DBs may lack `category` and SELECT would fail.
    prepare: (file) => {
      try {
        const writable = new DatabaseSync(file);
        try {
          migrateLocalPrintsSchema(writable);
        } finally {
          writable.close();
        }
      } catch {
        // Unreadable / locked — read-only open may still work on a fresh schema.
      }
    },
    configure: ensureSqliteFold,
  });

  const resetCache = () => {
    index.close();
    browseTotalCaches.delete(packId);
  };

  const ensure = (): DatabaseSync | null => index.open();

  const openForWrite = (): DatabaseSync => {
    const file = dbPath();
    mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    createPrintsSchema(db);
    return db;
  };

  const searchRows = (
    query: string,
    opts: {
      language?: string;
      limit?: number;
      setId?: string | null;
      catalogueBrowse?: boolean;
    } = {},
  ): LocalPrintSearchRow[] => {
    const db = ensure();
    if (!db) return [];

    const trimmed = query.trim().toLowerCase();
    const setId = opts.setId?.trim();
    if (!isAnsweredQuery(trimmed, setId, opts.catalogueBrowse)) return [];

    const lang = (opts.language || "fr").toLowerCase();
    const limit = Math.max(
      1,
      Math.min(opts.limit ?? 40, SET_ENUMERATION_LIMIT),
    );
    const like = `%${trimmed}%`;
    const nameLike = foldedLikePattern(trimmed);
    const compact = trimmed.replace(/[\s-]/g, "");
    /*
      `d-15` (normalisé `d0015`) doit aussi trouver `d0150` : préfixe sur les
      chiffres débarrassés des zéros, pas `LIKE %d0015%` qui n'y voit que
      l'égalité paddée.
    */
    const collector = trimmed ? collectorNumberPrefix(trimmed) : null;
    const collectorClause = collector
      ? collector.family
        ? `OR (
             LOWER(p.number) LIKE ?
             AND LTRIM(SUBSTR(LOWER(p.number), ?), '0') LIKE ?
           )`
        : `OR LTRIM(
             LTRIM(LOWER(p.number), 'abcdefghijklmnopqrstuvwxyz'),
             '0'
           ) LIKE ?`
      : "";
    const collectorParams: Array<string | number> = collector
      ? collector.family
        ? [
            `${collector.family}%`,
            collector.family.length + 1,
            `${collector.digitPrefix}%`,
          ]
        : [`${collector.digitPrefix}%`]
      : [];

    const scope = setScopedWhere({
      setColumn: "p.set_code",
      setId,
      usePrintSets: true,
      textClause: trimmed
        ? `placarr_fold(t.full_name) LIKE ?
           OR LOWER(p.print_key) LIKE ?
           OR LOWER(p.number) LIKE ?
           ${collectorClause}`
        : null,
      textParams: [nameLike, like, `%${compact}%`, ...collectorParams],
    });

    /*
      Numéros zero-padded (`d0001`) : tri lexicographique = ordre numérique.
      `CAST(number AS INTEGER)` tombe à 0 dès qu'il y a une lettre.
    */
    return db
      .prepare(
        `${SELECT_ROW}
        WHERE ${scope.where}
        ORDER BY (t.lang = ?) DESC, p.set_code, p.number, p.grouping
        LIMIT ?`,
      )
      .all(...scope.params, lang, limit * 3) as LocalPrintSearchRow[];
  };

  const lookupRow = (
    printKey: string,
    opts?: { language?: string },
  ): LocalPrintSearchRow | null => {
    const db = ensure();
    if (!db) return null;
    const key = printKey.trim().toLowerCase();
    const lang = opts?.language?.trim().toLowerCase();
    if (lang) {
      const titled = db
        .prepare(`${SELECT_ROW} WHERE p.print_key = ? AND t.lang = ? LIMIT 1`)
        .get(key, lang) as LocalPrintSearchRow | undefined;
      if (titled) return titled;
      const orphan = db
        .prepare(
          `SELECT a.print_key AS printKey, p.card_type AS cardType,
                  p.number, a.lang, a.art, a.thumb, a.back
             FROM print_assets a
             JOIN prints p ON p.print_key = a.print_key
            WHERE a.print_key = ? AND a.lang = ?
              AND NOT EXISTS (
                    SELECT 1 FROM print_titles t
                     WHERE t.print_key = a.print_key AND t.lang = a.lang)
            LIMIT 1`,
        )
        .get(key, lang) as LocalPrintSearchRow | undefined;
      if (orphan) {
        const print = db
          .prepare(
            `SELECT set_code AS setCode, number, card_type AS cardType, grouping,
                    category
               FROM prints WHERE print_key = ? LIMIT 1`,
          )
          .get(key) as
          | {
              setCode: string;
              number: string;
              cardType: string;
              grouping: string | null;
              category: string | null;
            }
          | undefined;
        if (!print) return null;
        return {
          printKey: key,
          setCode: print.setCode,
          number: print.number,
          cardType: print.cardType,
          grouping: print.grouping,
          category: print.category,
          lang,
          fullName: null,
          rarity: null,
          art: orphan.art,
          thumb: orphan.thumb,
          back: orphan.back,
        };
      }
    }
    const row = db
      .prepare(`${SELECT_ROW} WHERE p.print_key = ? LIMIT 1`)
      .get(key) as LocalPrintSearchRow | undefined;
    return row ?? null;
  };

  const lookupAssets = (
    printKey: string,
    opts?: { preferLang?: string },
  ): {
    lang: string;
    art: string | null;
    thumb: string | null;
    back: string | null;
  } | null => {
    const db = ensure();
    if (!db) return null;
    const key = printKey.trim().toLowerCase();
    const prefer = opts?.preferLang?.trim().toLowerCase() ?? "";
    const rows = db
      .prepare(
        `SELECT lang, art, thumb, back
           FROM print_assets
          WHERE print_key = ?
            AND (art IS NOT NULL OR thumb IS NOT NULL OR back IS NOT NULL)
          ORDER BY (lang = ?) DESC,
                   (art IS NOT NULL) DESC`,
      )
      .all(key, prefer) as Array<{
      lang: string;
      art: string | null;
      thumb: string | null;
      back: string | null;
    }>;
    const hit = rows[0];
    if (!hit) return null;
    return {
      lang: hit.lang,
      art: hit.art,
      thumb: hit.thumb,
      back: hit.back,
    };
  };

  const listSets = (opts?: {
    setLabel?: (setCode: string, language?: string | null) => string;
    setDisplayCode?: (setCode: string) => string | null;
    setPrefixCode?: (setCode: string) => boolean;
    setSortKey?: (setCode: string) => number | null;
    languages?: readonly string[];
  }) => {
    const db = ensure();
    if (!db) return [];
    const rows = db
      .prepare(
        `SELECT DISTINCT set_code AS setCode FROM (
            SELECT set_code FROM prints
             WHERE set_code IS NOT NULL AND TRIM(set_code) <> ''
            UNION
            SELECT set_code FROM print_sets
             WHERE set_code IS NOT NULL AND TRIM(set_code) <> ''
          )`,
      )
      .all() as { setCode: string }[];
    const label =
      opts?.setLabel ?? ((code: string) => code.trim().toUpperCase());
    const languages = opts?.languages ? [...opts.languages] : undefined;
    return finalizeSetOptions(
      rows
        .filter((row) => row.setCode.trim().toLowerCase() !== "unknown")
        .map((row) => ({
          id: row.setCode,
          code: opts?.setDisplayCode?.(row.setCode) ?? null,
          label: label(row.setCode),
          sortKey: opts?.setSortKey?.(row.setCode) ?? null,
          ...(opts?.setPrefixCode
            ? { prefixCode: opts.setPrefixCode(row.setCode) }
            : {}),
          ...(languages ? { languages } : {}),
        })),
    );
  };

  const hasIdentityCorpus = (): boolean => {
    const db = ensure();
    if (!db) return false;
    try {
      if (!sqliteTableColumns(db, "print_assets").has("art")) return false;
      const row = db.prepare(`SELECT 1 AS ok FROM prints LIMIT 1`).get() as
        { ok: number } | undefined;
      return Boolean(row);
    } catch {
      return false;
    }
  };

  const listRowsForLanguage = (language = "fr"): LocalPrintSearchRow[] => {
    const db = ensure();
    if (!db) return [];
    const lang = language.trim().toLowerCase() || "fr";
    try {
      return db
        .prepare(
          `${SELECT_ROW}
          WHERE t.lang = ?
          ORDER BY LOWER(p.set_code), CAST(p.number AS INTEGER), p.number`,
        )
        .all(lang) as LocalPrintSearchRow[];
    } catch {
      return [];
    }
  };

  const listBrowsePage = (opts: {
    langs: readonly string[];
    q?: string;
    offset: number;
    limit: number;
    missingArtOnly?: boolean;
    missingNameOnly?: boolean;
    incompleteOnly?: boolean;
    printed?: "all" | "printed" | "unprinted";
  }): { rows: LocalPrintSearchRow[]; total: number } => {
    const db = ensure();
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
    if (opts.printed === "printed") {
      where.push("COALESCE(a.printed, 1) != 0");
    } else if (opts.printed === "unprinted") {
      where.push("COALESCE(a.printed, 1) = 0");
    }
    const missingArtSql = `(a.art IS NULL OR TRIM(a.art) = '') AND (a.thumb IS NULL OR TRIM(a.thumb) = '')`;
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
    try {
      let total: number;
      const file = dbPath();
      const mtime = sqliteMtimeMs(file);
      const totalKey = `${mtime}\0${whereSql}\0${JSON.stringify(params)}`;
      const browseTotalCache = browseTotalCacheFor(packId);
      const cachedTotal = browseTotalCache.get(totalKey);
      if (cachedTotal != null) {
        total = cachedTotal;
      } else {
        const totalRow = db
          .prepare(
            `SELECT COUNT(*) AS n
               FROM prints p
               JOIN print_titles t ON t.print_key = p.print_key
               LEFT JOIN print_assets a
                      ON a.print_key = p.print_key AND a.lang = t.lang
              WHERE ${whereSql}`,
          )
          .get(...params) as { n: number };
        total = Number(totalRow?.n ?? 0);
        browseTotalCache.set(totalKey, total);
      }
      const rows = db
        .prepare(
          `${SELECT_ROW}
            WHERE ${whereSql}
            ORDER BY LOWER(p.set_code), CAST(p.number AS INTEGER), p.number, t.lang
            LIMIT ? OFFSET ?`,
        )
        .all(...params, limit, offset) as LocalPrintSearchRow[];
      return { rows, total };
    } catch {
      return { rows: [], total: 0 };
    }
  };

  const writePrints = (
    rows: readonly LocalPrintWrite[],
  ): { prints: number; titles: number } => {
    const db = openForWrite();
    let titles = 0;
    try {
      const insertPrint = db.prepare(
        `INSERT INTO prints (print_key, set_code, number, card_type, grouping, source_url, category)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(print_key) DO UPDATE SET
           set_code = excluded.set_code,
           number = excluded.number,
           card_type = excluded.card_type,
           grouping = excluded.grouping,
           source_url = excluded.source_url,
           category = COALESCE(excluded.category, prints.category)`,
      );
      const insertTitle = db.prepare(
        `INSERT INTO print_titles (print_key, lang, full_name, rarity)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(print_key, lang) DO UPDATE SET
           full_name = excluded.full_name,
           rarity = excluded.rarity`,
      );
      const insertPrintSet = db.prepare(
        `INSERT INTO print_sets (print_key, set_code)
         VALUES (?, ?)
         ON CONFLICT(print_key, set_code) DO NOTHING`,
      );
      // Batch commits so Magic-scale (~100k) seeds do not hold one giant lock.
      const BATCH = 5_000;
      for (let start = 0; start < rows.length; start += BATCH) {
        const slice = rows.slice(start, start + BATCH);
        db.exec("BEGIN IMMEDIATE");
        try {
          for (const row of slice) {
            insertPrint.run(
              row.printKey,
              row.setCode,
              row.number,
              row.cardType,
              row.grouping ?? null,
              sanitizePublicCitationUrl(row.sourceUrl),
              row.category?.trim() || null,
            );
            const membership = [
              ...new Set(
                [row.setCode, ...(row.setCodes ?? [])]
                  .map((code) => code.trim().toLowerCase())
                  .filter(Boolean),
              ),
            ];
            for (const setCode of membership) {
              insertPrintSet.run(row.printKey, setCode);
            }
            for (const title of row.titles) {
              const name = title.fullName.trim();
              if (!name) continue;
              insertTitle.run(
                row.printKey,
                title.lang?.trim().toLowerCase(),
                name,
                title.rarity?.trim() || null,
              );
              titles += 1;
            }
          }
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      }
    } finally {
      db.close();
      resetCache();
    }
    return { prints: rows.length, titles };
  };

  const prunePrintsExcept = (
    keep: ReadonlySet<string>,
  ): { removed: number } => {
    const db = openForWrite();
    let removed = 0;
    try {
      const existing = db
        .prepare(`SELECT print_key AS printKey FROM prints`)
        .all() as Array<{ printKey: string }>;
      const doomed = existing
        .map((row) => row.printKey)
        .filter((key) => !keep.has(key));
      if (doomed.length === 0) return { removed: 0 };

      const delAssets = db.prepare(
        `DELETE FROM print_assets WHERE print_key = ?`,
      );
      const delTitles = db.prepare(
        `DELETE FROM print_titles WHERE print_key = ?`,
      );
      const delSets = db.prepare(`DELETE FROM print_sets WHERE print_key = ?`);
      const delPrint = db.prepare(`DELETE FROM prints WHERE print_key = ?`);
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const key of doomed) {
          delAssets.run(key);
          delTitles.run(key);
          delSets.run(key);
          const result = delPrint.run(key);
          removed += Number(result.changes ?? 0);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      db.close();
      resetCache();
    }
    return { removed };
  };

  const fillMissingTitlesFromEnglish = (
    targetLangs: readonly string[],
  ): { copied: number } => {
    const langs = [
      ...new Set(
        targetLangs
          .map((lang) => lang?.trim().toLowerCase())
          .filter((lang) => lang && lang !== "en"),
      ),
    ];
    if (langs.length === 0) return { copied: 0 };

    const db = openForWrite();
    let copied = 0;
    try {
      const insert = db.prepare(
        `INSERT INTO print_titles (print_key, lang, full_name, rarity)
         SELECT print_key, ?, full_name, rarity
           FROM print_titles
          WHERE lang = 'en'
            AND NOT EXISTS (
                  SELECT 1 FROM print_titles other
                   WHERE other.print_key = print_titles.print_key
                     AND other.lang = ?)`,
      );
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const lang of langs) {
          const result = insert.run(lang, lang);
          copied += Number(result.changes ?? 0);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      db.close();
      resetCache();
    }
    return { copied };
  };

  const writeAssets = (
    rows: readonly LocalPrintAssetWrite[],
  ): { assets: number } => {
    const db = openForWrite();
    let assets = 0;
    try {
      const upsert = db.prepare(
        `INSERT INTO print_assets (
           print_key, lang, art, back, source_url, art_kind, watermarked, printed
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(print_key, lang) DO UPDATE SET
           art = COALESCE(excluded.art, print_assets.art),
           back = COALESCE(excluded.back, print_assets.back),
           -- La provenance suit la face : une autre face n'hérite jamais de
           -- l'URL de la précédente (mieux vaut null qu'une fausse source).
           source_url = CASE
             WHEN excluded.art IS NOT NULL AND excluded.art IS NOT print_assets.art
               THEN excluded.source_url
             ELSE COALESCE(excluded.source_url, print_assets.source_url)
           END,
           art_kind = COALESCE(excluded.art_kind, print_assets.art_kind),
           watermarked = COALESCE(excluded.watermarked, print_assets.watermarked)`,
      );
      const printExists = db.prepare(
        `SELECT 1 AS ok FROM prints WHERE print_key = ? LIMIT 1`,
      );
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const row of rows) {
          const art = row.art?.trim() || null;
          const back = row.back?.trim() || null;
          if (!art && !back) continue;
          const printKey = row.printKey?.trim().toLowerCase();
          if (!printKey) continue;
          if (!printExists.get(printKey)) continue;
          const meta = resolveFaceArtMetaForDig({
            artFile: art,
            artKind: row.artKind,
            watermarked: row.watermarked,
          });
          upsert.run(
            printKey,
            row.lang?.trim().toLowerCase(),
            art,
            back,
            sanitizePublicCitationUrl(row.sourceUrl),
            meta.artKind,
            meta.watermarked ? 1 : 0,
          );
          assets += 1;
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      db.close();
      resetCache();
    }
    return { assets };
  };

  /** Même geste pour les deux côtés : `sql` attend tirage, langue, fichier. */
  const clearFaceFiles = (
    sql: string,
    rows: readonly { printKey: string; lang: string; file: string }[],
  ): { cleared: number } => {
    if (!rows.length) return { cleared: 0 };
    const db = openForWrite();
    let cleared = 0;
    try {
      const clear = db.prepare(sql);
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const row of rows) {
          cleared += Number(
            clear.run(
              row.printKey.trim().toLowerCase(),
              row.lang.trim().toLowerCase(),
              row.file,
            ).changes,
          );
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      db.close();
      resetCache();
    }
    return { cleared };
  };

  const clearBacks: LocalPrintsIndex["clearBacks"] = (rows) =>
    clearFaceFiles(
      `UPDATE print_assets SET back = NULL
        WHERE print_key = ? AND lang = ? AND back = ?`,
      rows.map((row) => ({ ...row, file: row.back })),
    );

  const clearArts: LocalPrintsIndex["clearArts"] = (rows) =>
    clearFaceFiles(
      `UPDATE print_assets
          SET art = NULL, source_url = NULL, art_kind = NULL, watermarked = NULL
        WHERE print_key = ? AND lang = ? AND art = ?`,
      rows.map((row) => ({ ...row, file: row.art })),
    );

  const exportIndex = (): {
    path: string;
    cards: number;
    index: CardsIndexV1;
  } | null => {
    const db = ensure();
    if (!db) return null;
    const rows = db.prepare(SELECT_ROW).all() as LocalPrintSearchRow[];

    const cards: Record<string, CardsIndexEntry> = {};
    for (const row of rows) {
      const diskCard = printCardFolder(row.number, row.grouping);
      const entry = (cards[row.printKey] ??= {
        set: row.cardType,
        card: diskCard,
        langs: {},
      });
      if (!row.lang) continue;
      const slot = entry.langs[row.lang] ?? {};
      if (row.fullName) slot.name = row.fullName;
      if (row.art) slot.art = row.art;
      if (row.thumb) slot.thumb = row.thumb;
      if (row.back) slot.back = row.back;
      entry.langs[row.lang] = slot;
      if (!entry.name && row.fullName) entry.name = row.fullName;
      if (!entry.rarity && row.rarity) entry.rarity = row.rarity;
    }

    // Puis les faces dont la langue n'a pas de titre : sans elles, un scan
    // honnêtement étiqueté disparaîtrait pour n'avoir pas de nom traduit.
    const orphans = db
      .prepare(SELECT_ORPHAN_ASSETS)
      .all() as LocalPrintSearchRow[];
    for (const row of orphans) {
      if (!row.lang || (!row.art && !row.thumb && !row.back)) continue;
      const diskCard = printCardFolder(row.number, row.grouping);
      const entry = (cards[row.printKey] ??= {
        set: row.cardType,
        card: diskCard,
        langs: {},
      });
      const slot = entry.langs[row.lang] ?? {};
      if (row.art) slot.art = row.art;
      if (row.thumb) slot.thumb = row.thumb;
      if (row.back) slot.back = row.back;
      entry.langs[row.lang] = slot;
    }

    const index: CardsIndexV1 = {
      version: 1,
      pack: packId,
      generatedAt: new Date().toISOString(),
      cards,
    };
    // Orphan art (title in another lang only) → show with nameSource, not blank.
    attachSiblingTitlesToCardsIndex(index);
    // Identity SSOT is catalog.sqlite — no cards-index.json projection.
    return { path: dbPath(), cards: Object.keys(cards).length, index };
  };

  const bootstrapEmpty = (): {
    path: string;
    cards: number;
    index: CardsIndexV1;
  } => {
    const db = openForWrite();
    db.close();
    resetCache();
    const written = exportIndex();
    if (written) return written;
    /*
      `exportIndex` lit en lecture seule : si la base vient d'être créée, le
      cache doit la revoir. Une seconde passe après `resetCache` suffit.
      Zéro carte reste un catalogue honnête.
    */
    const again = exportIndex();
    if (again) return again;
    const index: CardsIndexV1 = {
      version: 1,
      pack: packId,
      generatedAt: new Date().toISOString(),
      cards: {},
    };
    return { path: dbPath(), cards: 0, index };
  };

  return {
    packId,
    dbPath,
    resetCache,
    ensure,
    openForWrite,
    searchRows,
    lookupRow,
    lookupAssets,
    listSets,
    listRowsForLanguage,
    listBrowsePage,
    hasIdentityCorpus,
    writePrints,
    prunePrintsExcept,
    fillMissingTitlesFromEnglish,
    writeAssets,
    clearBacks,
    clearArts,
    exportIndex,
    bootstrapEmpty,
  };
}
