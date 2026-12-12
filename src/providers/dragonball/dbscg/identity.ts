import {
  bandaiPrintKey,
  formatBandaiCollectorNumber,
  parseBandaiCollectorNumber,
} from "@/providers/dragonball/shared/dbs/bandaiCollector";

/** PrintKey game slug — Masters (the original DBS Card Game), not Fusion World. */
export const DBS_CG_GAME = "dbscg";

export const parseDbsCollectorNumber = parseBandaiCollectorNumber;

export function dbsPrintKey(
  raw: string | null | undefined,
  game = DBS_CG_GAME,
): string | null {
  return bandaiPrintKey(game, raw);
}

/**
 * How a collector reads the number off the card: `BT1-001`, `BT1-011_SPR`.
 */
export const formatDbsCollectorNumber = formatBandaiCollectorNumber;

export function formatDbsReference(
  set: string,
  number: string,
  grouping?: string | null,
): string {
  return formatBandaiCollectorNumber(set, number, grouping);
}
