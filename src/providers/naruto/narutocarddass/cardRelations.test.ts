import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildNarutoCarddassRelations } from "./cardRelations";

const print = (
  setCode: string,
  number: string,
  titles: Record<string, string>,
) => ({
  printKey: `naruto:${setCode}-${number}`,
  setCode,
  number,
  cardType: /^[a-z]+/.exec(number)![0],
  grouping: null,
  category: null,
  sourceUrl: null,
  titles,
});
const page = (path: string) => ({
  url: `https://example.org/${path}`,
  observed: "2026-08-17T00:00:00.000Z",
});
const deck = (slug: string, printKey: string, qty: number) => ({
  slug,
  name: "Starter Pays du Vent",
  lang: "FR",
  setCode: null,
  declaredCardCount: 2,
  guaranteedPrints: [{ printKey, qty }],
});

const relations = buildNarutoCarddassRelations({
  observed: "2026-12-26T00:00:00.000Z",
  prints: [
    print("maki1", "ni0001", { ja: "うずまきナルト" }),
    print("s1", "ni0001", { fr: "Naruto Uzumaki", ja: "うずまきナルト" }),
    print("promo", "ni0001-promo", { ja: "うずまきナルト" }),
    print("s1", "n0001", { en: "Naruto Uzumaki" }),
    print("maki2", "ta0004", { ja: "優しき恩師" }),
    print("promo", "ta0004-ps", { ja: "別の作戦" }),
    print("promo", "pr0009", { en: "Naruto Uzumaki" }),
    print("promo", "pr0010", { en: "The Chunin Exam" }),
    print("fanset", "n5001", { en: "Rock Lee" }),
  ],
  pages: {
    cards: new Map([["maki1|ni0001", page("1st.shtml")]]),
    ccg: page("classic-ccg"),
    carddass: page("Goods/Carddas"),
    fanset: page("drive"),
  },
  hinokunian: {
    version: 1,
    source: "https://hinokunian.konohashigure.com/",
    lang: "ja",
    capturedAt: "2026-12-26T00:00:00.000Z",
    releaseCount: 2,
    cardCount: 3,
    releases: [
      ["cardgamemakino1.html", "巻ノ壱", "忍-1", "うずまきナルト"],
      ["cardgamestartergokui.html", "極意忍法帖", "作-4", "極限状態での戦い"],
    ].map(([path, label, printed, name]) => ({
      path: path!,
      label: label!,
      cards: [
        {
          printed: printed!,
          name: name!,
          subtitle: null,
          rarity: null,
          editionNote: null,
          extra: [],
        },
      ],
    })),
  },
  decks: [
    deck("complet", "naruto:s1-ni0001", 2),
    deck("partiel", "naruto:s1-n0001", 1),
    deck("sans-page", "naruto:maki2-ta0004", 2),
  ],
});
const prints = (kind: string, key: string) =>
  relations.groups
    .filter((group) => group.kind === kind && group.key === key)
    .flatMap((group) => group.prints)
    .sort();

describe("buildNarutoCarddassRelations", () => {
  it("rend un contrat valide où chaque tirage a sa carte", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
    const cards = relations.groups.filter((group) => group.kind === "card");
    expect(cards.flatMap((group) => group.prints)).toHaveLength(9);
  });

  it("réunit un numéro repris, sans confondre NI-001 et N-001", () => {
    expect(prints("card", "carddass-ni0001")).toEqual([
      "naruto:maki1-ni0001",
      "naruto:promo-ni0001-promo",
      "naruto:s1-ni0001",
    ]);
    expect(prints("card", "carddass-n0001")).toEqual(["naruto:s1-n0001"]);
  });

  it("sépare deux cartes de même numéro et de noms différents", () => {
    expect(prints("card", "carddass-ta0004")).toEqual(["naruto:maki2-ta0004"]);
  });

  it("relie le personnage entre langues, et une promo au nom exact en déduit", () => {
    expect(prints("character", "naruto-uzumaki")).toHaveLength(5);
    const deduced = relations.groups.filter(
      (group) => group.proof.basis === "deduced",
    );
    expect(deduced.flatMap((group) => group.prints)).toEqual([
      "naruto:promo-pr0009",
    ]);
  });

  it("ne range dans une sortie que si le nom relevé concorde", () => {
    expect(
      relations.groups
        .filter((group) => group.kind === "release")
        .map((group) => [group.key, group.prints.length]),
    ).toEqual([["cardgamemakino1", 2]]);
  });

  it("ne garde les quantités que si le compte du deck y est", () => {
    expect(relations.decks!.map((entry) => [entry.key, entry.cards])).toEqual([
      ["complet", [{ card: "carddass-ni0001", quantity: 2 }]],
      ["partiel", [{ card: "carddass-n0001", quantity: null }]],
    ]);
  });
});
