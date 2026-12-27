/**
 * Liens entre cartes de Magic (ADR-060). Trois relevés de la Sync : les
 * identités Scryfall, les personnages vus sur les illustrations, les decks
 * officiels de MTGJSON. Rien n'est relié par le seul nom, sauf un personnage
 * légendaire dont l'illustration n'a pas encore de tag : c'est dit « déduit ».
 */
import { searchableText } from "@/lib/text/fold";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationDeck,
  type RelationGroup,
  type RelationLink,
  type RelationProof,
} from "@/types/cardRelations";

import {
  readMtgArtCharacters,
  type MtgArtCharacter,
  type MtgArtCharactersSource,
} from "./harvest/artCharacters";
import {
  mtgDeckUrl,
  readMtgDecks,
  type MtgDecksSource,
} from "./harvest/mtgjsonDecks";
import {
  readMtgRelationsSource,
  type MtgCardFacts,
  type MtgRelationsSource,
} from "./harvest/relationsSource";

const COLORS: Record<string, LocalizedText> = {
  W: { fr: "Blanc", en: "White" },
  U: { fr: "Bleu", en: "Blue" },
  B: { fr: "Noir", en: "Black" },
  R: { fr: "Rouge", en: "Red" },
  G: { fr: "Vert", en: "Green" },
};
const COLORLESS = { key: "c", label: { fr: "Incolore", en: "Colorless" } };

/** Formats joués sur table, dans l'ordre d'affichage. */
const FORMATS: Record<string, string> = {
  standard: "Standard",
  pioneer: "Pioneer",
  modern: "Modern",
  legacy: "Legacy",
  vintage: "Vintage",
  commander: "Commander",
  pauper: "Pauper",
};

const FACETS = [
  { kind: "color", label: { fr: "Couleur", en: "Color" } },
  {
    kind: "color-identity",
    label: { fr: "Identité de couleur", en: "Color identity" },
  },
  { kind: "type", label: { fr: "Type", en: "Type" } },
  { kind: "subtype", label: { fr: "Sous-type", en: "Subtype" } },
  { kind: "format", label: { fr: "Format", en: "Format" } },
];

const CREATES = {
  kind: "creates",
  label: { fr: "Crée", en: "Creates" },
  reverseLabel: { fr: "Créé par", en: "Created by" },
};
const MELDS = {
  kind: "melds-into",
  label: { fr: "S'assimile en", en: "Melds into" },
  reverseLabel: { fr: "Assimilée à partir de", en: "Melded from" },
};
/** La source relie les deux cartes sans dire laquelle nomme l'autre. */
const GOES_WITH = {
  kind: "goes-with",
  label: { fr: "Cartes liées", en: "Related cards" },
};

const DEDUCED_CONFIDENCE = 0.6;
/** Tags posés par la communauté, relus mais sans garantie. */
const TAG_CONFIDENCE = 0.9;

const search = (query: string) =>
  `https://scryfall.com/search?q=${encodeURIComponent(query)}&unique=prints`;
const slug = (text: string) =>
  searchableText(text)
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
const capitalized = (text: string) =>
  text.replace(/^\p{L}/u, (letter) => letter.toUpperCase());

const isMadeByCards = (facts: MtgCardFacts) =>
  facts.layout === "token" || facts.layout === "emblem";

/** Mots de la ligne de type : `[types, sous-types]`, toutes faces réunies. */
export function typeWords(line: string): [string[], string[]] {
  const types = new Set<string>();
  const subtypes = new Set<string>();
  for (const face of line.split("//")) {
    const [left = "", right = ""] = face.split("—").map((part) => part.trim());
    const words = left.split(/\s+/).filter(Boolean);
    for (const word of words) types.add(word);
    if (!right) continue;
    // Un plan porte un nom de lieu, pas une liste de sous-types.
    const names = words.includes("Plane")
      ? [right]
      : (right.match(/Time Lord|\S+/g) ?? []);
    for (const name of names) subtypes.add(name);
  }
  return [[...types], [...subtypes]];
}

/**
 * Mots français des types, appris des cartes imprimées en français : d'abord
 * les lignes d'un seul mot, puis ce qui reste à côté d'un mot connu
 * (« Créature légendaire »). Le mot majoritaire l'emporte.
 */
