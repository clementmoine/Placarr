/**
 * Un personnage Naruto sous ses noms imprimés, pour les liens entre cartes
 * (ADR-060).
 *
 * Une même carte Carddass porte son nom japonais, français et italien, une
 * carte CCG son nom français et anglais : ces fiches jumelles traduisent
 * うちはサスケ → Sasuke Uchiwa → Sasuke Uchiha. La clé est le nom anglais quand
 * il existe, sinon le nom lu.
 */
import { nameKey } from "@/providers/shared/cardCatalogue/relationPrints";
import { createGlossary } from "@/providers/shared/cardCatalogue/relationGroups";
import { editDistance } from "@/lib/text/editDistance";
import type { LocalizedText, RelationBasis } from "@/types/cardRelations";

type Titles = Readonly<Record<string, string>>;

export type NarutoCharacter = {
  key: string;
  label: LocalizedText;
  basis: RelationBasis;
  confidence: number;
};

const LANGS = ["en", "fr", "ja", "it"] as const;
/** « Naruto Uzumaki & Rock Lee », « Sakura Haruno / Ino Yamanaka ». */
const SEVERAL = /\s*(?:[&＆+＋]|\/|\band\b)\s*/i;
/** « Kiba Inuzuka (Enfant) » : la forme suit le nom. */
const FORM = /^(.+?)\s*[(（].+[)）]$/;
/** Le surnom que Bandai colle à Gaara, selon la langue. */
const EPITHET = [/^(.+?) (?:of the|del) desert\b/i, /^砂[瀑漠縛]の(.+)$/];

/**
 * Transcriptions qu'aucune carte bilingue ne donne. Le rapprochement est le
 * nôtre : ces liens restent « déduits ».
 */
const SAME_PERSON: Record<string, string> = {
  "inner-sakura": "Sakura Haruno",
  gai: "Might Guy",
  guy: "Might Guy",
  "gai-maito": "Might Guy",
  "maito-gai": "Might Guy",
  綱手: "Tsunade",
  綱手姫: "Tsunade",
  デイダラ: "Deidara",
  サソリ: "Sasori",
  // Coquilles et ordres de nom relevés sur les cartes (2026-12-26).
  "hinata-huyga": "Hinata Hyuga",
  "anko-mitarash": "Anko Mitarashi",
  "izumo-kozuki": "Izumo Kamizuki",
  "ino-nakayama": "Ino Yamanaka",
  "yuhi-kurenai": "Kurenai Yuhi",
  "gemma-shiranu": "Genma Shiranui",
  "konoha-maru": "Konohamaru",
  iruka: "Iruka Umino",
  イルカ: "Iruka Umino",
  うみのイルカ: "Iruka Umino",
  // Un même titre écrit de plusieurs façons ; il ne dit pas qui le porte.
  "the-1st-hokage": "The First Hokage",
  "hokage-le-1er": "The First Hokage",
  "the-2nd-hokage": "The Second Hokage",
  "hokage-le-2e": "The Second Hokage",
  "the-3rd-hokage": "The Third Hokage",
  "third-hokage": "The Third Hokage",
  "hokage-le-3e": "The Third Hokage",
  "the-4th-hokage": "The Fourth Hokage",
  "fourth-hokage": "The Fourth Hokage",
  "hokage-le-4e": "The Fourth Hokage",
  "the-5th-hokage": "The Fifth Hokage",
  "hokage-le-5eme": "The Fifth Hokage",
};
const withoutEpithet = (name: string) =>
  EPITHET.map((shape) => shape.exec(name)?.[1]).find(Boolean) ?? null;
const baseName = (name: string) =>
  withoutEpithet(name) ?? SAME_PERSON[nameKey(name)] ?? null;
const strip = (name: string) => baseName(name) ?? name;
/**
 * Deux transcriptions du même nom (« Uchiwa » / « Uchiha »). La série 24 porte
 * sous un même numéro des noms français et anglais sans rapport (relevé du
 * 2026-12-26) : ces fiches-là ne traduisent rien.
 */
const alike = (a: string, b: string) => {
  const [left, right] = [nameKey(a), nameKey(b)];
  return editDistance(left, right) <= Math.max(left.length, right.length) / 3;
};

const isSingle = (name: string) => !SEVERAL.test(name) && !FORM.test(name);

