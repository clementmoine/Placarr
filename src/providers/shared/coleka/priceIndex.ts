/**
 * Pack du catalogue → registres de prix Coleka déclarés par ses modules
 * (`ProviderModule.colekaPrices`, ADR-056), écrits par la Sync sous `data/`.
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

export function catalogueColekaPriceQuoteByPrintKey(
  packId: string,
): Map<string, ColekaCataloguePriceQuote> {
  const out = new Map<string, ColekaCataloguePriceQuote>();
  for (const file of colekaPriceLedgerPathsForPack(packId)) {
    const cents = colekaPriceCentsByPrintKey(readColekaPriceLedger(file));
    for (const [pk, priceCents] of cents) {
      if (!out.has(pk)) out.set(pk, { priceCents });
    }
  }
  return out;
}
