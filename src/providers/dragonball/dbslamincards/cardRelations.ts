/**
 * Liens entre Lamincards Dragon Ball, Edibas 2006-2008 (ADR-060).
 *
 * - **Même carte** : série et numéro ; Silver, Gold et « metalsil » sont des
 *   finitions.
 * - **Personnage** : **déduit**, quand le nom est celui d'un personnage de
 *   Masters, de Fusion World ou du JCC français.
 */
import { decodeHtmlLine } from "@/lib/text/html";
import { createDragonBallCharacters } from "@/providers/dragonball/shared/characterNames";
import {
  loadDragonBallNames,
  type DragonBallNames,
} from "@/providers/dragonball/shared/characterReferences";
import {
  nameCards,
  readCataloguePrints,
  readSourceLedger,
  relatePrints,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import type { CardRelations } from "@/types/cardRelations";

import { DBS_LAMINCARDS_PACK_ID, DBS_LAMINCARDS_PROVIDER_ID } from "./pack";

type Catalogue = {
  origin?: string;
  observed?: string;
  series?: { setCode?: string; listingPath?: string }[];
};

export function buildLamincardsRelations({
  prints,
  names,
  pages,
}: {
  prints: readonly CataloguePrint[];
  names: DragonBallNames;
  pages: ReadonlyMap<string, SourcePage>;
}): CardRelations {
  const characters = createDragonBallCharacters(names);
  const named = prints.map((print) => ({
    ...print,
    titles: Object.fromEntries(
      Object.entries(print.titles).map(([lang, title]) => [
        lang,
        decodeHtmlLine(title),
      ]),
    ),
  }));
  const cardOf = nameCards(
    named,
    (print) => `${print.setCode}-${print.number}`,
  );
  return relatePrints({
    provider: DBS_LAMINCARDS_PROVIDER_ID,
    prints: named,
    describe: (print) => {
      const page = pages.get(print.setCode);
      return page
        ? {
            page: print.sourceUrl ? { ...page, url: print.sourceUrl } : page,
            card: cardOf(print),
            characters: characters.of(print.titles),
          }
        : null;
    },
  });
}

export function loadLamincardsRelations(): CardRelations | null {
  const prints = readCataloguePrints(DBS_LAMINCARDS_PACK_ID);
  const { origin, observed, series } =
    readSourceLedger<Catalogue>(
      DBS_LAMINCARDS_PACK_ID,
      "dragonball-center.json",
    ) ?? {};
  const names = loadDragonBallNames();
  if (!prints.length || !origin || !observed || !names.references.length)
    return null;
  return buildLamincardsRelations({
    prints,
    names,
    pages: new Map(
      (series ?? []).flatMap(({ setCode, listingPath }) =>
        setCode && listingPath
          ? [
              [
                setCode,
                {
                  url: `${origin}${listingPath}`,
                  observed: new Date(observed).toISOString(),
                },
              ] as const,
            ]
          : [],
      ),
    ),
  });
}
