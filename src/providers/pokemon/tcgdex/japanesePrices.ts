/**
 * Prix des tirages japonais (`data/pokemon/sources/tcgplayer-prices.ja.json`),
 * écrits par la Sync et lus par `pokemon/tcgplayerja`. Rangés à part : le
 * japonais partage des clés avec d'autres cartes (ADR-062).
 */
import { createTtlCache } from "@/lib/cache";
import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";
import { tcgplayerProductUrl } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import { printKeyFromTcgdexIds } from "./fetch";
import type { JapanesePrices } from "./japaneseFinishes";
import {
  tcgplayerTitle,
  type JapaneseGroup,
  type JapaneseSet,
} from "./japaneseGroups";

const FILE = "tcgplayer-prices.ja.json";

export type JapanesePrintPrice = {
  /** Titre du produit, sans son numéro. */
  title: string;
  sourceUrl: string;
  prices: JapanesePrices;
};
type PriceIndex = {
  version: 1;
  source: string;
  currency: "USD";
  observedAt: string;
  prints: Record<string, JapanesePrintPrice>;
};

/** Prix ramenés aux tirages ; un numéro partagé par plusieurs produits n'en a pas. */
export function japanesePrintPrices(
  sets: readonly JapaneseSet[],
  matches: ReadonlyMap<string, JapaneseGroup>,
  prices: Iterable<readonly [number, JapanesePrices]>,
): Record<string, JapanesePrintPrice> {
  const byProduct = new Map(prices);
  const out: Record<string, JapanesePrintPrice> = {};
  for (const { setId, cards } of sets) {
    const match = matches.get(setId);
    for (const { localId } of cards) {
      const product = match?.products.get(localId);
      if (!product || match?.sharedNumbers.has(localId)) continue;
      const sold = byProduct.get(product.productId);
      const printKey = printKeyFromTcgdexIds(setId, localId);
      if (!sold || !printKey) continue;
      out[printKey] = {
        title: tcgplayerTitle(product.title),
        sourceUrl: tcgplayerProductUrl(product.productId),
        prices: sold,
      };
    }
  }
  return out;
}

export function writeJapanesePrices(prints: PriceIndex["prints"]): void {
  writeJsonFile(pokemonSyncedSourcePath(FILE), {
    version: 1,
    source: "https://tcgcsv.com/tcgplayer/85",
    currency: "USD",
    observedAt: new Date().toISOString(),
    prints,
  } satisfies PriceIndex);
}

/** Relu dès que la Sync réécrit le fichier : une page demande des centaines de prix. */
const cache = createTtlCache<{ mtimeMs: number; prints: PriceIndex["prints"] }>(
  { ttlMs: 10 * 60_000, max: 2 },
);

export function japanesePriceFor(printKey: string): JapanesePrintPrice | null {
  const file = pokemonSyncedSourcePath(FILE);
  const mtimeMs = fileMtimeMs(file);
  if (!mtimeMs) return null;
  let hit = cache.get(file);
  if (hit?.mtimeMs !== mtimeMs) {
    const prints = readJsonFileIfExists<PriceIndex>(file)?.prints ?? {};
    hit = { mtimeMs, prints };
    cache.set(file, hit);
  }
  return hit.prints[printKey] ?? null;
}
