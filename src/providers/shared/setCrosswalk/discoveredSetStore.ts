/**
 * Séries découvertes d'un pack : `data/<pack>/sources/discovered-sets.json`.
 *
 * Une série y reste une fois au catalogue : son identifiant est celui des
 * cartes déjà rangées sur l'étagère, il ne change plus. Si la source
 * principale la publie un jour sous un autre identifiant, celui-ci est noté
 * dans `primaryId` et ses données remplissent la même série.
 */
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";

import { sameSetContent, type DiscoveredSet } from "./discoverSets";

const STORE_FILE = "discovered-sets.json";

export type StoredDiscoveredSet = DiscoveredSet & {
  /** Identifiant au catalogue : le code imprimé, en minuscules. */
  setId: string;
  /** Identifiant donné ensuite par la source principale. */
  primaryId?: string;
};

export function readDiscoveredSets(packId: string): StoredDiscoveredSet[] {
  try {
    const stored = readJsonFile<{ sets?: StoredDiscoveredSet[] }>(
      resolvePackSyncedSourcePath(packId, STORE_FILE),
    );
    return Array.isArray(stored?.sets) ? stored.sets : [];
  } catch {
    return [];
  }
}

export function writeDiscoveredSets(
  packId: string,
  sets: readonly StoredDiscoveredSet[],
): void {
  writeJsonFile(packSyncedSourcePath(packId, STORE_FILE), { version: 1, sets });
}

/**
 * Ajoute ou rafraîchit les séries trouvées. Une série connue garde son
 * identifiant ; un code déjà pris par un autre set du catalogue est ignoré.
 */
export function mergeDiscoveredSets(
  stored: readonly StoredDiscoveredSet[],
  found: readonly DiscoveredSet[],
  catalogueSetIds: ReadonlySet<string>,
): StoredDiscoveredSet[] {
  const out = new Map(stored.map((set) => [set.setId, set]));
  for (const set of found) {
    const setId = set.code.trim().toLowerCase();
    const known = out.get(setId);
    if (!known && catalogueSetIds.has(setId)) continue;
    out.set(setId, { ...known, ...set, setId });
  }
  return [...out.values()];
}

/** Série découverte que la source principale vient de publier, sinon `null`. */
export function matchDiscoveredSet(
  stored: readonly StoredDiscoveredSet[],
  published: {
    lang: string;
    cards: readonly { number: string; title: string }[];
  },
): StoredDiscoveredSet | null {
  const matches = stored.filter((set) => {
    if (set.primaryId) return false;
    const cards = set.cards.flatMap((card) => {
      const title = card.titles[published.lang];
      return title ? [{ number: card.number, title }] : [];
    });
    return cards.length > 0 && sameSetContent(cards, published.cards);
  });
  return matches.length === 1 ? matches[0]! : null;
}
