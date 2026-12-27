/**
 * Liens entre cartes Lorcana (ADR-060).
 *
 * LorcanaJSON relie lui-même ses fiches : réédition, enchantée, épique,
 * iconique, promo, variante. Deux fiches reliées, même de loin, sont la même
 * carte. Mesuré le 2026-12-26 : 3 556 fiches, 2 784 cartes, aucun identifiant
 * orphelin, aucun nom partagé par deux cartes.
 *
 * Le texte imprimé cite des personnages et des cartes par leur nom (« named
 * Elsa ») : c'est un lien attesté, le nom est sur la carte.
 *
 * Les tirages que seul Lorcast connaît n'ont pas d'identifiant commun : ils
 * rejoignent la carte de même nom complet, en lien **déduit**.
 */
import { slugify } from "@/lib/routing/slugs";
import { trimmedStringList, trimmedStringOrNumber } from "@/lib/shared/coerce";
import {
  allCardsUrl,
  normalizeLorcanaSearchText,
  printKeyFromRawCard,
  readAllCardsLedger,
  type RawCard,
} from "@/providers/lorcana/lorcanajson/fetch";
import {
  readLorcanaDeckLedger,
  type LorcanaDeckLedger,
} from "@/providers/lorcana/lorcanajson/decks";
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
  type RelationLink,
  type RelationProof,
  type RelationRef,
} from "@/types/cardRelations";

import {
  listLorcanaTcgRowsForLanguage,
  type LorcanaTcgSearchRow,
} from "./indexStore";

/** Une fiche LorcanaJSON avec les champs qui la relient aux autres. */
export type LorcanaRelationCard = RawCard & {
  baseId?: number;
  enchantedId?: number;
  epicId?: number;
  iconicId?: number;
  reprintOfId?: number;
  promoIds?: number[];
  reprintedAsIds?: number[];
  variantIds?: number[];
  /** Personnages d'une carte double (`Flotsam`, `Jetsam`). */
  names?: unknown;
  /** Encres d'une carte à deux encres. */
  colors?: unknown;
  fullText?: unknown;
  allowedInFormats?: Record<string, { allowed?: boolean }>;
};

const SINGLE_LINKS = [
  "baseId",
  "enchantedId",
  "epicId",
  "iconicId",
  "reprintOfId",
] as const;
const LIST_LINKS = ["promoIds", "reprintedAsIds", "variantIds"] as const;

/** Type de carte qui représente un personnage. */
const CHARACTER_TYPE = "Character";

const FACETS = [
  { kind: "ink", label: { fr: "Encre", en: "Ink" } },
  { kind: "type", label: { fr: "Type", en: "Type" } },
  { kind: "trait", label: { fr: "Trait", en: "Classification" } },
  { kind: "story", label: { fr: "Univers", en: "Story" } },
  { kind: "format", label: { fr: "Format", en: "Format" } },
] as const;
type FacetKind = (typeof FACETS)[number]["kind"];

/**
 * Le plus petit deck jouable vendu (initiation Gateway). En dessous, ce sont
 * les paquets de récompense que la même archive contient.
 */
const MIN_DECK_SIZE = 30;

const CITES = {
  kind: "cites",
  label: { fr: "Cite", en: "Names" },
  reverseLabel: { fr: "Citée par", en: "Named by" },
};

const str = (value: unknown) => trimmedStringOrNumber(value);

/** Mêmes signes dans les noms et dans les textes, sur une seule ligne. */
const plain = (value: string) =>
  value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

function inksOf(card: LorcanaRelationCard): string[] {
  const listed = trimmedStringList(card.colors);
  if (listed.length) return listed;
  return (str(card.color) ?? "").split("-").filter(Boolean);
}

function charactersOf(card: LorcanaRelationCard): string[] {
  if (str(card.type) !== CHARACTER_TYPE) return [];
  const names = trimmedStringList(card.names);
  if (names.length) return names;
  const name = str(card.name);
  return name ? [name] : [];
}

