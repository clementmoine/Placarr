/**
 * Lire les liens d'une carte (ADR-060) : ses autres versions, les cartes du
 * même personnage, celles qu'elle cite ou qui la citent, ses facettes, ses
 * decks. Le core range et compte ; il ne nomme ni source, ni jeu, ni facette.
 */
import { PROVIDER_MODULES } from "@/core/catalog/registry";
import {
  compareNumberedPrints,
  numberedPrintRef,
  parseNumberedPrintRef,
} from "@/core/identify/localeNumbering";
import {
  catalogueSetFromPrintKey,
  parsePrintKey,
} from "@/core/identify/printKey";
import {
  openCardRelations,
  type RelationsReader,
  type StoredDeck,
  type StoredGroup,
  type StoredMember,
} from "@/providers/shared/cardCatalogue/relationsStore";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type RelationFacetDto,
  type RelationProof,
  type RelationRef,
  type RelationRowDto,
} from "@/types/cardRelations";

export type RelatedCard = {
  /**
   * Tirages entre lesquels choisir celui qu'on montre : une seule version pour
   * une rangée de tirages, toutes celles de la carte pour une rangée de cartes.
   * Écrits comme dans l'index ({@link relationPrintRef}).
   */
  prints: string[];
  proof: RelationProof;
  quantity?: number | null;
};

export type RelationRow = Pick<
  RelationRowDto,
  "id" | "kind" | "label" | "linkLabel"
> & { cards: RelatedCard[] };

export type PrintRelations = {
  rows: RelationRow[];
  facets: RelationFacetDto[];
  decks: StoredDeck[];
};

/** Une chaîne ne vaut que son maillon le plus faible. */
export function weakerProof(a: RelationProof, b: RelationProof): RelationProof {
  if (a.basis !== b.basis) return a.basis === "deduced" ? a : b;
  return b.confidence < a.confidence ? b : a;
}

const strongerProof = (a: RelationProof, b: RelationProof) =>
  weakerProof(a, b) === a ? b : a;

const refId = (ref: RelationRef) => `${ref.kind}:${ref.key}`;

/** Les index des corpus qui servent ce jeu, dans l'ordre du registre. */
export function relationsReadersForPrint(printKey: string): RelationsReader[] {
  const game = parsePrintKey(parseNumberedPrintRef(printKey).printKey)?.game;
  if (!game) return [];
  const packs = new Set<string>();
  for (const mdl of PROVIDER_MODULES) {
    if (!mdl.catalog || !mdl.printGames?.includes(game)) continue;
    packs.add(mdl.catalog.dataPack);
  }
  return [...packs].flatMap((pack) => openCardRelations(pack) ?? []);
}

/**
 * Le tirage tel que l'index le range : marqué de sa langue quand elle a sa
 * propre numérotation **et** que la même clé nomme une autre carte ailleurs.
 */
export function relationPrintRef(
  printKey: string,
  numberingLanguage: string | null,
  readers: readonly RelationsReader[] = relationsReadersForPrint(printKey),
): string {
  if (!numberingLanguage) return printKey;
  const ref = numberedPrintRef(printKey, numberingLanguage);
  return readers.some((reader) => reader.has(ref)) ? ref : printKey;
}

const setOf = (print: string) => {
  const { printKey } = parseNumberedPrintRef(print);
  return (
    catalogueSetFromPrintKey(printKey) ?? parsePrintKey(printKey)?.set ?? null
  );
};

/** Tirages de tous ces groupes à la fois, corpus par corpus. */
const membersIn = (
  readers: readonly RelationsReader[],
  ...refs: RelationRef[]
) => readers.flatMap((reader) => reader.members(...refs));

/** Les rangs ne se comparent qu'au sein d'un même corpus. */
const catalogueOrder = (readers: readonly RelationsReader[]) =>
  readers.length > 1
    ? (a: StoredMember, b: StoredMember) =>
        compareNumberedPrints(a.printKey, b.printKey)
    : (a: StoredMember, b: StoredMember) => a.position - b.position;

/** Regroupe des tirages par carte, dans l'ordre du catalogue. */
function groupByCard(
  readers: readonly RelationsReader[],
  members: readonly StoredMember[],
  skipCards: ReadonlySet<string>,
  within?: RelationProof,
): RelatedCard[] {
  const cards = new Map<string, RelatedCard>();
  const sorted = [...members].sort(catalogueOrder(readers));
  for (const member of sorted) {
    if (skipCards.has(member.card)) continue;
    const proof = within ? weakerProof(member.proof, within) : member.proof;
    const known = cards.get(member.card);
    if (!known) {
      cards.set(member.card, { prints: [member.printKey], proof });
      continue;
    }
    if (!known.prints.includes(member.printKey)) {
      known.prints.push(member.printKey);
    }
    known.proof = strongerProof(known.proof, proof);
  }
  return [...cards.values()];
}

