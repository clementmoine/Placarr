/**
 * Curated TCGdex set id → PokéCardex `nom_court` (scan / symbole).
 *
 * Logo-index abbr lookup stays in `fillSets` / callers — this module stays
 * free of `setLogos` so symbol candidates can import aliases safely.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

type SeriesAliasLedger = {
  aliases?: Readonly<Record<string, string>>;
  /** Catalogue set ids with no intl scan folder on PokéCardex. */
  noScans?: Readonly<Record<string, string>>;
  /**
   * Scans PokéCardex rangés sous une langue qui n'est pas la leur :
   * `{ fr: { hgssp: ["HGSS06"] } }` = le fichier FR est la carte anglaise.
   */
  foreignScans?: Readonly<
    Record<string, Readonly<Record<string, readonly string[]>>>
  >;
};

function aliasLedgerPath(): string {
  return path.join(
    process.cwd(),
    "src",
    "providers",
    "pokemon",
    "tcgdex",
    "curated",
    "sources",
    "pokecardex-series.json",
  );
}

function readSeriesLedger(filePath = aliasLedgerPath()): SeriesAliasLedger {
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as SeriesAliasLedger;
  } catch {
    return {};
  }
}

export function loadPokecardexSeriesAliases(
  filePath = aliasLedgerPath(),
): Readonly<Record<string, string>> {
  return readSeriesLedger(filePath).aliases ?? {};
}

/** Sets known absent from the intl scan CDN (skip retail fill). */
export function loadPokecardexNoScanSetIds(
  filePath = aliasLedgerPath(),
): ReadonlySet<string> {
  const noScans = readSeriesLedger(filePath).noScans ?? {};
  return new Set(
    Object.keys(noScans)
      .map((id) => id.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** `setId/localId` (minuscules) dont le scan de `lang` est d'une autre langue. */
export function loadPokecardexForeignScanKeys(
  lang: string,
  filePath = aliasLedgerPath(),
): ReadonlySet<string> {
  const bySet =
    readSeriesLedger(filePath).foreignScans?.[lang.trim().toLowerCase()] ?? {};
  const keys = new Set<string>();
  for (const [setId, localIds] of Object.entries(bySet)) {
    for (const localId of localIds) {
      keys.add(`${setId.trim().toLowerCase()}/${localId.trim().toLowerCase()}`);
    }
  }
  return keys;
}

/** PokéCardex accepts `POP1`, `DP`, and hyphenated kits (`TK1-LA`). */
export function isPokecardexSeriesCode(code: string): boolean {
  return /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(code.trim());
}

/** Curated alias only (`tk-ex-latia` / `tk.xy.w` → `TK1-LA` / `TK7-G`). */
export function pokecardexAliasCodeForSet(
  setId: string,
  aliases: Readonly<Record<string, string>> = loadPokecardexSeriesAliases(),
): string | null {
  const id = setId.trim().toLowerCase();
  if (!id) return null;
  const candidates = [id];
  // Catalogue kits use dots (`tk.xy.w`); curated ledger keys use dashes.
  if (id.includes(".")) candidates.push(id.replace(/\./g, "-"));
  if (id.includes("-")) candidates.push(id.replace(/-/g, "."));
  for (const key of candidates) {
    const alias = aliases[key]?.trim();
    if (alias && isPokecardexSeriesCode(alias)) return alias.toUpperCase();
  }
  return null;
}
