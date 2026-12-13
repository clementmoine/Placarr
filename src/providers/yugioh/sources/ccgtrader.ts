/**
 * CCG Trader — index des sets Yu-Gi-Oh! TCG, source secondaire.
 * Ses sets n'ont pas de code : rapprochés par le nom anglais de Fullset.fr,
 * qui donne la référence imprimée (`LOB`).
 */
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { titleComparisonKey } from "@/lib/text/fold";
import { getLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { syncCcgtraderSetIndex } from "@/providers/shared/ccgtrader/setIndex";
import { fullsetSetsLedgerReadPath } from "@/providers/shared/fullset/harvestSets";
import {
  normalizeFullsetSetRef,
  type FullsetSetsLedger,
} from "@/providers/shared/fullset/parseSets";

import { YUGIOH_PACK_ID } from "../pack";
import ledger from "../curated/sources/ccgtrader.json";

export const YUGIOH_CCGTRADER_URL_TITLE = ledger.api.urlTitle;

/** Étape de Sync, après Fullset.fr : dates des sets Yu-Gi-Oh!. */
export async function syncYugiohCcgtraderSets(opts?: {
  signal?: AbortSignal;
  offline?: boolean;
}) {
  const localCodes = new Set(
    getLocalPrintsIndex(YUGIOH_PACK_ID)
      .listSets()
      .map((set) => set.id.toLowerCase()),
  );
  const fullset = readJsonFileIfExists<FullsetSetsLedger>(
    fullsetSetsLedgerReadPath(YUGIOH_PACK_ID),
  );
  const codeByName = new Map<string, string>();
  for (const row of fullset?.sets ?? []) {
    const ref = normalizeFullsetSetRef(row.ref)?.toLowerCase();
    if (ref && localCodes.has(ref) && row.nameEn) {
      codeByName.set(titleComparisonKey(row.nameEn), ref);
    }
  }
  return syncCcgtraderSetIndex({
    packId: YUGIOH_PACK_ID,
    urlTitle: YUGIOH_CCGTRADER_URL_TITLE,
    codeOf: (set) => codeByName.get(titleComparisonKey(set.name)) ?? null,
    signal: opts?.signal,
    offline: opts?.offline,
  });
}
