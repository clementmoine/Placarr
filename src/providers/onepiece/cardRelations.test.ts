import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildOnepieceRelations, onepieceNamesWithin } from "./cardRelations";
import { parseOnepieceDeck, parseOnepieceDeckIds } from "./decks";
import type { PunkRecordsCard } from "./punkRecords";

const card = (
  cardId: string,
  name: string,
  over: Partial<PunkRecordsCard> = {},
): PunkRecordsCard => ({
  cardId,
  name,
  rarity: null,
  imgUrl: null,
  category: "Character",
  packId: "569101",
  colors: ["Red"],
  attributes: ["Slash"],
  types: ["Straw Hat Crew"],
  ...over,
});
const print = (
  setCode: string,
  number: string,
  grouping: string | null,
  titles: Record<string, string>,
  over = {},
) => ({
  printKey: `onepiece:${setCode}-${number}${grouping ? `-${grouping}` : ""}`,
  setCode,
  number,
  cardType: setCode,
  grouping,
  category: "Character",
  sourceUrl: null,
  titles,
  ...over,
});

const deck = (id: string, numbers: string[]) => ({
  id,
  url: `https://en.onepiece-cardgame.com/feature/deck/deck_${id}.php`,
  name: "(Red) Roronoa Zoro",
  published: "2023-03-03",
  observed: "2026-12-26T00:00:00.000Z",
  cards: numbers.map((number) => ({ number, quantity: 4 })),
});

const relations = buildOnepieceRelations({
  observed: "2026-12-25T00:00:00.000Z",
  prints: [
    print("op01", "001", null, { en: "Roronoa Zoro", ja: "ロロノア・ゾロ" }),
    print("op01", "001", "p1", {}),
    print("op01", "001", "r1", { en: "Roronoa Zoro" }),
    print("op02", "010", null, { en: "Zoro & Sanji" }),
    print("p", "038", null, { ja: "ロロノア・ゾロ" }),
    print("p", "040", null, { ja: "カイドウ" }),
    print(
      "don",
      "001",
      "don",
      {},
      {
        category: "DON!!",
        sourceUrl: "https://www.onepiece-cardgame.com/pdf/don-cardlist.pdf",
      },
    ),
  ],
  locales: [
    {
      lang: "ja",
      cards: [
        card("OP01-001", "ロロノア・ゾロ", { types: ["麦わらの一味"] }),
        card("P-038", "ロロノア・ゾロ", {
          types: ["麦わらの一味"],
          packId: "550901",
        }),
        card("P-040", "カイドウ", { types: ["四皇"], packId: "550901" }),
      ],
    },
    {
      lang: "fr",
      cards: [
        card("OP01-001", "Roronoa Zoro", {
          types: ["Équipage de Chapeau de paille"],
        }),
      ],
    },
    {
      lang: "en",
      cards: [
        card("OP01-001", "Roronoa Zoro"),
        card("OP01-001_p1", ""),
        card("OP01-001_r1", "Roronoa Zoro"),
        card("OP02-010", "Zoro & Sanji"),
      ],
    },
  ],
  decks: [
    deck("001", ["OP01-001", "OP02-010"]),
    deck("002", ["OP01-001", "OP99-001"]),
  ],
});
const find = (kind: string, key: string) =>
  relations.groups.filter((group) => group.kind === kind && group.key === key);