/** `cards` : les noms de cartes que leur source range parmi les personnages. */
export function createNarutoCharacters(cards: Iterable<Titles>) {
  const toEnglish: Record<string, ReturnType<typeof createGlossary>> = {
    fr: createGlossary(),
    ja: createGlossary(),
    it: createGlossary(),
  };
  const jaToFr = createGlossary();
  const itToFr = createGlossary();
  const rows = [...cards];
  for (const titles of rows) {
    const { en, fr, ja, it } = titles;
    for (const [lang, glossary] of Object.entries(toEnglish)) {
      const name = titles[lang];
      if (!en || !name || !isSingle(en) || !isSingle(name)) continue;
      if (lang === "ja" || alike(strip(en), strip(name))) {
        glossary.add([nameKey(strip(name))], [en]);
      }
    }
    if (fr && ja && isSingle(fr) && isSingle(ja))
      jaToFr.add([nameKey(strip(ja))], [fr]);
    if (fr && it && isSingle(fr) && isSingle(it))
      itToFr.add([nameKey(strip(it))], [fr]);
  }
  /** Nom anglais de ce nom, sinon français, sinon lui-même. */
  const canonical = (name: string, lang: string): string => {
    if (lang === "en") return name;
    const direct = toEnglish[lang]?.get(nameKey(name));
    if (direct) return direct;
    const french = (lang === "ja" ? jaToFr : itToFr).get(nameKey(name));
    if (lang === "fr" || !french) return name;
    return toEnglish.fr!.get(nameKey(french)) ?? french;
  };
  const keyOf = (name: string, lang: string) =>
    nameKey(strip(canonical(strip(name), lang)));

  const labels = new Map<string, Record<string, string>>();
  for (const titles of rows) {
    for (const lang of LANGS) {
      const name = titles[lang];
      if (!name || !isSingle(name)) continue;
      const label = labels.get(keyOf(name, lang)) ?? {};
      const plain = withoutEpithet(name) ?? name;
      // « ROCK LEE » s'efface devant « Rock Lee ».
      const shouts = (text: string) =>
        text === text.toUpperCase() && text !== text.toLowerCase();
      if (!label[lang] || (shouts(label[lang]) && !shouts(plain))) {
        label[lang] = plain;
      }
      labels.set(keyOf(name, lang), label);
    }
  }
  labels.delete("");

  const known = (
    name: string,
    lang: string,
    basis: RelationBasis,
    confidence: number,
  ): NarutoCharacter[] => {
    const key = keyOf(name, lang);
    const label = labels.get(key);
    return label ? [{ key, label, basis, confidence }] : [];
  };

  /** Prénom ou nom → clés des personnages qui le portent. */
  let words: Map<string, string[]> | null = null;
  const byWord = () => {
    if (words) return words;
    words = new Map();
    for (const [key, label] of labels) {
      if (!label.en && !label.fr) continue;
      const pieces = key.split("-");
      if (pieces.length !== 2) continue;
      for (const piece of pieces) {
        words.set(piece, [...(words.get(piece) ?? []), key]);
      }
    }
    return words;
  };
  /** Noms de famille : portés en second par au moins deux personnages. */
  const families = () =>
    new Set(
      [...byWord()]
        .filter(
          ([word, keys]) =>
            keys.filter((key) => key.endsWith(`-${word}`)).length > 1,
        )
        .map(([word]) => word),
    );

  const read = (titles: Titles, lang: string): NarutoCharacter[] => {
    const name = titles[lang]!.trim();
    if (SEVERAL.test(name)) {
      const parts = name.split(SEVERAL).filter(Boolean);
      const found = parts.flatMap((part) =>
        known(FORM.exec(part)?.[1] ?? part, lang, "deduced", 0.8),
      );
      return [...new Map(found.map((entry) => [entry.key, entry])).values()];
    }
    const form = FORM.exec(name)?.[1];
    if (form) return known(form, lang, "deduced", 0.9);
    return baseName(name)
      ? known(name, lang, "deduced", 0.9)
      : known(name, lang, "source", 0.95);
  };
  const keysOf = (found: readonly NarutoCharacter[]) =>
    found
      .map((entry) => entry.key)
      .sort()
      .join("|");

  return {
    /** Personnages d'une carte **rangée** parmi les personnages. */
    of(titles: Titles): NarutoCharacter[] {
      const [first, ...others] = LANGS.filter((lang) => titles[lang]?.trim());
      if (!first) return [];
      const found = read(titles, first);
      // Deux langues qui nomment des personnages différents : on n'en croit
      // aucune.
      const clash = others.some((lang) => {
        const other = read(titles, lang);
        return other.length > 0 && keysOf(other) !== keysOf(found);
      });
      return clash ? [] : found;
    },
    /**
     * Carte dont la source ne dit pas si c'est un personnage : on la relie
     * seulement si son nom est exactement celui d'un personnage connu.
     */
    named(titles: Titles): NarutoCharacter[] {
      return this.of(titles).map((entry) => ({
        ...entry,
        basis: "deduced",
        confidence: 0.8,
      }));
    },
    /**
     * Comme `named`, pour les lignes qui abrègent (« Kakashi », « LEE ») ou
     * nomment la famille d'après (« Boruto Uzumaki ») : un mot doit désigner un
     * seul personnage connu, un nom inconnu porter un nom de famille connu.
     */
    loosely(titles: Titles): NarutoCharacter[] {
      const exact = this.named(titles);
      const name = (titles.en ?? titles.fr)?.trim();
      if (!name) return exact;
      const parts = name.split(SEVERAL).filter(Boolean);
      if (exact.length === parts.length) return exact;
      const found = parts.flatMap((part): NarutoCharacter[] => {
        const plain = FORM.exec(part)?.[1] ?? part;
        const whole = known(plain, titles.en ? "en" : "fr", "deduced", 0.8);
        if (whole.length) return whole;
        const word = nameKey(plain);
        const [full, ...others] = word.includes("-")
          ? []
          : (byWord().get(word) ?? []);
        if (full && !others.length) {
          return [
            {
              key: full,
              label: labels.get(full)!,
              basis: "deduced",
              confidence: 0.7,
            },
          ];
        }
        const [, family, more] = word.split("-");
        return family && !more && families().has(family)
          ? [
              {
                key: word,
                label: { en: plain },
                basis: "deduced",
                confidence: 0.7,
              },
            ]
          : [];
      });
      return [...new Map(found.map((entry) => [entry.key, entry])).values()];
    },
  };
}
