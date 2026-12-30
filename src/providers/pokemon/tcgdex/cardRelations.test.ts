import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";
import type { CardRelations } from "@/types/cardRelations";

import type { TcgdexCardFact } from "./cardFacts";
import {
  mergeCataloguePrints,
  officialDecks,
  tournamentDecks,
} from "./cardRelations";
import {
  buildPokemonRelations,
  type PokemonRelationsInput,
} from "./relations/buildRelations";

const observedAt = "2026-12-26T12:00:00.000Z";
const fact = (
  id: string,
  name: string,
  over: Partial<TcgdexCardFact> = {},
): TcgdexCardFact => ({ id, name, category: "Pokemon", ...over });

function build(
  en: TcgdexCardFact[],
  over: Partial<PokemonRelationsInput> = {},
): CardRelations {
  const relations = buildPokemonRelations({
    facts: { en: { version: 1, observedAt, cards: en } },
    catalogue: en.map(({ id, name }) => ({
      printKey: `pokemon:${id}`,
      providerId: id,
      names: { en: name },
    })),
    ...over,
  });
  assertCardRelations(relations);
  return relations;
}
const cardOf = (relations: CardRelations, id: string) =>
  relations.groups.filter(
    ({ kind, prints }) => kind === "card" && prints.includes(`pokemon:${id}`),
  );
const charactersOf = (relations: CardRelations, id: string) =>
  relations.groups.flatMap(({ kind, key, prints, proof }) =>
    kind === "character" && prints.includes(`pokemon:${id}`)
      ? [`${key} ${proof.basis}`]
      : [],
  );

describe("rééditions Pokémon", () => {
  const alakazam = (id: string, text?: string) =>
    fact(id, "Alakazam", { dexId: [65], text });

  it("réunit un même texte en lien déduit, jamais un même nom seul", () => {
    const relations = build([
      alakazam("base1-1", "a"),
      alakazam("base4-1", "a"),
      alakazam("dp2-2", "b"),
      alakazam("lc-1"),
      alakazam("lc-2"),
    ]);
    const [reprint] = cardOf(relations, "base4-1");
    expect(reprint).toMatchObject({
      key: cardOf(relations, "base1-1")[0]!.key,
      proof: { basis: "deduced" },
    });
    const keys = ["base1-1", "dp2-2", "lc-1", "lc-2"].map(
      (id) => cardOf(relations, id)[0]!.key,
    );
    expect(new Set(keys).size).toBe(4);
  });

  it("relie par l'illustration avec la confiance mesurée, si le nom suit", () => {
    const measured = (printKey: string) => ({
      printKey,
      sameAs: "pokemon:sm5-80",
      similarity: 0.88,
      observedAt,
      url: "https://tcgplayer.example/product/1",
    });
    const relations = build(
      [
        alakazam("sm5-80", "a"),
        alakazam("2018sm-8", "mot à mot différent"),
        fact("2018sm-9", "Abra", { dexId: [63], text: "c" }),
      ],
      {
        reprints: [measured("pokemon:2018sm-8"), measured("pokemon:2018sm-9")],
      },
    );
    const linked = cardOf(relations, "2018sm-8");
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({
      key: cardOf(relations, "sm5-80")[0]!.key,
      proof: {
        basis: "deduced",
        confidence: 0.88,
        url: "https://tcgplayer.example/product/1",
      },
    });
    expect(cardOf(relations, "2018sm-9")[0]!.key).toBe("2018sm-9");
  });
});

describe("série absente de TCGdex", () => {
  it("donne en preuve la liste des cartes de ce nom, pas une fiche absente", () => {
    const known = fact("a-1", "Decidueye", { dexId: [724], stage: "Stage2" });
    const relations = build([known], {
      catalogue: [
        {
          printKey: "pokemon:m26-1",
          providerId: "m26-1",
          names: { en: "Decidueye" },
        },
        {
          printKey: "pokemon:a-1",
          providerId: "a-1",
          names: { en: "Decidueye" },
        },
      ],
    });
    for (const { proof } of relations.groups.filter(({ prints }) =>
      prints.includes("pokemon:m26-1"),
    )) {
      expect(proof).toMatchObject({
        basis: "deduced",
        url: "https://api.tcgdex.net/v2/en/cards?name=eq:Decidueye",
      });
    }
    expect(relations.groups.find(({ kind }) => kind === "stage")).toMatchObject(
      { key: "stage2", label: { en: "Stage 2" } },
    );
  });
});

