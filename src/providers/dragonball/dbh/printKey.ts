/**
 * Dragon Ball Heroes collector ids — H1-01, GM10-SEC, MM1-001, GDPB-01…
 */
import {
  alphabeticCatalogueSetCodes,
  buildPrintKey,
} from "@/core/identify/printKey";

import { DBH_PRINT_GAME } from "./pack";

/**
 * Promo / starter alphabetic chapters (bare numbers like `01`), as printed on
 * the two official cardlists (2026-12-28).
 * Wave codes (`h1`, `hg10`…) already carry a digit.
 */
export const DBH_CATALOGUE_SET_CODES = alphabeticCatalogueSetCodes([
  "abs",
  "bmp",
  "bmpj",
  "bmpp",
  "bmps",
  "bmwj",
  "bpse",
  "gb",
  "gdb",
  "gdds",
  "gdpb",
  "gdpc",
  "gdpj",
  "gdpk",
  "gdpm",
  "gdpt",
  "gdse",
  "gdsg",
  "gpb",
  "gpj",
  "hum",
  "jb",
  "jbl",
  "jpb",
  "jpbb",
  "jpj",
  "mmp",
  "mmpj",
  "pb",
  "pbbs",
  "pbc",
  "pbs",
  "pcs",
  "pdss",
  "pg",
  "pj",
  "pjs",
  "pkrs",
  "pks",
  "pm",
  "pmds",
  "pms",
  "pses",
  "pss",
  "pts",
  "pums",
  "sbpsj",
  "sbpvj",
  "sgpsj",
  "sgpvj",
  "sjp",
  "smpvj",
  "ssjp",
  "supsj",
  "supvj",
  "svjp",
  "ugmla",
  "ugmp",
  "ugmps",
  "ugmsh",
  "ugmsl",
  "ugpj",
  "um",
  "umbr",
  "umds",
  "uml",
  "umla",
  "umls",
  "umm",
  "ump",
  "umpf",
  "umpmd",
  "umpw",
  "umx",
  "uvpj",
  "uvwj",
]);

export type DbhParsed = {
  set: string;
  number: string;
  printed: string;
};

/**
 * `H1-01` → set `h1`, number `01`
 * `GDM10-SEC` → set `gdm10`, number `sec`
 * `MM1-ASEC` → set `mm1`, number `asec`
 * `UGM10-SEC LC` → set `ugm10`, number `seclc` (réédition parallèle)
 */
export function parseDbhPrinted(raw: string): DbhParsed | null {
  const trimmed = raw.trim().replace(/\s+/g, "").toUpperCase();
  const m = trimmed.match(
    /^([A-Z]{1,6}\d{0,2}|SH\d+|UGM\d+|UVM\d+|UM\d+|BM\d+|MM\d+|PBS|GDP[A-Z]*|PJS|SJP|UP|HUM|GD[A-Z0-9]*)-([A-Z0-9]+)$/i,
  );
  if (!m) return null;
  const set = m[1]!.toLowerCase();
  const number = m[2]!.toLowerCase();
  return {
    set,
    number,
    printed: `${m[1]!.toUpperCase()}-${m[2]!.toUpperCase()}`,
  };
}

export function dbhPrintKey(set: string, number: string): string | null {
  return buildPrintKey({
    game: DBH_PRINT_GAME,
    set,
    number,
  });
}

export function formatDbhReference(set: string, number: string): string {
  return `${set.trim().toUpperCase()}-${number.trim().toUpperCase()}`;
}

export function normalizeDbhSearchQuery(query: string): string {
  const parsed = parseDbhPrinted(query);
  if (parsed) return parsed.number;
  return query.trim().toLowerCase();
}
