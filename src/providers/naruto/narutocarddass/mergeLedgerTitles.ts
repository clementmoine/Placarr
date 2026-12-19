import {
  canonicalizeNarutoPrintKey,
  cardTypeFromCollectorNumber,
  createNarutoLedgerPrintTargets,
  narutoDiskCardId,
  parseNarutoCollector,
  reconcileNarutoFrChecklistSet,
} from "./identity";
import type { NarutoPrintRow, NarutoTitleRow } from "./indexStore";

export type NarutoLedgerTitleInput = {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
};

export function narutoLedgerTitleKey(printKey: string, lang: string): string {
  return `${canonicalizeNarutoPrintKey(printKey)}\0${lang.toLowerCase()}`;
}

export function mergeNarutoLedgerTitles(
  input: NarutoLedgerTitleInput,
  rows: Iterable<{
    number: string;
    setCode: string;
    name: string;
    rarity?: string | null;
  }>,
  lang: string,
  {
    includeGrouping = false,
    reconcilePrintSet = false,
  }: {
    includeGrouping?: boolean;
    /**
     * Range une impression nouvelle dans le set réconcilié du numéro (celui
     * de sa clé), pas dans celui annoncé par la liste.
     */
    reconcilePrintSet?: boolean;
  } = {},
) {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const targets = createNarutoLedgerPrintTargets(prints);
  const titleKeys = new Set(
    titles.map((title) => narutoLedgerTitleKey(title.printKey, title.lang)),
  );
  const addedPrints: string[] = [];
  const titled: string[] = [];

  for (const row of rows) {
    const target = targets.resolve(row.number, row.setCode);
    if (!target) continue;
    const { printKey } = target;
    if (!target.exists) {
      const number = narutoDiskCardId(row.number) ?? row.number;
      const parsed = parseNarutoCollector(row.number);
      const print = {
        printKey,
        setCode: reconcilePrintSet
          ? reconcileNarutoFrChecklistSet(row.number, row.setCode)
          : row.setCode,
        number,
        cardType: cardTypeFromCollectorNumber(number),
        family: parsed?.family ?? null,
        ...(includeGrouping ? { grouping: parsed?.grouping ?? null } : {}),
      };
      prints.push(print);
      targets.add(print);
      addedPrints.push(printKey);
    }
    const key = `${printKey}\0${lang}`;
    if (titleKeys.has(key)) continue;
    const name = row.name.trim();
    if (!name) continue;
    titles.push({
      printKey,
      lang,
      fullName: name,
      ...(row.rarity !== undefined ? { rarity: row.rarity } : {}),
    });
    titleKeys.add(key);
    titled.push(printKey);
  }

  prints.sort((a, b) => a.printKey.localeCompare(b.printKey));
  addedPrints.sort((a, b) => a.localeCompare(b));
  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, addedPrints, titled };
}