describe("personnages Pokémon", () => {
  const lapras = [1, 2, 3].map((n) =>
    fact(`a-${n}`, "Lapras", { dexId: [131] }),
  );

  it("suit le numéro de Pokédex et le retrouve par le nom s'il manque", () => {
    const relations = build([
      ...lapras,
      fact("me06-117", "Lapras"),
      fact("me06-118", "Mega Lapras ex"),
      fact("me06-119", "Inconnu"),
    ]);
    expect(charactersOf(relations, "a-1")).toEqual(["dex-131 source"]);
    expect(charactersOf(relations, "me06-117")).toEqual(["dex-131 deduced"]);
    expect(charactersOf(relations, "me06-118")).toEqual(["dex-131 deduced"]);
    expect(charactersOf(relations, "me06-119")).toEqual([]);
  });

  it("écarte un numéro que toutes les autres cartes du nom contredisent", () => {
    const relations = build([
      ...lapras,
      fact("a-9", "Lapras", { dexId: [129] }),
      fact("b-1", "Magikarp", { dexId: [129] }),
    ]);
    expect(charactersOf(relations, "a-9")).toEqual(["dex-131 deduced"]);
  });

  it("relie le Pokémon d'un dresseur à la carte du dresseur", () => {
    const relations = build([
      fact("sv9-56", "Lillie's Clefairy ex", { dexId: [35] }),
      fact("sm1-122", "Lillie", {
        category: "Trainer",
        trainerType: "Supporter",
      }),
      fact("base5-1", "Farfetch'd", { dexId: [83] }),
      fact("x-1", "Professor's Research", {
        category: "Trainer",
        trainerType: "Supporter",
      }),
    ]);
    expect(charactersOf(relations, "sm1-122")).toEqual([
      "trainer-lillie source",
    ]);
    expect(charactersOf(relations, "sv9-56")).toContain(
      "trainer-lillie source",
    );
    expect(charactersOf(relations, "base5-1")).toEqual(["dex-83 source"]);
    expect(charactersOf(relations, "x-1")).toEqual([]);
  });
});

describe("évolutions Pokémon", () => {
  it("lie au Pokémon précédent, à la carte exacte pour un VMAX", () => {
    const relations = build([
      fact("a-1", "Charmeleon", { dexId: [5], stage: "Stage1" }),
      fact("a-2", "Charizard", {
        dexId: [6],
        stage: "Stage2",
        evolveFrom: "Charmeleon",
      }),
      fact("a-3", "Charizard", { dexId: [6], stage: "Stage2", text: "z" }),
      fact("a-4", "Charizard V", { dexId: [6], stage: "Basic" }),
      fact("a-5", "Charizard VMAX", {
        dexId: [6],
        stage: "VMAX",
        evolveFrom: "Charizard-V",
      }),
      fact("a-6", "Aerodactyl", {
        dexId: [142],
        stage: "Stage1",
        evolveFrom: "Absent Fossil",
      }),
    ]);
    expect(
      relations.links!.map(
        ({ from, to, proof }) => `${from.key} > ${to.key} ${proof.basis}`,
      ),
    ).toEqual([
      "a-2 > dex-5 source",
      "a-5 > a-4 source",
      "a-3 > dex-5 deduced",
    ]);
  });
});

describe("decks Pokémon", () => {
  const print = (id: string, setId: string, localId: string, name: string) => ({
    printKey: `pokemon:${id}`,
    providerId: id,
    setId,
    localId,
    names: { en: name },
  });
  const prints = [
    print("base1-47", "base1", "47", "Diglett"),
    print("mee-013", "mee", "013", "Basic Psychic Energy"),
  ];

  it("traduit les numéros officiels par la table de séries apprise", () => {
    const [deck] = officialDecks(
      {
        version: 1,
        observedAt,
        sets: {
          bs: [
            {
              id: "d-bs-1",
              name: "Overgrowth",
              url: "https://raw.example/decks/en/bs.json",
              cards: [
                { id: "bs-47", count: 3 },
                { id: "bs-0", count: 9 },
              ],
            },
          ],
        },
      },
      [
        {
          setId: "base1",
          code: "bs",
          agreed: 9,
          sourceCards: 9,
          catalogueCards: 9,
          score: 1,
          basis: "content",
          url: "https://raw.example/cards/en/bs.json",
        },
      ],
      prints,
    );
    expect(deck!.cards).toEqual([
      { printKey: "pokemon:base1-47", quantity: 3 },
    ]);
  });

  it("confirme par le titre une carte de tournoi", () => {
    const card = (number: string, name: string) => ({
      set: "MEE",
      number,
      name,
      count: 7,
    });
    const [deck] = tournamentDecks(
      {
        version: 1,
        tournaments: [
          {
            id: "t1",
            name: "Coupe",
            date: "2026-12-25",
            format: "STANDARD",
            players: 174,
            observedAt,
            decks: [
              {
                placing: 1,
                name: "Mega Lopunny",
                url: "https://play.example/t1",
                cards: [card("13", "Psychic Energy"), card("13", "Diglett")],
              },
            ],
          },
        ],
      },
      [{ setId: "mee", code: "MEE" }],
      prints,
    );
    expect(deck!.cards).toEqual([{ printKey: "pokemon:mee-013", quantity: 7 }]);
    expect(deck!.name.fr).toContain("1er sur 174");
  });
});

