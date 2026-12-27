import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildMtgRelations, frenchTypeWords, typeWords } from "./cardRelations";
import { charactersFromTags } from "./harvest/artCharacters";
import { deckQuantities, isPaperDeck } from "./harvest/mtgjsonDecks";
import { createMtgRelationsCollector } from "./harvest/relationsSource";
import type { ScryfallCard } from "./harvest/scryfallBulk";

const card = (over: Partial<ScryfallCard> & { id: string }): ScryfallCard => ({
  name: over.id,
  lang: "en",
  set: "s1",
  type_line: "Instant",
  layout: "normal",
  oracle_id: `o-${over.id}`,
  ...over,
});

const collected = () => {
  const collector = createMtgRelationsCollector();
  for (const row of [
    card({
      id: "jace",
      name: "Jace, the Mind Sculptor",
      type_line: "Legendary Planeswalker — Jace",
      collector_number: "1",
      illustration_id: "art-jace",
      colors: ["U"],
      color_identity: ["U"],
      legalities: { modern: "legal", vintage: "restricted", pauper: "banned" },
    }),
    // Réédition en français, autre dessin sans tag.
    card({
      id: "jace-fr",
      name: "Jace, the Mind Sculptor",
      lang: "fr",
      printed_name: "Jace, le sculpteur de pensées",
      type_line: "Legendary Planeswalker — Jace",
      set: "s2",
      collector_number: "9",
      oracle_id: "o-jace",
      illustration_id: "art-jace-2",
    }),
    card({
      id: "maker",
      collector_number: "2",
      illustration_id: "art-crowd",
      color_identity: ["B"],
      all_parts: [
        { id: "maker", component: "combo_piece" },
        { id: "token", component: "token" },
        { id: "friend", component: "combo_piece" },
      ],
    }),
    card({
      id: "friend",
      collector_number: "3",
      all_parts: [{ id: "maker", component: "combo_piece" }],
    }),
    card({
      id: "token",
      layout: "token",
      type_line: "Token Creature — Elf Warrior",
      collector_number: "4",
      all_parts: [{ id: "maker", component: "combo_piece" }],
    }),
  ]) {
    collector.add(row);
  }
  return collector.finish("2026-12-26T00:00:00.000Z");
};

const relations = buildMtgRelations({
  source: collected(),
  characters: {
    observed: "2026-12-26T00:00:00.000Z",
    updatedAt: "x",
    characters: [
      {
        slug: "jace-beleren",
        label: "jace beleren",
        aliases: ["jace"],
        url: "https://tagger.scryfall.com/tags/artwork/jace-beleren",
        illustrations: ["art-jace", "art-crowd"],
      },
    ],
  },
  decks: {
    decks: [
      {
        file: "Deck_S1",
        name: "Deck",
        type: "Theme Deck",
        releasedAt: "2007-07-13",
        observed: "2026-12-26T00:00:00.000Z",
        cards: [
          ["o-jace", 2],
          ["o-inconnue", 4],
        ],
      },
    ],
  },
});
const group = (kind: string, key: string) =>
  relations.groups.filter((entry) => entry.kind === kind && entry.key === key);

describe("buildMtgRelations", () => {
  it("rend un index valide", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
  });

  it("réunit les tirages d'une même identité de règles, avec le nom français", () => {
    expect(group("card", "o-jace")).toMatchObject([
      {
        label: { fr: "Jace, le sculpteur de pensées" },
        prints: ["mtg:s1-1", "mtg:s2-9"],
      },
    ]);
  });

  it("voit un personnage sur l'illustration, et dit déduit ce que le nom seul relie", () => {
    expect(
      group("character", "jace-beleren").map((g) => [g.proof.basis, g.prints]),
    ).toEqual([
      ["source", ["mtg:s1-1", "mtg:s1-2"]],
      ["deduced", ["mtg:s2-9"]],
    ]);
  });

  it("lit les liens depuis la carte, jamais depuis le jeton", () => {
    expect(relations.links!.map((l) => [l.kind, l.from.key, l.to.key])).toEqual(
      [
        ["creates", "o-maker", "o-token"],
        ["goes-with", "o-friend", "o-maker"],
      ],
    );
  });

  it("garde les formats jouables, et l'absence de couleur", () => {
    expect(group("format", "modern")).toHaveLength(1);
    expect(group("format", "vintage")).toHaveLength(1);
    expect(group("format", "pauper")).toHaveLength(0);
    expect(group("color", "c")[0]!.prints).toContain("mtg:s1-3");
  });

  it("laisse dehors une carte de deck absente du catalogue", () => {
    expect(relations.decks).toMatchObject([
      { cards: [{ card: "o-jace", quantity: 2 }], publishedAt: "2007-07-13" },
    ]);
  });
});

describe("types", () => {
  it("sépare types et sous-types de chaque face", () => {
    expect(typeWords("Creature — Time Lord Doctor // Instant")).toEqual([
      ["Creature", "Instant"],
      ["Time Lord", "Doctor"],
    ]);
  });

  it("apprend les mots français des cartes imprimées", () => {
    const french = frenchTypeWords([
      { type: "Creature — Elf", frType: "Créature : elfe" },
      {
        type: "Legendary Creature — Elf",
        frType: "Créature légendaire : elfe",
      },
    ]);
    expect(["Creature", "Elf", "Legendary", "Goblin"].map(french)).toEqual([
      "Créature",
      "Elfe",
      "Légendaire",
      null,
    ]);
  });
});

describe("charactersFromTags", () => {
  const tag = (
    id: string,
    label: string,
    child_ids: string[] = [],
    taggings: { illustration_id: string; weight?: string }[] = [
      { illustration_id: `art-${id}`, weight: "strong" },
    ],
  ) => ({ id, label, slug: id, uri: `https://t/${id}`, child_ids, taggings });

  it("réunit les variantes, écarte les familles et les présences faibles", () => {
    const found = charactersFromTags([
      tag("character", "character", ["walkers", "jace", "faint"]),
      tag("walkers", "planeswalker", ["jace", "liliana"]),
      tag("jace", "jace beleren", ["jace-ph"]),
      tag("jace-ph", "jace beleren (phyrexian)"),
      tag("liliana", "liliana vess"),
      tag("faint", "faint", [], [{ illustration_id: "x", weight: "weak" }]),
      tag("tree", "tree"),
    ]);
    expect(
      Object.fromEntries(found.map((c) => [c.slug, c.illustrations])),
    ).toEqual({
      jace: ["art-jace", "art-jace-ph"],
      liliana: ["art-liliana"],
    });
  });
});

describe("decks MTGJSON", () => {
  it("additionne les exemplaires et ignore une liste trop courte", () => {
    const entry = (oracle: string, count: number) => ({
      count,
      identifiers: { scryfallOracleId: oracle },
    });
    expect(
      deckQuantities({
        commander: [entry("a", 1)],
        mainBoard: [entry("b", 20), entry("b", 19)],
        sideBoard: [entry("c", 15)],
      }),
    ).toEqual([
      ["a", 1],
      ["b", 39],
    ]);
    expect(deckQuantities({ mainBoard: [entry("a", 20)] })).toEqual([]);
  });

  it("ne garde que les decks imprimés", () => {
    const kept = ["Theme Deck", "MTGO Theme Deck", "Secret Lair Drop"].filter(
      (type) => isPaperDeck({ fileName: "x", name: "x", type }),
    );
    expect(kept).toEqual(["Theme Deck"]);
  });
});
