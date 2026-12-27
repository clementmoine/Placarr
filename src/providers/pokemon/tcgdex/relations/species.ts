/**
 * Pokémon représentés par une carte, d'après le numéro de Pokédex de TCGdex.
 *
 * Deux défauts de la source sont corrigés sans rien inventer : un numéro que
 * toutes les autres cartes du même nom contredisent est écarté, et une fiche
 * sans numéro le reçoit de son nom, en lien déduit.
 */
import type { CardFactLanguage, TcgdexCardFact } from "../cardFacts";

/** Un nom isolé qui contredit trois autres fiches est une erreur de saisie. */
const MAJORITY = 3;

export type Species = {
  dexIds: number[];
  /** `false` : retrouvé par le nom, la fiche ne le dit pas. */
  attested: boolean;
};

/** `Charizard-EX` et `Charizard EX` : la même carte, écrite de deux façons. */
export const nameKey = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[\s\-‐]+/g, " ")
    .trim();

const dexKey = (dexIds: readonly number[]) =>
  [...dexIds].sort((a, b) => a - b).join();

/** Du plus long au plus court, sans compter deux fois les mêmes lettres. */
function speciesNamedIn(
  name: string,
  known: readonly (readonly [string, number])[],
): number[] {
  let rest = ` ${nameKey(name)} `;
  const found: number[] = [];
  for (const [species, dexId] of known) {
    const at = rest.indexOf(species);
    if (at < 0) continue;
    const spaced = /^[\p{Script=Latin}]/u.test(species);
    const whole =
      !/\p{L}/u.test(rest[at - 1]!) &&
      !/\p{L}/u.test(rest[at + species.length]!);
    if (spaced && !whole) continue;
    rest = `${rest.slice(0, at)} | ${rest.slice(at + species.length)}`;
    found.push(dexId);
  }
  return found;
}

export function createSpeciesIndex(
  facts: Readonly<Partial<Record<CardFactLanguage, readonly TcgdexCardFact[]>>>,
) {
  const byName = new Map<string, Map<string, number>>();
  const namesOf = new Map<string, Map<string, number>>();
  for (const [lang, cards] of Object.entries(facts)) {
    for (const { name, dexId } of cards ?? []) {
      if (!dexId?.length) continue;
      const key = `${lang}|${nameKey(name)}`;
      const votes = byName.get(key) ?? new Map<string, number>();
      votes.set(dexKey(dexId), (votes.get(dexKey(dexId)) ?? 0) + 1);
      byName.set(key, votes);
    }
  }
  /** Le numéro que portent les cartes de ce nom ; `null` si elles divergent. */
  const byExactName = (lang: string, name: string): number[] | null => {
    const [first, second] = [
      ...(byName.get(`${lang}|${nameKey(name)}`) ?? []),
    ].sort((a, b) => b[1] - a[1]);
    if (!first || (second && first[1] < second[1] * MAJORITY)) return null;
    return first[0].split(",").map(Number);
  };

  for (const [lang, cards] of Object.entries(facts)) {
    for (const { name, dexId } of cards ?? []) {
      if (dexId?.length !== 1) continue;
      if (byExactName(lang, name)?.join() !== String(dexId[0])) continue;
      const names = namesOf.get(`${lang}|${dexId[0]}`) ?? new Map();
      names.set(name, (names.get(name) ?? 0) + 1);
      namesOf.set(`${lang}|${dexId[0]}`, names);
    }
  }
  /** Nom d'espèce : celui que les autres noms de ses cartes contiennent. */
  const labels = new Map<string, string>();
  for (const [key, names] of namesOf) {
    const all = [...names.keys()];
    const holders = (name: string) =>
      all.filter((other) => nameKey(other).includes(nameKey(name))).length;
    const [best] = all.sort(
      (a, b) =>
        holders(b) - holders(a) ||
        names.get(b)! - names.get(a)! ||
        a.length - b.length,
    );
    labels.set(key, best!);
  }
  const label = (lang: string, dexId: number) =>
    labels.get(`${lang}|${dexId}`) ?? null;

  const speciesNames = new Map<string, (readonly [string, number])[]>();
  for (const [key, name] of labels) {
    const [lang, dexId] = key.split("|") as [string, string];
    const list = speciesNames.get(lang) ?? [];
    list.push([nameKey(name), Number(dexId)]);
    speciesNames.set(lang, list);
  }
  for (const list of speciesNames.values()) {
    list.sort((a, b) => b[0].length - a[0].length);
  }

  const byLooseName = (lang: string, name: string): number[] =>
    byExactName(lang, name) ??
    speciesNamedIn(name, speciesNames.get(lang) ?? []);

  return {
    label,
    byExactName,
    of(lang: string, name: string, dexId?: readonly number[]): Species | null {
      const agreed = byExactName(lang, name);
      if (dexId?.length && (!agreed || dexKey(agreed) === dexKey(dexId))) {
        return { dexIds: [...dexId], attested: true };
      }
      const dexIds = byLooseName(lang, name);
      return dexIds.length ? { dexIds, attested: false } : null;
    },
  };
}

export type SpeciesIndex = ReturnType<typeof createSpeciesIndex>;