/** Les cartes : fiches reliées de proche en proche par leurs identifiants. */
function clusterCards(
  cards: readonly LorcanaRelationCard[],
): LorcanaRelationCard[][] {
  const parent = new Map(cards.map((card) => [str(card.id)!, str(card.id)!]));
  const root = (id: string): string => {
    let at = id;
    while (parent.get(at) !== at) at = parent.get(at)!;
    parent.set(id, at);
    return at;
  };
  for (const card of cards) {
    const ids = [
      ...SINGLE_LINKS.map((field) => card[field]),
      ...LIST_LINKS.flatMap((field) => card[field] ?? []),
    ];
    for (const id of ids) {
      const other = id == null ? null : String(id);
      if (other && parent.has(other)) {
        parent.set(root(str(card.id)!), root(other));
      }
    }
  }
  const clusters = new Map<string, LorcanaRelationCard[]>();
  for (const card of cards) {
    const id = root(str(card.id)!);
    clusters.set(id, [...(clusters.get(id) ?? []), card]);
  }
  return [...clusters.values()];
}

/**
 * Les noms qui suivent chaque « named » d'un texte, le plus long d'abord :
 * « named Flotsam or Jetsam » en donne deux. Un nom inconnu n'en donne aucun.
 */
export function namesCitedIn(
  fullText: string,
  knownNames: readonly string[],
): string[] {
  const text = plain(fullText);
  const found = new Set<string>();
  for (const match of text.matchAll(/\bnamed (?:both |either )?/g)) {
    let rest = text.slice(match.index + match[0].length);
    for (;;) {
      const name = knownNames.find(
        (candidate) =>
          rest.startsWith(candidate) &&
          !/^[\p{L}\p{N}]/u.test(rest.slice(candidate.length)),
      );
      if (!name) break;
      found.add(name);
      const next = /^(?:, (?:and |or )?| and | or )/.exec(
        rest.slice(name.length),
      );
      if (!next) break;
      rest = rest.slice(name.length + next[0].length);
    }
  }
  return [...found];
}

/**
 * Un personnage dont le nom change avec le marché (Moana, Vaiana) : deux
 * fiches de la même carte le nomment autrement. Le nom le plus porté gagne.
 */
