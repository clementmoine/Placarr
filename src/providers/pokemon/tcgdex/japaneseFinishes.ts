/**
 * Finitions et prix des cartes japonaises, lus chez TCGplayer Japon dans la même
 * requête et gardés dans `data/pokemon/sources/tcgplayer-finishes.ja.json`.
 * Une série est relue une fois par jour au plus : son prix bouge.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import {
  fetchTcgplayerGroupListings,
  type TcgplayerGroup,
  type TcgplayerListing,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";

import { TCGPLAYER_JAPAN_CATEGORY_ID } from "./japaneseSets";

const FILE = "tcgplayer-finishes.ja.json";
/** L'export de TCGplayer est quotidien. */
const RECHECK_AFTER_MS = 20 * 3_600_000;

/** Prix de marché en centimes de dollar, et date où la source l'a donné. */
export type JapanesePrice = { cents: number; observedAt: string };
/** Prix d'un produit, par finition du catalogue (`normal`, `holo`…). */
export type JapanesePrices = Record<string, JapanesePrice>;

type LedgerGroup = {
  observedAt: string;
  finishes: Record<string, string[]>;
  /** Absent des relevés d'avant le 2026-12-30 : la série est relue. */
  prices?: Record<string, JapanesePrices>;
};
type Ledger = { version: 1; groups: Record<string, LedgerGroup> };

/** `1st Edition Holofoil` → `holo` ; l'édition n'est pas une finition. */
export function finishOfListing(listing: string): string | null {
  if (/reverse/i.test(listing)) return "reverse";
  if (/holofoil/i.test(listing)) return "holo";
  return /^(normal|1st edition|unlimited)$/i.test(listing) ? "normal" : null;
}

/**
 * Relevé d'une série. Deux éditions vendues à part sous une même finition n'ont
 * pas le même prix, et le catalogue ne les distingue pas : aucun n'est gardé.
 * Ce que la source ne donne plus (finition, prix à sa date) reste.
 */
function readGroup(
  listings: readonly TcgplayerListing[],
  known: LedgerGroup | undefined,
  observedAt: string,
): LedgerGroup {
  const sold: LedgerGroup["finishes"] = {};
  const prices: NonNullable<LedgerGroup["prices"]> = structuredClone(
    known?.prices ?? {},
  );
  for (const [productId, rows] of Map.groupBy(
    listings,
    ({ productId }) => productId,
  )) {
    const byFinish = Map.groupBy(rows, ({ listing }) =>
      finishOfListing(listing),
    );
    for (const [finish, listed] of byFinish) {
      if (!finish) continue;
      (sold[productId] ??= []).push(finish);
      const cents = listed.length === 1 ? listed[0]!.marketCents : null;
      if (cents != null) {
        (prices[productId] ??= {})[finish] = { cents, observedAt };
      } else if (listed.length > 1) {
        delete prices[productId]?.[finish];
      }
    }
    if (prices[productId] && Object.keys(prices[productId]).length === 0) {
      delete prices[productId];
    }
  }
  return { observedAt, finishes: { ...known?.finishes, ...sold }, prices };
}

/** Finitions et prix par produit, pour les séries demandées. */
export async function refreshJapaneseListings(opts: {
  groups: readonly TcgplayerGroup[];
  signal?: AbortSignal;
  now?: Date;
  fetchListings?: (groupId: number) => Promise<TcgplayerListing[]>;
}): Promise<{
  finishes: Map<number, string[]>;
  prices: Map<number, JapanesePrices>;
}> {
  const now = opts.now ?? new Date();
  const file = pokemonSyncedSourcePath(FILE);
  const ledger = readJsonFileIfExists<Ledger>(file) ?? {
    version: 1,
    groups: {},
  };
  const fetchListings =
    opts.fetchListings ??
    ((groupId: number) =>
      fetchTcgplayerGroupListings({
        categoryId: TCGPLAYER_JAPAN_CATEGORY_ID,
        groupId,
        signal: opts.signal,
      }));
  let failures = 0;
  for (const { groupId } of opts.groups) {
    const old = ledger.groups[groupId];
    if (
      old?.prices &&
      now.getTime() - Date.parse(old.observedAt) < RECHECK_AFTER_MS
    ) {
      continue;
    }
    // Source en panne : les relevés déjà faits restent bons.
    if (failures >= 3) break;
    try {
      ledger.groups[groupId] = readGroup(
        await fetchListings(groupId),
        old,
        now.toISOString(),
      );
      failures = 0;
    } catch {
      opts.signal?.throwIfAborted();
      failures += 1;
    }
  }
  writeJsonFile(file, ledger);
  const byProduct = <T>(pick: (group: LedgerGroup) => Record<string, T>) =>
    new Map(
      Object.values(ledger.groups).flatMap((group) =>
        Object.entries(pick(group)).map(
          ([productId, value]) => [Number(productId), value] as const,
        ),
      ),
    );
  return {
    finishes: byProduct((group) => group.finishes),
    prices: byProduct((group) => group.prices ?? {}),
  };
}
