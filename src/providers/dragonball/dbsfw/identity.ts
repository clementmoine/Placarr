import {
  bandaiPrintKey,
  formatBandaiCollectorNumber,
  normalizeBandaiParallel,
  parseBandaiCollectorNumber,
} from "@/providers/dragonball/shared/dbs/bandaiCollector";

export const DBS_FW_GAME = "dbsfw";

export const parseDbsFwCollectorNumber = parseBandaiCollectorNumber;

/** Bandai `p=_p1` / filename `_p1` — strip the leading underscore. */
export const normalizeDbsFwParallel = normalizeBandaiParallel;

export function dbsFwPrintKey(
  raw: string | null | undefined,
  extraGrouping?: string | null,
): string | null {
  return bandaiPrintKey(DBS_FW_GAME, raw, extraGrouping);
}

export const formatDbsFwCollectorNumber = formatBandaiCollectorNumber;

export function formatDbsFwReference(
  set: string,
  number: string,
  grouping?: string | null,
): string {
  return formatBandaiCollectorNumber(set, number, grouping);
}
