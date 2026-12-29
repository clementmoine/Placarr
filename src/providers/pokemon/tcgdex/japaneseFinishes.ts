/**
 * Finitions vendues des cartes japonaises, lues chez TCGplayer Japon et gardées
 * dans `data/pokemon/sources/tcgplayer-finishes.ja.json` : une série sortie
 * depuis longtemps n'est plus redemandée.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import {
  fetchTcgplayerGroupFinishes,
  type TcgplayerGroup,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";

import { TCGPLAYER_JAPAN_CATEGORY_ID } from "./japaneseSets";

const FILE = "tcgplayer-finishes.ja.json";
const DAY_MS = 86_400_000;
const SETTLED_AFTER_MS = 120 * DAY_MS;
const RECHECK_AFTER_MS = 6 * DAY_MS;

type Ledger = {
  version: 1;
  groups: Record<
    string,
    { observedAt: string; finishes: Record<string, string[]> }
  >;
};

/** `1st Edition Holofoil` → `holo` ; l'édition n'est pas une finition. */
export function finishOfListing(listing: string): string | null {
  if (/reverse/i.test(listing)) return "reverse";
  if (/holofoil/i.test(listing)) return "holo";
  return /^(normal|1st edition|unlimited)$/i.test(listing) ? "normal" : null;
}

/** Finitions par produit, pour les séries demandées. */
export async function refreshJapaneseFinishes(opts: {
  groups: readonly TcgplayerGroup[];
  signal?: AbortSignal;
  now?: Date;
  fetchFinishes?: (groupId: number) => Promise<Map<number, string[]>>;
}): Promise<Map<number, string[]>> {
  const now = opts.now ?? new Date();
  const file = pokemonSyncedSourcePath(FILE);
  const ledger = readJsonFileIfExists<Ledger>(file) ?? {
    version: 1,
    groups: {},
  };
  const fetchFinishes =
    opts.fetchFinishes ??
    ((groupId: number) =>
      fetchTcgplayerGroupFinishes({
        categoryId: TCGPLAYER_JAPAN_CATEGORY_ID,
        groupId,
        signal: opts.signal,
      }));
  let failures = 0;
  for (const { groupId, releasedAt } of opts.groups) {
    const old = ledger.groups[groupId];
    const settled =
      now.getTime() - Date.parse(releasedAt ?? "") > SETTLED_AFTER_MS;
    if (
      old &&
      (settled || now.getTime() - Date.parse(old.observedAt) < RECHECK_AFTER_MS)
    ) {
      continue;
    }
    // Source en panne : les relevés déjà faits restent bons.
    if (failures >= 3) break;
    try {
      const listed = await fetchFinishes(groupId);
      const finishes = [...listed].flatMap(([productId, names]) => {
        const found = [
          ...new Set(names.flatMap((name) => finishOfListing(name) ?? [])),
        ];
        return found.length > 0 ? [[String(productId), found] as const] : [];
      });
      ledger.groups[groupId] = {
        observedAt: now.toISOString(),
        finishes: Object.fromEntries(finishes),
      };
      failures = 0;
    } catch {
      opts.signal?.throwIfAborted();
      failures += 1;
    }
  }
  writeJsonFile(file, ledger);
  return new Map(
    Object.values(ledger.groups).flatMap(({ finishes }) =>
      Object.entries(finishes).map(
        ([productId, names]) => [Number(productId), names] as const,
      ),
    ),
  );
}
