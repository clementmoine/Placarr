/**
 * CCG Trader — index des sets Dragon Ball Super Masters, source secondaire
 * de Bandai / dbscards. Apporte la date de sortie et le bloc de chaque set
 * (Bandai ne donne que le nom). Le code est entre crochets dans le nom
 * (« Galactic Battle [BT1] », « [DBS-SD01] »), écrit autrement que le
 * catalogue (`bt1`, `sd01`) : les deux passent par la même normalisation.
 */
import {
  codeByNormalizedKey,
  syncCcgtraderSetIndex,
} from "@/providers/shared/ccgtrader/setIndex";

import { DBS_CG_PACK_ID, listDbsCgPrintSets } from "../indexStore";
import ledger from "../curated/sources/ccgtrader.json";

export const DBS_CG_CCGTRADER_URL_TITLE = ledger.api.urlTitle;

/** `DBS-SD01`, `sd1`, `SD01` → `sd1` ; `EX01` → `ex1`. */
export function normalizeDbsCgSetCode(code: string): string {
  return code
    .trim()
    .toLowerCase()
    .replace(/^dbs-/, "")
    .replace(/^([a-z]+)0*(\d+)$/, "$1$2");
}

/** Étape de Sync : dates et blocs des sets Masters connus de CCG Trader. */
export async function syncDbsCgCcgtraderSets(opts?: {
  signal?: AbortSignal;
  offline?: boolean;
}) {
  const codeOf = codeByNormalizedKey(
    listDbsCgPrintSets().map((set) => set.id),
    normalizeDbsCgSetCode,
  );
  return syncCcgtraderSetIndex({
    packId: DBS_CG_PACK_ID,
    urlTitle: DBS_CG_CCGTRADER_URL_TITLE,
    codeOf: (set) => {
      const bracket = set.name.match(/\[([A-Za-z0-9-]+)\]\s*$/)?.[1];
      return bracket ? codeOf(bracket) : null;
    },
    signal: opts?.signal,
    offline: opts?.offline,
  });
}