export function readPrintRelations(
  rawPrintKey: string,
  readers: readonly RelationsReader[] = relationsReadersForPrint(rawPrintKey),
): PrintRelations {
  const printKey = rawPrintKey.trim().toLowerCase();
  const own = new Map<string, StoredGroup>();
  for (const reader of readers) {
    for (const group of reader.groupsOf(printKey)) {
      const known = own.get(refId(group));
      own.set(
        refId(group),
        known
          ? { ...known, proof: strongerProof(known.proof, group.proof) }
          : group,
      );
    }
  }
  const ownGroups = [...own.values()];
  const cardGroups = ownGroups.filter((group) => group.kind === CARD_GROUP);
  const ownCards = new Set(cardGroups.map((group) => group.key));
  ownCards.add(printKey);

  const rows: RelationRow[] = [];

  // Même carte : dans la même série (variantes) ou ailleurs (rééditions).
  const siblings = new Map<string, RelationProof>();
  for (const group of cardGroups) {
    for (const member of membersIn(readers, group)) {
      if (member.printKey === printKey) continue;
      const proof = weakerProof(group.proof, member.proof);
      const known = siblings.get(member.printKey);
      siblings.set(
        member.printKey,
        known ? strongerProof(known, proof) : proof,
      );
    }
  }
  const ownSet = setOf(printKey);
  const versions = [...siblings.keys()].sort(compareNumberedPrints);
  for (const kind of ["variants", "reprints"] as const) {
    rows.push({
      id: kind,
      kind,
      label: null,
      linkLabel: null,
      cards: versions
        .filter((key) => (setOf(key) === ownSet) === (kind === "variants"))
        .map((key) => ({ prints: [key], proof: siblings.get(key)! })),
    });
  }

  for (const group of ownGroups) {
    if (group.kind !== CHARACTER_GROUP) continue;
    rows.push({
      id: refId(group),
      kind: "character",
      label: group.label,
      linkLabel: null,
      cards: groupByCard(
        readers,
        membersIn(readers, group),
        ownCards,
        group.proof,
      ),
    });
  }

  /*
    Liens : un personnage visé a sa rangée, nommée d'après lui. Les cartes
    visées tiennent dans une seule rangée par sorte, comme celles qui citent.
    Un lien sans sens n'a qu'une rangée pour ses deux bouts.
  */
  const linked = new Map<string, RelationRow & { members: StoredMember[] }>();
  const seen = new Set<string>();
  for (const group of ownGroups) {
    for (const end of ["from", "to"] as const) {
      for (const reader of readers) {
        for (const link of reader.links(group, end)) {
          const other = end === "from" ? link.to : link.from;
          const named = end === "from" && other.kind !== CARD_GROUP;
          const id = named
            ? `${link.kind}>${refId(other)}`
            : link.reverseLabel
              ? `${link.kind}${end === "from" ? ">" : "<"}`
              : link.kind;
          if (seen.has(`${id} ${refId(other)}`)) continue;
          seen.add(`${id} ${refId(other)}`);
          const row = linked.get(id) ?? {
            id,
            kind: "link" as const,
            label: named
              ? (readers.map((r) => r.group(other)).find(Boolean)?.label ??
                null)
              : null,
            linkLabel:
              end === "from" ? link.label : (link.reverseLabel ?? link.label),
            cards: [],
            members: [],
          };
          const via = weakerProof(group.proof, link.proof);
          for (const member of membersIn(readers, other)) {
            row.members.push({
              ...member,
              proof: weakerProof(member.proof, via),
            });
          }
          linked.set(id, row);
        }
      }
    }
  }
  for (const { members, ...row } of linked.values()) {
    rows.push({ ...row, cards: groupByCard(readers, members, ownCards) });
  }

  const facetKinds = new Map(
    readers.flatMap((reader) =>
      reader.facetKinds().map((entry) => [entry.kind, entry.label] as const),
    ),
  );
  const facets = [...facetKinds].flatMap(([kind, kindLabel]) =>
    ownGroups
      .filter((group) => group.kind === kind)
      .map(({ key, label }) => ({ kind, key, label, kindLabel })),
  );

  const decks = new Map<string, StoredDeck>();
  for (const reader of readers) {
    for (const card of ownCards) {
      for (const deck of reader.decksWith(card)) decks.set(deck.key, deck);
    }
  }

  return {
    rows: rows.filter((row) => row.cards.length > 0),
    facets,
    decks: [...decks.values()],
  };
}

/** Les cartes du jeu qui ont **toutes** ces facettes (encre + trait…). */
export function readCardsWithFacets(
  printKey: string,
  facets: readonly RelationRef[],
  readers: readonly RelationsReader[] = relationsReadersForPrint(printKey),
): RelationRow | null {
  if (!facets.length) return null;
  const members = membersIn(readers, ...facets);
  return {
    id: facets.map(refId).join("+"),
    kind: "facets",
    label: null,
    linkLabel: null,
    cards: groupByCard(readers, members, new Set()),
  };
}

/** Les cartes d'un deck, avec leur nombre d'exemplaires. */
export function readDeckCards(
  printKey: string,
  deckKey: string,
  readers: readonly RelationsReader[] = relationsReadersForPrint(printKey),
): RelationRow | null {
  for (const reader of readers) {
    const listed = reader.deckCards(deckKey);
    if (!listed.length) continue;
    return {
      id: deckKey,
      kind: "deck",
      label: null,
      linkLabel: null,
      cards: listed.flatMap(({ card, quantity }) => {
        const members = reader.members({ kind: CARD_GROUP, key: card });
        const [found] = groupByCard(
          [reader],
          members.map((member) => ({ ...member, card })),
          new Set(),
        );
        return found ? [{ ...found, quantity }] : [];
      }),
    };
  }
  return null;
}
