/**
 * Les liens d'une carte, prêts à afficher (ADR-060) : chaque rangée montre
 * d'abord ce que la collection possède, puis le reste dans l'ordre du
 * catalogue. Seuls les tirages montrés sont relus dans le catalogue.
 */
import {
  readCardsWithFacets,
  readDeckCards,
  readPrintRelations,
  type RelatedCard,
  type RelationRow,
} from "@/core/catalog/cardRelations";
import { countsAsOwned } from "@/core/collect/itemAbsence";
import { parsePrintKey } from "@/core/identify/printKey";
import { lookupPrintCandidate } from "@/core/identify/printSearch";
import { runWithConcurrency } from "@/lib/async";
import { prisma } from "@/lib/db/prisma";
import { itemPath } from "@/lib/routing/slugs";
import type {
  PrintRelationsDto,
  RelatedPrintDto,
  RelationRef,
  RelationRowDto,
} from "@/types/cardRelations";

const LOOKUP_CONCURRENCY = 8;

type OwnedPrints = ReadonlyMap<string, { path: string }>;

/** Exemplaires en collection de ce jeu, par tirage. */
export async function ownedPrintsOfGame(
  printKey: string,
  userId: string,
): Promise<OwnedPrints> {
  const game = parsePrintKey(printKey)?.game;
  if (!game || !userId) return new Map();
  const items = await prisma.item.findMany({
    where: { userId, printKey: { startsWith: `${game}:` } },
    select: {
      id: true,
      slug: true,
      name: true,
      printKey: true,
      presence: true,
      shelf: { select: { id: true, slug: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const owned = new Map<string, { path: string }>();
  for (const item of items) {
    const key = item.printKey!.trim().toLowerCase();
    if (!countsAsOwned(item) || owned.has(key)) continue;
    owned.set(key, { path: itemPath(item.shelf, item) });
  }
  return owned;
}

type Shown = RelatedCard & { shown: string; owned: { path: string } | null };

/** Choisit le tirage montré de chaque carte ; les cartes possédées d'abord. */
export function orderByOwnership(
  cards: readonly RelatedCard[],
  owned: OwnedPrints,
): { cards: Shown[]; ownedTotal: number } {
  const mine: Shown[] = [];
  const others: Shown[] = [];
  for (const card of cards) {
    const held = card.prints.find((print) => owned.has(print));
    if (held) mine.push({ ...card, shown: held, owned: owned.get(held)! });
    else others.push({ ...card, shown: card.prints[0]!, owned: null });
  }
  return { cards: [...mine, ...others], ownedTotal: mine.length };
}

export async function loadPrintRelations(input: {
  printKey: string;
  type: string;
  language?: string | null;
  userId: string;
  /** Cartes rendues par rangée. */
  limit: number;
  /** Ne rendre que cette rangée (« tout voir »). */
  rowId?: string | null;
  /** Chercher les cartes qui ont toutes ces facettes, au lieu des liens. */
  facets?: readonly RelationRef[];
  /** Rendre les cartes de ce deck, au lieu des liens. */
  deck?: string | null;
  signal?: AbortSignal;
}): Promise<PrintRelationsDto> {
  const { printKey, type, language, limit, signal } = input;
  const owned = await ownedPrintsOfGame(printKey, input.userId);

  const hydrate = async (row: RelationRow): Promise<RelationRowDto> => {
    const { cards, ownedTotal } = orderByOwnership(row.cards, owned);
    const prints = await runWithConcurrency(
      cards.slice(0, limit),
      LOOKUP_CONCURRENCY,
      async (card): Promise<RelatedPrintDto | null> => {
        const print = await lookupPrintCandidate(card.shown, type, {
          language,
          signal,
        });
        if (!print || print.printed === false) return null;
        return {
          printKey: card.shown,
          title: print.title,
          reference: print.reference,
          setLabel: print.setLabel ?? null,
          imageUrl: print.thumbnailUrl ?? print.imageUrl ?? null,
          owned: card.owned,
          quantity: card.quantity ?? null,
          proof: card.proof,
        };
      },
      { signal },
    );
    return {
      id: row.id,
      kind: row.kind,
      label: row.label,
      linkLabel: row.linkLabel,
      total: cards.length,
      ownedTotal,
      prints: prints.filter((print) => print != null),
    };
  };

  if (input.deck || input.facets?.length) {
    const row = input.deck
      ? readDeckCards(printKey, input.deck)
      : readCardsWithFacets(printKey, input.facets!);
    return {
      rows: row ? [await hydrate(row)] : [],
      facets: [],
      decks: [],
      decksTotal: 0,
    };
  }

  const relations = readPrintRelations(printKey);
  const rows: RelationRowDto[] = [];
  for (const row of relations.rows) {
    if (input.rowId && row.id !== input.rowId) continue;
    rows.push(await hydrate(row));
  }
  return {
    rows,
    facets: relations.facets,
    decks: relations.decks.slice(0, limit),
    decksTotal: relations.decks.length,
  };
}