describe("buildOnepieceRelations", () => {
  it("rend un contrat valide", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
  });

  it("réunit illustrations et rééditions d'un numéro", () => {
    expect(find("card", "op01-001")[0]).toMatchObject({
      label: { en: "Roronoa Zoro" },
      prints: [
        "onepiece:op01-001",
        "onepiece:op01-001-p1",
        "onepiece:op01-001-r1",
      ],
      proof: {
        url: "https://en.onepiece-cardgame.com/cardlist/?series=569101",
      },
    });
  });

  it("donne au personnage la même clé en japonais, et aux duos un lien déduit", () => {
    expect(
      find("character", "roronoa-zoro").map((group) => [
        group.proof.basis,
        group.prints.length,
      ]),
    ).toEqual([
      ["source", 3],
      ["source", 1],
      ["deduced", 1],
    ]);
    expect(find("character", "zoro-and-sanji")).toEqual([]);
    expect(find("character", "カイドウ")[0]!.label).toEqual({ ja: "カイドウ" });
  });

  it("traduit les équipages", () => {
    expect(find("crew", "straw-hat-crew")[0]!.label.fr).toBe(
      "Équipage de Chapeau de paille",
    );
    expect(
      find("crew", "straw-hat-crew").flatMap((group) => group.prints),
    ).toContain("onepiece:p-038");
  });

  it("range une carte DON!! sans personnage", () => {
    expect(find("card", "don-001")).toHaveLength(1);
    expect(find("category", "don")[0]!.prints).toEqual([
      "onepiece:don-001-don",
    ]);
  });

  it("écarte un deck dont une carte manque au catalogue", () => {
    expect(relations.decks!.map((entry) => entry.key)).toEqual(["bandai-001"]);
    expect(relations.decks![0]!.cards).toEqual([
      { card: "op01-001", quantity: 4 },
      { card: "op02-010", quantity: 4 },
    ]);
  });
});

describe("onepieceNamesWithin", () => {
  const known = new Map(
    [
      "Monkey.D.Luffy",
      "Portgas.D.Ace",
      "Sabo",
      "Crocodile",
      "Charlotte Pudding",
      "Kid A",
      "Monsieur Bob",
      "Madame Bob",
    ].map((name) => [
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
      name,
    ]),
  );
  it.each([
    ["Ace & Sabo & Luffy", ["portgas-d-ace", "sabo", "monkey-d-luffy"]],
    ["Mr.0(Crocodile)", ["crocodile"]],
    ["Zephyr(Navy)", []],
    ["Bob & Sabo", ["sabo"]],
    ["Roronoa Zoro", []],
  ])("%s", (name, expected) => {
    expect(onepieceNamesWithin(name, known)).toEqual(expected);
  });
});

describe("decks conseillés", () => {
  const tile = (alt: string, quantity: string) =>
    `<a href="/x.png"><img src="/images/cardlist/card/x.png" alt="${alt}"><p class="cards_4">${quantity}</p></a>`;
  const page = (cards: string) =>
    `<h3 class="pageTit"><span>RECOMMENDED DECKS</span>(Green) Kin&#39;emon</h3>
     <span class="pageTitDate">March 3, 2023</span>
     <div class="deckCardlistCol">
       <div class="leaderCard">${tile("OP01-031 Kouzuki Oden", "x1")}</div>
       <ul class="cards"><li>${cards}</li></ul>
     </div>`;

  it("lit nom, date, numéros et quantités", () => {
    expect(
      parseOnepieceDeck(
        page(tile("Card image of ST01-006 Chopper", "x4")),
        "009",
        "2026-12-26",
      ),
    ).toEqual({
      id: "009",
      url: "https://en.onepiece-cardgame.com/feature/deck/deck_009.php",
      name: "(Green) Kin'emon",
      published: "2023-03-03",
      observed: "2026-12-26",
      cards: [
        { number: "OP01-031", quantity: 1 },
        { number: "ST01-006", quantity: 4 },
      ],
    });
  });

  it("refuse un deck dont une quantité manque", () => {
    expect(
      parseOnepieceDeck(page(tile("ST01-006 Chopper", "")), "009", "x"),
    ).toBeNull();
  });

  it("liste chaque page une fois", () => {
    expect(
      parseOnepieceDeckIds(
        '<a href="deck_009.php"></a><a href="./deck_120.php"></a><a href="deck_009.php"></a>',
      ),
    ).toEqual(["009", "120"]);
  });
});
