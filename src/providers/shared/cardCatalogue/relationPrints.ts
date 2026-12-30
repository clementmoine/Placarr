/**
 * Ce que les `cardRelations.ts` lisent d'un pack (ADR-060) : tirages, relevés,
 * decks scellés ; et la forme commune des petites lignes.
 */
import type { DatabaseSync } from "node:sqlite";

import { slugify } from "@/lib/routing/slugs";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
import { loadProductsIndexFromSqlite } from "@/providers/shared/sealedProducts/productsSqlite";
import { getLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationBasis,
  type RelationDeck,
  type RelationProof,
  type RelationRef,
} from "@/types/cardRelations";

/**
 * Clé d'un nom, japonais compris : `slugify` ne garde que les lettres latines,
 * et « Mr.2・ボン・クレー » y deviendrait `mr-2`.
 */
export function nameKey(name: string | null | undefined): string {
  const text = name?.normalize("NFKC").trim() ?? "";
  return /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(text)
    ? text.toLowerCase().replace(/[\s・.=]+/g, "")
    : slugify(text);
}

export type CataloguePrint = {
  printKey: string;
  setCode: string;
  number: string;
  cardType: string | null;
  grouping: string | null;
  category: string | null;
  sourceUrl: string | null;
  /** Nom par langue. */
  titles: Record<string, string>;
};

/** Tous les tirages d'un pack avec leurs noms ; `[]` sans catalogue. */
export function readCataloguePrints(
  packId: string,
  /** Index à schéma propre (Naruto Carddass) : la ligne ouvre le sien. */
  opened?: DatabaseSync | null,
): CataloguePrint[] {
  const db =
    opened === undefined ? getLocalPrintsIndex(packId).ensure() : opened;
  if (!db) return [];
  const titles = new Map<string, Record<string, string>>();
  for (const row of db
    .prepare(
      `SELECT print_key AS printKey, lang, full_name AS name FROM print_titles
        WHERE full_name <> '' ORDER BY print_key, lang`,
    )
    .all() as { printKey: string; lang: string; name: string }[]) {
    const known = titles.get(row.printKey) ?? {};
    titles.set(row.printKey, { ...known, [row.lang.toLowerCase()]: row.name });
  }
  return (
    db.prepare("SELECT * FROM prints ORDER BY print_key").all() as Record<
      string,
      string | null
    >[]
  ).map((row) => ({
    printKey: row.print_key!,
    setCode: row.set_code!,
    number: row.number!,
    cardType: row.card_type ?? null,
    grouping: row.grouping || null,
    category: row.category ?? null,
    sourceUrl: row.source_url || null,
    titles: titles.get(row.print_key!) ?? {},
  }));
}

/** Page ouvrable où se lit un fait, et le jour où on l'a lue. */
export type SourcePage = { url: string; observed: string };

/** Relevé de `data/<pack>/sources/` ; `null` tant qu'aucune Sync ne l'a écrit. */
export function readSourceLedger<T>(packId: string, file: string): T | null {
  return readJsonFileIfExists<T>(packSyncedSourcePath(packId, file)) ?? null;
}

type SourceHeader = {
  url?: string;
  wayback?: string;
  observed?: string;
  harvestedAt?: string;
};

/** Page et date déclarées en tête d'un relevé de `data/<pack>/sources/`. */
export function readSourcePage(
  packId: string,
  file: string,
): SourcePage | null {
  return sourcePageOf(readSourceLedger<SourceHeader>(packId, file));
}

/** Même lecture, pour un relevé déjà chargé (liste `curated/`). */
export function sourcePageOf(ledger: SourceHeader | null): SourcePage | null {
  const url = ledger?.wayback ?? ledger?.url;
  const read = Date.parse(ledger?.observed ?? ledger?.harvestedAt ?? "");
  return url && !Number.isNaN(read)
    ? { url, observed: new Date(read).toISOString() }
    : null;
}

export type RelatedCharacter = {
  key: string;
  label: LocalizedText;
  basis: RelationBasis;
  confidence: number;
};

/**
 * Carte de chaque tirage d'après son numéro (`baseKey`). Un tirage du même
 * numéro mais d'un autre nom devient sa propre carte. Les tirages passent dans
 * l'ordre donné : le premier nomme la carte.
 */
export function nameCards(
  prints: readonly CataloguePrint[],
  baseKey: (print: CataloguePrint) => string,
  /** Part du titre qui nomme la carte (sans le sous-titre, par exemple). */
  nameOf: (title: string) => string = (title) => title,
): (print: CataloguePrint) => { key: string; label: LocalizedText } {
  const labels = new Map<string, LocalizedText>();
  const keys = new Map<string, string>();
  const same = (a: string, b: string) =>
    nameKey(nameOf(a)) === nameKey(nameOf(b));
  for (const print of prints) {
    const base = baseKey(print);
    const known = labels.get(base) ?? {};
    const other = Object.entries(print.titles).find(
      ([lang, title]) => known[lang] && !same(known[lang], title),
    );
    const key = other ? `${base}-${nameKey(nameOf(other[1]))}` : base;
    keys.set(print.printKey, key);
    labels.set(key, { ...print.titles, ...labels.get(key) });
  }
  return (print) => {
    const key = keys.get(print.printKey) ?? baseKey(print);
    const label = labels.get(key) ?? {};
    return {
      key,
      label: Object.keys(label).length ? label : { en: key.toUpperCase() },
    };
  };
}

