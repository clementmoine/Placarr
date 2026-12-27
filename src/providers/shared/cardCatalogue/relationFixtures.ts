/** Outils des tests `cardRelations` : tirage minimal et lecture des groupes. */
import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";
import type { CardRelations } from "@/types/cardRelations";

import type { CataloguePrint } from "./relationPrints";

export function createPrintFixture(
  printKey: string,
  titles: CataloguePrint["titles"],
  over: Partial<CataloguePrint> = {},
): CataloguePrint {
  const [setCode = "", number = "", grouping] = printKey
    .split(":")[1]!
    .split("-");
  return {
    printKey,
    setCode,
    number,
    grouping: grouping ?? null,
    cardType: null,
    category: null,
    sourceUrl: null,
    titles,
    ...over,
  };
}

/** Vérifie le contrat, puis rend `clé (preuve)` des groupes d'un tirage. */
export function groupsOf(
  relations: CardRelations,
  kind: string,
  print: string,
): string[] {
  assertCardRelations(relations);
  return relations.groups
    .filter((group) => group.kind === kind && group.prints.includes(print))
    .map((group) => `${group.key} (${group.proof.basis})`);
}
