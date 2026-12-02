/**
 * Harvest dbzcollection « Pouvoir caché » for part4+ listings.
 * Durable ledger — used to stamp singleton groupings (`-kaio` / `-main`…).
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { packStagingDir } from "@/lib/packPaths";
import {
  DBZC_DEFAULT_DELAY_MS,
  dbzcCardInfoUrl,
  fetchDbzcText,
} from "@/providers/dragonball/shared/dbzcollection/site";

import { parseDbzcCardDetail } from "../parse/dbzcollection";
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  delayMs?: number;
  force?: boolean;
  limit?: number;
}): Promise<{
  listed: number;
  withPouvoir: number;
  path: string;
}> {
  const delayMs = opts?.delayMs ?? DBZC_DEFAULT_DELAY_MS;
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
    let detailHtml: string | null = null;
    if (!opts?.force && existsSync(detailDest)) {
      try {
        const cached = readJsonFile<{
          html?: string;
          pouvoirCache?: string | null;
          printed?: string | null;
        }>(detailDest);
        if (cached.html) detailHtml = cached.html;
        else if (cached.pouvoirCache != null || "pouvoirCache" in cached) {
          // Structured cache from a prior run.
          const number =
            parseDbsjccNumber(cached.printed ?? name.printed) ?? name.number;
          const pc = cached.pouvoirCache?.trim() || null;
          if (!pc) continue;
          const grouping = normalizeGrouping(powerToGroupingSlug(pc));
          if (!grouping) continue;
          out.set(name.cardId, {
            setCode: name.setCode,
            cardId: name.cardId,
            printed: (cached.printed ?? name.printed).trim().toUpperCase(),
            number,
            pouvoirCache: pc,
            grouping,
          });
          continue;
        }
      } catch {
        detailHtml = null;
      }
    }
    if (!detailHtml) {
      detailHtml = await fetchDbzcText(dbzcCardInfoUrl(name.cardId), {
        minLength: 50,
      });
      if (delayMs > 0) await sleep(delayMs);
      if (!detailHtml) continue;
      writeJsonFile(detailDest, { html: detailHtml });
    }
    const detail = parseDbzcCardDetail(detailHtml, name.cardId);
    const pc = detail.pouvoirCache?.trim() || null;
    // Rewrite structured cache for faster resume next time.
    writeJsonFile(detailDest, {
      cardId: name.cardId,
      printed: detail.printed,
      pouvoirCache: pc,
    });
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