/** Relations d'une petite ligne : ce que `describe` dit de chaque tirage. */
export function relatePrints({
  provider,
  prints,
  facets,
  describe,
}: {
  provider: string;
  prints: readonly CataloguePrint[];
  facets?: CardRelations["facets"];
  /** `null` : aucune page ne prouve ce tirage, on n'en dit rien. */
  describe: (print: CataloguePrint) => {
    page: SourcePage;
    card: { key: string; label: LocalizedText };
    characters?: readonly RelatedCharacter[];
    facets?: readonly (RelationRef & { label: LocalizedText })[];
  } | null;
}): CardRelations {
  const groups = createRelationGroups();
  for (const print of prints) {
    const found = describe(print);
    if (!found) continue;
    const proof: RelationProof = {
      provider,
      basis: "source",
      observedAt: found.page.observed,
      confidence: 0.95,
      url: found.page.url,
    };
    groups.join({ kind: CARD_GROUP, ...found.card }, print.printKey, proof);
    for (const facet of found.facets ?? []) {
      groups.join(facet, print.printKey, proof);
    }
    for (const { key, label, basis, confidence } of found.characters ?? []) {
      groups.join({ kind: CHARACTER_GROUP, key, label }, print.printKey, {
        ...proof,
        basis,
        confidence,
      });
    }
  }
  return { ...(facets ? { facets } : {}), groups: groups.list() };
}

/** Ce qu'un deck scellé dit de lui dans l'index des produits. */
export type SealedDeck = {
  slug: string;
  name: string | null;
  lang: string | null;
  setCode: string | null;
  declaredCardCount?: number | null;
  guaranteedPrints?: readonly { printKey?: string | null; qty?: number }[];
};

/** Decks scellés du pack dont le contenu est relevé. */
export function readSealedDecks(packId: string): SealedDeck[] {
  return Object.values(
    loadProductsIndexFromSqlite(packId)?.products ?? {},
  ).filter(
    (product) => product.kind === "deck" && product.guaranteedPrints?.length,
  );
}

/**
 * Ajoute les decks scellés aux relations. Les quantités ne sont gardées que si
 * leur somme fait le nombre de cartes annoncé : sinon la source a listé les
 * cartes sans les compter. Un deck contenu dans un autre (même produit, autre
 * langue) n'est pas répété.
 */
export function withSealedDecks(
  relations: CardRelations,
  {
    provider,
    observed,
    decks,
    pageOf,
  }: {
    provider: string;
    observed: string;
    decks: readonly SealedDeck[];
    pageOf: (deck: SealedDeck) => string | null | undefined;
  },
): CardRelations {
  const cardOf = new Map<string, string>();
  for (const { kind, key, prints } of relations.groups) {
    if (kind === CARD_GROUP) prints.forEach((print) => cardOf.set(print, key));
  }
  const read = decks.flatMap((deck) => {
    const url = pageOf(deck);
    const prints = deck.guaranteedPrints ?? [];
    const cards = new Map<string, number>();
    for (const { printKey, qty } of prints) {
      const card = cardOf.get(printKey ?? "");
      if (card) cards.set(card, (cards.get(card) ?? 0) + (qty ?? 0));
    }
    return url && cards.size ? [{ deck, url, cards }] : [];
  });
  const within = (inner: (typeof read)[number], at: number) =>
    read.some(
      (outer, i) =>
        i !== at &&
        (outer.cards.size > inner.cards.size ||
          (outer.cards.size === inner.cards.size && i < at)) &&
        [...inner.cards.keys()].every((card) => outer.cards.has(card)),
    );
  return {
    ...relations,
    decks: read
      .filter((entry, i) => !within(entry, i))
      .map(({ deck, url, cards }): RelationDeck => {
        const total = [...cards.values()].reduce((sum, n) => sum + n, 0);
        const counted = total > 0 && total === deck.declaredCardCount;
        return {
          key: deck.slug,
          name: {
            [deck.lang?.toLowerCase() || "fr"]: deck.name ?? deck.slug,
          },
          format: counted
            ? { fr: "Deck de démarrage", en: "Starter deck" }
            : {
                fr: "Deck de démarrage, quantités non relevées",
                en: "Starter deck, quantities unknown",
              },
          url,
          cards: [...cards].map(([card, quantity]) => ({
            card,
            quantity: counted ? quantity : null,
          })),
          proof: {
            provider,
            basis: "source",
            observedAt: observed,
            confidence: counted ? 0.95 : 0.8,
            url,
          },
        };
      }),
  };
}
