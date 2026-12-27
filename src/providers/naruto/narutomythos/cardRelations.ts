/**
 * Liens entre cartes Naruto Mythos (ADR-060).
 *
 * - **Même carte** : le numéro, commun aux deux éditions de Konoha Shidō et à
 *   ses promos. Un numéro repris sous un autre personnage (séries spéciales)
 *   reste une carte à part.
 * - **Personnage** : la part du titre avant le tiret (« Tenten — Weapon
 *   Specialist »). La source ne dit pas si la carte est un personnage : lien
 *   **déduit**, sur un nom déjà connu ou repris par plusieurs numéros.
 */
import {
  nameCards,
  nameKey,
  readCataloguePrints,
  readSourcePage,
  relatePrints,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { loadNarutoCarddassCharacterTitles } from "@/providers/naruto/narutocarddass/cardRelations";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import type { CardRelations } from "@/types/cardRelations";

import { NARUTO_MYTHOS_PACK_ID, NARUTO_MYTHOS_PROVIDER_ID } from "./pack";

/** « Tsunade — Fifth Hokage », « TSUNADE – Cinquième Hokage ». */
const nameOf = (title: string) => title.split(/\s+[—–]\s+/)[0]!.trim();
const namesOf = (titles: CataloguePrint["titles"]) =>
  Object.fromEntries(
    Object.entries(titles).map(([lang, title]) => [lang, nameOf(title)]),
  );
/** `ks1e2` et `ks1promo` reprennent les numéros de `ks1`. */
const numbering = (setCode: string) => setCode.replace(/(?:e\d+|promo)$/, "");

export type MythosRelationsInput = {
  prints: readonly CataloguePrint[];
  known: readonly CataloguePrint["titles"][];
  /** Liste complète de chaque numérotation (`ks1`, `ss2`). */
  pages: Readonly<Record<string, SourcePage | null>>;
};

export function buildMythosRelations({
  prints,
  known,
  pages,
}: MythosRelationsInput): CardRelations {
  const ordered = [...prints].sort(
    (a, b) =>
      Number(Boolean(a.grouping)) - Number(Boolean(b.grouping)) ||
      a.printKey.localeCompare(b.printKey),
  );
  const cardOf = nameCards(
    ordered,
    (print) => `${numbering(print.setCode)}-${print.number}`,
    nameOf,
  );
  const numbers = new Map<string, Set<string>>();
  for (const { titles, setCode, number } of prints) {
    const title = titles.en ?? titles.fr;
    // Une mission ou un objet n'a pas de sous-titre.
    if (!title || nameOf(title) === title.trim()) continue;
    const key = nameKey(nameOf(title));
    const seen = numbers.get(key) ?? new Set<string>();
    numbers.set(key, seen.add(`${numbering(setCode)}-${number}`));
  }
  const former = createNarutoCharacters(known);
  // « Naruto » seul est déjà Naruto Uzumaki : ce n'est pas un nom de plus.
  const recurring = prints
    .map((print) => namesOf(print.titles))
    .filter(
      (names) =>
        (numbers.get(nameKey(names.en ?? names.fr))?.size ?? 0) > 1 &&
        !former.loosely(names).length,
    );
  const characters = createNarutoCharacters([...known, ...recurring]);
  return relatePrints({
    provider: NARUTO_MYTHOS_PROVIDER_ID,
    prints: ordered,
    describe: (print) => {
      const page = pages[numbering(print.setCode)];
      return page
        ? {
            page,
            card: cardOf(print),
            characters: characters.loosely(namesOf(print.titles)),
          }
        : null;
    },
  });
}

export function loadMythosRelations(): CardRelations | null {
  const prints = readCataloguePrints(NARUTO_MYTHOS_PACK_ID);
  const page = (file: string) => readSourcePage(NARUTO_MYTHOS_PACK_ID, file);
  const ks1 = page("lorenzone-ks1-checklist.json");
  const ss2 = page("lorenzone-ss2-checklist.json");
  if (!prints.length || !ks1 || !ss2) return null;
  return buildMythosRelations({
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    pages: { ks1, ss2 },
  });
}
