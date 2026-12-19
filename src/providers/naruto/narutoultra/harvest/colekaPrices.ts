/**
 * Coleka deals prices for Naruto Ultra Challenge (`_r18770`).
 */
import { type ColekaDealsRubriqueTarget } from "@/providers/shared/coleka/dealsHarvest";
import type { ProviderColekaPrices } from "@/types/providerModule";
import { packColekaPricesPath } from "@/lib/packPaths";

import { COLEKA_ULTRA_CARD_COUNT, parseColekaUltraRef } from "../parse/coleka";
import { NARUTO_ULTRA_PACK_ID } from "../pack";
import { ultraChallengePrintKey } from "../printKey";

const RUBRIQUE_ID = "18770";

export function colekaUltraPriceLedgerPath(): string {
  return packColekaPricesPath(NARUTO_ULTRA_PACK_ID);
}

function ultraTargets(): ColekaDealsRubriqueTarget[] {
  return [
    {
      rubriqueId: RUBRIQUE_ID,
      label: "Ultra Challenge",
      listedCount: COLEKA_ULTRA_CARD_COUNT,
      resolvePrintKey: (deal) => {
        const parsed = parseColekaUltraRef(deal.refItem ?? "");
        if (!parsed) return null;
        return ultraChallengePrintKey(parsed.number);
      },
      resolvePrinted: (deal) =>
        parseColekaUltraRef(deal.refItem ?? "")?.printed ?? null,
    },
  ];
}

/** Prix Coleka du pack, récoltés par la Sync commune (ADR-056). */
export const colekaUltraPrices: ProviderColekaPrices = {
  ledgerPack: NARUTO_ULTRA_PACK_ID,
  ledgerPath: colekaUltraPriceLedgerPath,
  targets: ultraTargets,
};
