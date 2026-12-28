/**
 * Moisson des noms FR carddass.fr/dbz (Wayback) → ledger durable.
 * Couvre Part 1 (D-001…D-134) — seules fiches HTML archivées.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { waybackRawUrl } from "@/providers/shared/wayback/waybackRawUrl";

import { dbsJccCuratedDir, dbsJccSyncedSourcePath } from "../pack";
import {
  parseCarddassFrCardPageName,
  printedFromCarddassFrCardPath,
} from "../parse/carddassFrNames";
import { mergeListRows } from "@/providers/shared/syncedLists";
import {
  readJsonFile,
  readJsonFileIfExists,
  writeJsonFile,
} from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";

export type CarddassFrNameRow = {
  printed: string;
  number: string;
  /** Series folder implied by the era of these HTML dumps — always part1. */
  setHint: "part1";
  name: string;
  waybackUrl: string;
  timestamp: string;
};

const SCOUT_CDX = path.join(
  dbsJccCuratedDir(),
  "sources",
  "wayback",
  "carddass_fr_db_.json",
);

export function dbsJccCarddassFrNamesLedgerPath(): string {
  return dbsJccSyncedSourcePath("carddass-fr-dbz-names.json");
}

function cardPagesFromScout(): Array<{
  timestamp: string;
  original: string;
  waybackUrl: string;
}> {
  if (!existsSync(SCOUT_CDX)) return [];
  const rows = readJsonFile<
    Array<{
      timestamp: string;
      original: string;
    }>
  >(SCOUT_CDX);
  const best = new Map<
    string,
    { timestamp: string; original: string; waybackUrl: string }
  >();
  for (const row of rows) {
    const printed = printedFromCarddassFrCardPath(row.original);
    if (!printed) continue;
    const prev = best.get(printed.number);
    // Prefer later capture when several exist.
    if (prev && prev.timestamp >= row.timestamp) continue;
    best.set(printed.number, {
      timestamp: row.timestamp,
      original: row.original,
      waybackUrl: waybackRawUrl(row.timestamp, row.original),
    });
  }
  return [...best.values()].sort((a, b) =>
    a.original.localeCompare(b.original),
  );
}

export async function harvestCarddassFrDbzNames(opts?: {
  /** Cap for tests / dry runs. */
  limit?: number;
  delayMs?: number;
}): Promise<{ names: number; path: string; rows: CarddassFrNameRow[] }> {
  const outPath = dbsJccCarddassFrNamesLedgerPath();
  mkdirSync(path.dirname(outPath), { recursive: true });
  const known =
    readJsonFileIfExists<{ names?: CarddassFrNameRow[] }>(outPath)?.names ?? [];
  const have = new Set(known.map((row) => row.waybackUrl));
  const pages = cardPagesFromScout()
    // Une capture Wayback ne change pas : seules les manquantes sont lues.
    .filter((page) => !have.has(page.waybackUrl))
    .slice(0, opts?.limit && opts.limit > 0 ? opts.limit : undefined);
  const delayMs = opts?.delayMs ?? 200;
  const fresh: CarddassFrNameRow[] = [];

  for (const page of pages) {
    const printed = printedFromCarddassFrCardPath(page.original);
    if (!printed) continue;
    try {
      const res = await httpGet<string>(page.waybackUrl, {
        responseType: "text",
        timeout: 40_000,
        validateStatus: (status) => status === 200,
      });
      const html = typeof res.data === "string" ? res.data : "";
      const name = parseCarddassFrCardPageName(html);
      if (name) {
        fresh.push({
          printed: printed.printed,
          number: printed.number,
          setHint: "part1",
          name,
          waybackUrl: page.waybackUrl,
          timestamp: page.timestamp,
        });
      }
    } catch {
      /* skip missing captures */
    }
    if (delayMs > 0) await sleep(delayMs);
  }

  if (fresh.length === 0) {
    return { names: known.length, path: outPath, rows: known };
  }
  const rows = mergeListRows(known, fresh, (row) => row.number).sort((a, b) =>
    a.number.localeCompare(b.number, "en", { numeric: true }),
  );
  writeJsonFile(outPath, {
    source: "carddass.fr/dbz Wayback card pages",
    lang: "fr",
    observed: new Date().toISOString().slice(0, 10),
    url: "http://www.carddass.fr/dbz/",
    note: "Part 1 only (D-001.htm…D-134.htm). Official Bandai France names.",
    names: rows,
  });
  return { names: rows.length, path: outPath, rows };
}
