import { describe, expect, it } from "vitest";

import {
  groupTcgplayerFinishes,
  parseTcgplayerListings,
  parseTcgplayerProducts,
  refreshTcgplayerGroupIndex,
  tcgplayerSetWitness,
  type TcgplayerGroupIndex,
} from "./groupIndex";

const NOW = new Date("2026-12-25T12:00:00.000Z");

const product = (productId: number, name: string, number?: string) => ({
  productId,
  name,
  extendedData: number ? [{ name: "Number", value: number }] : [],
});

describe("parseTcgplayerProducts", () => {
  it("écarte le scellé et retire le numéro répété dans le titre", () => {
    expect(
      parseTcgplayerProducts([
        product(1, "Mini Box"),
        product(2, "Pikachu - 004/015", "004/015"),
      ]),
    ).toEqual([
      { productId: 2, number: "004/015", title: "Pikachu", rarity: null },
    ]);
  });
});

describe("refreshTcgplayerGroupIndex", () => {
  const groups = [
    { groupId: 1, name: "Ancienne", publishedOn: "2020-01-01T00:00:00" },
    { groupId: 2, name: "Récente", publishedOn: "2026-11-06T00:00:00" },
    { groupId: 3, name: "Connue", abbreviation: "OK" },
  ];
  const previous: TcgplayerGroupIndex = {
    version: 1,
    source: "x",
    observedAt: "2026-12-01T00:00:00.000Z",
    groups: [1, 2].map((groupId) => ({
      groupId,
      name: "avant",
      abbreviation: null,
      releasedAt: null,
      observedAt: "2026-12-01T00:00:00.000Z",
      cards: [{ productId: 9, number: "1", title: "Avant", rarity: null }],
    })),
  };
  const run = (
    over: Partial<Parameters<typeof refreshTcgplayerGroupIndex>[0]> = {},
  ) => {
    const asked: number[] = [];
    return refreshTcgplayerGroupIndex({
      packId: "test",
      categoryId: 3,
      now: NOW,
      persist: false,
      previous,
      skip: (group) => group.abbreviation === "OK",
      fetchGroups: async () => groups,
      fetchProducts: async (groupId) => {
        asked.push(groupId);
        return [product(5, "Nouvelle", "1")];
      },
      ...over,
    }).then((index) => ({ index, asked }));
  };

  it("ne relit que les séries récentes, jamais celles déjà connues", async () => {
    const { index, asked } = await run();
    expect(asked).toEqual([2]);
    expect(index.groups.map((g) => [g.name, g.cards[0]!.title])).toEqual([
      ["Ancienne", "Avant"],
      ["Récente", "Nouvelle"],
    ]);
  });

  it("garde la version précédente d'une série en échec", async () => {
    const { index } = await run({
      fetchProducts: async () => {
        throw new Error("503");
      },
    });
    expect(index.failed).toBe(1);
    expect(index.groups[1]!.cards[0]!.title).toBe("Avant");
  });

  it("lève sur une liste vide plutôt que d'effacer l'index", async () => {
    await expect(run({ fetchGroups: async () => [] })).rejects.toThrow(/vide/);
  });

  it("donne une liste témoin avec un lien ouvrable par série et par carte", async () => {
    const { index } = await run();
    const [set] = tcgplayerSetWitness(index).sets;
    expect(set!.url).toBe("https://tcgcsv.com/tcgplayer/3/1/products");
    expect(set!.cards[0]!.url).toBe("https://www.tcgplayer.com/product/9");
  });
});

describe("groupTcgplayerFinishes", () => {
  it("rassemble les finitions vendues de chaque produit", () => {
    expect(
      groupTcgplayerFinishes([
        { productId: 1, listing: "Normal" },
        { productId: 2, listing: "Holofoil" },
        { productId: 1, listing: "Reverse Holofoil" },
      ]),
    ).toEqual(
      new Map([
        [1, ["Normal", "Reverse Holofoil"]],
        [2, ["Holofoil"]],
      ]),
    );
  });
});

describe("parseTcgplayerListings", () => {
  it("lit le prix de marché, en centimes, et rien d'autre à sa place", () => {
    const neverSold = {
      productId: 3,
      subTypeName: "Holofoil",
      marketPrice: null,
      midPrice: 24,
    };
    expect(
      parseTcgplayerListings([
        { productId: 1, subTypeName: "Normal", marketPrice: 0.13 },
        { productId: 2, subTypeName: "Holofoil", marketPrice: 146.48 },
        // Demandé mais jamais vendu : pas de cote, même si `midPrice` existe.
        neverSold,
        { productId: 4, subTypeName: "Normal", marketPrice: 0 },
        { productId: 5, marketPrice: 3 },
      ]),
    ).toEqual([
      { productId: 1, listing: "Normal", marketCents: 13 },
      { productId: 2, listing: "Holofoil", marketCents: 14648 },
      { productId: 3, listing: "Holofoil", marketCents: null },
      { productId: 4, listing: "Normal", marketCents: null },
    ]);
  });
});
