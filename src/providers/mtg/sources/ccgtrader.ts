/**
 * CCG Trader — index des sets Magic, source secondaire de Scryfall.
 * Ses `url_title` sont les codes Scryfall (`aecl`) : rapprochement direct.
 */
import { getLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  codeByNormalizedKey,
  syncCcgtraderSetIndex,
} from "@/providers/shared/ccgtrader/setIndex";

import { MTG_PACK_ID } from "../pack";
import ledger from "../curated/sources/ccgtrader.json";

export const MTG_CCGTRADER_URL_TITLE = ledger.api.urlTitle;

/** Étape de Sync : noms et dates des sets Magic connus de CCG Trader. */
export async function syncMtgCcgtraderSets(opts?: {
  signal?: AbortSignal;
  offline?: boolean;
}) {
  const localCodes = getLocalPrintsIndex(MTG_PACK_ID)
    .listSets()
    .map((set) => set.id);
  const codeOf = codeByNormalizedKey(localCodes, (code) => code.toLowerCase());
  return syncCcgtraderSetIndex({
    packId: MTG_PACK_ID,
    urlTitle: MTG_CCGTRADER_URL_TITLE,
    codeOf: (set) => codeOf(set.urlTitle),
    signal: opts?.signal,
    offline: opts?.offline,
  });
}
