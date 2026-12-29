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
  /**
   * Codes à plusieurs raretés : tirage → langue → rareté → masque, `null` si
   * rien n'y brille ou si la zone n'est pas attestée.
   */
  choices?: RarityMasks;
};
export type RarityMasks = Record<
  string,
  Record<string, Record<string, string | null>>
>;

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

/** Chaque rareté est une finition ; sans masque, elle reste mate. */
function withRarityChoices(
  candidate: PrintCandidate,
  choices: Record<string, string | null>,
): PrintCandidate {
  const finishes = Object.keys(choices);
  const masks = Object.fromEntries(
    finishes.flatMap((rarity) =>
      choices[rarity]
        ? [[rarity, `${YUGIOH_FOIL_MASKS_URL}/${choices[rarity]}`]]
        : [],
    ),
  );
  return {
    ...candidate,
    finishes,
    plainFinishes: finishes.filter((rarity) => !masks[rarity]),
    // Celle que le catalogue affiche, tant que l'exemplaire n'a pas choisi.
    defaultFinish: finishes[0],
    finishFoilMaskUrls: masks,
    foilMaskUrl: masks[finishes[0]!] ?? null,
  };
}

export function decorateYugiohCandidate(
  candidate: PrintCandidate,
  row: { printKey: string; lang: string },
  index: YugiohFoilIndex | null = readYugiohFoilIndex(),
): PrintCandidate {
  const choices = index?.choices?.[row.printKey]?.[row.lang];
  if (choices) return withRarityChoices(candidate, choices);
  const file = index?.prints[row.printKey]?.[row.lang];
  if (!file) return candidate;
  return {
    ...candidate,
    finishes: [YUGIOH_FOIL_FINISH],
    plainFinishes: [],
    foilMaskUrl: `${YUGIOH_FOIL_MASKS_URL}/${file}`,
  };
}
