/**
 * Ce que les autres lignes Dragon Ball savent des noms de personnages : le champ
 * « personnage » de Masters et de Fusion World, et les cartes JCC nommées en
 * français et en japonais (孫悟空 → Son Goku).
 */
import { loadDbsCgRelations } from "@/providers/dragonball/dbscg/cardRelations";
import { loadDbsFwRelations } from "@/providers/dragonball/dbsfw/cardRelations";
import { DBS_JCC_PACK_ID } from "@/providers/dragonball/dbsjcc/pack";
import { CHARACTER_GROUP, type LocalizedText } from "@/types/cardRelations";

import {
  readCataloguePrints,
  type CataloguePrint,
} from "@/providers/shared/cardCatalogue/relationPrints";

export type DragonBallNames = {
  references: LocalizedText[];
  pairs: CataloguePrint["titles"][];
};

export function loadDragonBallNames(): DragonBallNames {
  return {
    references: [loadDbsFwRelations(), loadDbsCgRelations()].flatMap(
      (relations) =>
        (relations?.groups ?? [])
          .filter((group) => group.kind === CHARACTER_GROUP)
          .map((group) => group.label),
    ),
    pairs: readCataloguePrints(DBS_JCC_PACK_ID).map((print) => print.titles),
  };
}
