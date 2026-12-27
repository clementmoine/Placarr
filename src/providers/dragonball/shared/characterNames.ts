/**
 * Un personnage Dragon Ball sous ses noms imprimés (ADR-060), pour les lignes
 * dont la source ne dit pas quelle carte est un personnage : JCC, Lamincards,
 * Heroes.
 *
 * Masters et Fusion World rangent leurs personnages dans un champ à part : ces
 * noms-là font référence. Une carte JCC porte en plus son nom français et
 * japonais, ce qui apprend 亀仙人 → « Tortue géniale ».
 */
import type { LocalizedText } from "@/types/cardRelations";

import {
  nameKey,
  type RelatedCharacter,
} from "@/providers/shared/cardCatalogue/relationPrints";

type Titles = Readonly<Record<string, string>>;

/** « Goku (singe géant) », « 孫悟空：少年期 » : la forme suit le nom. */
const plainName = (name: string) => name.split(/\s*[：:(（]/)[0]!.trim();
const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** « C-18 », « 18号 », « 人造人間１８号 ». */
const ANDROID = [/^c-?(\d+)$/, /^(?:人造人間)?(\d+)号$/, /^android-(\d+)$/];
/** « Goku » et « Son Goku » : le nom de famille tombe dans les versions FR. */
export function dragonBallNameKey(name: string): string {
  const key = nameKey(plainName(name)).replace(/^son-(?=go)/, "");
  const android = ANDROID.map((shape) => shape.exec(key)?.[1]).find(Boolean);
  return android ? `android-${android}` : key;
}

export function createDragonBallCharacters({
  references,
  pairs = [],
}: {
  /** Noms de personnages attestés, toutes langues. */
  references: Iterable<LocalizedText>;
  /** Cartes nommées en deux langues, dont une nomme peut-être un personnage. */
  pairs?: Iterable<Titles>;
}) {
  const people = new Map<string, { key: string; label: LocalizedText }>();
  const add = (names: Titles) => {
    const entries = Object.entries(names).filter(([, name]) => name);
    const found = entries
      .map(([, name]) => people.get(dragonBallNameKey(name)))
      .find(Boolean);
    const label = Object.fromEntries(
      entries.map(([lang, name]) => [lang, plainName(name)]),
    );
    const person = found ?? { key: dragonBallNameKey(entries[0]![1]), label };
    person.label = { ...label, ...person.label };
    for (const [, name] of entries) {
      const key = dragonBallNameKey(name);
      if (key && !people.has(key)) people.set(key, person);
    }
  };
  for (const label of references) {
    const names = Object.entries(label).flatMap(([lang, name]) =>
      name ? [[lang, name]] : [],
    );
    if (names.length) add(Object.fromEntries(names) as Titles);
  }

  // Une paire enseigne le nom inconnu quand l'autre est déjà un personnage, et
  // si toutes les cartes qui portent ce nom désignent le même.
  const learned = new Map<string, Map<string, Titles>>();
  for (const { fr, ja } of pairs) {
    if (!fr || !ja || !JAPANESE.test(ja)) continue;
    for (const [name, other] of [
      [fr, ja],
      [ja, fr],
    ] as const) {
      const person = people.get(dragonBallNameKey(other));
      const key = dragonBallNameKey(name);
      if (!person || people.has(key)) continue;
      const seen = learned.get(key) ?? new Map<string, Titles>();
      learned.set(key, seen.set(person.key, { fr, ja }));
    }
  }
  for (const found of learned.values()) {
    if (found.size === 1) add([...found.values()][0]!);
  }

  return {
    /** Personnages nommés ; toujours « déduit » : la source ne le dit pas. */
    of(titles: Titles): RelatedCharacter[] {
      for (const name of Object.values(titles)) {
        const whole = people.get(dragonBallNameKey(name));
        const parts = whole
          ? [whole]
          : name
              .split(/\s*(?:[&＆/]|\bet\b)\s*/)
              .map((part) => people.get(dragonBallNameKey(part)));
        // Un nom inconnu dans le lot : sans doute une phrase, pas un duo.
        if (!parts.length || !parts.every((part) => part !== undefined)) {
          continue;
        }
        return [...new Set(parts)].map((part) => ({
          ...part,
          basis: "deduced" as const,
          confidence: 0.85,
        }));
      }
      return [];
    },
  };
}
