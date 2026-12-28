/**
 * Which of dbscards' two Leader images is the printed front.
 *
 * Their tile labels the sides `recto` / `verso`, but on a Leader the "recto" is
 * the side the site shows first — the *awakened* one. The filename is what
 * tells the truth: `X.webp` is the printed front, `X-back.webp` the awakened
 * side. Checked on 2026-12-27 against Bandai's own fronts: 501 of 501 French
 * Leaders listed that way, and the byte sizes their host serves.
 *
 * Their Fusion World list follows the same rule. Reading the labels at their
 * word filed 331 French and 186 English Masters Leaders the wrong way round,
 * gave BT1-001 and BT1-002 their front twice, and did the same to every
 * Fusion World Leader.
 */
import path from "node:path";

import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import {
  dbscardsFrontFromBack,
  dbscardsIsBackImage,
  type DbscardsIndexEntry,
} from "./list";

export type LeaderSides = { front: string; back: string };

/**
 * Both sides of a two-sided entry, or null when it is not one.
 *
 * The pair has to match exactly. A `-back.webp` on its own proves nothing: ten
 * ordinary cards end that way because their *name* does (`SS Vegeta, the Prince
 * Strikes Back`).
 */
export function dbscardsLeaderSides(
  entry: Pick<DbscardsIndexEntry, "imageFront" | "imageBack">,
): LeaderSides | null {
  const { imageFront: a, imageBack: b } = entry;
  if (!a || !b) return null;
  for (const [front, back] of [
    [a, b],
    [b, a],
  ] as const) {
    if (dbscardsIsBackImage(back) && dbscardsFrontFromBack(back) === front) {
      return { front, back };
    }
  }
  return null;
}

/**
 * Leaders whose two files are known to sit on the right side.
 *
 * A stored face carries no trace of the URL it came from, so a pass cannot see
 * that a held file is on the wrong side — and "held" is what makes it skip. The
 * front URL recorded here is that trace: a Leader without it is asked once more,
 * both sides together, then left alone.
 */
export type LeaderSidesLedger = {
  fronts: Record<string, string>;
  dirty: boolean;
};

function ledgerPath(cacheRoot: string): string {
  return path.join(cacheRoot, "logs", "faces-leader-sides.json");
}

export function loadLeaderSides(cacheRoot: string): LeaderSidesLedger {
  try {
    const raw = readJsonFile<Record<string, string>>(ledgerPath(cacheRoot));
    return { fronts: raw && typeof raw === "object" ? raw : {}, dirty: false };
  } catch {
    return { fronts: {}, dirty: false };
  }
}

export function saveLeaderSides(
  cacheRoot: string,
  ledger: LeaderSidesLedger,
): void {
  if (!ledger.dirty) return;
  writeJsonFile(ledgerPath(cacheRoot), ledger.fronts);
  ledger.dirty = false;
}
