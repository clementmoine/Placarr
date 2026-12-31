import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { type DbsjccPrintCandidate } from "@/providers/dragonball/dbsjcc/harvest/chitoroshop";

import { splitDbsjccNumber } from "../printKey";

/**
 * Tirages portant ce numéro imprimé, lettre d'illustration comprise : `D-12`
 * trouve `d0012a` et `d0012b`. Sans elles, l'appelant croirait la carte absente
 * et en créerait un doublon.
 */
export function candidatesForNumber(
  index: LocalPrintsIndex,
  number: string,
): DbsjccPrintCandidate[] {
  const want = splitDbsjccNumber(number)?.base;
  const rows = index
    .searchRows(number, { language: "fr", limit: 80 })
    .filter((row) =>
      want
        ? splitDbsjccNumber(row.number)?.base === want
        : row.number === number,
    );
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
