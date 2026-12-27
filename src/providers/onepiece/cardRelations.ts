/**
 * Liens entre cartes One Piece Card Game (ADR-060).
 *
 * - **Même carte** : le numéro Bandai. `_p1` est une autre illustration, `_r1`
 *   une réédition ; les 3 004 numéros anglais relevés le 2026-12-26 n'ont
 *   chacun qu'un seul nom.
 * - **Personnage** : le nom d'un Leader ou d'un Personnage. Un duo (« Luffy &
 *   Ace ») rejoint les personnages qu'il nomme, en lien **déduit**.
 * - **Équipage, couleur, attribut, catégorie** : champs du cardlist.
 * - **Decks** : decks conseillés par Bandai, avec leurs quantités.
 */
import {
  nameKey,
  readCataloguePrints,
  type CataloguePrint,
} from "@/providers/shared/cardCatalogue/relationPrints";
import {
  createGlossary,
  createRelationGroups,
} from "@/providers/shared/cardCatalogue/relationGroups";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationDeck,
  type RelationProof,
} from "@/types/cardRelations";

import { readOnepieceDecks, type OnepieceDeck } from "./decks";
import {
  ONEPIECE_PACK_ID,
  ONEPIECE_PRINT_GAME,
  ONEPIECE_PROVIDER_ID,
} from "./pack";
import { onepiecePrintIdentity, onepiecePrintKey } from "./printIdentity";
import {
  loadPunkRecordsLocales,
  punkRecordsObservedAt,
  type PunkRecordsCard,
  type PunkRecordsLocaleIndex,
} from "./punkRecords";

const FACETS = [
  { kind: "color", label: { fr: "Couleur", en: "Color" } },
  { kind: "category", label: { fr: "Catégorie", en: "Category" } },
  { kind: "crew", label: { fr: "Équipage ou groupe", en: "Type" } },
  { kind: "attribute", label: { fr: "Attribut", en: "Attribute" } },
] as const;

/** Le relevé garde ces mots en anglais dans toutes les langues. */
const FRENCH: Record<string, string> = {
  Red: "Rouge",
  Blue: "Bleu",
  Green: "Vert",
  Purple: "Violet",
  Yellow: "Jaune",
  Black: "Noir",
  Character: "Personnage",
  Event: "Événement",
  Stage: "Lieu",
  Leader: "Leader",
};
const rulesLabel = (word: string): LocalizedText =>
  FRENCH[word] ? { fr: FRENCH[word], en: word } : { en: word };

/** L'ordre des preuves : l'anglais d'abord, le japonais pour ses exclusivités. */
const LANGS = ["en", "fr", "ja"] as const;
const CARDLISTS: Record<string, string> = {
  en: "https://en.onepiece-cardgame.com/cardlist/",
  fr: "https://fr.onepiece-cardgame.com/cardlist/",
  ja: "https://www.onepiece-cardgame.com/cardlist/",
};

const isCharacter = (category: string | null | undefined) =>
  category === "Character" || category === "Leader";

/**
 * Les personnages d'un nom composé : « Kid & Killer », « Mr.0(Crocodile) ».
 * Un nom court (« Luffy ») ne vaut que si un seul personnage finit ainsi.
 */
export function onepieceNamesWithin(
  name: string,
  known: ReadonlyMap<string, string>,
): string[] {
  const alias = /^(.+?)\s*\((.+)\)$/.exec(name);
  const parts = alias ? [alias[2]!] : name.split(/\s*[&＆]\s*/);
  if (!alias && parts.length < 2) return [];
  return parts.flatMap((part) => {
    const key = nameKey(part);
    if (known.has(key)) return [key];
    const longer = [...known.keys()].filter((full) => full.endsWith(`-${key}`));
    return longer.length === 1 ? longer : [];
  });
}

export type OnepieceRelationsInput = {
  observed: string;
  prints: readonly CataloguePrint[];
  locales: readonly PunkRecordsLocaleIndex[];
  decks: readonly OnepieceDeck[];
};

