/**
 * Ledger dbzcollection « Pouvoir caché » (part4+). Durable — sert à poser
 * les groupings des singletons (`-kaio` / `-main`…).
 *
 * Le nouveau catalogue ne publie plus le pouvoir caché : on le relit dans
 * les fiches 2v2 archivées (cache de cette moisson, puis
 * `harvest/dbzcollectionArchive`), sans requête réseau.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { packStagingDir } from "@/lib/packPaths";
import { readArchivedDbzcDetail } from "./dbzcollectionArchive";
import { DBS_JCC_PACK_ID, dbsJccSyncedSourcePath } from "../pack";
import { normalizeGrouping, parseDbsjccNumber } from "../printKey";
import { powerToGroupingSlug } from "../scrape/dbzcollection";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

export type DbzcollectionPouvoirRow = {
  setCode: string;
  cardId: string;
  printed: string;
  number: string;
  pouvoirCache: string;
  grouping: string;
};

const PARTS_WITH_SCOUTER = new Set([
  "part4",
  "part5",
  "part6",
  "part7",
  "part8",
  "part9",
  "part10",
]);

export function dbsJccDbzcollectionPouvoirsPath(): string {
  return dbsJccSyncedSourcePath("dbzcollection-pouvoirs.json");
}

function loadNames(): Array<{
  setCode: string;
  cardId: string;
  printed: string;
  number: string;
}> {
  const p = dbsJccSyncedSourcePath("dbzcollection-names.json");
  if (!existsSync(p)) return [];
  const raw = readJsonFile<{
    names?: Array<{
      setCode: string;
      cardId: string;
      printed: string;
      number: string;
    }>;
  }>(p);
  return (raw.names ?? []).filter((row) => PARTS_WITH_SCOUTER.has(row.setCode));
}

export async function harvestDbzcollectionPouvoirs(opts?: {
  force?: boolean;
  limit?: number;
}): Promise<{
  listed: number;
  withPouvoir: number;
  path: string;
}> {
  const outPath = dbsJccDbzcollectionPouvoirsPath();
  mkdirSync(path.dirname(outPath), { recursive: true });
  const staging = path.join(
    packStagingDir(DBS_JCC_PACK_ID),
    "dbzcollection-pouvoirs",
  );
  mkdirSync(staging, { recursive: true });

  const prev = new Map<string, DbzcollectionPouvoirRow>();
  if (!opts?.force && existsSync(outPath)) {
    try {
      const raw = readJsonFile<{
        pouvoirs?: DbzcollectionPouvoirRow[];
      }>(outPath);
      for (const row of raw.pouvoirs ?? []) {
        prev.set(row.cardId, row);
      }
    } catch {
      /* start fresh */
    }
  }

  const names = loadNames().slice(0, opts?.limit);
  const out = new Map<string, DbzcollectionPouvoirRow>(prev);

  for (const name of names) {
    if (!opts?.force && out.has(name.cardId)) continue;
    const detailDest = path.join(staging, `detail_${name.cardId}.json`);
    let cached: {
      cardId?: string;
      pouvoirCache?: string | null;
      printed?: string | null;
    } | null = null;
    if (!opts?.force && existsSync(detailDest)) {
      try {
        cached = readJsonFile(detailDest);
      } catch {
        cached = null;
      }
    }
    const detail =
      cached && "pouvoirCache" in cached
        ? { printed: cached.printed ?? null, pouvoirCache: cached.pouvoirCache }
        : readArchivedDbzcDetail(name.setCode, name.cardId);
    if (!detail) continue;
    const pc = detail.pouvoirCache?.trim() || null;
    if (!pc) continue;
    const number =
      parseDbsjccNumber(detail.printed ?? name.printed) ?? name.number;
    const grouping = normalizeGrouping(powerToGroupingSlug(pc));
    if (!grouping) continue;
    out.set(name.cardId, {
      setCode: name.setCode,
      cardId: name.cardId,
      printed: (detail.printed ?? name.printed).trim().toUpperCase(),
      number,
      pouvoirCache: pc,
      grouping,
    });
  }

  const pouvoirs = [...out.values()].sort(
    (a, b) =>
      a.setCode.localeCompare(b.setCode) || a.number.localeCompare(b.number),
  );
  writeJsonFile(outPath, {
    source: "dbzcollection.fr — Pouvoir caché (part4+)",
    lang: "fr",
    observed: new Date().toISOString().slice(0, 10),
    note: "Grouping slug from pouvoirCache. Singletons keep the slug too.",
    pouvoirs,
  });
  return { listed: names.length, withPouvoir: pouvoirs.length, path: outPath };
}