function characterAliases(
  clusters: readonly (readonly LorcanaRelationCard[])[],
): Map<string, string> {
  const uses = new Map<string, number>();
  for (const name of clusters.flat().flatMap(charactersOf)) {
    uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  const aliases = new Map<string, string>();
  for (const cluster of clusters) {
    const named = cluster.map(charactersOf);
    if (named.some((names) => names.length !== 1)) continue;
    const [main, ...others] = [...new Set(named.flat())].sort(
      (a, b) => uses.get(b)! - uses.get(a)!,
    );
    for (const other of others) aliases.set(other, main!);
  }
  return aliases;
}

export type LorcanaRelationsInput = {
  en: { observed: string; cards: readonly LorcanaRelationCard[] };
  fr: readonly LorcanaRelationCard[];
  decks?: LorcanaDeckLedger | null;
  /** Tirages du catalogue, titres anglais (la langue des clés). */
  catalogue: readonly Pick<
    LorcanaTcgSearchRow,
    | "printKey"
    | "setCode"
    | "number"
    | "fullName"
    | "name"
    | "color"
    | "story"
    | "cardType"
    | "subtypesJson"
  >[];
};

export function buildLorcanaRelations({
  en,
  fr,
  decks,
  catalogue,
}: LorcanaRelationsInput): CardRelations {
  const inCatalogue = new Set(catalogue.map((row) => row.printKey));
  const frById = new Map(fr.map((card) => [str(card.id), card]));
  const cards = en.cards.filter((card) => str(card.id) && str(card.fullName));

  const attested: RelationProof = {
    provider: "lorcanajson",
    basis: "source",
    observedAt: en.observed,
    confidence: 0.95,
    url: allCardsUrl("en"),
  };

  const facetsOf = (
    card: LorcanaRelationCard,
  ): Record<FacetKind, string[]> => ({
    ink: inksOf(card),
    type: [str(card.type) ?? ""].filter(Boolean),
    trait: trimmedStringList(card.subtypes),
    story: [str(card.story) ?? ""].filter(Boolean),
    format: Object.entries(card.allowedInFormats ?? {})
      .filter(([, rule]) => rule.allowed)
      .map(([format]) => format),
  });

  const glossary = Object.fromEntries(
    [...FACETS.map((facet) => facet.kind), CHARACTER_GROUP, CARD_GROUP].map(
      (kind) => [kind, createGlossary()],
    ),
  ) as Record<string, ReturnType<typeof createGlossary>>;
  for (const card of cards) {
    const twin = frById.get(str(card.id));
    if (!twin) continue;
    const source = facetsOf(card);
    const target = facetsOf(twin);
    for (const { kind } of FACETS)
      glossary[kind]!.add(source[kind], target[kind]);
    // Le type est traduit : c'est la fiche anglaise qui dit « personnage ».
    glossary[CHARACTER_GROUP]!.add(
      charactersOf(card),
      charactersOf({ ...twin, type: card.type }),
    );
    glossary[CARD_GROUP]!.add([str(card.fullName)!], [str(twin.fullName)!]);
  }
  const labelFor = (kind: string, word: string): LocalizedText => {
    const translated = glossary[kind]!.get(word);
    return translated ? { fr: translated, en: word } : { en: word };
  };

  const groups = createRelationGroups();
  const join = (
    kind: string,
    word: string,
    print: string,
    proof: RelationProof,
    key = slugify(word),
  ) => groups.join({ kind, key, label: labelFor(kind, word) }, print, proof);

  // ── Cartes, personnages et facettes que LorcanaJSON atteste ──
  const clustered = clusterCards(cards);
  const aliases = characterAliases(clustered);
  const mainCharactersOf = (card: LorcanaRelationCard) =>
    charactersOf(card).map((name) => aliases.get(name) ?? name);
  const cardKeys = new Set<string>();
  const cardKeyByName = new Map<string, string>();
  const clusters: { key: string; cards: LorcanaRelationCard[] }[] = [];
  for (const cluster of clustered) {
    const printed = cluster.flatMap((card) => {
      const print = printKeyFromRawCard(card);
      return print && inCatalogue.has(print) ? [{ card, print }] : [];
    });
    if (!printed.length) continue;
    const name = str(cluster[0]!.fullName)!;
    let key = slugify(name);
    // Deux cartes du même nom que rien ne relie restent deux cartes.
    if (cardKeys.has(key)) key = `${key}-${str(cluster[0]!.id)}`;
    cardKeys.add(key);
    clusters.push({ key, cards: printed.map((entry) => entry.card) });
    for (const { card, print } of printed) {
      const normalized = normalizeLorcanaSearchText(str(card.fullName)!);
      if (!cardKeyByName.has(normalized)) cardKeyByName.set(normalized, key);
      join(CARD_GROUP, name, print, attested, key);
      for (const character of mainCharactersOf(card)) {
        join(CHARACTER_GROUP, character, print, attested);
      }
      for (const [kind, words] of Object.entries(facetsOf(card))) {
        for (const word of words) join(kind, word, print, attested);
      }
    }
  }

  // ── Tirages que seul Lorcast connaît ──
  const attestedGroups = groups.list();
  const attestedPrints = new Set(attestedGroups.flatMap((g) => g.prints));
  const characterKeys = new Set(
    attestedGroups
      .filter((group) => group.kind === CHARACTER_GROUP)
      .map((group) => group.key),
  );
  for (const row of catalogue) {
    if (attestedPrints.has(row.printKey) || !row.setCode || !row.number) {
      continue;
    }
    const listed: RelationProof = {
      provider: "lorcast",
      basis: "source",
      observedAt: en.observed,
      confidence: 0.9,
      url: `https://lorcast.com/cards/${row.setCode}/${row.number}`,
    };
    const deduced: RelationProof = {
      ...listed,
      basis: "deduced",
      confidence: 0.6,
    };
    const normalized = normalizeLorcanaSearchText(row.fullName);
    join(
      CARD_GROUP,
      row.fullName,
      row.printKey,
      deduced,
      cardKeyByName.get(normalized) ?? slugify(normalized),
    );
    if (row.cardType === CHARACTER_TYPE && row.name) {
      // « Peter Pan & Tinker Bell » : deux personnages, si on les connaît tous.
      const parts = row.name.split(" & ");
      const split =
        parts.length > 1 &&
        parts.every((part) => characterKeys.has(slugify(part)));
      for (const name of split ? parts : [row.name]) {
        join(CHARACTER_GROUP, name, row.printKey, split ? deduced : listed);
      }
    }
    const facets = facetsOf({
      color: row.color,
      type: row.cardType,
      story: row.story,
      subtypes: JSON.parse(row.subtypesJson || "[]") as unknown,
    });
    for (const [kind, words] of Object.entries(facets)) {
      for (const word of words) join(kind, word, row.printKey, listed);
    }
  }

  // ── Noms cités dans le texte imprimé ──
  const targets = new Map<string, RelationRef[]>();
  for (const { key, cards: printed } of clusters) {
    const card = printed[0]!;
    const characters = charactersOf(card);
    if (characters.length) {
      for (const name of characters) {
        targets.set(plain(name), [
          {
            kind: CHARACTER_GROUP,
            key: slugify(aliases.get(name) ?? name),
          },
        ]);
      }
    } else {
      const name = plain(str(card.name) ?? str(card.fullName)!);
      targets.set(name, [
        ...(targets.get(name) ?? []),
        { kind: CARD_GROUP, key },
      ]);
    }
  }
  const knownNames = [...targets.keys()].sort((a, b) => b.length - a.length);
  const links = new Map<string, RelationLink>();
  for (const { key, cards: printed } of clusters) {
    const own = new Set([
      `${CARD_GROUP}:${key}`,
      ...printed
        .flatMap(mainCharactersOf)
        .map((name) => `${CHARACTER_GROUP}:${slugify(name)}`),
    ]);
    for (const card of printed) {
      for (const name of namesCitedIn(str(card.fullText) ?? "", knownNames)) {
        for (const to of targets.get(name)!) {
          // « Shift : vos personnages nommés Elsa » sur une Elsa n'apprend rien.
          if (own.has(`${to.kind}:${to.key}`)) continue;
          links.set(`${key}|${to.kind}|${to.key}`, {
            from: { kind: CARD_GROUP, key },
            to,
            kind: CITES.kind,
            proof: attested,
          });
        }
      }
    }
  }

  const cardKeyById = new Map(
    clusters.flatMap(({ key, cards: printed }) =>
      printed.map((card) => [str(card.id)!, key] as const),
    ),
  );
  const relationDecks = (decks?.decks ?? []).flatMap((deck): RelationDeck[] => {
    const size = deck.cards.reduce((sum, card) => sum + card.amount, 0);
    if (size < MIN_DECK_SIZE) return [];
    const quantities = new Map<string, number>();
    for (const { id, amount } of deck.cards) {
      const key = cardKeyById.get(id);
      if (key) quantities.set(key, (quantities.get(key) ?? 0) + amount);
    }
    return [
      {
        key: `lorcanajson-${deck.code.toLowerCase()}`,
        name: deck.name,
        url: deck.url,
        format: deck.type,
        cards: [...quantities].map(([card, quantity]) => ({ card, quantity })),
        proof: { ...attested, observedAt: decks!.observed, url: deck.url },
      },
    ];
  });

  return {
    facets: FACETS,
    linkKinds: [CITES],
    groups: groups.list(),
    links: [...links.values()],
    decks: relationDecks,
  };
}

/** Lit ce que la Sync vient d'écrire : relevés LorcanaJSON et catalogue. */
export function loadLorcanaRelations(): CardRelations | null {
  const en = readAllCardsLedger("en");
  const fr = readAllCardsLedger("fr");
  const catalogue = listLorcanaTcgRowsForLanguage("en");
  if (!en?.payload.cards || !catalogue.length) return null;
  return buildLorcanaRelations({
    en: { observed: en.observed, cards: en.payload.cards },
    fr: fr?.payload.cards ?? [],
    decks: readLorcanaDeckLedger(),
    catalogue,
  });
}
