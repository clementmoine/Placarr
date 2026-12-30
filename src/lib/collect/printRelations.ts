/**
 * Les liens d'une carte, prêts à afficher (ADR-060) : chaque rangée montre
 * d'abord ce que la collection possède, puis le reste dans l'ordre du
 * catalogue. Seuls les tirages montrés sont relus dans le catalogue.
 */
import {
  readCardsWithFacets,
  readDeckCards,
  readPrintRelations,
  relationPrintRef,
  relationsReadersForPrint,
  type RelatedCard,
  type RelationRow,
} from "@/core/catalog/cardRelations";
import { copyLanguageGroup } from "@/core/catalog/printLanguagePricing";
import { countsAsOwned } from "@/core/collect/itemAbsence";
import { parseNumberedPrintRef } from "@/core/identify/localeNumbering";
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

type RefOf = (printKey: string, language?: string | null) => string;

/** Exemplaires en collection de ce jeu, par tirage tel que l'index le range. */
async function ownedPrintsOfGame(
  printKey: string,
  userId: string,
  refOf: RefOf,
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
      language: true,
      presence: true,
      shelf: { select: { id: true, slug: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const owned = new Map<string, { path: string }>();
  for (const item of items) {
    const key = refOf(item.printKey!.trim().toLowerCase(), item.language);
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
  const readers = relationsReadersForPrint(printKey);
  const refOf: RefOf = (key, lang) =>
    relationPrintRef(key, copyLanguageGroup(key, lang), readers);
  const owned = await ownedPrintsOfGame(printKey, input.userId, refOf);

  const hydrate = async (row: RelationRow): Promise<RelationRowDto> => {
    const { cards, ownedTotal } = orderByOwnership(row.cards, owned);
    const prints = await runWithConcurrency(
      cards.slice(0, limit),
      LOOKUP_CONCURRENCY,
      async (card): Promise<RelatedPrintDto | null> => {
        const shown = parseNumberedPrintRef(card.shown);
        // Dans la langue de la fiche, ce numéro peut nommer une autre carte.
        const same = refOf(shown.printKey, language) === card.shown;
        const print = await lookupPrintCandidate(shown.printKey, type, {
          language: same ? language : shown.language,
          signal,
        });
        if (!print || print.printed === false) return null;
        return {
          printKey: shown.printKey,
          language: shown.language,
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
      ? readDeckCards(printKey, input.deck, readers)
      : readCardsWithFacets(printKey, input.facets!, readers);
    return {
      rows: row ? [await hydrate(row)] : [],
      facets: [],
      decks: [],
      decksTotal: 0,
    };
  }

  const relations = readPrintRelations(refOf(printKey, language), readers);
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
