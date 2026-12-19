import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { sqliteTableColumns } from "@/providers/shared/sqliteIndexHandle";
import { foldedLikePattern } from "@/providers/shared/sqliteFold";
import {
  printAssetsArtSql,
  printAssetsMissingLocalArtSql,
} from "./printAssetsCore";

export type PrintCatalogueBrowseRow = {
  printKey: string;
  setCode: string;
  number: string;
  grouping: string | null;
  lang: string;
  fullName: string | null;
  rarity: string | null;
  imageUrl: string | null;
};

export type PrintCatalogueBrowsePageOptions = {
  langs: readonly string[];
  q?: string;
  offset: number;
  limit: number;
  missingArtOnly?: boolean;
  missingNameOnly?: boolean;
  incompleteOnly?: boolean;
};

/** Tirages, titres par langue et faces de la même langue (parcours admin). */
export const PRINT_BROWSE_FROM = `prints p
         JOIN print_titles t ON t.print_key = p.print_key
         LEFT JOIN print_assets a
                ON a.print_key = p.print_key AND a.lang = t.lang`;

/**
 * Recherche du parcours : clé, set, numéro, ou nom replié (accents, casse).
 * `null` sans requête.
 */
export function printBrowseSearchClause(
  query: string | null | undefined,
): { sql: string; params: SQLInputValue[] } | null {
  const q = query?.trim().toLowerCase();
  if (!q) return null;
  const like = `%${q}%`;
  return {
    sql: `(LOWER(p.print_key) LIKE ? OR LOWER(p.set_code) LIKE ? OR LOWER(p.number) LIKE ?
        OR placarr_fold(COALESCE(t.full_name, '')) LIKE ?)`,
    params: [like, like, like, foldedLikePattern(q)],
  };
}

/** Nombre de lignes du parcours pour ces filtres. */
export function countPrintBrowseRows(
  db: DatabaseSync,
  whereSql: string,
  params: readonly SQLInputValue[],
): { n: number } {
  return db
    .prepare(`SELECT COUNT(*) AS n FROM ${PRINT_BROWSE_FROM} WHERE ${whereSql}`)
    .get(...params) as { n: number };
}

/** Paginated admin browse — SQL LIMIT/OFFSET (no full-language materialize). */
export function listPrintCatalogueBrowsePage(
  db: DatabaseSync | null | undefined,
  opts: PrintCatalogueBrowsePageOptions,
): { rows: PrintCatalogueBrowseRow[]; total: number } {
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
  const raritySql = sqliteTableColumns(db, "print_titles").has("rarity")
    ? "t.rarity"
    : "NULL";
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
  const search = printBrowseSearchClause(opts.q);
  if (search) {
    where.push(search.sql);
    params.push(...search.params);
  }
  const whereSql = where.join(" AND ");
  const from = PRINT_BROWSE_FROM;
  const totalRow = countPrintBrowseRows(db, whereSql, params);
  const rows = db
    .prepare(
      `SELECT p.print_key AS printKey, p.set_code AS setCode, p.number,
              p.grouping, t.lang, t.full_name AS fullName, ${raritySql} AS rarity,
              ${artSql} AS imageUrl
         FROM ${from}
        WHERE ${whereSql}
        ORDER BY LOWER(p.set_code), CAST(p.number AS INTEGER), p.number,
                 COALESCE(p.grouping, ''), t.lang
        LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as PrintCatalogueBrowseRow[];
  return { rows, total: Number(totalRow?.n ?? 0) };
}