export function frenchTypeWords(
  cards: readonly Pick<MtgCardFacts, "type" | "frType">[],
): (word: string) => string | null {
  const votes = new Map<string, Map<string, number>>();
  const vote = (word: string, french: string | undefined) => {
    const text = french?.trim().toLowerCase();
    if (!text) return;
    const counts = votes.get(word) ?? new Map<string, number>();
    counts.set(text, (counts.get(text) ?? 0) + 1);
    votes.set(word, counts);
  };
  for (const { type, frType } of cards) {
    if (!frType || type.includes("//")) continue;
    const [types, subtypes] = typeWords(type);
    const [left, right] = frType.split(/\s*[:—]\s*/);
    if (types.length === 1 && !/\s/.test(left!.trim())) vote(types[0]!, left);
    if (subtypes.length === 1 && right) vote(subtypes[0]!, right);
  }
  const elected = (word: string) =>
    [...(votes.get(word) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const known = new Map(
    [...votes.keys()].map((word) => [word, elected(word)!] as const),
  );
  for (const { type, frType } of cards) {
    if (!frType || type.includes("//")) continue;
    const [types] = typeWords(type);
    const unknown = types.filter((word) => !known.has(word));
    if (types.length !== 2 || unknown.length !== 1) continue;
    const word = known.get(types.find((entry) => known.has(entry))!)!;
    const left = frType.split(/\s*[:—]\s*/)[0]!.toLowerCase();
    if (left.startsWith(`${word} `)) {
      vote(unknown[0]!, left.slice(word.length));
    }
  }
  return (word) => {
    const best = elected(word);
    return best ? capitalized(best) : null;
  };
}

/** « Jace, the Mind Sculptor » → « Jace ». */
const shortName = (name: string) =>
  name.split(" // ")[0]!.split(",")[0]!.trim();
const bareLabel = (label: string) => label.replace(/\s*\(.*\)\s*$/, "");

/** Majuscules d'une étiquette, reprises d'une carte qui porte ce nom. */
function tagLabel(label: string, names: ReadonlyMap<string, string>): string {
  return (
    names.get(searchableText(bareLabel(label))) ??
    label.replace(/(^|[\s(-])(\p{L})(?!f\s|he\s)/gu, (all) => all.toUpperCase())
  );
}

export function buildMtgRelations(input: {
  source: MtgRelationsSource;
  characters: MtgArtCharactersSource | null;
  decks: MtgDecksSource | null;
}): CardRelations {
  const { source, characters, decks } = input;
  const entries = Object.entries(source.cards);
  const attest = (url: string): RelationProof => ({
    provider: "scryfall",
    basis: "source",
    observedAt: source.observed,
    confidence: 1,
    url,
  });
  const cardProof = (oracle: string) => attest(search(`oracleid:${oracle}`));

  const printsOf = new Map<string, string[]>();
  const printsOfArt = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, key: string, value: string) => {
    const known = map.get(key);
    if (known) known.push(value);
    else map.set(key, [value]);
  };
  for (const [print, [oracle, ...arts]] of Object.entries(source.prints)) {
    push(printsOf, oracle!, print);
    for (const art of arts) push(printsOfArt, art, print);
  }

  const groups: RelationGroup[] = [];
  for (const [oracle, facts] of entries) {
    groups.push({
      kind: CARD_GROUP,
      key: oracle,
      label: {
        en: facts.name,
        ...(facts.frName ? { fr: facts.frName } : {}),
      },
      prints: printsOf.get(oracle) ?? [],
      proof: cardProof(oracle),
    });
  }

  // Facettes.
  const facets = createRelationGroups();
  const facet = (
    kind: string,
    key: string,
    label: () => LocalizedText,
    query: string,
    oracle: string,
  ) =>
    facets.join(
      { kind, key, label: label() },
      printsOf.get(oracle) ?? [],
      attest(search(query)),
    );
  const french = frenchTypeWords(entries.map(([, facts]) => facts));
  const typeLabel = (word: string) => (): LocalizedText => {
    const fr = french(word);
    return { en: word, ...(fr ? { fr } : {}) };
  };
  for (const [oracle, facts] of entries) {
    const colorFacet = (kind: string, codes: readonly string[], op: string) => {
      for (const code of codes) {
        const label = COLORS[code];
        if (!label) continue;
        const key = code.toLowerCase();
        facet(kind, key, () => label, `${op}>=${key}`, oracle);
      }
      if (codes.length) return;
      facet(kind, COLORLESS.key, () => COLORLESS.label, `${op}=c`, oracle);
    };
    colorFacet("color", facts.colors, "color");
    colorFacet("color-identity", facts.identity, "identity");
    const [types, subtypes] = typeWords(facts.type);
    for (const word of types) {
      facet("type", slug(word), typeLabel(word), `t:"${word}"`, oracle);
    }
    for (const word of subtypes) {
      facet("subtype", slug(word), typeLabel(word), `t:"${word}"`, oracle);
    }
    for (const [key, name] of Object.entries(FORMATS)) {
      if (!facts.formats.includes(key)) continue;
      facet("format", key, () => ({ en: name }), `f:${key}`, oracle);
    }
  }
  groups.push(...facets.list());

  groups.push(
    ...characterGroups(entries, printsOf, printsOfArt, characters, cardProof),
  );

  // Cartes liées, d'identité à identité.
  const links = new Map<string, RelationLink>();
  const link = (kind: string, from: string, to: string) => {
    const id = `${kind} ${from} ${to}`;
    if (links.has(id) || !printsOf.has(from) || !printsOf.has(to)) return;
    links.set(id, {
      kind,
      from: { kind: CARD_GROUP, key: from },
      to: { kind: CARD_GROUP, key: to },
      proof: cardProof(from),
    });
  };
  for (const [oracle, facts] of entries) {
    // Un jeton liste toutes les cartes qui le créent : lu depuis ces cartes.
    if (isMadeByCards(facts)) continue;
    const roles = new Set(facts.parts.map(([role]) => role));
    for (const [role, other] of facts.parts) {
      const target = source.cards[other];
      if (!target) continue;
      if (isMadeByCards(target)) link(CREATES.kind, oracle, other);
      else if (role === "meld_result") link(MELDS.kind, oracle, other);
      else if (role === "meld_part" && !roles.has("meld_result")) {
        link(MELDS.kind, other, oracle);
      } else {
        const [a, b] = [oracle, other].sort();
        link(GOES_WITH.kind, a!, b!);
      }
    }
  }

  const relationDecks = (decks?.decks ?? []).flatMap((deck): RelationDeck[] => {
    const cards = deck.cards
      .filter(([oracle]) => printsOf.has(oracle))
      .map(([card, quantity]) => ({ card, quantity }));
    if (!cards.length) return [];
    const url = mtgDeckUrl(deck.file);
    return [
      {
        key: `mtgjson-${deck.file.toLowerCase()}`,
        name: { en: deck.name },
        url,
        format: { en: deck.type },
        publishedAt: deck.releasedAt,
        cards,
        proof: {
          provider: "mtgjson",
          basis: "source",
          observedAt: deck.observed,
          confidence: 1,
          url,
        },
      },
    ];
  });

  return {
    facets: FACETS,
    linkKinds: [CREATES, MELDS, GOES_WITH],
    groups: groups.filter((group) => group.prints.length > 0),
    links: [...links.values()],
    decks: relationDecks,
  };
}

/** Personnages : vus sur l'illustration, puis nommés par une carte légendaire. */
function characterGroups(
  entries: readonly (readonly [string, MtgCardFacts])[],
  printsOf: ReadonlyMap<string, readonly string[]>,
  printsOfArt: ReadonlyMap<string, readonly string[]>,
  source: MtgArtCharactersSource | null,
  cardProof: (oracle: string) => RelationProof,
): RelationGroup[] {
  const groups: RelationGroup[] = [];
  const persons = entries.filter(([, { type, layout }]) =>
    layout === "token"
      ? false
      : /\bPlaneswalker\b/.test(type) ||
        /\bLegendary\b.*\bCreature\b/.test(type),
  );
  const names = new Map(
    persons.flatMap(([, { name }]) =>
      name.split(" // ").map((face) => {
        const short = shortName(face);
        return [searchableText(short), short] as const;
      }),
    ),
  );

  const shown = new Map<string, Set<string>>();
  const byName = new Map<string, MtgArtCharacter | null>();
  const labels = new Map<string, LocalizedText>();
  for (const character of source?.characters ?? []) {
    const prints = new Set(
      character.illustrations.flatMap((art) => printsOfArt.get(art) ?? []),
    );
    if (!prints.size) continue;
    const label = { en: tagLabel(character.label, names) };
    shown.set(character.slug, prints);
    labels.set(character.slug, label);
    groups.push({
      kind: CHARACTER_GROUP,
      key: character.slug,
      label,
      prints: [...prints],
      proof: {
        provider: "scryfall",
        basis: "source",
        observedAt: source!.observed,
        confidence: TAG_CONFIDENCE,
        url: character.url,
      },
    });
    const calls = [character.label, ...character.aliases];
    for (const call of new Set(
      calls.map((c) => searchableText(bareLabel(c))),
    )) {
      // Deux personnages du même nom : le nom seul ne tranche pas.
      byName.set(call, byName.has(call) ? null : character);
    }
  }

  const named = new Map<string, { name: string; oracles: string[] }>();
  for (const [oracle, facts] of persons) {
    const short = shortName(facts.name);
    const name = searchableText(short);
    const tagged = byName.get(name);
    if (tagged === null) continue;
    if (!tagged) {
      const known = named.get(name) ?? { name: short, oracles: [] };
      known.oracles.push(oracle);
      named.set(name, known);
      continue;
    }
    const seen = shown.get(tagged.slug)!;
    const missing = (printsOf.get(oracle) ?? []).filter((p) => !seen.has(p));
    if (!missing.length) continue;
    groups.push({
      kind: CHARACTER_GROUP,
      key: tagged.slug,
      label: labels.get(tagged.slug)!,
      prints: missing,
      proof: {
        ...cardProof(oracle),
        basis: "deduced",
        confidence: DEDUCED_CONFIDENCE,
      },
    });
  }
  for (const [key, { name, oracles }] of named) {
    // Une seule carte ne relie rien.
    if (oracles.length < 2) continue;
    groups.push({
      kind: CHARACTER_GROUP,
      key: `name-${slug(key)}`,
      label: { en: name },
      prints: oracles.flatMap((oracle) => printsOf.get(oracle) ?? []),
      proof: {
        ...cardProof(oracles[0]!),
        basis: "deduced",
        confidence: DEDUCED_CONFIDENCE,
      },
    });
  }
  return groups;
}

export function loadMtgRelations(): CardRelations | null {
  const source = readMtgRelationsSource();
  if (!source) return null;
  return buildMtgRelations({
    source,
    characters: readMtgArtCharacters(),
    decks: readMtgDecks(),
  });
}
