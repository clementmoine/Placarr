/**
 * Masques posés par la Sync (`syncFoilMasks.ts`), et leur pose sur une carte.
 * Sans index, ou sans masque pour la face de cette langue, la carte reste mate.
 */
import { YUGIOH_FOIL_MASKS_URL } from "@/effects/yugioh";
import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";
import type { PrintCandidate } from "@/types/providerModule";

import { YUGIOH_PACK_ID } from "../pack";

export const YUGIOH_FOIL_FINISH = "holo";

export type YugiohFoilIndex = {
  version: number;
  observedAt: string;
  /** Tirage → langue → fichier du masque. */
  prints: Record<string, Record<string, string>>;
};

export const yugiohFoilIndexPath = () =>
  packSyncedSourcePath(YUGIOH_PACK_ID, "foil-masks.json");

const cache = createTtlCache<YugiohFoilIndex | null>({
  ttlMs: 60_000,
  max: 1,
});

export function readYugiohFoilIndex(): YugiohFoilIndex | null {
  const file = yugiohFoilIndexPath();
  const hit = cache.get(file);
  if (hit !== undefined) return hit;
  let index: YugiohFoilIndex | null = null;
  try {
    index = readJsonFileIfExists<YugiohFoilIndex>(file);
  } catch {
    // Relevé en cours d'écriture : relu à l'expiration.
  }
  cache.set(file, index);
  return index;
}

export function decorateYugiohCandidate(
  candidate: PrintCandidate,
  row: { printKey: string; lang: string },
  index: YugiohFoilIndex | null = readYugiohFoilIndex(),
): PrintCandidate {
  const file = index?.prints[row.printKey]?.[row.lang];
  if (!file) return candidate;
  return {
    ...candidate,
    finishes: [YUGIOH_FOIL_FINISH],
    plainFinishes: [],
    foilMaskUrl: `${YUGIOH_FOIL_MASKS_URL}/${file}`,
  };
}