describe("Pokémon visibles sur l'illustration", () => {
  const cameo = {
    printKey: "pokemon:base1-78",
    pokemon: ["Weedle", "Inconnu"],
    provider: "elitefourum",
    observedAt,
    url: "https://forum.example/t/1/1",
  };
  const cards = [
    fact("base1-69", "Weedle", { dexId: [13] }),
    fact("base1-33", "Kakuna", {
      dexId: [14],
      stage: "Stage1",
      evolveFrom: "Weedle",
    }),
    fact("base1-78", "Scoop Up", { category: "Trainer", text: "a" }),
    fact("base4-107", "Scoop Up", { category: "Trainer", text: "a" }),
  ];

  it("relie le tirage au Pokémon sans l'ajouter à ses cartes", () => {
    const relations = build(cards, { cameos: [cameo] });
    const shown = relations.links!.filter(({ kind }) => kind === "shows");
    expect(shown).toEqual([
      expect.objectContaining({
        to: { kind: "character", key: "dex-13" },
        proof: expect.objectContaining({
          basis: "source",
          provider: "elitefourum",
        }),
      }),
    ]);
    // La réédition a une autre illustration : elle n'est pas dans la scène.
    const scene = relations.groups.filter(
      ({ key }) => key === shown[0]!.from.key,
    );
    expect(scene.map(({ prints }) => prints)).toEqual([["pokemon:base1-78"]]);
    // « Évolue de Weedle » ne doit lister que des Weedle.
    expect(charactersOf(relations, "base1-78")).not.toContain("dex-13 source");
  });

  it("n'annonce pas le Pokémon que la carte nomme déjà", () => {
    const relations = build(cards, {
      cameos: [{ ...cameo, printKey: "pokemon:base1-69" }],
    });
    expect(relations.links!.some(({ kind }) => kind === "shows")).toBe(false);
  });
});

describe("numéro partagé avec le Japon (ADR-062)", () => {
  const row = (id: string, name: string) => ({
    printKey: `pokemon:${id}`,
    providerId: id,
    setId: id.split("-")[0]!,
    localId: id.split("-")[1]!,
    name,
  });
  const catalogue = mergeCataloguePrints({
    en: [row("sv10-001", "Ethan's Pinsir")],
    fr: [row("sv10-001", "Scarabrute de Luth")],
    ja: [row("sv10-001", "クヌギダマ"), row("s4a-001", "モクロー")],
  });

  it("garde deux tirages, et marque seulement la clé partagée", () => {
    expect(catalogue.map(({ printKey, names }) => [printKey, names])).toEqual([
      ["pokemon:sv10-001", { en: "Ethan's Pinsir", fr: "Scarabrute de Luth" }],
      ["pokemon:sv10-001@ja", { ja: "クヌギダマ" }],
      ["pokemon:s4a-001", { ja: "モクロー" }],
    ]);
  });

  it("lit la fiche de sa langue : chacun son personnage", () => {
    const facts = (...cards: TcgdexCardFact[]) => ({
      version: 1 as const,
      observedAt,
      cards,
    });
    const relations = build([], {
      catalogue,
      facts: {
        en: facts(fact("sv10-001", "Ethan's Pinsir", { dexId: [127] })),
        ja: facts(
          fact("sv10-001", "クヌギダマ", { dexId: [204] }),
          fact("s4a-001", "モクロー", { dexId: [722] }),
        ),
      },
    });
    expect(charactersOf(relations, "sv10-001")).toContain("dex-127 source");
    expect(charactersOf(relations, "sv10-001@ja")).toEqual(["dex-204 source"]);
    expect(charactersOf(relations, "s4a-001")).toEqual(["dex-722 source"]);
    expect(cardOf(relations, "sv10-001@ja")[0]!.proof.url).toContain("/ja/");
  });
});
