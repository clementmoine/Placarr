/**
 * Coleka deals prices for Bleach Serie 1 (`_r37171`).
 */
import { type ColekaDealsRubriqueTarget } from "@/providers/shared/coleka/dealsHarvest";
import type { ProviderColekaPrices } from "@/types/providerModule";
import { normalizeColekaRefItem } from "@/providers/shared/coleka/deals";
import { packColekaPricesPath } from "@/lib/packPaths";

import { readColekaBleachLedger } from "./coleka";
import { BLEACH_SCB_PACK_ID } from "../pack";
import { bleachScbPrintKey, parseBleachScbPrinted } from "../printKey";

const RUBRIQUE_ID = "37171";

export function colekaBleachPriceLedgerPath(): string {
  return packColekaPricesPath(BLEACH_SCB_PACK_ID);
}

function bleachTargets(): ColekaDealsRubriqueTarget[] {
  const listed = readColekaBleachLedger()?.listedCount ?? 71;
  return [
    {
      rubriqueId: RUBRIQUE_ID,
      label: "Bleach Serie 1 FR",
      listedCount: listed,
      resolvePrintKey: (deal) => {
        const compact = normalizeColekaRefItem(deal.refItem);
        if (!compact) return null;
        const parsed = parseBleachScbPrinted(compact);
        if (!parsed) return null;
        return bleachScbPrintKey(parsed.set, parsed.number);
      },
      resolvePrinted: (deal) => {
        const compact = normalizeColekaRefItem(deal.refItem);
        if (!compact) return null;
        return parseBleachScbPrinted(compact)?.printed ?? compact;
      },
    },
  ];
}

/** Prix Coleka du pack, récoltés par la Sync commune (ADR-056). */
export const colekaBleachPrices: ProviderColekaPrices = {
  ledgerPack: BLEACH_SCB_PACK_ID,
  ledgerPath: colekaBleachPriceLedgerPath,
  targets: bleachTargets,
};