export function buildOnepieceRelations({
  observed,
  prints,
  locales,
  decks,
}: OnepieceRelationsInput): CardRelations {
  const records = new Map<string, Record<string, PunkRecordsCard>>();
  for (const { lang, cards } of locales) {
    for (const card of cards) {
      const key = onepiecePrintKey(card.cardId);
      if (key) records.set(key, { ...records.get(key), [lang]: card });
    }
  }

  // ── Traductions : la même fiche, langue par langue ──
  const words = Object.fromEntries(
    ["fr", "ja"].map((lang) => [
      lang,
      {
        crew: createGlossary(),
        name: createGlossary(),
        toEnglishCrew: createGlossary(),
        toEnglishName: createGlossary(),
      },
    ]),
  );
  for (const record of records.values()) {
    for (const [lang, glossary] of Object.entries(words)) {
      const other = record[lang];
      if (!record.en || !other) continue;
      glossary.crew.add(record.en.types, other.types);
      glossary.toEnglishCrew.add(other.types, record.en.types);
      if (!record.en.name || !other.name) continue;
      glossary.name.add([record.en.name], [other.name]);
      glossary.toEnglishName.add([other.name], [record.en.name]);
    }
  }
  const translated = (kind: "crew" | "name", word: string): LocalizedText => {
    const entries = Object.entries(words).flatMap(([lang, glossary]) => {
      const text = glossary[kind].get(word);
      return text ? [[lang, text]] : [];
    });
    return { ...Object.fromEntries(entries), en: word };
  };
  /** Mot anglais s'il existe, sinon le mot de la langue lue. */
  const wordLabel = (
    kind: "crew" | "name",
    word: string,
    lang: string,
  ): LocalizedText => {
    if (lang === "en") return translated(kind, word);
    const english =
      words[lang]?.[kind === "crew" ? "toEnglishCrew" : "toEnglishName"].get(
        word,
      ) ?? null;
    return english ? translated(kind, english) : { [lang]: word };
  };
  const labelKey = (label: LocalizedText) =>
    nameKey(label.en ?? label.fr ?? label.ja);

  // ── Groupes ──
  const groups = createRelationGroups();
  const known = new Map<string, string>();
  const compounds: { print: string; name: string; proof: RelationProof }[] = [];
  const cardKeys = new Set<string>();
  const labels = new Map<string, LocalizedText>();
  for (const print of prints) {
    const key = `${print.setCode}-${print.number}`;
    // Le tirage de base passe avant ses versions (`op01-001` < `op01-001-p1`).
    labels.set(key, { ...print.titles, ...labels.get(key) });
  }
  for (const print of prints) {
    const record = records.get(print.printKey) ?? {};
    const lang = LANGS.find((candidate) => record[candidate]);
    const card = lang ? record[lang]! : null;
    const url =
      lang && card?.packId
        ? `${CARDLISTS[lang]}?series=${card.packId}`
        : print.sourceUrl;
    if (!url) continue;
    const proof: RelationProof = {
      provider: ONEPIECE_PROVIDER_ID,
      basis: "source",
      observedAt: observed,
      confidence: 0.95,
      url,
    };
    const join = (kind: string, key: string, label: LocalizedText) =>
      groups.join({ kind, key, label }, print.printKey, proof);

    const key = `${print.setCode}-${print.number}`;
    cardKeys.add(key);
    const label = labels.get(key)!;
    join(CARD_GROUP, key, Object.keys(label).length ? label : { en: key });
    const category = card?.category ?? print.category;
    if (category) join("category", nameKey(category), rulesLabel(category));
    if (!card || !lang) continue;
    for (const color of card.colors) {
      join("color", nameKey(color), rulesLabel(color));
    }
    for (const attribute of card.attributes) {
      if (attribute === "Unknown") continue;
      join("attribute", nameKey(attribute), { en: attribute });
    }
    for (const crew of card.types) {
      const crewLabel = wordLabel("crew", crew, lang);
      join("crew", labelKey(crewLabel), crewLabel);
    }
    // Un parallèle sans nom porte celui de sa carte.
    const name = card.name || label[lang];
    if (!name || !isCharacter(category)) continue;
    const character = wordLabel("name", name, lang);
    const english = character.en ?? name;
    if (/[&＆(]/.test(english)) {
      compounds.push({ print: print.printKey, name: english, proof });
    } else known.set(labelKey(character), english);
    // Un duo pur n'est pas un personnage ; il est rangé plus bas.
    if (!/[&＆]/.test(english)) {
      join(CHARACTER_GROUP, labelKey(character), character);
    }
  }
  for (const { print, name, proof } of compounds) {
    const within = onepieceNamesWithin(name, known);
    for (const key of within) {
      groups.join(
        {
          kind: CHARACTER_GROUP,
          key,
          label: translated("name", known.get(key)!),
        },
        print,
        { ...proof, basis: "deduced", confidence: 0.7 },
      );
    }
  }

  return {
    facets: FACETS,
    groups: groups.list(),
    decks: decks.flatMap((deck): RelationDeck[] => {
      const quantities = new Map<string, number>();
      for (const { number, quantity } of deck.cards) {
        const identity = onepiecePrintIdentity(number);
        const key = identity ? `${identity.set}-${identity.number}` : "";
        // Un deck amputé d'une carte ne se monte pas : on attend le catalogue.
        if (!cardKeys.has(key)) return [];
        quantities.set(key, (quantities.get(key) ?? 0) + quantity);
      }
      return [
        {
          key: `bandai-${deck.id}`,
          name: { en: deck.name },
          format: { fr: "Deck conseillé", en: "Recommended deck" },
          url: deck.url,
          publishedAt: deck.published,
          cards: [...quantities].map(([card, quantity]) => ({
            card,
            quantity,
          })),
          proof: {
            provider: ONEPIECE_PROVIDER_ID,
            basis: "source",
            observedAt: deck.observed,
            confidence: 0.95,
            url: deck.url,
          },
        },
      ];
    }),
  };
}

/** Lit ce que la Sync vient d'écrire : catalogue, relevés, decks. */
export function loadOnepieceRelations(): CardRelations | null {
  const prints = readCataloguePrints(ONEPIECE_PACK_ID).filter((print) =>
    print.printKey.startsWith(`${ONEPIECE_PRINT_GAME}:`),
  );
  const locales = loadPunkRecordsLocales();
  const observed = punkRecordsObservedAt();
  if (!prints.length || !locales.length || !observed) return null;
  return buildOnepieceRelations({
    observed,
    prints,
    locales,
    decks: readOnepieceDecks(),
  });
}
