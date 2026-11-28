/**
 * Persistance du crosswalk appris : `data/<pack>/sources/<source>-set-crosswalk.<lang>.json`.
 *
 * Re-dérivable par la Sync (ADR-006) : jamais sous `curated/`. Chaque lien
 * garde sa provenance (source, date d'observation, score, lien profond).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";

import type {
  CuratedCodeReconciliation,
  SetCrosswalk,
} from "./learnSetCrosswalk";

/** Crosswalk tel que persisté, avec la confrontation aux alias curés. */
export type StoredSetCrosswalk = SetCrosswalk & {
  curated?: CuratedCodeReconciliation;
};

export function setCrosswalkFileName(sourceId: string, lang: string): string {
  return `${sourceId}-set-crosswalk.${lang.trim().toLowerCase()}.json`;
}

export function writeSetCrosswalk(
  packId: string,
  crosswalk: StoredSetCrosswalk,
): string {
  const file = packSyncedSourcePath(
    packId,
    setCrosswalkFileName(crosswalk.sourceId, crosswalk.lang),
  );
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(crosswalk, null, 2)}\n`);
  return file;
}

function isStoredCrosswalk(value: unknown): value is StoredSetCrosswalk {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<StoredSetCrosswalk>;
  return (
    row.version === 1 &&
    typeof row.sourceId === "string" &&
    Array.isArray(row.links) &&
    Array.isArray(row.cards)
  );
}

/** Crosswalk persisté, ou `null` s'il n'a jamais été appris (cold start). */
export function readSetCrosswalk(
  packId: string,
  sourceId: string,
  lang: string,
): StoredSetCrosswalk | null {
  const file = resolvePackSyncedSourcePath(
    packId,
    setCrosswalkFileName(sourceId, lang),
  );
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return isStoredCrosswalk(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
