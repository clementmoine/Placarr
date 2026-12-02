import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { type DbsjccPrintCandidate } from "@/providers/dragonball/dbsjcc/harvest/chitoroshop";

export function candidatesForNumber(
  index: LocalPrintsIndex,
  number: string,
): DbsjccPrintCandidate[] {
  const rows = index
    .searchRows(number, { language: "fr", limit: 40 })
    .filter((row) => row.number === number);
  const byKey = new Map<string, DbsjccPrintCandidate>();
  for (const row of rows) {
    if (byKey.has(row.printKey)) continue;
    byKey.set(row.printKey, {
      printKey: row.printKey,
      setCode: row.setCode,
      number: row.number,
      grouping: row.grouping ?? null,
    });
  }
  return [...byKey.values()];
}
