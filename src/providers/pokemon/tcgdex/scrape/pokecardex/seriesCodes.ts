import path from "node:path";
import { readJsonFile } from "@/lib/fs/jsonFile";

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
  /**
   * Par langue, sets dont les scans ont été contrôlés sur planche contact
   * (2026-12-25) et peuvent combler les tirages sans image.
   */
  gapSets?: Readonly<Record<string, readonly string[]>>;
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
    return readJsonFile<SeriesAliasLedger>(filePath);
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

/** Sets contrôlés dont les trous de `lang` peuvent être comblés. */
export function loadPokecardexGapSetIds(
  lang: string,
  filePath = aliasLedgerPath(),
): ReadonlySet<string> {
  return new Set(readSeriesLedger(filePath).gapSets?.[lang] ?? []);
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
