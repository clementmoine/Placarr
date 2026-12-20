/**
 * Pack du catalogue → registres de prix déclarés par ses modules
 * (`ProviderModule.colekaPrices`, ADR-056, puis `catalogPriceLedgers`),
 * écrits par la Sync sous `data/`.
 * Lu par le catalogue en repli quand aucune boutique *cards.fr ne répond.
 */
import { providerModulesForPack } from "@/providers/shared/packOwner";

import {
  colekaPriceCentsByPrintKey,
  readColekaPriceLedger,
} from "./dealsHarvest";

export type ColekaCataloguePriceQuote = {
  priceCents: number;
};

/** Chemins des registres déclarés par les modules de ce pack. */
export function colekaPriceLedgerPathsForPack(packId: string): string[] {
  const paths = providerModulesForPack(packId)
    .map((mdl) => mdl.colekaPrices?.ledgerPath())
    .filter((file): file is string => Boolean(file));
  return [...new Set(paths)];
}

/**
 * Registres lus par le catalogue : ceux de `colekaPrices`, puis les autres
 * registres déclarés (`catalogPriceLedgers`). Le premier qui cote un tirage
 * l'emporte.
 */
export function catalogPriceLedgerPathsForPack(packId: string): string[] {
  const declared = providerModulesForPack(packId).flatMap(
    (mdl) => mdl.catalogPriceLedgers?.() ?? [],
  );
  return [...new Set([...colekaPriceLedgerPathsForPack(packId), ...declared])];
}

export function catalogueColekaPriceQuoteByPrintKey(
  packId: string,
): Map<string, ColekaCataloguePriceQuote> {
  const out = new Map<string, ColekaCataloguePriceQuote>();
  for (const file of catalogPriceLedgerPathsForPack(packId)) {
    const cents = colekaPriceCentsByPrintKey(readColekaPriceLedger(file));
    for (const [pk, priceCents] of cents) {
      if (!out.has(pk)) out.set(pk, { priceCents });
    }
  }
  return out;
}
