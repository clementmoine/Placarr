/**
 * Coleka deals prices for Naruto Ninja Ranks (`_r25928`).
 */
import { type ColekaDealsRubriqueTarget } from "@/providers/shared/coleka/dealsHarvest";
import type { ProviderColekaPrices } from "@/types/providerModule";
import { packColekaPricesPath } from "@/lib/packPaths";

import { parseColekaPrintedRef } from "../parse/catalogues";
import { NARUTO_RANKS_PACK_ID } from "../pack";
import { ninjaRanksPrintKey } from "../printKey";

const RUBRIQUE_ID = "25928";

export function colekaRanksPriceLedgerPath(): string {
  return packColekaPricesPath(NARUTO_RANKS_PACK_ID);
}

function ranksTargets(): ColekaDealsRubriqueTarget[] {
  return [
    {
      rubriqueId: RUBRIQUE_ID,
      label: "Ninja Ranks",
      listedCount: 102,
      resolvePrintKey: (deal) => {
        const parsed = parseColekaPrintedRef(deal.refItem ?? "");
        if (!parsed) return null;
        return ninjaRanksPrintKey(parsed.setCode, parsed.number);
      },
      resolvePrinted: (deal) =>
        parseColekaPrintedRef(deal.refItem ?? "")?.printed ?? null,
    },
  ];
}

/** Prix Coleka du pack, récoltés par la Sync commune (ADR-056). */
export const colekaRanksPrices: ProviderColekaPrices = {
  ledgerPack: NARUTO_RANKS_PACK_ID,
  ledgerPath: colekaRanksPriceLedgerPath,
  targets: ranksTargets,
};
